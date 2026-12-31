const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
const ADMIN_INDEX_ID = "__vxelz_admin_index__";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

function validId(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function hash(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function equalConstantTime(left, right) {
  if (typeof left !== "string" || typeof right !== "string" || left.length !== right.length) return false;
  let result = 0;
  for (let i = 0; i < left.length; i++) result |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return result === 0;
}

function bearer(request) {
  return (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
}

function accountStub(env, id) {
  return env.OVERLAY_ROOMS.get(env.OVERLAY_ROOMS.idFromName(id));
}

function adminIndexStub(env) {
  return env.OVERLAY_ROOMS.get(env.OVERLAY_ROOMS.idFromName(ADMIN_INDEX_ID));
}

async function adminAuthorized(request, env) {
  const expected = env.ADMIN_API_KEY || "";
  const provided = request.headers.get("x-admin-key") || "";
  return expected.length >= 24 && equalConstantTime(provided, expected);
}

async function accountRequest(stub, path, init = {}) {
  const target = "https://account.internal" + path;
  if (init instanceof Request) return stub.fetch(new Request(target, init));
  return stub.fetch(target, init);
}

function connectorBase(env) {
  return String(env.TIKTOK_CONNECTOR_URL || "").replace(/\/+$/, "");
}

async function callTikTokConnector(env, path, payload = {}) {
  const base = connectorBase(env);
  const secret = env.CONNECTOR_SECRET || "";
  if (!base || secret.length < 24) {
    return json({ error: "TikTok connector belum dikonfigurasi di Cloudflare." }, 503);
  }
  return fetch(base + path, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-connector-secret": secret
    },
    body: JSON.stringify(payload)
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "GET,POST,DELETE,OPTIONS",
          "access-control-allow-headers": "authorization,x-admin-key,content-type"
        }
      });
    }

    if (url.pathname === "/health" && request.method === "GET") {
      return json({ service: "vxelz-plugin-public-overlay", status: "ok" });
    }

    // Create or resume the installation-specific device session.
    if (url.pathname === "/api/accounts/session" && request.method === "POST") {
      const body = await request.json().catch(() => null);
      const accountId = String(body?.accountId || "");
      if (!validId(accountId)) return json({ error: "accountId harus UUID." }, 400);

      const supplied = String(body?.deviceToken || "");
      const deviceToken = supplied || randomToken();
      const stub = accountStub(env, accountId);
      const result = await accountRequest(stub, "/account/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          accountId,
          deviceTokenHash: await hash(deviceToken),
          createIfMissing: !supplied
        })
      });
      const raw = await result.json().catch(() => ({}));
      if (!result.ok) return json(raw, result.status);

      const index = await adminIndexStub(env).fetch("https://index.internal/index/add", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ accountId })
      });
      if (!index.ok) return json({ error: "Gagal mendaftarkan akun ke indeks admin." }, 502);

      return json({ accountId, deviceToken, status: raw.status || "pending" });
    }

    const accountStatusMatch = /^\/api\/accounts\/([0-9a-f-]{36})\/status$/i.exec(url.pathname);
    if (accountStatusMatch && request.method === "GET") {
      if (!validId(accountStatusMatch[1])) return json({ error: "accountId tidak valid." }, 400);
      const stub = accountStub(env, accountStatusMatch[1]);
      const response = await accountRequest(stub, "/account/status", {
        headers: { authorization: "Bearer " + bearer(request) }
      });
      return new Response(response.body, response);
    }

    if (url.pathname === "/api/internal/connector/sessions" && request.method === "GET") {
      const expected = env.CONNECTOR_SECRET || "";
      const provided = request.headers.get("x-connector-secret") || "";
      if (expected.length < 24 || !equalConstantTime(provided, expected)) return json({ error: "Connector authentication failed." }, 403);
      const index = await adminIndexStub(env).fetch("https://index.internal/index/list");
      const ids = (await index.json().catch(() => ({}))).accountIds || [];
      const sessions = [];
      for (const accountId of ids) {
        const response = await accountRequest(accountStub(env, accountId), "/connector/session");
        if (!response.ok) continue;
        const saved = await response.json().catch(() => ({}));
        if (saved.active && saved.username) sessions.push({ accountId, username: saved.username });
      }
      return json({ sessions });
    }

    const connectorEventMatch = /^\/api\/internal\/connector\/([0-9a-f-]{36})\/event$/i.exec(url.pathname);
    if (connectorEventMatch && request.method === "POST" && validId(connectorEventMatch[1])) {
      const expected = env.CONNECTOR_SECRET || "";
      const provided = request.headers.get("x-connector-secret") || "";
      if (expected.length < 24 || !equalConstantTime(provided, expected)) {
        return json({ error: "Connector authentication failed." }, 403);
      }
      const response = await accountRequest(accountStub(env, connectorEventMatch[1]), "/connector/event", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: await request.text()
      });
      return new Response(response.body, response);
    }

    const tiktokMatch = /^\/api\/accounts\/([0-9a-f-]{36})\/tiktok$/i.exec(url.pathname);
    if (tiktokMatch && validId(tiktokMatch[1])) {
      const accountId = tiktokMatch[1];
      const stub = accountStub(env, accountId);
      if (request.method === "POST") {
        const authorization = await accountRequest(stub, "/account/tiktok", {
          method: "POST",
          headers: {
            authorization: "Bearer " + bearer(request),
            "content-type": "application/json"
          },
          body: await request.text()
        });
        if (!authorization.ok) return new Response(authorization.body, authorization);
        const details = await authorization.json().catch(() => ({}));
        const connected = await callTikTokConnector(env, "/accounts/" + accountId + "/connect", {
          username: details.username
        });
        if (!connected.ok) {
          const failure = await connected.json().catch(() => ({}));
          await accountRequest(stub, "/connector/event", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ type: "status", status: "error", message: failure.error || "TikTok connector gagal dihubungi." })
          });
          return json({ error: failure.error || "TikTok connector gagal dihubungi." }, connected.status);
        }
        return json({ status: "connecting" }, 202);
      }
      if (request.method === "DELETE") {
        const authorization = await accountRequest(stub, "/account/tiktok", {
          method: "DELETE",
          headers: { authorization: "Bearer " + bearer(request) }
        });
        if (!authorization.ok) return new Response(authorization.body, authorization);
        await callTikTokConnector(env, "/accounts/" + accountId + "/disconnect");
        return json({ status: "disconnected" });
      }
    }

    // Admin approval and blocking are protected by a Cloudflare Worker secret.
    if (url.pathname === "/api/admin/accounts" && request.method === "GET") {
      if (!(await adminAuthorized(request, env))) return json({ error: "Akses admin ditolak atau ADMIN_API_KEY belum dikonfigurasi." }, 403);
      const index = await adminIndexStub(env).fetch("https://index.internal/index/list");
      const ids = (await index.json().catch(() => ({}))).accountIds || [];
      const accounts = [];
      for (const accountId of ids) {
        const response = await accountRequest(accountStub(env, accountId), "/admin/snapshot");
        if (response.ok) accounts.push(await response.json());
      }
      return json({ accounts });
    }

    const adminActionMatch = /^\/api\/admin\/accounts\/([0-9a-f-]{36})\/(approve|block)$/i.exec(url.pathname);
    if (adminActionMatch && request.method === "POST") {
      if (!(await adminAuthorized(request, env))) return json({ error: "Akses admin ditolak atau ADMIN_API_KEY belum dikonfigurasi." }, 403);
      const [, accountId, action] = adminActionMatch;
      if (!validId(accountId)) return json({ error: "accountId tidak valid." }, 400);
      const response = await accountRequest(accountStub(env, accountId), "/admin/set-status", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: action === "approve" ? "approved" : "blocked" })
      });
      if (response.ok && action === "block") {
        await callTikTokConnector(env, "/accounts/" + accountId + "/disconnect");
      }
      return new Response(response.body, response);
    }

    // One WebSocket room per installation/account; account tokens are checked in the DO.
    const socketMatch = /^\/ws\/([0-9a-f-]{36})$/i.exec(url.pathname);
    if (socketMatch && request.headers.get("Upgrade")?.toLowerCase() === "websocket" && validId(socketMatch[1])) {
      return accountStub(env, socketMatch[1]).fetch(request);
    }

    // Create a new public overlay URL only for an approved device.
    if (url.pathname === "/api/accounts" && request.method === "POST") {
      const body = await request.json().catch(() => null);
      const accountId = String(body?.accountId || "");
      if (!validId(accountId)) return json({ error: "accountId harus UUID." }, 400);
      const deviceToken = bearer(request);
      if (!deviceToken) return json({ error: "Device token wajib ada." }, 401);

      const stub = accountStub(env, accountId);
      const statusResponse = await accountRequest(stub, "/account/status", {
        headers: { authorization: "Bearer " + deviceToken }
      });
      if (!statusResponse.ok) return new Response(statusResponse.body, statusResponse);
      const account = await statusResponse.json();
      if (account.status !== "approved") return json({ error: "Overlay hanya tersedia setelah persetujuan admin." }, 403);

      const token = randomToken();
      const initialized = await accountRequest(stub, "/init", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          accountId,
          tokenHash: await hash(token),
          deviceTokenHash: await hash(deviceToken)
        })
      });
      if (initialized.status === 409) return json({ error: "Overlay ID sudah terikat ke perangkat lain." }, 409);
      if (!initialized.ok) return json({ error: "Gagal membuat overlay account." }, 502);
      return json({ accountId, token, url: url.origin + "/o/" + accountId });
    }

    const eventMatch = /^\/api\/overlay\/([0-9a-f-]{36})\/event$/i.exec(url.pathname);
    if (eventMatch && request.method === "POST") {
      if (!validId(eventMatch[1])) return json({ error: "Overlay id tidak valid." }, 400);
      const response = await accountStub(env, eventMatch[1]).fetch(request);
      return new Response(response.body, response);
    }

    const currentMatch = /^\/api\/overlay\/([0-9a-f-]{36})\/current$/i.exec(url.pathname);
    if (currentMatch && request.method === "GET") {
      if (!validId(currentMatch[1])) return json({ error: "Overlay id tidak valid." }, 400);
      const response = await accountStub(env, currentMatch[1]).fetch(request);
      return new Response(response.body, response);
    }

    const pageMatch = /^\/o\/([0-9a-f-]{36})$/i.exec(url.pathname);
    if (pageMatch && request.method === "GET" && validId(pageMatch[1])) {
      return new Response(overlayPage(pageMatch[1]), {
        headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }
      });
    }

    return json({ error: "Not found." }, 404);
  }
};

