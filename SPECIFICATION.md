# Spesifikasi Proyek

## 1. Vxelz Plugin
- Saved, Share, Import, Rename, dan Delete Preset.
- Gift Icon: Gift Name/ID, gambar khusus, Custom Text, Gift Amount, nama pengirim, Glow/Rotate/Pulse, Display Duration, dan Fallback Icon.
- WebSocket untuk Minecraft Bedrock.
- TikTok username, persetujuan admin, status, jumlah penonton, chat/aktivitas, dan gift.
- Tombol **Connect TikTok** dan **Disconnect** manual. Tidak ada Auto Connect saat aplikasi baru dibuka.
- Setiap akun memiliki sesi TikTok sendiri.
- Setelah sesi dimulai manual, connector memulihkan sesi otomatis setelah proses Node.js restart.
- Jika koneksi LIVE terputus sementara, connector mencoba menyambungkan ulang dengan jeda bertahap.
- Tombol Disconnect menghapus niat koneksi aktif agar sesi tidak dipulihkan lagi.
- Public Gift Icon Overlay memakai Worker dan URL baru khusus Vxelz Plugin.

## 2. VoxelLive Key
- Menyetujui permintaan persetujuan Vxelz Plugin.
- Block pelanggan.

## Batasan
- Repository `Vxelz-Plugin` harus tetap Private.
- Tepat dua aplikasi; tidak ada Factory App.
- VoxelLive Key tidak menggunakan password.
- Jangan menambah fitur lain tanpa persetujuan pengguna.
