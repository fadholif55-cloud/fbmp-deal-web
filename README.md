# Pemburu Barang Murah — FB Marketplace + Grup FB

Dashboard web pribadi (bisa dibuka dari HP) untuk memantau barang murah di Facebook Marketplace
dan di semua grup jual-beli yang diikuti akun Facebook Anda, berdasarkan keyword, lokasi, dan rentang harga.
Scraper berjalan otomatis 24/7 di cloud.

## 1. Alur kerja

```
 ┌──────────────┐  baca filter / simpan barang   ┌──────────────┐  baca & ubah data   ┌─────────────────────┐
 │ Worker       │ ─────────────────────────────▶ │  Supabase    │ ◀────────────────── │  Web (Next.js)      │
 │ (Playwright) │                                │  PostgreSQL  │                     │  di Vercel          │
 │ GitHub       │                                │  filters     │                     │  login password     │
 │ Actions/VPS  │                                │  items, runs │                     │  HP & laptop        │
 └──────┬───────┘                                └──────────────┘                     └─────────────────────┘
        │ barang baru
        ▼
   Telegram Bot (opsional)
```

1. Di **web**, Anda menambah filter (keyword, lokasi, radius, harga min/maks, blacklist). Filter disimpan di tabel `filters`.
2. **Worker** berjalan tiap ±20 menit. Ia membaca filter aktif, membuka pencarian Marketplace memakai cookie login Anda,
   scroll secara natural dengan jeda acak, lalu membaca kartu iklan.
3. Worker menyaring ulang hasilnya (harga, blacklist, keyword di judul), lalu menyimpannya ke tabel `items`.
   ID iklan menjadi primary key, jadi iklan yang sama tidak pernah tersimpan dua kali.
4. Hanya barang yang benar-benar baru yang dikirim ke Telegram.
6. **Web** menampilkan barang terbaru beserta foto, harga, lokasi, dan waktu ditemukan. Anda bisa menandai barang
   sebagai favorit atau sudah dilihat. Tombol "Buka di FB" otomatis menandai barang sebagai sudah dilihat.

Keamanan: semua tabel memakai Row Level Security tanpa policy, jadi tidak bisa dibaca dari luar.
Hanya server Vercel dan worker (pemegang `service_role` key) yang bisa mengakses data.

## 2. Struktur folder

```
fbmp-deal-web/
├── .github/workflows/scrape.yml   # Jadwal otomatis GitHub Actions (tiap 30 menit)
├── supabase/schema.sql            # Tabel filters, items, grup, pengaturan, runs
├── worker/                        # Scraper (Node.js + Playwright)
│   ├── scrape.js                  # Logika utama: filter → scrape → simpan → Telegram
│   ├── export-cookies.js          # Login FB sekali di laptop, simpan sesi
│   ├── .env.example
│   └── package.json
└── web/                           # Dashboard (Next.js 15 + Tailwind), deploy ke Vercel
    ├── app/
    │   ├── page.js                # Daftar barang (Belum dilihat / Favorit / Semua)
    │   ├── filters/page.js        # Tambah / ubah / hapus filter
    │   ├── grup/page.js           # Daftar grup FB: aktif/nonaktif, tambah manual, sinkron ulang
    │   ├── login/page.js          # Halaman password
    │   ├── buka/[id]/route.js     # Tandai dilihat → arahkan ke FB
    │   ├── actions.js             # Semua aksi tombol/form (server)
    │   ├── layout.js, globals.css
    ├── components/                # Nav, ItemCard, SubmitButton
    ├── lib/                       # auth, supabase, format
    └── .env.example
```

## 3. Panduan deploy (langkah demi langkah)

### Langkah 1 — Supabase
1. Daftar di https://supabase.com lalu klik **New project**. Pilih region **Southeast Asia (Singapore)**.
2. Buka menu **SQL Editor** → **New query**. Tempel seluruh isi `supabase/schema.sql`, lalu klik **Run**.
3. Buka **Project Settings → API** (atau **API Keys**) dan catat dua nilai berikut:
   - **Project URL**, misalnya `https://abcd.supabase.co`. Nilai ini untuk `SUPABASE_URL`.
   - **service_role** key (secret key). Nilai ini untuk `SUPABASE_SERVICE_ROLE_KEY`.
     Kunci ini membuka seluruh database, jadi jangan pernah dibagikan.