export class OverlayRoom {
  constructor(state, env) {
    this.state = state;
    this.env = env;
  }

  async verifyDevice(request) {
    const token = bearer(request);
    const expected = await this.state.storage.get("deviceTokenHash");
    if (!expected || !token || !equalConstantTime(await hash(token), expected)) {
      return { ok: false, response: json({ error: "Device session tidak valid." }, 401) };
    }
    const status = await this.state.storage.get("accountStatus") || "pending";
    if (status === "blocked") return { ok: false, response: json({ error: "Pelanggan diblokir." }, 403) };
    return { ok: true, status };
  }

  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === "/index/add" && request.method === "POST") {
      const body = await request.json().catch(() => null);
      if (!validId(body?.accountId)) return json({ error: "accountId tidak valid." }, 400);
      const ids = await this.state.storage.get("accountIds") || [];
      if (!ids.includes(body.accountId)) {
        ids.push(body.accountId);
        await this.state.storage.put("accountIds", ids);
      }
      return json({ status: "indexed" });
    }

    if (url.pathname === "/index/list" && request.method === "GET") {
      return json({ accountIds: await this.state.storage.get("accountIds") || [] });
    }

    if (url.pathname === "/account/register" && request.method === "POST") {
      const body = await request.json().catch(() => null);
      if (!body?.accountId || !body?.deviceTokenHash) return json({ error: "Invalid registration." }, 400);
      const existing = await this.state.storage.get("deviceTokenHash");
      if (!existing) {
        if (!body.createIfMissing) return json({ error: "Device token wajib untuk akun yang sudah terdaftar." }, 401);
        await this.state.storage.put("accountId", body.accountId);
        await this.state.storage.put("deviceTokenHash", body.deviceTokenHash);
        await this.state.storage.put("accountStatus", "pending");
        await this.state.storage.put("createdAt", new Date().toISOString());
        await this.state.storage.put("updatedAt", new Date().toISOString());
        await this.state.storage.put("tiktokUsername", "");
        await this.state.storage.put("tiktokStatus", "disconnected");
        await this.state.storage.put("tiktokActive", false);
        await this.state.storage.put("tiktokViewerCount", 0);
        await this.state.storage.put("tiktokLatestActivity", "");
      } else if (!equalConstantTime(existing, body.deviceTokenHash)) {
        return json({ error: "Device token tidak valid untuk akun ini." }, 401);
      }
      return json({
        status: await this.state.storage.get("accountStatus") || "pending"
      });
    }

    if (url.pathname === "/account/status" && request.method === "GET") {
      const auth = await this.verifyDevice(request);
      if (!auth.ok) return auth.response;
      const accountId = await this.state.storage.get("accountId");
      if (!accountId) return json({ error: "Pelanggan tidak ditemukan." }, 404);
      return json({
        accountId,
        status: auth.status,
        tiktokUsername: await this.state.storage.get("tiktokUsername") || "",
        createdAt: await this.state.storage.get("createdAt") || "",
        updatedAt: await this.state.storage.get("updatedAt") || "",
        tiktokConnected: (await this.state.storage.get("tiktokStatus")) === "connected",
        tiktokViewerCount: await this.state.storage.get("tiktokViewerCount") || 0,
        tiktokLatestActivity: await this.state.storage.get("tiktokLatestActivity") || ""
      });
    }

    if (url.pathname === "/admin/snapshot" && request.method === "GET") {
      const accountId = await this.state.storage.get("accountId");
      if (!accountId) return json({ error: "Pelanggan tidak ditemukan." }, 404);
      return json({
        accountId,
        status: await this.state.storage.get("accountStatus") || "pending",
        tiktokUsername: await this.state.storage.get("tiktokUsername") || "",
        createdAt: await this.state.storage.get("createdAt") || "",
        updatedAt: await this.state.storage.get("updatedAt") || "",
        tiktokConnected: (await this.state.storage.get("tiktokStatus")) === "connected",
        tiktokViewerCount: await this.state.storage.get("tiktokViewerCount") || 0,
        tiktokLatestActivity: await this.state.storage.get("tiktokLatestActivity") || ""
      });
    }

    if (url.pathname === "/admin/set-status" && request.method === "POST") {
      const body = await request.json().catch(() => null);
      if (!["approved", "blocked"].includes(body?.status)) return json({ error: "Status tidak valid." }, 400);
      if (!(await this.state.storage.get("accountId"))) return json({ error: "Pelanggan tidak ditemukan." }, 404);
      await this.state.storage.put("accountStatus", body.status);
      await this.state.storage.put("updatedAt", new Date().toISOString());
      if (body.status === "blocked") {
        await this.state.storage.put("tiktokActive", false);
        await this.state.storage.put("tiktokStatus", "disconnected");
        this.broadcast({ type: "status", status: "disconnected" });
        for (const ws of this.state.getWebSockets()) {
          try { ws.close(4003, "Blocked by admin"); } catch {}
        }
      }
      return json({ status: body.status });
    }

    if (url.pathname === "/account/tiktok" && request.method === "POST") {
      const auth = await this.verifyDevice(request);
      if (!auth.ok) return auth.response;
      if (auth.status !== "approved") return json({ error: "Menunggu persetujuan admin.", status: "pending" }, 403);
      const body = await request.json().catch(() => null);
      const username = String(body?.username || "").trim().replace(/^@/, "");
      if (!/^[A-Za-z0-9._]{2,24}$/.test(username)) return json({ error: "Username TikTok tidak valid." }, 400);
      await this.state.storage.put("tiktokUsername", username);
      await this.state.storage.put("tiktokActive", true);
      await this.state.storage.put("tiktokStatus", "connecting");
      await this.state.storage.put("updatedAt", new Date().toISOString());
      this.broadcast({ type: "status", status: "connecting" });
      return json({ status: "connecting", accountId: await this.state.storage.get("accountId"), username });
    }

    if (url.pathname === "/account/tiktok" && request.method === "DELETE") {
      const auth = await this.verifyDevice(request);
      if (!auth.ok) return auth.response;
      await this.state.storage.put("tiktokActive", false);
      await this.state.storage.put("tiktokStatus", "disconnected");
      await this.state.storage.put("tiktokViewerCount", 0);
      await this.state.storage.put("updatedAt", new Date().toISOString());
      this.broadcast({ type: "status", status: "disconnected" });
      return json({ status: "disconnected" });
    }

    if (url.pathname === "/connector/session" && request.method === "GET") {
      const status = await this.state.storage.get("accountStatus") || "pending";
      const username = await this.state.storage.get("tiktokUsername") || "";
      const savedActive = await this.state.storage.get("tiktokActive");
      const previousSessionActive = savedActive === undefined &&
        ["connecting", "connected", "error"].includes(await this.state.storage.get("tiktokStatus"));
      return json({
        accountId: await this.state.storage.get("accountId"),
        username,
        active: status === "approved" && username.length > 0 &&
          (savedActive === true || previousSessionActive)
      });
    }

    if (url.pathname === "/connector/event" && request.method === "POST") {
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== "object") return json({ error: "Invalid connector event." }, 400);
      const accountStatus = await this.state.storage.get("accountStatus") || "pending";
      if (accountStatus === "blocked") return json({ error: "Account blocked." }, 403);

      if (body.type === "status") {
        const status = String(body.status || "");
        if (!["connecting", "connected", "disconnected", "error"].includes(status)) {
          return json({ error: "Invalid TikTok status." }, 400);
        }
        await this.state.storage.put("tiktokStatus", status);
        if (body.message) await this.state.storage.put("tiktokLatestActivity", String(body.message).slice(0, 300));
        await this.state.storage.put("updatedAt", new Date().toISOString());
        this.broadcast({
          type: "status",
          status,
          ...(body.message ? { message: String(body.message).slice(0, 300) } : {})
        });
        return json({ status: "accepted" });
      }

      if (body.type === "viewers") {
        const viewerCount = Math.max(0, Math.min(10000000, Number(body.viewerCount) || 0));
        await this.state.storage.put("tiktokViewerCount", viewerCount);
        this.broadcast({ type: "viewers", viewerCount });
        return json({ status: "accepted" });
      }

      if (body.type === "activity") {
        const message = String(body.message || "").slice(0, 300);
        await this.state.storage.put("tiktokLatestActivity", message);
        this.broadcast({ type: "activity", message });
        return json({ status: "accepted" });
      }

      if (body.type === "gift") {
        const gift = {
          type: "gift",
          giftId: String(body.giftId || "").slice(0, 80),
          giftName: String(body.giftName || "").slice(0, 120),
          amount: Math.max(1, Math.min(100000, Number(body.amount) || 1)),
          senderName: String(body.senderName || "").slice(0, 120),
          senderUsername: String(body.senderUsername || "").slice(0, 80)
        };
        this.broadcast(gift);
        return json({ status: "accepted" });
      }
      return json({ error: "Unknown connector event." }, 400);
    }

    const socketMatch = /^\/ws\/([0-9a-f-]{36})$/i.exec(url.pathname);
    if (socketMatch && request.headers.get("Upgrade")?.toLowerCase() === "websocket" && validId(socketMatch[1])) {
      const token = url.searchParams.get("token") || "";
      const expected = await this.state.storage.get("deviceTokenHash");
      const status = await this.state.storage.get("accountStatus") || "pending";
      if (!expected || !token || !equalConstantTime(await hash(token), expected) || status !== "approved") {
        return json({ error: status === "blocked" ? "Pelanggan diblokir." : "Device session tidak valid atau belum disetujui." }, 403);
      }
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.state.acceptWebSocket(server);
      server.send(JSON.stringify({
        type: "status",
        status: await this.state.storage.get("tiktokStatus") || "disconnected"
      }));
      return new Response(null, { status: 101, webSocket: client });
    }

    if (url.pathname === "/init" && request.method === "POST") {
      const body = await request.json().catch(() => null);
      if (!body?.tokenHash || !body?.accountId) return json({ error: "Invalid init payload." }, 400);
      const currentDeviceHash = await this.state.storage.get("deviceTokenHash");
      if (!currentDeviceHash || !equalConstantTime(currentDeviceHash, body.deviceTokenHash || "")) {
        return json({ error: "Device token tidak cocok dengan akun." }, 409);
      }
      await this.state.storage.put("accountId", body.accountId);
      await this.state.storage.put("tokenHash", body.tokenHash);
      return json({ status: "initialized" });
    }

    if ((url.pathname === "/event" || /^\/api\/overlay\/[0-9a-f-]{36}\/event$/i.test(url.pathname)) && request.method === "POST") {
      const expected = await this.state.storage.get("tokenHash");
      const writeToken = bearer(request);
      if (!expected || !writeToken || !equalConstantTime(await hash(writeToken), expected)) {
        return json({ error: "Overlay write token tidak valid." }, 403);
      }
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== "object") return json({ error: "Payload event tidak valid." }, 400);
      const icon = String(body.iconDataUrl || "");
      if (icon && (!icon.startsWith("data:image/webp;base64,") || icon.length > 100000)) {
        return json({ error: "Gift icon harus WebP dan maksimal 100 KB encoded." }, 413);
      }
      const eventData = {
        giftId: String(body.giftId || "").slice(0, 80),
        giftName: String(body.giftName || "").slice(0, 120),
        giftAmount: Math.max(1, Math.min(100000, Number(body.giftAmount) || 1)),
        senderName: String(body.senderName || "").slice(0, 120),
        senderUsername: String(body.senderUsername || "").slice(0, 80),
        iconDataUrl: icon,
        customText: String(body.customText || "").slice(0, 160),
        animation: String(body.animation || "Glow + Rotate + Pulse").slice(0, 40),
        durationMs: Math.max(1000, Math.min(30000, Number(body.durationMs) || 4500))
      };
      const updatedAt = Date.now();
      await this.state.storage.put("currentEvent", {
        event: eventData,
        updatedAt,
        expiresAt: updatedAt + eventData.durationMs
      });
      return json({ status: "published", updatedAt });
    }

    if ((url.pathname === "/current" || /^\/api\/overlay\/[0-9a-f-]{36}\/current$/i.test(url.pathname)) && request.method === "GET") {
      const current = await this.state.storage.get("currentEvent");
      if (!current || current.expiresAt <= Date.now()) return json({ event: null, updatedAt: 0 });
      return json({ event: current.event, updatedAt: current.updatedAt });
    }

    return json({ error: "Not found." }, 404);
  }

  broadcast(payload) {
    const encoded = JSON.stringify(payload);
    for (const ws of this.state.getWebSockets()) {
      try { ws.send(encoded); } catch {}
    }
  }

  webSocketMessage(_ws, _message) {}

  webSocketClose(_ws, _code, _reason, _wasClean) {}
}

