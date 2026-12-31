# Vxelz Plugin

Repository GitHub **Private** berisi tepat dua aplikasi:
1. **Vxelz Plugin** — aplikasi Android pelanggan untuk Gift Icon, preset, tombol manual Connect/Disconnect TikTok, monitoring LIVE, WebSocket Minecraft, notifikasi, dan Public Overlay.
2. **VoxelLive Key** — aplikasi Android admin untuk menyetujui atau memblokir pelanggan.

Tidak ada Factory App. Tidak ada Auto Connect ketika aplikasi baru dibuka. Koneksi yang sudah dimulai manual akan dipulihkan otomatis oleh connector setelah server Node.js restart.

## Struktur
- `apps/vxelz-plugin/` — aplikasi Android pelanggan.
- `apps/voxellive-key/` — aplikasi Android admin.
- `services/public-overlay/` — Cloudflare Worker untuk account API, approval/block, status, dan Public Gift Icon Overlay.
- `services/tiktok-connector/` — Node.js TikTok LIVE connector dengan pemulihan sesi setelah restart dan reconnect bertahap.
- `docs/DEPLOYMENT.md` — panduan KiosPanel + Cloudflare.

## Cloudflare Worker
`https://vxelz-plugin.zyuwafiqillah.workers.dev`

## Pemulihan sesi
1. Pengguna menekan **Connect TikTok** secara manual.
2. Cloudflare menyimpan username dan status sesi aktif.
3. Connector memantau TikTok LIVE dan mengirim event ke Cloudflare.
4. Jika server Node.js restart, connector mengambil daftar sesi aktif dari Cloudflare lalu menyambungkan ulang.
5. Jika koneksi LIVE terputus, connector mencoba ulang dengan jeda bertahap.
6. Tombol **Disconnect** menghapus status aktif sehingga sesi tidak dipulihkan lagi.

Membuka aplikasi Android saja tidak akan memulai koneksi baru.

## Build
GitHub Actions **Build Vxelz Plugin and VoxelLive Key** menghasilkan artifact `Vxelz-Plugin-APK` dan `VoxelLive-Key-APK`.

Workflow **Cloudflare Worker and TikTok Connector Check** memeriksa sintaks Worker, bundle Worker, dependency dan sintaks connector.

Jangan membagikan APK VoxelLive Key kepada pelanggan karena admin key ditanam saat build. Repository harus tetap Private.

## Catatan
TikTok connector adalah library tidak resmi yang bergantung pada protokol LIVE internal TikTok. Auto-reconnect tidak menjamin TikTok selalu menerima koneksi; uji dengan satu akun terlebih dahulu.
