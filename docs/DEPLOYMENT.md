# Deployment dan Build Vxelz Plugin

Arsitektur TikTok LIVE memakai **Cloudflare Worker + Euler Stream WebSocket**. Tidak perlu Render, VPS Node.js, atau server `tiktok-live-connector`.

- **Cloudflare Worker**: API akun, approval admin, block pelanggan, penerbitan JWT singkat, dan Public Gift Icon Overlay.
- **Euler Stream**: WebSocket LIVE pihak ketiga untuk event TikTok secara real-time.
- **Vxelz Plugin APK**: meminta JWT yang dibatasi untuk satu username, lalu membuka satu WebSocket langsung ke Euler Stream.

Cloudflare Worker:
`https://vxelz-plugin.zyuwafiqillah.workers.dev`

## 1. Siapkan Euler Stream API key

1. Buka [Euler Stream API Quickstart](https://www.eulerstream.com/docs/api?platform=tiktok).
2. Buat satu akun Euler Stream dan satu API key untuk project ini.
3. Catat **Account ID** yang ditampilkan dashboard Euler Stream.
4. Simpan API key secara rahasia. Jangan kirim melalui chat dan jangan masukkan ke source code atau APK.

Akun/API key ini milik layanan Vxelz Plugin. Pengguna aplikasi tidak diminta memasukkan API key. Worker hanya menerbitkan JWT singkat yang dibatasi ke username TikTok yang diminta, dengan maksimal satu WebSocket untuk JWT tersebut.

## 2. Atur Cloudflare Worker secrets

Di Cloudflare Dashboard > Worker `vxelz-plugin` > Settings > Variables and Secrets, atur:

| Type | Name | Value |
|---|---|---|
| Secret | `EULER_API_KEY` | API key dari Euler Stream |
| Variable | `EULER_ACCOUNT_ID` | Account ID numerik dari dashboard Euler Stream |
| Secret | `ADMIN_API_KEY` | Secret admin minimal 24 karakter |

Jangan menaruh API key Euler pada GitHub repository atau APK.

Setelah menyimpan variable/secret, deploy ulang Worker. Pastikan:
`https://vxelz-plugin.zyuwafiqillah.workers.dev/health`
mengembalikan status OK.

## 3. GitHub Actions Secret untuk VoxelLive Key

Di GitHub repository > Settings > Secrets and variables > Actions, pastikan:

| Secret | Value |
|---|---|
| `VOXELLIVE_KEY_ADMIN_KEY` | Nilai yang sama persis dengan `ADMIN_API_KEY` di Cloudflare |

`PLUGIN_API_BASE_URL` dan `PLUGIN_OVERLAY_API_BASE_URL` memiliki default ke Worker Vxelz Plugin, jadi keduanya tidak wajib diisi untuk build standar.

**Penting:** VoxelLive Key tidak menampilkan kolom password, tetapi admin key yang dibangun ke APK dapat diekstrak dari APK. Jangan membagikan APK VoxelLive Key kepada pelanggan. Gunakan APK itu hanya untuk admin.

## 4. Build APK

1. Buka GitHub Actions.
2. Pilih **Build Vxelz Plugin and VoxelLive Key**.
3. Klik **Run workflow** pada branch `main`.
4. Tunggu kedua job selesai.
5. Unduh artifact `Vxelz-Plugin-APK` dan `VoxelLive-Key-APK`.

Workflow **Public Overlay Worker Check** memvalidasi sintaks dan bundle Cloudflare Worker.

## 5. Uji integrasi

1. Pastikan Worker `/health` aktif.
2. Jalankan Vxelz Plugin dan tunggu status approval dari VoxelLive Key.
3. Masukkan username TikTok lalu tekan **Connect TikTok**.
4. Pastikan dashboard menampilkan status LIVE dan jumlah penonton ketika roomInfo/event diterima.
5. Kirim gift uji ke LIVE dan pastikan Gift Icon rule yang cocok memicu Public Overlay.
6. Uji Minecraft WebSocket dan OBS Browser Source.

## Kuota Euler Stream Community

Halaman harga Euler Stream saat ini mencantumkan:
- 1.500 API requests per hari.
- 100 LIVE rooms unik per hari.
- 25 WebSocket LIVE bersamaan.

Dokumentasi WebSocket mencantumkan batas masa koneksi 48 jam. Koneksi harus dibuat ulang setelah ditutup atau batas waktu tercapai. Batas dan harga layanan bisa berubah; periksa kembali sebelum aplikasi dipakai oleh banyak pengguna.

Build hijau tidak membuktikan koneksi TikTok LIVE nyata. Uji terlebih dahulu dengan satu akun dan satu LIVE sebelum dipakai bersama pelanggan.
