# Vxelz Plugin

Repository GitHub **Private** berisi tepat dua aplikasi:

1. **Vxelz Plugin** — aplikasi Android pelanggan untuk preset, Gift Icon, manual TikTok Connect, monitoring LIVE, WebSocket Minecraft, notifikasi status, dan Public Overlay.
2. **VoxelLive Key** — aplikasi Android admin untuk menyetujui permintaan Vxelz Plugin dan memblokir pelanggan.

Tidak ada Factory App. Auto Connect TikTok dihapus sesuai keputusan pengguna. Jangan menambahkan fitur di luar `SPECIFICATION.md` tanpa persetujuan eksplisit.

## Struktur utama

- `apps/vxelz-plugin/` — Android app Vxelz Plugin.
- `apps/voxellive-key/` — Android app VoxelLive Key.
- `services/public-overlay/` — Cloudflare Worker untuk account API, approval/block, penerbitan JWT Euler Stream, dan Public Gift Icon Overlay.
- `docs/DEPLOYMENT.md` — konfigurasi secret dan langkah deployment.
- `SPECIFICATION.md` — spesifikasi proyek yang telah diperbarui.

## Cloudflare Worker

Worker Vxelz Plugin:

`https://vxelz-plugin.zyuwafiqillah.workers.dev`

Health endpoint:

`https://vxelz-plugin.zyuwafiqillah.workers.dev/health`

Jangan menggunakan URL atau Worker bekas VoxelLive.

Cloudflare tetap menangani API akun, approval, JWT singkat, WebSocket Minecraft account API, dan Public Overlay. APK menerima JWT yang dibatasi untuk satu username lalu membuka WebSocket LIVE langsung ke Euler Stream. API key Euler tetap berada di secret Cloudflare dan tidak ditanam ke APK.

## Build Android

GitHub Actions workflow: **Build Vxelz Plugin and VoxelLive Key**.

Artifact:
- `Vxelz-Plugin-APK`
- `VoxelLive-Key-APK`

Default API dan Overlay base URL di Gradle mengarah ke Worker di atas. VoxelLive Key membutuhkan `VOXELLIVE_KEY_ADMIN_KEY` di GitHub Actions, sama dengan `ADMIN_API_KEY` pada Cloudflare Worker.

## Kuota Euler Stream Community

Menurut halaman harga saat dokumentasi diperbarui:
- 1.500 API requests per hari.
- 100 LIVE rooms unik per hari.
- 25 WebSocket LIVE bersamaan.

Setiap aplikasi pelanggan hanya mendapat JWT untuk username yang dipilih dan dibatasi satu WebSocket. Durasi maksimum koneksi yang tercantum dalam dokumentasi WebSocket saat ini adalah 48 jam. Kuota dapat berubah, jadi periksa halaman harga sebelum rilis.

## Verifikasi

Build APK hijau hanya membuktikan source Android berhasil dikompilasi dan artifact berhasil diunggah. Itu tidak membuktikan akun Euler sudah dikonfigurasi, TikTok LIVE nyata berhasil tersambung, koneksi Minecraft Bedrock, atau OBS telah diuji di perangkat.

## Aturan proyek

- Repository harus tetap **Private**.
- Hanya dua aplikasi yang tercantum di atas.
- Hanya implementasikan fitur yang tercantum di `SPECIFICATION.md`.
- Jangan menambah fitur tanpa persetujuan eksplisit.
- Setiap akun mempunyai monitoring TikTok dan koneksinya sendiri.
- Public Overlay memakai Worker dan URL baru khusus Vxelz Plugin.
- Jangan membagikan APK VoxelLive Key kepada pelanggan karena admin key ditanam saat build dan dapat diekstrak dari APK.
