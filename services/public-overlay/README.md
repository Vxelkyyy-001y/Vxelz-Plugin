# Vxelz Plugin Cloudflare Worker

Worker baru khusus Vxelz Plugin. Worker ini menyediakan:
- Public Gift Icon Overlay.
- Pendaftaran device dan status persetujuan.
- Endpoint admin untuk approve dan block pelanggan.
- Satu Durable Object per akun untuk penyimpanan, WebSocket akun, dan sesi TikTok LIVE.

Tidak menggunakan Worker atau URL bekas VoxelLive.

## Deploy

Cloudflare Worker harus dibuat dari repository private `Vxelkyyy-001y/Vxelz-Plugin` dengan folder proyek `services/public-overlay` dan konfigurasi Wrangler `wrangler.jsonc`.

- Worker name: `vxelz-plugin`
- Branch: `main`
- Root directory: `services/public-overlay`
- Build command: kosong
- Deploy command: `npx wrangler deploy`

`package.json` memasang `tiktok-live-connector` dan Wrangler. Wrangler config mengaktifkan Node.js compatibility dan Durable Object SQLite.

## Required secret

Cloudflare Dashboard > Worker > Settings > Variables and Secrets:

- `ADMIN_API_KEY`: rahasia acak minimal 24 karakter.

Gunakan nilai yang sama sebagai GitHub Actions secret `VOXELLIVE_KEY_ADMIN_KEY` untuk membangun aplikasi admin. Jangan commit atau mengirim secret lewat chat.

## Endpoints

- `GET /health`
- `POST /api/accounts/session`
- `GET /api/accounts/:accountId/status`
- `POST /api/accounts/:accountId/tiktok`
- `DELETE /api/accounts/:accountId/tiktok`
- `GET /api/admin/accounts`
- `POST /api/admin/accounts/:accountId/approve`
- `POST /api/admin/accounts/:accountId/block`
- `POST /api/accounts` (create overlay URL for approved device)
- `POST /api/overlay/:accountId/event`
- `GET /api/overlay/:accountId/current`
- `GET /o/:accountId`
- `GET /ws/:accountId?token=...` (account's private event stream)

## Account isolation

Each account ID maps to its own Durable Object. The device token is stored as a SHA-256 hash; the overlay writer token is also stored as a hash. Public overlay routes expose only read-only gift display data.

## TikTok LIVE compatibility

The Worker starts `tiktok-live-connector` from the account Durable Object. This uses an unofficial TikTok internal protocol and must be tested with a real LIVE account. Node.js API compatibility does not guarantee every Node.js package API behaves identically in Workers. Persistent outbound WebSocket behavior and free-plan quotas also require real testing.

## Health check

Open:

`https://vxelz-plugin.zyuwafiqillah.workers.dev/health`

Expected response:

`{"service":"vxelz-plugin-public-overlay","status":"ok"}`
