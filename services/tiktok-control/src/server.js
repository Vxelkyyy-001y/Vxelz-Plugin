import express from "express";
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";
import { normalizeGiftEvent } from "./gifts.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA_FILE = process.env.VXELZ_DATA_FILE || path.resolve(HERE, "../data/accounts.json");
const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || "0.0.0.0";
const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL || "https://vxelz-plugin-api.kiospanel.my.id").replace(/\/+$/, "");
const ADMIN_API_KEY = process.env.ADMIN_API_KEY || "";
const CONNECTOR_SECRET = process.env.CONNECTOR_SECRET || "";
const CONNECTOR_PORT = Number(process.env.CONNECTOR_PORT || 10000);
const POLL_MS = Number(process.env.CONNECTOR_POLL_MS || 1000);
if (CONNECTOR_SECRET.length < 24) throw new Error("CONNECTOR_SECRET must contain at least 24 characters");
if (!Number.isInteger(CONNECTOR_PORT) || CONNECTOR_PORT < 1 || CONNECTOR_PORT > 65535) throw new Error("Invalid CONNECTOR_PORT");
let stopping = false;
let pollTimer;


let store = { accounts: {} };
let saveQueue = Promise.resolve();
const liveConnections = new Map();
const accountSockets = new Map();

const sha256 = value => createHash("sha256").update(String(value)).digest("hex");

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ""));
  const b = Buffer.from(String(right || ""));
  return a.length === b.length && timingSafeEqual(a, b);
}

function isAccountId(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ""));
}

function publicAccount(accountId, account) {
  return {
    accountId,
    status: account.status,
    tiktokUsername: account.tiktokUsername || "",
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
    tiktokConnected: liveConnections.get(accountId) === "connected"
  };
}

async function loadStore() {
  try {
    const raw = await fs.readFile(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw);
    store = parsed && parsed.accounts && typeof parsed.accounts === "object" ? parsed : { accounts: {} };
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
    await persistStore();
  }
}

function persistStore() {
  const snapshot = JSON.stringify(store, null, 2);
  saveQueue = saveQueue.catch(() => {}).then(async () => {
    await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
    const temporary = DATA_FILE + ".tmp";
    await fs.writeFile(temporary, snapshot, { mode: 0o600 });
    await fs.rename(temporary, DATA_FILE);
  });
  return saveQueue;
}

function broadcast(accountId, payload) {
  const socket = accountSockets.get(accountId);
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(payload));
}

function authenticateDevice(req, res, next) {
  const accountId = req.params.accountId;
  const account = store.accounts[accountId];
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!account || !token || !safeEqual(sha256(token), account.deviceTokenHash)) {
    return res.status(401).json({ error: "Device session tidak valid." });
  }
  if (account.status === "blocked") return res.status(403).json({ error: "Pelanggan diblokir." });
  req.account = account;
  req.accountId = accountId;
  next();
}

function authenticateAdmin(req, res, next) {
  if (!ADMIN_API_KEY) return res.status(503).json({ error: "ADMIN_API_KEY belum dikonfigurasi pada server." });
  const candidate = req.headers["x-admin-key"] || "";
  if (!safeEqual(candidate, ADMIN_API_KEY)) return res.status(403).json({ error: "Akses admin ditolak." });
  next();
}

