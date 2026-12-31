# Vxelz Plugin Public Gift Icon Overlay

Cloudflare Worker baru khusus Vxelz Plugin. Worker ini tidak menggunakan Worker, URL, tabel akun, atau domain bekas VoxelLive.

## Deploy melalui Cloudflare Dashboard

Repository ini adalah monorepo. Cloudflare harus diarahkan tepat ke folder Worker agar dapat menemukan `package.json` dan `wrangler.jsonc`.

1. Buka Cloudflare Dashboard > **Workers & Pages**.
2. Buka Worker `vxelz-plugin-public-overlay`.
3. Pilih **Settings > Build > Build Configuration**.
4. Atur **Root directory** persis menjadi `services/public-overlay` (tanpa garis miring di depan).
5. Atur **Build command** kosong.
6. Atur **Deploy command** menjadi `npx wrangler deploy`.
7. Pastikan production branch adalah `main`, lalu simpan pengaturan.
8. Buka **Deployments** dan pilih **Retry deployment** untuk menjalankan build lagi.

Jangan mengatur Root directory menjadi `/`, `.`, atau folder lain. File konfigurasi Worker berada di `services/public-overlay/wrangler.jsonc`, bukan di root repository.

## Diagnosis error "Could not detect a directory containing static files"

Jika log menampilkan pesan tersebut setelah menjalankan `npx wrangler deploy`, Wrangler kemungkinan dijalankan dari direktori yang tidak berisi file `wrangler.jsonc`. Periksa kembali Root directory pada langkah 4. Petunjuk lain bahwa direktori tidak tepat adalah log `No dependencies detected to cache` dan instalasi Wrangler melalui fallback `npx`, sementara `package.json` proyek berada di folder Worker.

## Verifikasi

Setelah deployment berhasil, buka URL Worker `workers.dev` yang diberikan Cloudflare dengan path `/health`.

Contoh bentuk URL (subdomain sebenarnya diberikan Cloudflare):

`https://<worker-subdomain>.workers.dev/health`

Respons yang diharapkan:

`{"service":"vxelz-plugin-public-overlay","status":"ok"}`

URL sebenarnya akan ditampilkan Cloudflare setelah deployment. Jangan memakai URL Worker VoxelLive.

## Konfigurasi API Vxelz Plugin

Endpoint pembuatan overlay memeriksa status persetujuan perangkat melalui TikTok Control API. Setelah API itu sudah dideploy, tambahkan secret `PLUGIN_API_BASE_URL` pada **Worker > Settings > Variables and Secrets** dengan nilai origin API HTTPS (tanpa path endpoint). Jangan isi dengan URL Worker Overlay dan jangan menaruh token rahasia di source code.

Sebelum TikTok Control API tersedia, endpoint `/health` tetap dapat dipakai untuk memeriksa Worker, tetapi pembuatan overlay akun belum akan aktif.

## Isolasi akun

- Satu `accountId` UUID diarahkan ke satu Durable Object tersendiri.
- Worker mengikat overlay ke device token terverifikasi pertama yang membuatnya.
- Public URL memakai format `<worker-origin>/o/<account-uuid>`.
- Write token dibuat untuk aplikasi dan hanya hash-nya yang disimpan pada Durable Object.
- Halaman overlay hanya membaca event akun yang sesuai.

## Batas payload

Gift icon dikirim sebagai WebP data URL dengan batas encoded 100 KB per event. Event membawa Gift ID, Gift Name, Gift Amount, sender, custom text, animation, dan display duration.
