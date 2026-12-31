# Deployment dan Build

Dokumen ini menjelaskan hal yang diperlukan agar source dalam repository dapat berbicara ke layanan nyata.

## 1. TikTok Control API

Folder: `services/tiktok-control/`.

1. Jalankan layanan menggunakan Docker Compose atau Node.js 22+ pada host yang dapat menerima HTTPS/WSS publik.
2. Atur `ADMIN_API_KEY` dengan nilai rahasia yang panjang dan acak.
3. Pastikan file data `/data/accounts.json` tersimpan pada volume persisten. Jangan menjalankan tanpa volume persisten.
4. Letakkan reverse proxy TLS di depan port layanan `8080`; Android menggunakan HTTPS untuk API dan WSS untuk relay.
5. Verifikasi endpoint `/health` pada origin HTTPS.

Alamat HTTPS origin ini menjadi nilai secret GitHub `PLUGIN_API_BASE_URL`.

## 2. Public Gift Icon Overlay baru

Folder: `services/public-overlay/`.

1. Jalankan `npm install`.
2. Jalankan `npx wrangler login` pada akun Cloudflare yang akan memiliki Worker baru ini.
3. Masukkan HTTPS origin TikTok Control API dengan `npx wrangler secret put PLUGIN_API_BASE_URL`.
4. Jalankan `npm run deploy`.
5. Verifikasi `/health` pada alamat Worker yang baru dibuat. Worker ini berbeda dari semua Worker VoxelLive lama.
6. Simpan origin Worker HTTPS tersebut sebagai secret GitHub `PLUGIN_OVERLAY_API_BASE_URL`.

Worker memverifikasi device token ke TikTok Control API dan hanya membuat URL overlay setelah status account `approved`. Overlay ID diikat ke device token yang terverifikasi pertama kali.

## 3. GitHub repository secrets

Di Settings → Secrets and variables → Actions, siapkan:

| Secret | Nilai |
|---|---|
| `PLUGIN_API_BASE_URL` | HTTPS origin TikTok Control API |
| `PLUGIN_OVERLAY_API_BASE_URL` | HTTPS origin Worker Public Overlay baru |
| `VOXELLIVE_KEY_ADMIN_KEY` | Nilai yang sama dengan `ADMIN_API_KEY` pada TikTok Control API |

`VoxelLive Key` tidak memiliki password field. Admin API key disuntikkan saat APK di-build dan tidak ditampilkan di antarmuka; karena ditanam ke APK, APK VoxelLive Key harus dijaga hanya untuk admin. Orang yang memiliki file APK bisa mencoba mengekstrak nilai yang tertanam di dalamnya.

## 4. Build

Setelah ketiga secret dikonfigurasi, buka Actions → **Build Vxelz Plugin and VoxelLive Key** → Run workflow. Unduh artifact:

- `Vxelz-Plugin-APK`
- `VoxelLive-Key-APK`

Build hijau hanya memverifikasi kompilasi APK dan upload artifact. Setelah deploy, uji TikTok LIVE, Minecraft Bedrock WebSocket, status admin, dan OBS overlay pada perangkat nyata.
