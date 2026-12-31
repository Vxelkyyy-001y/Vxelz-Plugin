# Deployment Vxelz Plugin — KiosPanel + Cloudflare

Arsitektur:
- **Cloudflare Worker** menyimpan status akun, persetujuan admin, sesi TikTok yang harus dipulihkan, dan Public Gift Icon Overlay.
- **KiosPanel Node.js** menjalankan `tiktok-live-connector` dan mengirim event TikTok ke Worker.
- **Vxelz Plugin APK** hanya memulai koneksi ketika pengguna menekan **Connect TikTok**.

Worker: `https://vxelz-plugin.zyuwafiqillah.workers.dev`

## 1. Node.js di KiosPanel
Gunakan project Node.js dengan source dari repository Private `Vxelkyyy-001y/Vxelz-Plugin`.

- Branch: `main`
- Working/root directory: `services/tiktok-connector`
- Node.js: versi 22.x
- Install command: `npm install`
- Start command: `npm start`
- Port: gunakan port dari environment variable `PORT` (fallback connector: 10000).

Environment variables KiosPanel:

| Name | Value |
|---|---|
| `WORKER_API_URL` | `https://vxelz-plugin.zyuwafiqillah.workers.dev` |
| `CONNECTOR_SECRET` | Secret acak minimal 32 karakter, simpan rahasia |

Endpoint publik `/health` harus memberikan service `vxelz-plugin-tiktok-connector` dengan status `ok`. Gunakan URL/port yang benar-benar diberikan panel.

## 2. Cloudflare Worker
Cloudflare Dashboard → Workers & Pages → `vxelz-plugin` → Settings → Variables and Secrets:

| Type | Name | Value |
|---|---|---|
| Variable | `TIKTOK_CONNECTOR_URL` | URL HTTPS publik KiosPanel, tanpa slash akhir |
| Secret | `CONNECTOR_SECRET` | Nilai sama persis dengan KiosPanel |
| Secret | `ADMIN_API_KEY` | Secret admin yang sudah terpasang |

Simpan perubahan dan deploy ulang Worker.

## 3. Pemulihan otomatis
- Saat **Connect TikTok** ditekan, Cloudflare menyimpan username dan `tiktokActive=true`.
- Setelah proses Node.js mulai pasca-restart, connector meminta daftar sesi aktif dari endpoint internal Worker yang dilindungi `CONNECTOR_SECRET`.
- Worker hanya mengembalikan akun yang masih disetujui admin dan memiliki sesi aktif.
- Connector memulihkan sesi tanpa menekan Connect lagi.
- Jika TikTok memutus koneksi, connector mencoba ulang dengan jeda 2, 4, 8, 16, 32, lalu maksimal 60 detik.
- **Disconnect** mengubah `tiktokActive=false`, sehingga akun tidak dipulihkan saat restart.
- Membuka aplikasi Android tidak memulai koneksi baru.

Jika hosting menidurkan proses, pemulihan baru berjalan setelah proses Node.js aktif kembali. Fitur ini tidak menjamin hosting selalu aktif.

## 4. Build dan uji
1. Jalankan workflow **Build Vxelz Plugin and VoxelLive Key** untuk membuat dua APK.
2. GitHub Actions Secret `VOXELLIVE_KEY_ADMIN_KEY` harus sama dengan `ADMIN_API_KEY` Cloudflare.
3. Pastikan Worker dan KiosPanel masing-masing merespons `/health`.
4. Tekan Connect TikTok dari APK.
5. Restart aplikasi Node.js dari panel; log harus menampilkan `Restoring TikTok LIVE session`.
6. Pastikan status LIVE dan event gift/chat kembali diterima.
7. Tekan Disconnect lalu restart; akun tidak boleh dipulihkan.

Workflow **Cloudflare Worker and TikTok Connector Check** memeriksa sintaks connector dan dry-run bundle Worker. Build hijau bukan bukti koneksi TikTok LIVE nyata. Library ini tidak resmi dan protokol TikTok dapat berubah.

Jangan membagikan APK VoxelLive Key kepada pelanggan karena admin key ditanam saat build.
