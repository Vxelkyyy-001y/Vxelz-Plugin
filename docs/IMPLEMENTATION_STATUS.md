# Status Implementasi

Pembaruan terakhir: 31 Desember 2026.

## Repository dan source

| Bagian | Status |
|---|---|
| Repository GitHub `Vxelz-Plugin` | Private, diverifikasi |
| Branch utama | `main` |
| Aplikasi dalam repository | Dua: Vxelz Plugin dan VoxelLive Key |
| Spesifikasi yang disetujui | Dicatat di `SPECIFICATION.md` |
| Android source Vxelz Plugin | Dibuat |
| Android source VoxelLive Key | Dibuat |
| TikTok Control API | Source dibuat |
| Public Overlay Worker baru | Source dibuat |
| Deployment guide | Dibuat |

## Hasil CI terbaru

| Pengujian | Hasil |
|---|---|
| Build dua APK Android — run `52873070116` | **SUCCESS** |
| Artifact `Vxelz-Plugin-APK` | Diunggah |
| Artifact `VoxelLive-Key-APK` | Diunggah |
| TikTok Control syntax dan unit tests — run `52873239760` | **SUCCESS**, 3 tes lulus |
| Public Overlay Worker dry-run — run `52873075387` | **SUCCESS** |

Artifact APK dari run `52873070116` tersedia sampai 14 Januari 2027 melalui halaman GitHub Actions run tersebut.

## Yang belum diuji atau dideploy

- TikTok LIVE nyata: belum diuji pada akun LIVE.
- Minecraft Bedrock Android: belum diuji pada perangkat nyata, termasuk koneksi `/connect ws://<LAN-IP>:6464` dan handshake enkripsi.
- TikTok Control API: source tersedia, tetapi belum dideploy ke host publik HTTPS dengan volume persisten.
- Public Overlay Worker: bundle lolos dry-run, tetapi belum dideploy ke akun Cloudflare.
- Public Gift Icon Overlay di OBS: belum diuji.
- Admin Approval dan Block pelanggan: UI serta endpoint tersedia, tetapi belum diuji end-to-end setelah deployment.

## Sebelum APK dapat terhubung ke layanan

Konfigurasikan tiga repository secrets sesuai `docs/DEPLOYMENT.md` lalu jalankan workflow Android kembali:

- `PLUGIN_API_BASE_URL`
- `PLUGIN_OVERLAY_API_BASE_URL`
- `VOXELLIVE_KEY_ADMIN_KEY`

Build hijau membuktikan source berhasil dikompilasi dan artifact diunggah; build tersebut bukan bukti bahwa layanan eksternal sudah aktif atau fitur sudah lolos uji perangkat. Jangan mengubah status fitur menjadi terverifikasi sebelum tes nyata dilakukan.
