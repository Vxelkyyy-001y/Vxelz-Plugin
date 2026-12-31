import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { once } from "node:events";
import { fileURLToPath } from "node:url";

const id = "12345678-1234-4234-8234-123456789abc";
const admin = "test-admin-key-at-least-24-characters";
const secret = "test-connector-secret-at-least-24-characters";
const serverPath = fileURLToPath(new URL("../src/server.js", import.meta.url));

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}
async function start(data, connectorPort) {
  const reservation = createServer();
  const port = await listen(reservation);
  await new Promise(resolve => reservation.close(resolve));
  const child = spawn(process.execPath, [serverPath], { env: {
    PATH: process.env.PATH, PORT: String(port), HOST: "127.0.0.1", VXELZ_DATA_FILE: data,
    ADMIN_API_KEY: admin, CONNECTOR_SECRET: secret, CONNECTOR_PORT: String(connectorPort), CONNECTOR_POLL_MS: "10000", PUBLIC_BASE_URL: `http://127.0.0.1:${port}`
  }, stdio: "ignore" });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error(`Server exited: ${child.exitCode}`);
    try { if ((await fetch(base + "/health")).ok) return { child, base }; } catch {}
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  child.kill();
  throw new Error("Server did not start");
}
async function stop(child) {
  if (child.exitCode !== null) return;
  const exited = once(child, "exit");
  child.kill("SIGTERM");
  await exited;
}
async function request(base, route, { method = "GET", body, token, key } = {}) {
  const response = await fetch(base + route, { method, headers: {
    ...(body === undefined ? {} : { "content-type": "application/json" }),
    ...(token ? { authorization: `Bearer ${token}` } : {}),
    ...(key ? { "x-admin-key": key } : {})
  }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: response.status, body: await response.json() };
}

test("overlay authentication, rotation, persistence, expiry and safe rendering", async () => {
  const dir = await mkdtemp(path.join(path.dirname(serverPath), "../test/.overlay-test-"));
  const connector = createServer((_req, res) => {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ events: [], latestId: 0, oldestId: 0 }));
  });
  const connectorPort = await listen(connector);
  let running;
  try {
    const data = path.join(dir, "accounts.json");
    running = await start(data, connectorPort);
    let base = running.base;
    let r = await request(base, "/api/accounts/session", { method: "POST", body: { accountId: id } });
    assert.equal(r.status, 200);
    const device = r.body.deviceToken;
    assert.equal((await request(base, "/api/accounts", { method: "POST", body: { accountId: id }, token: device })).status, 403);
    assert.equal((await request(base, `/api/admin/accounts/${id}/approve`, { method: "POST", key: "wrong" })).status, 403);
    assert.equal((await request(base, `/api/admin/accounts/${id}/approve`, { method: "POST", key: admin })).status, 200);
    assert.equal((await request(base, "/api/accounts", { method: "POST", body: { accountId: id }, token: "wrong" })).status, 401);
    r = await request(base, "/api/accounts", { method: "POST", body: { accountId: id }, token: device });
    assert.equal(r.status, 200);
    assert.equal(r.body.url, `${base}/o/${id}`);
    const firstToken = r.body.token;
    r = await request(base, "/api/accounts", { method: "POST", body: { accountId: id }, token: device });
    const token = r.body.token;
    const eventPath = `/api/overlay/${id}/event`;
    const currentPath = `/api/overlay/${id}/current`;
    assert.equal((await request(base, eventPath, { method: "POST", token: firstToken, body: {} })).status, 403);
    assert.equal((await request(base, eventPath, { method: "POST", token: device, body: {} })).status, 403);
    assert.equal((await request(base, eventPath, { method: "POST", token, body: { iconDataUrl: "data:image/svg+xml,<svg>" } })).status, 413);
    const payload = { customText: "<img src=x onerror=alert(1)>", senderName: "<script>alert(1)</script>", durationMs: 30000, giftAmount: 200000 };
    r = await request(base, eventPath, { method: "POST", token, body: payload });
    assert.equal(r.status, 200);
    const published = r.body.updatedAt;
    r = await request(base, currentPath);
    assert.equal(r.body.event.customText, payload.customText);
    assert.equal(r.body.event.giftAmount, 100000);
    assert.equal(r.body.updatedAt, published);
    const html = await (await fetch(base + `/o/${id}`)).text();
    assert.ok(html.includes("custom.textContent"));
    assert.ok(html.includes("details.textContent"));
    assert.ok(!html.includes(payload.customText));
    const saved = await readFile(data, "utf8");
    assert.ok(!saved.includes(token));
    assert.ok(!saved.includes(device));
    await stop(running.child);
    running = await start(data, connectorPort);
    base = running.base;
    r = await request(base, currentPath);
    assert.equal(r.body.updatedAt, published);
    assert.equal(r.body.event.customText, payload.customText);
    assert.equal((await request(base, eventPath, { method: "POST", token, body: { durationMs: 1000 } })).status, 200);
    await new Promise(resolve => setTimeout(resolve, 1100));
    assert.deepEqual((await request(base, currentPath)).body, { event: null, updatedAt: 0 });
    await request(base, `/api/admin/accounts/${id}/block`, { method: "POST", key: admin });
    assert.equal((await request(base, eventPath, { method: "POST", token, body: {} })).status, 403);
  } finally {
    if (running) await stop(running.child);
    await new Promise(resolve => connector.close(resolve));
    await rm(dir, { recursive: true, force: true });
  }
});
