const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };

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

async function roomStub(env, id) {
  const objectId = env.OVERLAY_ROOMS.idFromName(id);
  return env.OVERLAY_ROOMS.get(objectId);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "GET,POST,OPTIONS",
          "access-control-allow-headers": "authorization,content-type"
        }
      });
    }

    if (url.pathname === "/health" && request.method === "GET") {
      return json({ service: "vxelz-plugin-public-overlay", status: "ok" });
    }

    if (url.pathname === "/api/accounts" && request.method === "POST") {
      const body = await request.json().catch(() => null);
      const accountId = String(body?.accountId || "");
      if (!validId(accountId)) return json({ error: "accountId harus UUID." }, 400);

      const deviceToken = (request.headers.get("authorization") || "").replace(/^Bearer\\s+/i, "");
      if (!deviceToken || !env.PLUGIN_API_BASE_URL) {
        return json({ error: "Autentikasi perangkat atau API origin belum dikonfigurasi." }, 401);
      }
      const accountResponse = await fetch(
        new URL("/api/accounts/" + accountId + "/status", env.PLUGIN_API_BASE_URL),
        { headers: { authorization: "Bearer " + deviceToken, accept: "application/json" } }
      ).catch(() => null);
      if (!accountResponse?.ok) return json({ error: "Perangkat tidak terdaftar pada Vxelz Plugin API." }, 403);
      const account = await accountResponse.json().catch(() => null);
      if (account?.status !== "approved") return json({ error: "Overlay hanya tersedia setelah persetujuan admin." }, 403);

      const token = randomToken();
      const stub = await roomStub(env, accountId);
      const initialized = await stub.fetch("https://overlay-room/init", {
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
      return json({
        accountId,
        token,
        url: url.origin + "/o/" + accountId
      });
    }

    const eventMatch = /^\/api\/overlay\/([0-9a-f-]{36})\/event$/i.exec(url.pathname);
    if (eventMatch && request.method === "POST") {
      if (!validId(eventMatch[1])) return json({ error: "Overlay id tidak valid." }, 400);
      const stub = await roomStub(env, eventMatch[1]);
      const response = await stub.fetch("https://overlay-room/event", request);
      return new Response(response.body, response);
    }

    const currentMatch = /^\/api\/overlay\/([0-9a-f-]{36})\/current$/i.exec(url.pathname);
    if (currentMatch && request.method === "GET") {
      if (!validId(currentMatch[1])) return json({ error: "Overlay id tidak valid." }, 400);
      const stub = await roomStub(env, currentMatch[1]);
      const response = await stub.fetch("https://overlay-room/current");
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

  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === "/init" && request.method === "POST") {
      const body = await request.json().catch(() => null);
      if (!body?.tokenHash || !body?.accountId) return json({ error: "Invalid init payload." }, 400);
      const currentDeviceHash = await this.state.storage.get("deviceTokenHash");
      if (currentDeviceHash && !equalConstantTime(currentDeviceHash, body.deviceTokenHash || "")) {
        return json({ error: "Overlay ID sudah terikat ke perangkat lain." }, 409);
      }
      await this.state.storage.put("accountId", body.accountId);
      await this.state.storage.put("deviceTokenHash", body.deviceTokenHash);
      await this.state.storage.put("tokenHash", body.tokenHash);
      return json({ status: "initialized" });
    }

    if (url.pathname === "/event" && request.method === "POST") {
      const expected = await this.state.storage.get("tokenHash");
      const bearer = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      if (!expected || !bearer || !equalConstantTime(await hash(bearer), expected)) {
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
      await this.state.storage.put("currentEvent", { event: eventData, updatedAt, expiresAt: updatedAt + eventData.durationMs });
      return json({ status: "published", updatedAt });
    }

    if (url.pathname === "/current" && request.method === "GET") {
      const current = await this.state.storage.get("currentEvent");
      if (!current || current.expiresAt <= Date.now()) return json({ event: null, updatedAt: 0 });
      return json({ event: current.event, updatedAt: current.updatedAt });
    }

    return json({ error: "Not found." }, 404);
  }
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
    else if (hideTimer && Date.now() - lastUpdate > 30000) card.classList.remove("visible");
  } catch (_) {}
}
setInterval(poll, 450);
poll();
</script>
</body>
</html>`;
}
