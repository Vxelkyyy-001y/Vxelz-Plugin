# Deployment dan Build Vxelz Plugin

Public Overlay dan Control API akun/admin sekarang berada pada satu Cloudflare Worker baru:

`https://vxelz-plugin.zyuwafiqillah.workers.dev`

Tidak perlu VPS Node.js eksternal untuk endpoint akun, persetujuan, Block pelanggan, dan Overlay. TikTok LIVE monitoring dicoba per akun melalui Durable Object dengan `tiktok-live-connector`; koneksi TikTok nyata tetap harus diuji karena library ini tidak resmi dan kompatibilitas runtime Workers perlu diverifikasi.

## 1. Cloudflare Worker

Folder source: `services/public-overlay/`.

Worker harus sudah ter-deploy dari repository dan mengembalikan status OK pada:

`https://vxelz-plugin.zyuwafiqillah.workers.dev/health`

Di Cloudflare Dashboard > Worker `vxelz-plugin` > Settings > Variables and Secrets, tambahkan secret:

| Secret | Nilai |
|---|---|
| `ADMIN_API_KEY` | Rahasia acak yang panjang (minimal 24 karakter) |

Simpan nilai ini secara pribadi. Jangan kirim nilainya ke chat atau commit ke repository.

## 2. GitHub Actions Secret

Di GitHub repository > Settings > Secrets and variables > Actions, tambahkan:

| Secret | Nilai |
|---|---|
| `VOXELLIVE_KEY_ADMIN_KEY` | Nilai yang sama persis dengan `ADMIN_API_KEY` di Cloudflare |

`PLUGIN_API_BASE_URL` dan `PLUGIN_OVERLAY_API_BASE_URL` sekarang memiliki default ke Worker Vxelz Plugin di konfigurasi Gradle, jadi keduanya tidak wajib diisi untuk build standar.

**Penting:** VoxelLive Key tidak menampilkan kolom password, tetapi admin key yang dibangun ke APK dapat diekstrak dari APK. Jangan membagikan APK VoxelLive Key kepada pelanggan. Gunakan APK itu hanya untuk admin.

## 3. Build APK

Setelah secret admin dibuat di kedua tempat:

1. Buka GitHub Actions.
2. Pilih **Build Vxelz Plugin and VoxelLive Key**.
3. Klik **Run workflow** pada branch `main`.
4. Tunggu kedua job selesai.
5. Unduh artifact `Vxelz-Plugin-APK` dan `VoxelLive-Key-APK`.

## 4. Uji

- Buka `/health` untuk memastikan Worker online.
- Jalankan Vxelz Plugin dan buat sesi akun.
- Jalankan VoxelLive Key untuk melihat akun pending.
- Setujui akun, lalu coba sambungkan TikTok LIVE.
- Buat Public Overlay URL dan buka dengan OBS Browser Source.
- Uji hadiah LIVE nyata. Build hijau saja tidak membuktikan TikTok LIVE atau OBS berfungsi.

## Batasan

- TikTok LIVE Connector adalah library tidak resmi dan membaca protokol internal TikTok; TikTok dapat mengubah protokol kapan saja.
- Runtime Cloudflare Workers memiliki batas CPU, koneksi, dan penggunaan gratis. Banyak koneksi LIVE yang berjalan lama dapat melampaui kuota gratis.
- Koneksi TikTok yang dijalankan dalam Durable Object perlu diuji untuk ketahanan koneksi/reconnect dan pemakaian kuota. Jangan menganggap production-ready hanya berdasarkan build.
