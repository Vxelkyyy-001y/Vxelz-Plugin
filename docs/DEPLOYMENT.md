# Deployment dan Build Vxelz Plugin

Arsitektur layanan dipisah agar Cloudflare Worker tidak memuat library Node.js yang membutuhkan HTTP/2:

- **Cloudflare Worker**: API akun, persetujuan admin, WebSocket per akun, dan Public Gift Icon Overlay.
- **Node.js TikTok Connector**: koneksi TikTok LIVE per akun. Layanan ini berjalan terpisah dan mengirim status/hadiah kembali ke Worker.

Cloudflare Worker:
`https://vxelz-plugin.zyuwafiqillah.workers.dev`

## 1. Deploy TikTok Connector di Render

Repository sudah memiliki Blueprint `render.yaml` untuk layanan `services/tiktok-connector/`.

1. Masuk ke Render, pilih **New > Blueprint**.
2. Hubungkan repository **Vxelz-Plugin** dan pilih branch `main`.
3. Pastikan layanan bernama `vxelz-plugin-tiktok-connector` terdeteksi dari `render.yaml`.
4. Buat satu nilai rahasia acak yang panjang (minimal 32 karakter). Jangan kirim ke chat atau commit ke repository.
5. Isi environment variable `CONNECTOR_SECRET` pada layanan Render dengan nilai rahasia tersebut.
6. Deploy layanan. Setelah selesai, salin URL HTTPS layanan Render, misalnya domain `onrender.com` milik layanan itu.
7. Buka `https://<URL-RENDER>/health`. Respons yang diharapkan berisi `"service":"vxelz-plugin-tiktok-connector"` dan `"status":"ok"`.

Environment variable Render:
| Variable | Value |
|---|---|
| `WORKER_API_URL` | `https://vxelz-plugin.zyuwafiqillah.workers.dev` |
| `CONNECTOR_SECRET` | Rahasia acak yang sama dengan secret Worker |

## 2. Cloudflare Worker

Folder source: `services/public-overlay/`.

Di Cloudflare Dashboard > Worker `vxelz-plugin` > Settings > Variables and Secrets, isi:

| Variable type | Name | Value |
|---|---|---|
| Variable | `TIKTOK_CONNECTOR_URL` | URL HTTPS layanan Render yang sudah dibuat, tanpa garis miring di akhir |
| Secret | `CONNECTOR_SECRET` | Nilai yang sama persis dengan secret di Render |
| Secret | `ADMIN_API_KEY` | Rahasia acak admin, minimal 24 karakter |

Setelah variabel dan secret disimpan, deploy ulang Worker. Pastikan endpoint berikut tetap merespons OK:

`https://vxelz-plugin.zyuwafiqillah.workers.dev/health`

## 3. GitHub Actions Secret

Di GitHub repository > Settings > Secrets and variables > Actions, tambahkan:

| Secret | Value |
|---|---|
| `VOXELLIVE_KEY_ADMIN_KEY` | Nilai yang sama persis dengan `ADMIN_API_KEY` di Cloudflare |

`PLUGIN_API_BASE_URL` dan `PLUGIN_OVERLAY_API_BASE_URL` memiliki default ke Worker Vxelz Plugin, jadi tidak wajib diisi untuk build standar.

**Penting:** VoxelLive Key tidak menampilkan kolom password, tetapi admin key yang dibangun ke APK dapat diekstrak dari APK. Jangan membagikan APK VoxelLive Key kepada pelanggan. Gunakan APK itu hanya untuk admin.

## 4. Build APK

1. Buka GitHub Actions.
2. Pilih **Build Vxelz Plugin and VoxelLive Key**.
3. Klik **Run workflow** pada branch `main`.
4. Tunggu kedua job selesai.
5. Unduh artifact `Vxelz-Plugin-APK` dan `VoxelLive-Key-APK`.

Workflow **Public Overlay Worker and TikTok Connector Check** akan memeriksa bundle Worker dan sintaks layanan Node.js setiap kali file terkait berubah.

## 5. Uji integrasi

- Buka Worker `/health`.
- Buka URL Render `/health`.
- Pastikan Render dan Cloudflare memakai `CONNECTOR_SECRET` yang sama.
- Jalankan Vxelz Plugin, buat sesi, dan minta persetujuan dari VoxelLive Key.
- Setelah disetujui, sambungkan username TikTok LIVE.
- Uji status koneksi, hadiah LIVE, Minecraft WebSocket, dan Public Overlay.

## Batasan hosting gratis

Render Free ditujukan untuk pengujian, bukan layanan produksi yang dijamin selalu aktif. Layanan dapat tidur setelah 15 menit tanpa trafik masuk, memerlukan waktu untuk bangun kembali, dan dapat restart. Sesi TikTok yang aktif juga akan hilang bila layanan restart. Uji dengan satu akun terlebih dahulu; koneksi LIVE 24/7 dan banyak akun tidak dijamin oleh paket gratis.

TikTok LIVE Connector adalah library tidak resmi dan bergantung pada protokol internal TikTok. Perubahan protokol dapat menghentikan koneksi. Build hijau hanya membuktikan pemeriksaan kode berhasil; itu tidak menggantikan tes TikTok LIVE nyata di perangkat.