### Langkah 2 — Bot Telegram (opsional)
1. Di Telegram, chat **@BotFather** dan kirim `/newbot`. Beri nama bot, lalu salin **token** yang diberikan (`TELEGRAM_BOT_TOKEN`).
2. Buka bot baru Anda dan tekan **Start**. Kirim pesan apa saja, misalnya `halo`.
3. Buka `https://api.telegram.org/bot<TOKEN>/getUpdates` di browser. Cari `"chat":{"id":123456789`. Angka itu adalah `TELEGRAM_CHAT_ID`.

### Langkah 3 — Ambil sesi Facebook (di laptop)
Butuh Node.js 20 atau lebih baru (https://nodejs.org).
```bash
cd fbmp-deal-web/worker
npm install
npx playwright install chromium
npm run export-cookies
```
Browser akan terbuka. Login ke Facebook, buka Marketplace, lalu **tutup jendela browser**. Hasilnya:
- `worker/fb-profile/` dipakai untuk mode VPS/laptop.
- `worker/fb-cookies.b64.txt` berisi teks untuk GitHub Secret `FB_COOKIES`.

> ⚠️ Kedua file itu memberi akses penuh ke akun Facebook Anda. Sudah tercantum di `.gitignore`, jadi jangan dikirim ke siapa pun.
> Sebaiknya gunakan **akun Facebook cadangan**, karena scraping melanggar ketentuan Facebook dan akun bisa dikunci.

### Langkah 4 — Push ke GitHub
1. Buat repository baru di https://github.com/new. Lihat catatan biaya di bawah untuk memilih Public atau Private.
2. Di Terminal:
```bash
cd fbmp-deal-web
git init
git add .
git commit -m "Pemburu barang murah FB Marketplace"
git branch -M main
git remote add origin https://github.com/<username>/<nama-repo>.git
git push -u origin main
```
3. Sebelum push, pastikan `git status` **tidak** menampilkan `fb-profile`, `fb-cookies`, atau `.env`.

### Langkah 5 — Deploy web ke Vercel
1. Login di https://vercel.com memakai akun GitHub, lalu klik **Add New → Project** dan pilih repo Anda.
2. Di **Root Directory**, klik **Edit** dan pilih `web`. Framework akan terdeteksi otomatis sebagai Next.js.
3. Buka **Environment Variables** dan isi empat variabel berikut:

   | Nama | Isi |
   |---|---|
   | `SUPABASE_URL` | Project URL dari Langkah 1 |
   | `SUPABASE_SERVICE_ROLE_KEY` | service_role key dari Langkah 1 |
   | `APP_PASSWORD` | password dashboard Anda, minimal 10 karakter |
   | `AUTH_SECRET` | string acak; buat dengan `openssl rand -hex 32` di Terminal |

4. Klik **Deploy**. Setelah selesai, Anda mendapat link seperti `https://nama-app.vercel.app`. Buka link itu dari HP, login, dan tambahkan filter di menu **Filter**.

### Langkah 6a — Scheduler GitHub Actions
Di repo GitHub, buka **Settings → Secrets and variables → Actions**.
- Di tab **Secrets**, klik **New repository secret** untuk setiap nilai:
  `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `FB_COOKIES` (isi `fb-cookies.b64.txt`),
  `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`.
- Di tab **Variables**, buat `DASHBOARD_URL` berisi link Vercel Anda.
- Buka tab **Actions** → **Scrape FB Marketplace** → **Run workflow** untuk uji pertama.
  Jika berhasil (centang hijau), jadwal otomatis berjalan tiap 30 menit.

**Catatan biaya dan batasan GitHub Actions:**
- Satu run memakan ±5–8 menit (Marketplace + 6 grup). Dengan jadwal tiap 30 menit, totalnya ±10.000 menit per bulan.
- **Repo Public** gratis tanpa batas menit. Kode Anda terlihat publik, tetapi semua rahasia tetap aman di Secrets.
- **Repo Private** hanya mendapat 2.000 menit gratis per bulan, jadi tidak cukup. Jika tetap Private, ubah cron menjadi `0 */3 * * *` (tiap 3 jam).
- Jadwal di repo Public otomatis dimatikan GitHub setelah 60 hari tanpa commit. Aktifkan lagi lewat tab Actions.
- Server GitHub berada di luar negeri. Facebook bisa curiga melihat login dari IP asing, sehingga risiko checkpoint lebih tinggi.

### Langkah 6b — Scheduler VPS / laptop (alternatif, risiko lebih rendah)
Gunakan VPS di Indonesia atau komputer yang selalu menyala.
```bash
cd fbmp-deal-web/worker
cp .env.example .env        # lalu isi nilainya; PROFILE_DIR=./fb-profile, LOOP_MINUTES=20
npm install
npx playwright install --with-deps chromium
node scrape.js              # uji; hentikan dengan Ctrl+C
```
Agar tetap jalan setelah Terminal ditutup atau server restart:
```bash
npm install -g pm2
pm2 start scrape.js --name fbmp-worker
pm2 save && pm2 startup     # ikuti perintah yang ditampilkan
pm2 logs fbmp-worker        # lihat log
```
VPS tidak punya layar untuk login. Jalankan `npm run export-cookies` di laptop, lalu salin folder `fb-profile`
ke VPS (`scp -r fb-profile user@ip-vps:~/fbmp-deal-web/worker/`).
Pakai hanya **satu** scheduler, Actions atau VPS. Jika memakai VPS, matikan workflow di tab Actions → **Disable workflow**.

## 4. Memakai pemantauan grup FB
1. Pastikan akun bot sudah **bergabung** ke grup jual-beli yang ingin dipantau. Bot tidak bergabung otomatis.
2. Di menu **Filter**, centang **Grup FB yang aktif**. Filter baru sudah tercentang secara default.
3. Di putaran berikutnya, worker mengisi menu **Grup** dengan semua grup yang diikuti akun.
   Nonaktifkan grup yang bukan grup jual-beli agar giliran pengecekan lebih cepat.
4. Postingan tanpa harga yang jelas ("cek DM", "nego") dibuang kecuali Anda mencentang
   **Tampilkan juga postingan grup yang harganya tidak tercantum** di filter.
5. Kata blacklist mengenali bentuk negasi. Contohnya, "no minus" dan "tidak minus" **tidak** dianggap mengandung "minus".

Batasan:
- Dengan 6 grup per putaran tiap 30 menit, 60 grup selesai satu giliran dalam ±5 jam. Grup yang sangat ramai bisa
  terlewat sebagian postingannya. Atur `MAKS_GRUP_PER_PUTARAN` dan `JUMLAH_SCROLL_GRUP` di `scrape.yml` atau `.env`.
  Makin banyak grup per putaran, makin lama run-nya dan makin besar risiko akun dicurigai.
- Teks postingan panjang terpotong di "Lihat selengkapnya", karena bot tidak mengklik apa pun.
- Lokasi dan radius hanya berlaku untuk Marketplace. Untuk grup, lokasi ditentukan oleh grup mana yang Anda aktifkan.

## 5. Jika sesi Facebook habis
Dashboard akan menampilkan banner merah dan Telegram mengirim satu peringatan. Ulangi Langkah 3, lalu:
- GitHub Actions: perbarui Secret `FB_COOKIES` dengan isi `fb-cookies.b64.txt` yang baru.
- VPS: salin ulang folder `fb-profile`, lalu jalankan `pm2 restart fbmp-worker`.

## 6. Uji web di laptop
```bash
cd web
cp .env.example .env.local   # isi nilainya
npm install
npm run dev                  # buka http://localhost:3000
```

## Catatan
- Foto berasal dari CDN Facebook, dan link fotonya bisa kedaluwarsa setelah beberapa hari.
- Tampilan Facebook sering berubah. Jika jumlah "iklan terbaca" di log menjadi 0 padahal ada hasil, bagian `ambilKartu()` di `scrape.js` perlu disesuaikan.
- Bot hanya membaca halaman. Bot tidak mengklik, mengirim pesan, atau memposting apa pun.
