# Vxelz Plugin Public Gift Icon Overlay

Cloudflare Worker baru khusus Vxelz Plugin. Worker ini tidak menggunakan Worker, URL, tabel akun, atau domain bekas VoxelLive.

## Deploy melalui Cloudflare Dashboard (disarankan)

Source berada di folder ini dan memakai Wrangler. Untuk deploy tanpa memasang Node.js di laptop:

1. Buka Cloudflare Dashboard, lalu masuk ke **Workers & Pages**.
2. Pilih **Create application** lalu hubungkan **GitHub**.
3. Izinkan Cloudflare Workers & Pages mengakses repository private `Vxelkyyy-001y/Vxelz-Plugin`. Pilih akses hanya ke repository ini, bukan seluruh repository.
4. Pilih repository `Vxelkyyy-001y/Vxelz-Plugin` dan branch `main`.
5. Set **Root directory** menjadi `services/public-overlay`.
6. Pastikan nama Worker sama persis dengan nilai `name` di `wrangler.jsonc`: `vxelz-plugin-public-overlay`.
7. Biarkan **Build command** kosong dan gunakan **Deploy command** `npx wrangler deploy`.
8. Pilih **Save and Deploy**.

Cloudflare Workers Builds akan membaca `wrangler.jsonc`, memasang versi Wrangler yang tercantum di `package.json`, lalu menjalankan deploy. Karena ini monorepo, root directory wajib menunjuk ke folder Worker ini.

## Verifikasi

Setelah deployment berhasil, buka:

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
