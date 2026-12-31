# Vxelz Plugin TikTok Control

This service creates one TikTok LIVE monitor per Vxelz Plugin account and forwards only that account's gift events to its matching Android app WebSocket.

## Run

- Node.js 22+
- Set `ADMIN_API_KEY` to a long random value.
- Keep `VXELZ_DATA_FILE` on a persistent volume.
- Run `npm install`, `npm test`, then `npm start`.

The service is independent of the old VoxelLive infrastructure. It uses the unofficial `tiktok-live-connector` package. TikTok can change its private Webcast protocol, so real LIVE connection testing is still required.

## Android build configuration

Set the GitHub Actions secret `PLUGIN_API_BASE_URL` to this service's HTTPS origin. Set `VOXELLIVE_KEY_ADMIN_KEY` to the same value as `ADMIN_API_KEY`. VoxelLive Key has no password field; its API key is injected at build time and is not displayed in the UI. Keep the APK private.

## Node overlay migration

The control server serves `POST /api/accounts`, `POST /api/overlay/:accountId/event`, `GET /api/overlay/:accountId/current`, and `GET /o/:accountId` directly; Cloudflare Workers are not needed. Register a device with `/api/accounts/session`, approve it using the admin API, then use its device bearer token to create the overlay. Creation returns a separate write token and rotates any prior write token. Current events and token hashes share `VXELZ_DATA_FILE`; keep that file on persistent storage and run only one control-server instance against it.

The returned URL uses the incoming request protocol and Host. When a TLS reverse proxy terminates HTTPS, configure a trusted proxy specifically for the deployment or use the public HTTPS origin with the returned `/o/:accountId` path. Do not expose the connector or its secret publicly.

This does not import Cloudflare Durable Object data: existing accounts, approvals and overlay tokens there require a separate migration or device re-registration and approval. Existing live connector integration continues to use its local polling API; the former Worker internal connector callback API is not implemented by this backend. No active service is restarted by these repository changes.

## Verification

`npm test` runs the gift normalization tests and an isolated overlay integration test using a temporary data file and mock local connector. It checks device/admin/write authentication, token rotation, persistence across a test-server restart, event expiry, blocking, icon restrictions and text-only rendering. A real TikTok LIVE, production reverse proxy, and browser execution are not covered.
