import { createServer } from "node:http";
import { TikTokLiveConnection } from "tiktok-live-connector";

const PORT = Number(process.env.PORT || 10000);
const WORKER_API_URL = String(process.env.WORKER_API_URL || "https://vxelz-plugin.zyuwafiqillah.workers.dev").replace(/\/+$/, "");
const CONNECTOR_SECRET = process.env.CONNECTOR_SECRET || "";
const sessions = new Map();

function sendJson(response, status, body) {
  const raw = JSON.stringify(body);
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(raw),
    "cache-control": "no-store"
  });
  response.end(raw);
}

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 32 * 1024) throw new Error("Request body too large.");
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

async function notifyWorker(accountId, event) {
  const response = await fetch(`${WORKER_API_URL}/api/internal/connector/${accountId}/event`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-connector-secret": CONNECTOR_SECRET
    },
    body: JSON.stringify(event)
  });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`Worker callback failed (${response.status}): ${body.slice(0, 180)}`);
  }
}

async function stopSession(accountId) {
  const current = sessions.get(accountId);
  if (!current) return;
  sessions.delete(accountId);
  try {
    await current.connection.disconnect();
  } catch {}
}

async function startSession(accountId, username) {
  await stopSession(accountId);
  const connection = new TikTokLiveConnection(username, { enableExtendedGiftInfo: true });
  const session = { connection, username };
  sessions.set(accountId, session);
  const isCurrent = () => sessions.get(accountId) === session;

  connection.on("connected", state => {
    if (!isCurrent()) return;
    notifyWorker(accountId, {
      type: "status",
      status: "connected",
      roomId: String(state?.roomId || "")
    }).catch(error => console.error("Worker status callback:", error.message));
  });

  connection.on("disconnected", () => {
    if (!isCurrent()) return;
    sessions.delete(accountId);
    notifyWorker(accountId, { type: "status", status: "disconnected" })
      .catch(error => console.error("Worker status callback:", error.message));
  });

  connection.on("error", error => {
    if (!isCurrent()) return;
    notifyWorker(accountId, {
      type: "status",
      status: "error",
      message: String(error?.message || error).slice(0, 300)
    }).catch(callbackError => console.error("Worker error callback:", callbackError.message));
  });

  connection.on("gift", event => {
    if (!isCurrent()) return;
    const gift = event?.gift || event?.extendedGiftInfo || {};
    const streakable = Number(gift?.type ?? event?.giftType ?? 0) === 1;
    if (streakable && Number(event?.repeatEnd ?? 0) !== 1 && event?.repeatEnd !== true) return;
    notifyWorker(accountId, {
      type: "gift",
      giftId: String(event?.giftId ?? gift?.id ?? ""),
      giftName: String(gift?.name ?? gift?.giftName ?? event?.giftName ?? ""),
      amount: Math.max(1, Number(event?.repeatCount ?? 1) || 1),
      senderName: String(event?.user?.nickname ?? event?.user?.displayId ?? ""),
      senderUsername: String(event?.user?.uniqueId ?? event?.user?.displayId ?? "")
    }).catch(error => console.error("Worker gift callback:", error.message));
  });

  connection.connect().then(state => {
    if (!isCurrent()) return;
    notifyWorker(accountId, {
      type: "status",
      status: "connected",
      roomId: String(state?.roomId || "")
    }).catch(error => console.error("Worker status callback:", error.message));
  }).catch(error => {
    if (!isCurrent()) return;
    sessions.delete(accountId);
    notifyWorker(accountId, {
      type: "status",
      status: "error",
      message: String(error?.message || error).slice(0, 300)
    }).catch(callbackError => console.error("Worker error callback:", callbackError.message));
  });

  notifyWorker(accountId, { type: "status", status: "connecting" })
    .catch(error => console.error("Worker status callback:", error.message));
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
      const username = String(body.username || "").trim().replace(/^@/, "");
      if (!/^[A-Za-z0-9._]{2,24}$/.test(username)) {
        return sendJson(response, 400, { error: "Username TikTok tidak valid." });
      }
      await startSession(accountId, username);
      return sendJson(response, 202, { status: "connecting" });
    }

    await stopSession(accountId);
    await notifyWorker(accountId, { type: "status", status: "disconnected" });
    return sendJson(response, 200, { status: "disconnected" });
  } catch (error) {
    console.error("Connector request failed:", error);
    return sendJson(response, 502, { error: String(error?.message || error).slice(0, 300) });
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Vxelz TikTok connector listening on 0.0.0.0:${PORT}`);
});

async function shutdown() {
  for (const accountId of [...sessions.keys()]) await stopSession(accountId);
  server.close(() => process.exit(0));
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
