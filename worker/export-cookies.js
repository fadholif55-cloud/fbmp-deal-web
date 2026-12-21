/**
 * export-cookies.js
 * Jalankan SEKALI di laptop: `npm run export-cookies`
 *
 * 1. Browser terbuka -> login Facebook secara manual -> buka Marketplace.
 * 2. Tutup jendela browser.
 * 3. Script menyimpan:
 *    - folder ./fb-profile          -> dipakai langsung di VPS/laptop (PROFILE_DIR)
 *    - fb-cookies.json              -> cadangan, format Playwright
 *    - fb-cookies.b64.txt           -> isi untuk GitHub Secret FB_COOKIES
 *
 * PERINGATAN: file cookie = akses penuh ke akun Facebook Anda.
 * Jangan dikirim ke siapa pun dan jangan di-commit ke GitHub.
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const PROFILE_DIR = path.resolve(__dirname, 'fb-profile');

(async () => {
  const ctx = await chromium.launchPersistentContext(PROFILE_DIR, {
    headless: false,
    locale: 'id-ID',
    timezoneId: 'Asia/Jakarta',
    viewport: { width: 1280, height: 860 },
    args: ['--disable-blink-features=AutomationControlled'],
  });
  const page = ctx.pages()[0] || (await ctx.newPage());
  await page.goto('https://www.facebook.com/marketplace/');

  console.log('\n1. Login ke Facebook di jendela browser.');
  console.log('2. Buka Marketplace sampai daftar barang muncul.');
  console.log('3. TUTUP jendela browser untuk menyimpan sesi.\n');

  // Ambil cookie setiap 5 detik, karena setelah jendela ditutup cookie tidak bisa dibaca lagi
  let cookies = [];
  const timer = setInterval(async () => {
    try {
      cookies = (await ctx.cookies()).filter((c) => c.domain.includes('facebook.com'));
    } catch (_) {}
  }, 5000);

  await page.waitForEvent('close', { timeout: 0 });
  clearInterval(timer);
  try {
    cookies = (await ctx.cookies()).filter((c) => c.domain.includes('facebook.com'));
  } catch (_) {}
  await ctx.close().catch(() => {});

  if (!cookies.some((c) => c.name === 'c_user')) {
    console.error('Cookie login (c_user) tidak ditemukan. Pastikan sudah login sebelum menutup browser.');
    process.exit(1);
  }

  const json = JSON.stringify(cookies);
  fs.writeFileSync(path.join(__dirname, 'fb-cookies.json'), json);
  fs.writeFileSync(path.join(__dirname, 'fb-cookies.b64.txt'), Buffer.from(json).toString('base64'));

  console.log('Berhasil. Sesi tersimpan di:');
  console.log(' - worker/fb-profile/        (untuk VPS/laptop: PROFILE_DIR=./fb-profile)');
  console.log(' - worker/fb-cookies.b64.txt (salin isinya ke GitHub Secret FB_COOKIES)');
})();
