# Vxelz Plugin

Repository ini bersifat **Private** dan berisi tepat dua aplikasi:

1. **Vxelz Plugin**
2. **VoxelLive Key**

Tidak ada aplikasi Factory App di repository ini.

## Dokumen

- [Spesifikasi yang disetujui](SPECIFICATION.md)
- [Status implementasi](docs/IMPLEMENTATION_STATUS.md)

## Status awal

Repository sudah disiapkan dengan pembagian dua aplikasi dan spesifikasi yang diberikan. Source aplikasi, integrasi TikTok, WebSocket, layanan persetujuan admin, dan layanan Public Overlay belum dinyatakan selesai sampai implementasi serta pengujiannya benar-benar dilakukan.

## Aturan proyek

- Hanya implementasikan fitur yang tercantum di `SPECIFICATION.md`.
- Jangan menambah fitur tanpa persetujuan eksplisit.
- Public Overlay harus menggunakan layanan/URL baru khusus proyek ini, bukan Worker atau URL bekas VoxelLive.
- Setiap akun harus mempunyai WebSocket dan monitoring TikTok yang independen.
