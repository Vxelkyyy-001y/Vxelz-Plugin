import express from "express";
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";
import { TikTokLiveConnection } from "tiktok-live-connector";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA_FILE = process.env.VXELZ_DATA_FILE || path.resolve(HERE, "../data/accounts.json");
const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || "0.0.0.0";
const ADMIN_API_KEY = process.env.ADMIN_API_KEY || "";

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
    tiktokConnected: liveConnections.has(accountId)
  };
}

export function normalizeGiftEvent(data = {}) {
  const gift = data.gift || data.extendedGiftInfo || {};
  const user = data.user || {};
  const info = gift.info || {};
  const giftId = gift.id ?? gift.giftId ?? data.giftId ?? data.gift_id ?? info.id ?? "";
  const giftName = gift.name ?? gift.giftName ?? data.giftName ?? data.gift_name ?? info.name ?? "";
  const amount = Number(data.repeatCount ?? data.repeat_count ?? data.amount ?? data.giftAmount ?? 1);
  const diamondCount = Number(gift.diamondCount ?? gift.diamond_count ?? data.diamondCount ?? info.diamondCount ?? 0);

  return {
    type: "gift",
    giftId: String(giftId),
    giftName: String(giftName),
    amount: Number.isFinite(amount) && amount > 0 ? Math.floor(amount) : 1,
    diamondCount: Number.isFinite(diamondCount) && diamondCount >= 0 ? diamondCount : 0,
    senderUsername: String(user.displayId ?? user.uniqueId ?? user.unique_id ?? data.uniqueId ?? ""),
    senderName: String(user.nickname ?? user.nickName ?? data.nickname ?? "")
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
  saveQueue = saveQueue.then(async () => {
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

async function stopTikTokSession(accountId) {
  const session = liveConnections.get(accountId);
  if (session) {
    liveConnections.delete(accountId);
    try {
      if (typeof session.connection.disconnect === "function") await session.connection.disconnect();
      else if (typeof session.connection.stop === "function") await session.connection.stop();
    } catch {
      // Disconnect is best-effort; status is still cleared locally.
    }
  }
  broadcast(accountId, { type: "status", status: "disconnected" });
}

async function startTikTokSession(accountId, username) {
  await stopTikTokSession(accountId);
  const connection = new TikTokLiveConnection(username);
  const session = { connection, username };
  liveConnections.set(accountId, session);

  connection.on("connected", state => {
    broadcast(accountId, { type: "status", status: "connected", roomId: String(state?.roomId || "") });
  });
  connection.on("disconnected", () => {
    liveConnections.delete(accountId);
    broadcast(accountId, { type: "status", status: "disconnected" });
  });
  connection.on("error", error => {
    broadcast(accountId, { type: "status", status: "error", message: String(error?.message || error) });
  });
  connection.on("gift", data => {
    const normalized = normalizeGiftEvent(data);
    if (normalized.giftId || normalized.giftName) broadcast(accountId, normalized);
  });

  try {
    const state = await connection.connect();
    const account = store.accounts[accountId];
    if (account) {
      account.tiktokUsername = username;
      account.updatedAt = new Date().toISOString();
      await persistStore();
    }
    broadcast(accountId, { type: "status", status: "connected", roomId: String(state?.roomId || "") });
    return { status: "connected" };
  } catch (error) {
    liveConnections.delete(accountId);
    broadcast(accountId, { type: "status", status: "error", message: String(error?.message || error) });
    throw error;
  }
}

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "128kb" }));

app.get("/health", (_req, res) => res.json({
  service: "vxelz-plugin-tiktok-control",
  status: "ok",
  connectedAccounts: liveConnections.size
}));

app.post("/api/accounts/session", async (req, res) => {
  const accountId = String(req.body?.accountId || "");
  const suppliedToken = String(req.body?.deviceToken || "");
  if (!isAccountId(accountId)) return res.status(400).json({ error: "accountId harus UUID." });

  let account = store.accounts[accountId];
  let deviceToken = suppliedToken;
  if (!account) {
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
  await stopTikTokSession(req.params.accountId);
  const socket = accountSockets.get(req.params.accountId);
  if (socket?.readyState === WebSocket.OPEN) socket.close(4003, "Blocked by admin");
  res.json({ account: publicAccount(req.params.accountId, account) });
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
      status: liveConnections.has(accountId) ? "connected" : "disconnected"
    }));
    ws.on("close", () => {
      if (accountSockets.get(accountId) === ws) accountSockets.delete(accountId);
    });
  });
});

await loadStore();
server.listen(PORT, HOST, () => {
  console.log(`Vxelz TikTok control listening on ${HOST}:${PORT}`);
});

async function shutdown() {
  for (const accountId of [...liveConnections.keys()]) await stopTikTokSession(accountId);
  for (const socket of accountSockets.values()) socket.close(1001, "Server stopping");
  server.close(() => process.exit(0));
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
