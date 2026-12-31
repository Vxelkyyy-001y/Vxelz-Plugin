# Vxelz Plugin

Repository GitHub **Private** berisi tepat dua aplikasi:

1. **Vxelz Plugin** — aplikasi Android pelanggan untuk preset, Gift Icon, koneksi TikTok, WebSocket Minecraft, status koneksi, Auto Connect, dan URL Public Overlay.
2. **VoxelLive Key** — aplikasi Android admin untuk menyetujui permintaan Vxelz Plugin dan memblokir pelanggan.

Tidak ada Factory App. Jangan menambahkan fitur di luar `SPECIFICATION.md` tanpa persetujuan eksplisit.

## Struktur utama

- `apps/vxelz-plugin/` — Android app Vxelz Plugin.
- `apps/voxellive-key/` — Android app VoxelLive Key.
- `services/tiktok-control/` — TikTok LIVE connector, per-account monitor, session API, approval/block API, dan per-account app WebSocket relay.
- `services/public-overlay/` — Cloudflare Worker baru dan Durable Object untuk Public Gift Icon Overlay. Tidak memakai Worker/URL bekas VoxelLive.
- `docs/DEPLOYMENT.md` — urutan deploy layanan dan secret yang diperlukan.
- `SPECIFICATION.md` — spesifikasi yang telah disetujui.

## Build Android

GitHub Actions workflow: **Build Vxelz Plugin and VoxelLive Key**.

Hasil build tersedia sebagai dua artifact:
- `Vxelz-Plugin-APK`
- `VoxelLive-Key-APK`

Untuk build dengan koneksi layanan yang benar, konfigurasi repository secrets sesuai `docs/DEPLOYMENT.md` sebelum menjalankan ulang workflow.

## Verifikasi dan batas status

Build APK yang hijau hanya membuktikan source Android berhasil dikompilasi dan artifact berhasil diunggah. Itu tidak membuktikan TikTok LIVE nyata, koneksi Minecraft Bedrock, deployment Cloudflare, atau OBS telah diuji di perangkat. Status verifikasi terbaru ada di `docs/IMPLEMENTATION_STATUS.md`.

TikTok connector yang digunakan bersifat tidak resmi dan bergantung pada protokol LIVE internal TikTok; kompatibilitas perlu diuji ulang saat TikTok melakukan perubahan.

## Aturan proyek

- Repository harus tetap **Private**.
- Hanya dua aplikasi yang tercantum di atas.
- Hanya implementasikan fitur yang tercantum di `SPECIFICATION.md`.
- Jangan menambah fitur tanpa persetujuan eksplisit.
- Setiap akun harus mempunyai WebSocket dan monitoring TikTok sendiri.
- Public Overlay memakai Worker dan URL baru khusus Vxelz Plugin.
