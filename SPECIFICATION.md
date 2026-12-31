# Spesifikasi Proyek

Dokumen ini hanya memuat fitur yang telah disetujui pengguna. Fitur atau perilaku lain tidak boleh ditambahkan tanpa persetujuan eksplisit.

## 1. Vxelz Plugin

### Preset
1. Saved Preset
2. Share Preset
3. Import Preset
4. Rename Preset
5. Delete Preset

### Gift Icon
1. Gift Name dan Gift ID untuk mengenali hadiah TikTok.
2. Gift Icon berupa gambar khusus.
3. Custom Text ditampilkan di bawah ikon.
4. Menampilkan Gift Amount dan nama pengirim.
5. Animation: Glow, Rotate, Pulse, atau kombinasi ketiganya.
6. Display Duration untuk mengatur lama ikon tampil.
7. Fallback Icon jika gambar khusus tidak tersedia.

### Koneksi dan layanan
1. WebSocket asli dan benar-benar berfungsi.
2. Username TikTok Connect.
3. Persetujuan Admin.
4. URL Public untuk Overlay Gift Icon. URL/layanan harus dibuat baru khusus proyek ini, bukan menggunakan URL atau Worker bekas VoxelLive.
5. Notifikasi untuk mengetahui TikTok dan Minecraft terhubung atau tidak.
6. Tombol Connect TikTok manual menggunakan username yang dimasukkan pengguna. Tidak ada Auto Connect.
7. Monitoring LIVE menampilkan status koneksi, jumlah penonton, chat/aktivitas, dan event gift yang diterima.
8. Sistem Independent: setiap akun mempunyai WebSocket sendiri dan monitoring TikTok sendiri. Satu akun = satu WebSocket dan satu monitoring TikTok.

## 2. VoxelLive Key

1. Menyetujui permintaan persetujuan aplikasi Vxelz Plugin.
2. Block Pelanggan.

## Batas spesifikasi

- Repository bernama `Vxelz-Plugin` dan bersifat **Private**.
- Repository berisi dua aplikasi di atas.
- Tidak ada Factory App.
- VoxelLive Key tidak menggunakan password.
- Jangan menambah fitur, alur, kontrol, atau perilaku otomatis yang belum disetujui.
- Detail implementasi yang belum diputuskan harus dibiarkan terbuka, bukan diisi dengan asumsi.