function overlayPage(accountId) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Vxelz Plugin Gift Overlay</title>
<style>
*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;background:transparent;font-family:Arial,Helvetica,sans-serif}
#stage{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none}
#card{display:flex;flex-direction:column;align-items:center;gap:7px;min-width:160px;padding:10px 16px;border-radius:18px;color:#fff;text-align:center;background:rgba(15,18,30,.68);opacity:0;transform:translateY(10px) scale(.94);transition:opacity .18s ease,transform .18s ease}
#card.visible{opacity:1;transform:translateY(0) scale(1)}
#giftIcon{width:104px;height:104px;object-fit:contain;filter:drop-shadow(0 0 12px rgba(145,110,255,.85))}
#custom{font-size:19px;font-weight:700;text-shadow:0 2px 4px #000}
#details{font-size:15px;text-shadow:0 2px 4px #000}
@keyframes glow{0%,100%{filter:drop-shadow(0 0 4px #a88cff)}50%{filter:drop-shadow(0 0 22px #c5a5ff)}}
@keyframes rotate{to{transform:rotate(360deg)}}
@keyframes pulse{0%,100%{scale:1}50%{scale:1.13}}
</style>
</head>
<body>
<div id="stage"><div id="card"><img id="giftIcon" alt=""><div id="custom"></div><div id="details"></div></div></div>
<script>
const accountId = "${accountId}";
const card = document.getElementById("card");
const icon = document.getElementById("giftIcon");
const custom = document.getElementById("custom");
const details = document.getElementById("details");
let lastUpdate = 0;
let hideTimer = null;

function render(event, updatedAt) {
  if (!event || updatedAt === lastUpdate) return;
  lastUpdate = updatedAt;
  if (hideTimer) clearTimeout(hideTimer);
  if (event.iconDataUrl) {
    icon.src = event.iconDataUrl;
    icon.style.display = "block";
  } else {
    icon.removeAttribute("src");
    icon.style.display = "none";
  }
  custom.textContent = event.customText || "";
  const count = "x" + String(event.giftAmount || 1);
  const sender = event.senderName || event.senderUsername || "";
  details.textContent = count + (sender ? " · " + sender : "");
  const selected = String(event.animation || "").toLowerCase();
  const animations = [];
  if (selected.includes("glow")) animations.push("glow 1.5s ease-in-out infinite");
  if (selected.includes("rotate")) animations.push("rotate 4s linear infinite");
  if (selected.includes("pulse")) animations.push("pulse 1.1s ease-in-out infinite");
  icon.style.animation = animations.join(", ");
  card.classList.add("visible");
  hideTimer = setTimeout(() => card.classList.remove("visible"), Math.max(1000, Number(event.durationMs) || 4500));
}

async function poll() {
  try {
    const response = await fetch(location.origin + "/api/overlay/" + accountId + "/current", { cache: "no-store" });
    if (!response.ok) throw new Error("Overlay response " + response.status);
    const data = await response.json();
    if (data.event) render(data.event, data.updatedAt);
  } catch (_) {}
}
setInterval(poll, 450);
poll();
</script>
</body>
</html>`;
}
