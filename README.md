# Vxelz Plugin

Repository GitHub **Private** berisi tepat dua aplikasi:

1. **Vxelz Plugin** — aplikasi Android pelanggan untuk preset, Gift Icon, koneksi TikTok, WebSocket Minecraft, status koneksi, Auto Connect, dan URL Public Overlay.
2. **VoxelLive Key** — aplikasi Android admin untuk menyetujui permintaan Vxelz Plugin dan memblokir pelanggan.

Tidak ada Factory App. Jangan menambahkan fitur di luar `SPECIFICATION.md` tanpa persetujuan eksplisit.

## Struktur utama

- `apps/vxelz-plugin/` — Android app Vxelz Plugin.
- `apps/voxellive-key/` — Android app VoxelLive Key.
- `services/public-overlay/` — Cloudflare Worker baru untuk account API, approval/block, per-account TikTok LIVE connector, dan Public Gift Icon Overlay.
- `docs/DEPLOYMENT.md` — konfigurasi Cloudflare secret dan build.
- `SPECIFICATION.md` — spesifikasi yang telah disetujui.

## URLs

Cloudflare Worker Vxelz Plugin:

`https://vxelz-plugin.zyuwafiqillah.workers.dev`

Health endpoint:

`https://vxelz-plugin.zyuwafiqillah.workers.dev/health`

Jangan menggunakan URL atau Worker bekas VoxelLive.

## Build Android

GitHub Actions workflow: **Build Vxelz Plugin and VoxelLive Key**.

Hasil build tersedia sebagai dua artifact:
- `Vxelz-Plugin-APK`
- `VoxelLive-Key-APK`

Default API dan Overlay base URL di Gradle mengarah ke Worker di atas. VoxelLive Key membutuhkan `VOXELLIVE_KEY_ADMIN_KEY` di GitHub Actions, sama dengan secret `ADMIN_API_KEY` pada Cloudflare Worker.

## Verifikasi dan batas status

Build APK yang hijau hanya membuktikan source Android berhasil dikompilasi dan artifact berhasil diunggah. Itu tidak membuktikan TikTok LIVE nyata, koneksi Minecraft Bedrock, deployment Cloudflare, atau OBS telah diuji di perangkat.

TikTok connector yang digunakan bersifat tidak resmi dan bergantung pada protokol LIVE internal TikTok; kompatibilitas perlu diuji ulang saat TikTok melakukan perubahan. Layanan Cloudflare Free memiliki kuota dan batas runtime; pantau penggunaan saat menguji beberapa akun.

## Aturan proyek

- Repository harus tetap **Private**.
- Hanya dua aplikasi yang tercantum di atas.
- Hanya implementasikan fitur yang tercantum di `SPECIFICATION.md`.
- Jangan menambah fitur tanpa persetujuan eksplisit.
- Setiap akun harus mempunyai WebSocket dan monitoring TikTok sendiri.
- Public Overlay memakai Worker dan URL baru khusus Vxelz Plugin.
- Jangan membagikan APK VoxelLive Key kepada pelanggan karena admin key ditanam saat build dan dapat diekstrak dari APK.
