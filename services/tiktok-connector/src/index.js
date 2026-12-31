import { createServer } from "node:http";
import { TikTokLiveConnection } from "tiktok-live-connector";

const PORT = Number(process.env.PORT || 10000);
const WORKER_API_URL = String(process.env.WORKER_API_URL || "https://vxelz-plugin.zyuwafiqillah.workers.dev").replace(/\/+$/, "");
const CONNECTOR_SECRET = process.env.CONNECTOR_SECRET || "";
const sessions = new Map();
let recoveryTimer = null;
let shuttingDown = false;

function sendJson(res, status, body) {
  const raw = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "content-length": Buffer.byteLength(raw), "cache-control": "no-store" });
  res.end(raw);
}
function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 32768) throw new Error("Request body too large.");
    chunks.push(chunk);
  }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
}
async function notifyWorker(accountId, event) {
  try {
    const response = await fetch(`${WORKER_API_URL}/api/internal/connector/${accountId}/event`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-connector-secret": CONNECTOR_SECRET },
      body: JSON.stringify(event),
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
  } catch (error) {
    console.error("Worker callback failed:", error?.message || error);
  }
}
function current(accountId, session) {
  return sessions.get(accountId) === session && !session.stopping && !shuttingDown;
}
function scheduleReconnect(accountId, session, reason) {
  if (!current(accountId, session) || session.timer) return;
  const delay = Math.min(60000, 2000 * (2 ** Math.min(session.attempt, 5)));
  session.attempt++;
  console.warn(`[${accountId}] TikTok reconnect in ${Math.round(delay / 1000)}s: ${reason}`);
  void notifyWorker(accountId, { type: "status", status: "connecting", message: `LIVE reconnecting in ${Math.round(delay / 1000)}s` });
  session.timer = setTimeout(() => {
    session.timer = null;
    void connectOnce(accountId, session);
  }, delay);
  session.timer.unref?.();
}
async function connectOnce(accountId, session) {
  if (!current(accountId, session) || session.connecting || session.connection) return;
  session.connecting = true;
  const generation = ++session.generation;
  const connection = new TikTokLiveConnection(session.username, { enableExtendedGiftInfo: true });
  session.connection = connection;
  const thisConnection = () => current(accountId, session) &&
    session.generation === generation && session.connection === connection;

  connection.on("connected", state => {
    if (!thisConnection()) return;
    session.attempt = 0;
    void notifyWorker(accountId, { type: "status", status: "connected", roomId: String(state?.roomId || "") });
  });
  connection.on("disconnected", () => {
    if (!thisConnection()) return;
    session.connection = null;
    session.connecting = false;
    session.generation++;
    void notifyWorker(accountId, { type: "status", status: "disconnected", message: "TikTok LIVE terputus; mencoba menyambung ulang." });
    scheduleReconnect(accountId, session, "TikTok disconnected");
  });
  connection.on("error", error => {
    if (!thisConnection()) return;
    const message = String(error?.message || error).slice(0, 300);
    session.connection = null;
    session.connecting = false;
    session.generation++;
    void notifyWorker(accountId, { type: "status", status: "error", message });
    void connection.disconnect().catch(() => {});
    scheduleReconnect(accountId, session, message || "connection error");
  });
  connection.on("gift", event => {
    if (!thisConnection()) return;
    const gift = event?.gift || event?.extendedGiftInfo || {};
    const streakable = Number(gift?.type ?? event?.giftType ?? 0) === 1;
    if (streakable && Number(event?.repeatEnd ?? 0) !== 1 && event?.repeatEnd !== true) return;
    void notifyWorker(accountId, {
      type: "gift",
      giftId: String(event?.giftId ?? gift?.id ?? ""),
      giftName: String(gift?.name ?? gift?.giftName ?? event?.giftName ?? ""),
      amount: Math.max(1, Number(event?.repeatCount ?? 1) || 1),
      senderName: String(event?.user?.nickname ?? event?.user?.displayId ?? ""),
      senderUsername: String(event?.user?.uniqueId ?? event?.user?.displayId ?? "")
    });
  });
  connection.on("roomUser", event => {
    if (!thisConnection()) return;
    const count = Number(event?.viewerCount ?? event?.userCount ?? event?.totalUser ?? 0);
    if (Number.isFinite(count) && count >= 0) void notifyWorker(accountId, { type: "viewers", viewerCount: count });
  });
  connection.on("chat", event => {
    if (!thisConnection()) return;
    const comment = String(event?.comment || "").slice(0, 220);
    const sender = String(event?.user?.nickname || event?.user?.uniqueId || "Viewer");
    if (comment) void notifyWorker(accountId, { type: "activity", message: `${sender}: ${comment}` });
  });
  connection.on("member", event => {
    if (!thisConnection()) return;
    const sender = String(event?.user?.nickname || event?.user?.uniqueId || "Viewer");
    void notifyWorker(accountId, { type: "activity", message: `${sender} joined the LIVE` });
  });

  try {
    const state = await connection.connect();
    if (!thisConnection()) {
      await connection.disconnect().catch(() => {});
      return;
    }
    session.attempt = 0;
    void notifyWorker(accountId, { type: "status", status: "connected", roomId: String(state?.roomId || "") });
  } catch (error) {
    if (!thisConnection()) return;
    session.connection = null;
    session.connecting = false;
    session.generation++;
    const message = String(error?.message || error).slice(0, 300);
    void notifyWorker(accountId, { type: "status", status: "error", message });
    await connection.disconnect().catch(() => {});
    scheduleReconnect(accountId, session, message || "connection failed");
  } finally {
    if (current(accountId, session) && session.generation === generation) session.connecting = false;
  }
}
async function stopSession(accountId) {
  const session = sessions.get(accountId);
  if (!session) return;
  session.stopping = true;
  sessions.delete(accountId);
  if (session.timer) clearTimeout(session.timer);
  const connection = session.connection;
  session.connection = null;
  if (connection) try { await connection.disconnect(); } catch {}
}
async function startSession(accountId, username) {
  const clean = String(username || "").trim().replace(/^@/, "");
  if (!/^[A-Za-z0-9._]{2,24}$/.test(clean)) throw new Error("Username TikTok tidak valid.");
  await stopSession(accountId);
  const session = { username: clean, connection: null, timer: null, connecting: false, stopping: false, attempt: 0, generation: 0 };
  sessions.set(accountId, session);
  void notifyWorker(accountId, { type: "status", status: "connecting", message: "Connector memulai koneksi LIVE." });
  void connectOnce(accountId, session);
}
async function recoverSavedSessions() {
  if (shuttingDown) return;
  if (CONNECTOR_SECRET.length < 24) {
    console.error("CONNECTOR_SECRET belum diatur; pemulihan sesi tidak dapat berjalan.");
    return;
  }
  try {
    const response = await fetch(`${WORKER_API_URL}/api/internal/connector/sessions`, {
      headers: { "x-connector-secret": CONNECTOR_SECRET },
      signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) throw new Error(`Recovery endpoint returned HTTP ${response.status}`);
    const data = await response.json();
    const saved = Array.isArray(data.sessions) ? data.sessions : [];
    let restored = 0;
    for (const item of saved) {
      const id = String(item?.accountId || "");
      const username = String(item?.username || "");
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) continue;
      if (!username || sessions.has(id)) continue;
      console.log(`Restoring TikTok LIVE session for @${username}`);
      await startSession(id, username);
      restored++;
    }
    console.log(`Session recovery complete. Restored ${restored} session(s).`);
  } catch (error) {
    console.error("Session recovery failed; retrying in 15s:", error?.message || error);
    recoveryTimer = setTimeout(() => {
      recoveryTimer = null;
      void recoverSavedSessions();
    }, 15000);
    recoveryTimer.unref?.();
  }
}
const server = createServer(async (request, response) => {
  const url = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);
  if (request.method === "GET" && url.pathname === "/health") {
    return sendJson(response, 200, { service: "vxelz-plugin-tiktok-connector", status: "ok", activeAccounts: sessions.size });
  }
  if (CONNECTOR_SECRET.length < 24 || !safeEqual(request.headers["x-connector-secret"] || "", CONNECTOR_SECRET)) {
    return sendJson(response, 403, { error: "Connector authentication failed." });
  }
  const match = /^\/accounts\/([0-9a-f-]{36})\/(connect|disconnect)$/i.exec(url.pathname);
  if (!match || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(match[1])) {
    return sendJson(response, 404, { error: "Not found." });
  }
  const [, accountId, action] = match;
  try {
    if (request.method !== "POST") return sendJson(response, 405, { error: "Method not allowed." });
    if (action === "connect") {
      const body = await readJson(request);
      await startSession(accountId, body.username);
      return sendJson(response, 202, { status: "connecting", reconnect: true });
    }
    await stopSession(accountId);
    await notifyWorker(accountId, { type: "status", status: "disconnected", message: "Disconnected manually." });
    return sendJson(response, 200, { status: "disconnected" });
  } catch (error) {
    console.error("Connector request failed:", error);
    return sendJson(response, 502, { error: String(error?.message || error).slice(0, 300) });
  }
});
server.listen(PORT, "0.0.0.0", () => {
  console.log(`Vxelz TikTok connector listening on 0.0.0.0:${PORT}`);
  void recoverSavedSessions();
});
async function shutdown() {
  shuttingDown = true;
  if (recoveryTimer) clearTimeout(recoveryTimer);
  for (const id of [...sessions.keys()]) await stopSession(id);
  server.close(() => process.exit(0));
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
