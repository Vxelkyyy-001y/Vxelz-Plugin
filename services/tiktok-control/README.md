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