async function connectorRequest(method, route, body) {
  const response = await fetch(`http://127.0.0.1:${CONNECTOR_PORT}${route}`, {
    method, headers: { "x-connector-secret": CONNECTOR_SECRET, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(5000)
  });
  if (!response.ok) throw new Error(`Connector HTTP ${response.status}`);
  return response.json();
}

async function stopTikTokSession(accountId) {
  await connectorRequest("POST", `/accounts/${accountId}/disconnect`);
  liveConnections.delete(accountId);
  broadcast(accountId, { type: "status", status: "disconnected" });
}

async function startTikTokSession(accountId, username) {
  const result = await connectorRequest("POST", `/accounts/${accountId}/connect`, { username });
  const account = store.accounts[accountId];
  if (account) {
    account.tiktokUsername = username;
    account.updatedAt = new Date().toISOString();
    await persistStore();
  }
  liveConnections.set(accountId, "connecting");
  return result;
}

async function pollEvents() {
  try {
    const cursor = store.connectorCursor || 0;
    const result = await connectorRequest("GET", `/events?after=${cursor}`);
    if (!Number.isSafeInteger(result.latestId) || result.latestId < cursor ||
        !Number.isSafeInteger(result.oldestId) || result.oldestId < 0 ||
        !Array.isArray(result.events)) throw new Error("Invalid connector event contract or cursor reset");
    if (result.oldestId > cursor + 1 && result.latestId > cursor) throw new Error("Connector event retention gap");
    let previous = cursor;
    for (const event of result.events) {
      if (!Number.isSafeInteger(event.id) || event.id <= previous || event.id > result.latestId) throw new Error("Invalid connector event ordering");
      previous = event.id;
    }
    if (result.latestId > cursor && (!result.events.length || previous !== result.latestId)) throw new Error("Incomplete connector event batch");
    for (const event of result.events) {
      const account = store.accounts[event.accountId];
      if (account?.status === "approved") {
        const { id, accountId, ...payload } = event;
        if (payload.type === "status") {
          if (payload.status === "disconnected" || payload.status === "error") liveConnections.delete(accountId);
          else liveConnections.set(accountId, payload.status);
        }
        if (payload.type === "gift") broadcast(accountId, normalizeGiftEvent(payload));
        else broadcast(accountId, payload);
      }
      store.connectorCursor = event.id;
      await persistStore();
    }
  } catch (error) {
    console.error("Connector polling failed:", error.message);
  } finally {
    if (!stopping) pollTimer = setTimeout(pollEvents, Math.max(100, POLL_MS));
  }
}

const app = express();
app.disable("x-powered-by");
app.use((req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
app.use((req, res, next) => {
  if (req.method !== "OPTIONS") return next();
  res.set({ "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS", "Access-Control-Allow-Headers": "authorization,x-admin-key,content-type" });
  res.status(204).end();
});
app.use(express.json({ limit: "128kb" }));

app.get("/health", (_req, res) => res.json({
  service: "vxelz-plugin-tiktok-control",
  status: "ok",
  connectedAccounts: [...liveConnections.values()].filter(status => status === "connected").length
}));

app.post("/api/accounts/session", async (req, res) => {
  const accountId = String(req.body?.accountId || "");
  const suppliedToken = String(req.body?.deviceToken || "");
  if (!isAccountId(accountId)) return res.status(400).json({ error: "accountId harus UUID." });

  let account = store.accounts[accountId];
  let deviceToken = suppliedToken;
  if (!account) {
    if (suppliedToken) return res.status(401).json({ error: "Device token wajib untuk akun yang sudah terdaftar." });
    deviceToken = randomBytes(32).toString("base64url");
    account = {
      status: "pending",
      deviceTokenHash: sha256(deviceToken),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      tiktokUsername: ""
    };
    store.accounts[accountId] = account;
    await persistStore();
  } else if (!deviceToken || !safeEqual(sha256(deviceToken), account.deviceTokenHash)) {
    return res.status(401).json({ error: "Device token tidak valid untuk akun ini." });
  }
  res.json({ accountId, deviceToken, status: account.status });
});

// Overlay write credentials are independent of the device token and are rotated on creation.
app.post("/api/accounts", async (req, res) => {
  const accountId = String(req.body?.accountId || "");
  if (!isAccountId(accountId)) return res.status(400).json({ error: "accountId harus UUID." });
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return res.status(401).json({ error: "Device token wajib ada." });
  const account = store.accounts[accountId];
  if (!account || !safeEqual(sha256(token), account.deviceTokenHash)) return res.status(401).json({ error: "Device session tidak valid." });
  if (account.status !== "approved") return res.status(403).json({ error: "Overlay hanya tersedia setelah persetujuan admin." });
  const writeToken = randomBytes(32).toString("base64url");
  account.overlayTokenHash = sha256(writeToken);
  await persistStore();
  res.json({ accountId, token: writeToken, url: `${PUBLIC_BASE_URL}/o/${accountId}` });
});

app.post("/api/overlay/:accountId/event", async (req, res) => {
  if (!isAccountId(req.params.accountId)) return res.status(400).json({ error: "Overlay id tidak valid." });
  const account = store.accounts[req.params.accountId];
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!account || account.status !== "approved" || !account.overlayTokenHash || !token || !safeEqual(sha256(token), account.overlayTokenHash)) {
    return res.status(403).json({ error: "Overlay write token tidak valid." });
  }
  const body = req.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) return res.status(400).json({ error: "Payload event tidak valid." });
  const icon = String(body.iconDataUrl || "");
  if (icon && (!icon.startsWith("data:image/webp;base64,") || icon.length > 100000)) {
    return res.status(413).json({ error: "Gift icon harus WebP dan maksimal 100 KB encoded." });
  }
  const event = {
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
  account.currentEvent = { event, updatedAt, expiresAt: updatedAt + event.durationMs };
  await persistStore();
  res.json({ status: "published", updatedAt });
});

app.get("/api/overlay/:accountId/current", (req, res) => {
  if (!isAccountId(req.params.accountId)) return res.status(400).json({ error: "Overlay id tidak valid." });
  const current = store.accounts[req.params.accountId]?.currentEvent;
  if (!current || current.expiresAt <= Date.now()) return res.json({ event: null, updatedAt: 0 });
  res.json({ event: current.event, updatedAt: current.updatedAt });
});

app.get("/o/:accountId", (req, res) => {
  if (!isAccountId(req.params.accountId)) return res.status(404).json({ error: "Not found." });
  res.type("html").send(overlayPage(req.params.accountId));
});

app.get("/api/accounts/:accountId/status", authenticateDevice, (req, res) => {
  res.json(publicAccount(req.accountId, req.account));
});

app.post("/api/accounts/:accountId/tiktok", authenticateDevice, async (req, res) => {
  if (req.account.status === "blocked") return res.status(403).json({ error: "Pelanggan diblokir." });
  if (req.account.status !== "approved") return res.status(403).json({ error: "Menunggu persetujuan admin.", status: "pending" });
  const username = String(req.body?.username || "").trim().replace(/^@/, "");
  if (!/^[A-Za-z0-9._]{2,24}$/.test(username)) return res.status(400).json({ error: "Username TikTok tidak valid." });
  try {
    const result = await startTikTokSession(req.accountId, username);
    res.json(result);
  } catch (error) {
    res.status(502).json({ error: String(error?.message || "TikTok connection failed.") });
  }
});

app.delete("/api/accounts/:accountId/tiktok", authenticateDevice, async (req, res) => {
  await stopTikTokSession(req.accountId);
  res.json({ status: "disconnected" });
});

app.get("/api/admin/accounts", authenticateAdmin, (_req, res) => {
  const accounts = Object.entries(store.accounts).map(([id, account]) => publicAccount(id, account));
  res.json({ accounts });
});

app.post("/api/admin/accounts/:accountId/approve", authenticateAdmin, async (req, res) => {
  const account = store.accounts[req.params.accountId];
  if (!account) return res.status(404).json({ error: "Pelanggan tidak ditemukan." });
  if (account.status === "blocked") return res.status(409).json({ error: "Pelanggan yang diblokir tidak bisa disetujui." });
  account.status = "approved";
  account.updatedAt = new Date().toISOString();
  await persistStore();
  res.json({ account: publicAccount(req.params.accountId, account) });
});

app.post("/api/admin/accounts/:accountId/block", authenticateAdmin, async (req, res) => {
  const account = store.accounts[req.params.accountId];
  if (!account) return res.status(404).json({ error: "Pelanggan tidak ditemukan." });
  account.status = "blocked";
  account.updatedAt = new Date().toISOString();
  await persistStore();
  const socket = accountSockets.get(req.params.accountId);
  if (socket?.readyState === WebSocket.OPEN) socket.close(4003, "Blocked by admin");
  try {
    await stopTikTokSession(req.params.accountId);
    res.json({ account: publicAccount(req.params.accountId, account) });
  } catch {
    liveConnections.delete(req.params.accountId);
    res.status(502).json({ error: "Akun diblokir, tetapi connector belum dapat menghentikan sesi.", account: publicAccount(req.params.accountId, account) });
  }
});

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

server.on("upgrade", (request, socket, head) => {
  let parsed;
  try {
    parsed = new URL(request.url || "/", "http://localhost");
  } catch {
    socket.destroy();
    return;
  }
  const match = /^\/ws\/([0-9a-f-]{36})$/i.exec(parsed.pathname);
  if (!match) {
    socket.destroy();
    return;
  }
  const accountId = match[1];
  const account = store.accounts[accountId];
  const token = parsed.searchParams.get("token") || "";
  if (!account || account.status !== "approved" ||
      !token || !safeEqual(sha256(token), account.deviceTokenHash)) {
    socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
    socket.destroy();
    return;
  }

  wss.handleUpgrade(request, socket, head, ws => {
    const oldSocket = accountSockets.get(accountId);
    if (oldSocket?.readyState === WebSocket.OPEN) oldSocket.close(4001, "Replaced by new device socket");
    accountSockets.set(accountId, ws);
    ws.send(JSON.stringify({
      type: "status",
      status: liveConnections.get(accountId) || "disconnected"
    }));
    ws.on("close", () => {
      if (accountSockets.get(accountId) === ws) accountSockets.delete(accountId);
    });
  });
});

await loadStore();
void pollEvents();
server.listen(PORT, HOST, () => {
  console.log(`Vxelz TikTok control listening on ${HOST}:${PORT}`);
});

async function shutdown() {
  stopping = true;
  clearTimeout(pollTimer);
  await saveQueue;
  for (const socket of accountSockets.values()) socket.close(1001, "Server stopping");
  server.close(() => process.exit(0));
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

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
