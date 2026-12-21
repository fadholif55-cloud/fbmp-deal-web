/**
 * scrape.js — Worker pencari barang murah: FB Marketplace + Grup FB
 *
 * Alur satu putaran:
 *   1. Ambil semua filter aktif dari Supabase.
 *   2. MARKETPLACE: untuk tiap filter (cari_marketplace), buka pencarian, scroll, baca kartu iklan.
 *   3. GRUP: (sekali sehari) ambil daftar grup yang diikuti akun. Lalu buka beberapa grup
 *      secara bergiliran, baca postingan terbaru, dan cocokkan dengan SEMUA filter sekaligus
 *      (satu grup cukup dibuka sekali, berapa pun jumlah keyword).
 *   4. Saring (harga, blacklist, keyword), simpan ke tabel items. ID yang sudah ada diabaikan.
 *   5. Barang yang benar-benar baru dikirim ke Telegram (jika diaktifkan).
 *
 * Mode jalan:
 *   - Sekali jalan (GitHub Actions / cron): LOOP_MINUTES kosong.
 *   - Terus-menerus (VPS/laptop):         LOOP_MINUTES=20
 *
 * Bot hanya MEMBACA halaman: tidak mengklik tombol, tidak berkomentar,
 * tidak mengirim pesan, tidak bergabung ke grup.
 */
require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const crypto = require('crypto');
const { chromium } = require('playwright');
const { createClient } = require('@supabase/supabase-js');

const env = process.env;
const SUMBER_RUN = env.GITHUB_ACTIONS ? 'github-actions' : 'vps';
const HEADLESS = (env.HEADLESS || 'true').toLowerCase() !== 'false';
const JUMLAH_SCROLL = Number(env.JUMLAH_SCROLL || 3);               // per pencarian Marketplace
const JUMLAH_SCROLL_GRUP = Number(env.JUMLAH_SCROLL_GRUP || 4);     // per grup
const MAKS_GRUP_PER_PUTARAN = Number(env.MAKS_GRUP_PER_PUTARAN || 8);
const MAKS_NOTIF_PER_PUTARAN = Number(env.MAKS_NOTIF_PER_PUTARAN || 20);
const SINKRON_GRUP_TIAP_JAM = Number(env.SINKRON_GRUP_TIAP_JAM || 24);

if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error('SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib diisi.');
  process.exit(1);
}
if (!env.PROFILE_DIR && !env.FB_COOKIES) {
  console.error('Isi PROFILE_DIR (VPS) atau FB_COOKIES (GitHub Actions).');
  process.exit(1);
}

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

// ================================================================ utilitas
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const acak = (min, max) => Math.random() * (max - min) + min;
const acakInt = (min, max) => Math.floor(acak(min, max + 1));
const jeda = (minDetik, maxDetik) => sleep(acak(minDetik, maxDetik) * 1000);
const log = (...a) => console.log(new Date().toISOString(), ...a);
const normal = (s) => (s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

class SesiTidakValid extends Error {}

// ================================================================ harga
const POLA_HARGA = /^\s*(rp|idr|us\$|\$|€|£|gratis|free)/i;

/** Harga dari kartu Marketplace: 'Rp1.500.000' -> 1500000, 'Gratis' -> 0. */
function parseHarga(teks) {
  if (!teks) return null;
  let t = teks.trim().toLowerCase();
  if (t.startsWith('gratis') || t.startsWith('free')) return 0;
  t = t.replace(/[.,]\d{1,2}$/, ''); // buang desimal (mis. $25.99); ribuan Rupiah selalu 3 digit
  const digit = t.replace(/\D/g, '');
  return digit ? Number(digit) : null;
}

/**
 * Tebak harga dari teks bebas postingan grup.
 * Dikenali: "Rp 1.500.000", "harga: 1,5jt", "1.5 juta", "850rb", "750k", "hrg 2.300.000".
 * Angka tanpa penanda (mis. "64gb", "2019") diabaikan.
 */
function hargaDariTeks(teks) {
  if (!teks) return null;
  const t = teks.toLowerCase().replace(/\u00a0/g, ' ');
  const re =
    /(harga|hrg|price|rp\.?|idr)?\s*:?\s*(?:rp\.?\s*)?(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d{1,2})?)\s*(jt|juta|rb|ribu|k)?(?![\p{L}\p{N}])/giu;
  const kandidat = [];
  let m;
  while ((m = re.exec(t))) {
    const [, awalan, angka, satuan] = m;
    if (!awalan && !satuan) continue;
    let nilai;
    if (satuan === 'jt' || satuan === 'juta') {
      nilai = parseFloat(angka.replace(',', '.')) * 1_000_000;
    } else if (satuan) {
      nilai = parseFloat(angka.replace(',', '.')) * 1_000;
    } else {
      nilai = Number(angka.replace(/[.,]/g, ''));
      if (nilai < 1000) nilai *= 1000; // "rp 150" lazim berarti 150 ribu
    }
    if (!Number.isFinite(nilai) || nilai < 1000) continue;
    const prioritas = /harga|hrg|price/.test(awalan || '') ? 0 : awalan ? 1 : 2;
    kandidat.push({ nilai: Math.round(nilai), prioritas, posisi: m.index });
  }
  if (!kandidat.length) return null;
  kandidat.sort((a, b) => a.prioritas - b.prioritas || a.posisi - b.posisi);
  return kandidat[0].nilai;
}

// ================================================================ filter lokal
const NEGASI = '(?:no|non|tidak|tdk|tanpa|bukan|gak|ga|nggak|ngga|anti|free)';

/** Cek kata utuh di teks. "no minus" / "tidak minus" TIDAK dihitung sebagai "minus". */
function adaKataBlacklist(teks, kata) {
  const k = escapeRegex(normal(kata));
  if (!k) return false;
  const re = new RegExp(
    `(?<!(?:^|[^\\p{L}\\p{N}])${NEGASI}[\\s\\-.]+)(?<![\\p{L}\\p{N}])${k}(?![\\p{L}\\p{N}])`,
    'u'
  );
  return re.test(teks);
}

/**
 * Kembalikan alasan ditolak (string) atau null jika lolos.
 * `teksCek` = judul (Marketplace) atau seluruh isi postingan (grup).
 */
function alasanDitolak(item, f, teksCek, dariGrup = false) {
  const teks = normal(teksCek);
  if (!teks) return 'teks kosong';

  // Keyword: untuk grup selalu wajib, karena feed grup berisi semua jenis postingan
  if (f.wajib_keyword_di_judul || dariGrup) {
    const hilang = normal(f.keyword).split(' ').filter((k) => k && !teks.includes(k));
    if (hilang.length) return `tanpa "${hilang.join(' ')}"`;
  }

  const adaBatasHarga = f.harga_min != null || f.harga_max != null;
  if (item.harga == null) {
    if (adaBatasHarga && !(dariGrup && f.grup_tanpa_harga)) return 'harga tidak terbaca';
  } else {
    if (f.harga_min != null && item.harga < f.harga_min) return 'di bawah harga min';
    if (f.harga_max != null && item.harga > f.harga_max) return 'di atas harga max';
  }

  for (const kata of f.blacklist || []) {
    if (adaKataBlacklist(teks, kata)) return `blacklist "${kata}"`;
  }
  return null;
}

// ================================================================ browser
function bacaCookies() {
  const raw = env.FB_COOKIES.trim();
  const json = raw.startsWith('[') ? raw : Buffer.from(raw, 'base64').toString('utf8');
  return JSON.parse(json);
}

async function bukaBrowser() {
  const opsi = {
    headless: HEADLESS,
    locale: 'id-ID',
    timezoneId: 'Asia/Jakarta',
    viewport: { width: acakInt(1280, 1440), height: acakInt(800, 900) },
  };
  const args = ['--disable-blink-features=AutomationControlled'];

  let ctx;
  let browser = null;
  if (env.PROFILE_DIR) {
    // Mode VPS/laptop: profil permanen, cookie diperbarui otomatis oleh Facebook
    ctx = await chromium.launchPersistentContext(env.PROFILE_DIR, { ...opsi, args });
  } else {
    // Mode GitHub Actions: browser bersih + cookie dari Secret
    browser = await chromium.launch({ headless: HEADLESS, args });
    ctx = await browser.newContext(opsi);
    await ctx.addCookies(bacaCookies());
  }

  const page = ctx.pages()[0] || (await ctx.newPage());

  // Mode headless menandai dirinya "HeadlessChrome" di user agent; ganti ke "Chrome" biasa
  const ua = await page.evaluate(() => navigator.userAgent);
  if (ua.includes('Headless')) {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.setUserAgentOverride', {
      userAgent: ua.replace('HeadlessChrome', 'Chrome'),
      acceptLanguage: 'id-ID,id;q=0.9,en;q=0.8',
    });
  }

  const tutup = async () => {
    await ctx.close().catch(() => {});
    if (browser) await browser.close().catch(() => {});
  };
  return { page, tutup };
}

async function cekSesi(page) {
  const url = page.url().toLowerCase();
  if (url.includes('checkpoint')) throw new SesiTidakValid('Akun kena checkpoint Facebook.');
  if (url.includes('/login') || (await page.locator('input[name="email"]').count()) > 0) {
    throw new SesiTidakValid('Sesi Facebook habis / belum login.');
  }
}

/** Satu putaran scroll: beberapa langkah kecil dengan jeda acak, sesekali scroll balik. */
async function scrollSekali(page) {
  const langkah = acakInt(3, 6);
  for (let j = 0; j < langkah; j++) {
    await page.mouse.wheel(0, acakInt(250, 550));
    await jeda(0.3, 0.9);
  }
  if (Math.random() < 0.3) await page.mouse.wheel(0, -acakInt(100, 300));
  await jeda(1.5, 3.5);
}

async function scrollNatural(page, kali) {
  await page.mouse.move(acakInt(300, 900), acakInt(300, 600));
  for (let i = 0; i < kali; i++) await scrollSekali(page);
}

// ================================================================ MARKETPLACE
function buatUrlMarketplace(f) {
  const p = new URLSearchParams({ query: f.keyword, sortBy: 'creation_time_descend', exact: 'false' });
  if (f.harga_min != null) p.set('minPrice', String(f.harga_min));
  if (f.harga_max != null) p.set('maxPrice', String(f.harga_max));
  if (f.radius_km) p.set('radius', String(f.radius_km));
  const lokasi = encodeURIComponent((f.lokasi || 'jakarta').trim());
  return `https://www.facebook.com/marketplace/${lokasi}/search?${p}`;
}

/** Dijalankan DI DALAM browser: ambil semua kartu iklan Marketplace. */
function ambilKartu() {
  const hasil = [];
  const sudah = new Set();
  for (const a of document.querySelectorAll('a[href*="/marketplace/item/"]')) {
    const m = a.href.match(/\/marketplace\/item\/(\d+)/);
    if (!m || sudah.has(m[1])) continue;
    sudah.add(m[1]);
    const img = a.querySelector('img');
    const baris = (a.innerText || '').split('\n').map((s) => s.trim()).filter(Boolean);
    hasil.push({ id: m[1], baris, foto: img ? img.src : null });
  }
  return hasil;
}

/** Kartu biasanya berisi: harga, (harga coret), judul, lokasi. */
function kartuKeItem(k, f) {
  const harga = k.baris.filter((b) => POLA_HARGA.test(b));
  const lain = k.baris.filter((b) => !POLA_HARGA.test(b));
  return {
    id: k.id,
    sumber: 'marketplace',
    filter_id: f.id,
    keyword: f.keyword,
    judul: lain[0] || '',
    lokasi: lain[1] || null,
    harga: harga.length ? parseHarga(harga[0]) : null,
    foto_url: k.foto,
    url: `https://www.facebook.com/marketplace/item/${k.id}/`,
    grup_nama: null,
    teks: null,
  };
}

async function cariMarketplace(page, f) {
  log(`[MP] Cari "${f.keyword}" di ${f.lokasi}`);
  await page.goto(buatUrlMarketplace(f), { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await jeda(3, 6);
  await cekSesi(page);

  try {
    await page.waitForSelector('a[href*="/marketplace/item/"]', { timeout: 20_000 });
  } catch {
    log(`  tidak ada iklan untuk "${f.keyword}"`);
    return [];
  }
  await scrollNatural(page, JUMLAH_SCROLL);
  const kartu = await page.evaluate(ambilKartu);

  const lolos = [];
  for (const k of kartu) {
    const item = kartuKeItem(k, f);
    if (!alasanDitolak(item, f, item.judul)) lolos.push(item);
  }
  log(`  ${kartu.length} iklan terbaca, ${lolos.length} lolos filter`);
  return lolos;
}

// ================================================================ GRUP
const BUKAN_GRUP = new Set(['feed', 'discover', 'joins', 'create', 'notifications', 'search', 'you', 'browse', 'category']);

async function ambilPengaturan(kunci) {
  const { data } = await supabase.from('pengaturan').select('nilai').eq('kunci', kunci).maybeSingle();
  return data ? data.nilai : null;
}

async function simpanPengaturan(kunci, nilai) {
  await supabase.from('pengaturan').upsert({ kunci, nilai, diubah_at: new Date().toISOString() });
}

/** Dijalankan DI DALAM browser: ambil link semua grup di halaman "Grup Anda". */
function ambilDaftarGrup(bukanGrup) {
  const hasil = {};
  const area = document.querySelector('[role="main"]') || document;
  for (const a of area.querySelectorAll('a[href*="/groups/"]')) {
    const m = a.href.match(/facebook\.com\/groups\/([^/?#]+)\/?(?:[?#]|$)/);
    if (!m || bukanGrup.includes(m[1])) continue;
    const nama = ((a.innerText || a.getAttribute('aria-label') || '').split('\n')[0] || '').trim();
    if (!hasil[m[1]] || nama.length > hasil[m[1]].length) hasil[m[1]] = nama;
  }
  return Object.entries(hasil).map(([id, nama]) => ({ id, nama }));
}

/** Ambil daftar grup yang diikuti akun, maksimal sekali per SINKRON_GRUP_TIAP_JAM. */
async function sinkronGrupJikaPerlu(page) {
  const terakhir = await ambilPengaturan('sinkron_grup_at');
  const umurJam = terakhir ? (Date.now() - new Date(terakhir).getTime()) / 3_600_000 : Infinity;
  if (umurJam < SINKRON_GRUP_TIAP_JAM) return;

  log('[GRUP] Mengambil daftar grup yang diikuti akun');
  await page.goto('https://www.facebook.com/groups/joins/?nav_source=tab', {
    waitUntil: 'domcontentloaded',
    timeout: 60_000,
  });
  await jeda(3, 6);
  await cekSesi(page);
  await scrollNatural(page, 6);

  const daftar = await page.evaluate(ambilDaftarGrup, [...BUKAN_GRUP]);
  if (daftar.length) {
    const baris = daftar.map((g) => ({
      id: g.id,
      nama: g.nama || g.id,
      url: `https://www.facebook.com/groups/${g.id}/`,
      asal: 'sinkron',
    }));
    // ignoreDuplicates: grup yang sudah ada (termasuk yang Anda nonaktifkan) tidak diubah
    const { data } = await supabase.from('grup').upsert(baris, { onConflict: 'id', ignoreDuplicates: true }).select();
    log(`  ${daftar.length} grup terbaca, ${(data || []).length} grup baru ditambahkan`);
  } else {
    log('  tidak ada grup terbaca (tampilan FB mungkin berubah)');
  }
  await simpanPengaturan('sinkron_grup_at', new Date().toISOString());
  await jeda(5, 12);
}

/**
 * Dijalankan DI DALAM browser pada satu postingan feed.
 * Ambil ID (Marketplace / postingan), teks, dan foto.
 */
function bacaPost(el) {
  const hrefs = [...el.querySelectorAll('a')].map((a) => a.getAttribute('href') || '');
  let mpId = null;
  let postId = null;
  for (const h of hrefs) {
    let m;
    if (!mpId && (m = h.match(/\/marketplace\/item\/(\d+)/))) mpId = m[1];
    if (!postId && (m = h.match(/\/groups\/[^/]+\/(?:posts|permalink)\/(\d+)/) || h.match(/[?&](?:story_fbid|multi_permalinks)=(\d+)/))) {
      postId = m[1];
    }
  }
  const adaLinkKosong = hrefs.some((h) => h === '#' || h === '');

  const SAMPAH = /^(suka|komentari|bagikan|kirim|balas|like|comment|share|reply|send|lihat selengkapnya|see more|ikuti|follow|·|\d+\s*(komentar|comments?|kali dibagikan|shares?|suka|likes?))$/i;
  const semuaBaris = (el.innerText || '').split('\n').map((s) => s.trim()).filter(Boolean);
  const pesan = el.querySelector(
    '[data-ad-rendering-role="story_message"], [data-ad-preview="message"], [data-ad-comet-preview="message"]'
  );
  let teks;
  if (pesan) {
    // Postingan jualan: judul & harga sering di luar kotak pesan, jadi tambahkan baris harga
    const barisHarga = semuaBaris.filter((b) => /^(rp|idr)\s?\d/i.test(b)).slice(0, 1);
    teks = [...barisHarga, pesan.innerText || ''].join('\n');
  } else {
    teks = semuaBaris.filter((b) => !SAMPAH.test(b)).join('\n');
  }

  const img = [...el.querySelectorAll('img')].find(
    (i) => /scontent|fbcdn/.test(i.src) && Math.max(i.naturalWidth || 0, i.width || 0) >= 150
  );
  return { mpId, postId, adaLinkKosong, teks: teks.trim().slice(0, 3000), foto: img ? img.src : null };
}

/** Scroll feed grup sambil membaca postingan sedikit demi sedikit. */
async function bacaFeedGrup(page) {
  const FEED = 'div[role="feed"] > div';
  const hasil = new Map();
  let mulai = 0;
  await page.mouse.move(acakInt(300, 900), acakInt(300, 600));

  for (let putaran = 0; putaran <= JUMLAH_SCROLL_GRUP; putaran++) {
    const n = await page.locator(FEED).count();
    for (let i = mulai; i < n; i++) {
      const el = page.locator(FEED).nth(i);
      let info = await el.evaluate(bacaPost).catch(() => null);
      if (!info || info.teks.length < 10) continue;

      // Link waktu postingan baru berisi alamat asli setelah disorot mouse (hover saja, tanpa klik)
      if (!info.postId && !info.mpId && info.adaLinkKosong) {
        const kosong = el.locator('a[href="#"]');
        const jml = Math.min(await kosong.count(), 2);
        for (let j = 0; j < jml; j++) await kosong.nth(j).hover({ timeout: 2000 }).catch(() => {});
        await jeda(0.3, 0.7);
        info = (await el.evaluate(bacaPost).catch(() => null)) || info;
      }
      const kunci = info.mpId || info.postId || info.teks.slice(0, 200);
      if (!hasil.has(kunci)) hasil.set(kunci, info);
    }
    // Dua postingan terakhir dibaca ulang, karena bisa jadi belum selesai dimuat
    mulai = Math.max(0, n - 2);
    if (putaran < JUMLAH_SCROLL_GRUP) await scrollSekali(page);
  }
  return [...hasil.values()];
}

function postKeItem(p, grup) {
  const baris = p.teks.split('\n').map((s) => s.trim()).filter(Boolean);
  const judul = (baris.find((b) => !/^(rp|idr)\s?\d/i.test(b)) || baris[0] || '').slice(0, 140);
  let id;
  let url;
  if (p.mpId) {
    // Postingan grup yang juga iklan Marketplace: pakai ID yang sama agar tidak dobel
    id = p.mpId;
    url = `https://www.facebook.com/marketplace/item/${p.mpId}/`;
  } else if (p.postId) {
    id = `g_${p.postId}`;
    url = `https://www.facebook.com/groups/${grup.id}/posts/${p.postId}/`;
  } else {
    id = 'g_h_' + crypto.createHash('sha1').update(grup.id + p.teks.slice(0, 300)).digest('hex').slice(0, 20);
    url = `https://www.facebook.com/groups/${grup.id}/`;
  }
  return {
    id,
    sumber: 'grup',
    grup_nama: grup.nama || grup.id,
    judul,
    teks: p.teks.slice(0, 2000),
    harga: hargaDariTeks(p.teks),
    lokasi: null,
    foto_url: p.foto,
    url,
  };
}

async function cekGrup(page, grup, filters) {
  log(`[GRUP] ${grup.nama || grup.id}`);
  await page.goto(`https://www.facebook.com/groups/${encodeURIComponent(grup.id)}/?sorting_setting=CHRONOLOGICAL`, {
    waitUntil: 'domcontentloaded',
    timeout: 60_000,
  });
  await jeda(3, 6);
  await cekSesi(page);

  // Perbarui nama grup dari judul tab, mis. "(3) Jual Beli HP Jakarta | Facebook"
  const nama = (await page.title()).replace(/^\(\d+\)\s*/, '').replace(/\s*\|\s*Facebook\s*$/i, '').trim();
  const update = { terakhir_dicek_at: new Date().toISOString() };
  if (nama && nama.toLowerCase() !== 'facebook') update.nama = nama;
  await supabase.from('grup').update(update).eq('id', grup.id);
  grup.nama = update.nama || grup.nama;

  try {
    await page.waitForSelector('div[role="feed"]', { timeout: 20_000 });
  } catch {
    log('  feed tidak muncul (belum jadi anggota / grup ditutup?)');
    return [];
  }

  const posts = await bacaFeedGrup(page);
  const lolos = [];
  for (const p of posts) {
    const dasar = postKeItem(p, grup);
    // Cocokkan dengan semua filter; ambil filter pertama yang cocok
    for (const f of filters) {
      if (!alasanDitolak(dasar, f, `${dasar.judul}\n${dasar.teks}`, true)) {
        lolos.push({ ...dasar, filter_id: f.id, keyword: f.keyword });
        break;
      }
    }
  }
  log(`  ${posts.length} postingan terbaca, ${lolos.length} lolos filter`);
  return lolos;
}

// ================================================================ database
/** Simpan item; yang ID-nya sudah ada diabaikan. Kembalikan hanya baris yang baru. */
async function simpanBaru(items) {
  if (!items.length) return [];
  const unik = [...new Map(items.map((i) => [i.id, i])).values()];
  const { data, error } = await supabase
    .from('items')
    .upsert(unik, { onConflict: 'id', ignoreDuplicates: true })
    .select();
  if (error) throw new Error(`Gagal simpan ke Supabase: ${error.message}`);
  return data || [];
}

// ================================================================ telegram
const escapeHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const rupiah = (n) => (n == null ? 'tidak tercantum' : n === 0 ? 'Gratis' : 'Rp' + n.toLocaleString('id-ID'));

async function telegram(metode, body) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return false;
  for (let coba = 0; coba < 3; coba++) {
    const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${metode}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, parse_mode: 'HTML', ...body }),
    }).catch((e) => ({ ok: false, status: 0, json: async () => ({ description: e.message }) }));
    if (res.ok) return true;
    const info = await res.json().catch(() => ({}));
    if (res.status === 429) {
      await sleep(((info.parameters && info.parameters.retry_after) || 5) * 1000 + 500);
      continue;
    }
    log(`  Telegram ${metode} gagal: ${res.status} ${info.description || ''}`);
    return false;
  }
  return false;
}

async function kirimItem(item) {
  const asal = item.sumber === 'grup' ? `👥 Grup: ${escapeHtml(item.grup_nama)}` : `📍 ${escapeHtml(item.lokasi || '-')}`;
  const linkDashboard = env.DASHBOARD_URL ? `\n📋 <a href="${escapeHtml(env.DASHBOARD_URL)}">Buka dashboard</a>` : '';
  const caption =
    `🛒 <b>${escapeHtml(item.judul)}</b>\n` +
    `💰 ${rupiah(item.harga)}\n` +
    `${asal}\n` +
    `🔎 ${escapeHtml(item.keyword)}\n` +
    `🔗 <a href="${escapeHtml(item.url)}">Lihat di Facebook</a>` +
    linkDashboard;
  if (item.foto_url && (await telegram('sendPhoto', { photo: item.foto_url, caption }))) return;
  await telegram('sendMessage', { text: caption, disable_web_page_preview: true });
}

/** Kirim notifikasi dengan batas per putaran, sisanya diringkas jadi satu pesan. */
function pembatasNotif() {
  let terkirim = 0;
  let dilewati = 0;
  return {
    async kirim(items) {
      for (const item of items) {
        if (terkirim >= MAKS_NOTIF_PER_PUTARAN) {
          dilewati++;
          continue;
        }
        await kirimItem(item);
        terkirim++;
        await sleep(1200); // batas aman Telegram
      }
    },
    async ringkasan() {
      if (dilewati) {
        const link = env.DASHBOARD_URL ? ` <a href="${escapeHtml(env.DASHBOARD_URL)}">Lihat di dashboard</a>` : '';
        await telegram('sendMessage', { text: `➕ ${dilewati} barang baru lainnya.${link}`, disable_web_page_preview: true });
      }
    },
  };
}

// ================================================================ satu putaran
async function satuPutaran() {
  const { data: runSebelum } = await supabase
    .from('runs').select('status').neq('status', 'berjalan')
    .order('mulai_at', { ascending: false }).limit(1);
  const { data: run, error: runErr } = await supabase.from('runs').insert({ sumber: SUMBER_RUN }).select().single();
  if (runErr || !run) throw new Error('Gagal insert ke tabel runs: ' + (runErr?.message || 'data null'));
  const selesai = (status, jumlah_baru, pesan) =>
    supabase.from('runs')
      .update({ status, jumlah_baru, pesan, selesai_at: new Date().toISOString() })
      .eq('id', run.id);

  const { data: filters, error } = await supabase.from('filters').select('*').eq('aktif', true).order('id');
  if (error) {
    await selesai('error', 0, error.message);
    throw new Error(error.message);
  }
  if (!filters.length) {
    log('Tidak ada filter aktif. Tambahkan lewat halaman Filter di web.');
    await selesai('ok', 0, 'tidak ada filter aktif');
    return true;
  }
  const filterMp = filters.filter((f) => f.cari_marketplace !== false);
  const filterGrup = filters.filter((f) => f.cari_grup);

  const { page, tutup } = await bukaBrowser();
  const notif = pembatasNotif();
  let totalBaru = 0;
  const proses = async (lolos) => {
    const baru = await simpanBaru(lolos);
    totalBaru += baru.length;
    log(`  ${baru.length} barang baru disimpan`);
    await notif.kirim(baru);
  };

  try {
    // ---- Marketplace (urutan filter diacak agar pola akses tidak selalu sama)
    for (const f of filterMp.sort(() => Math.random() - 0.5)) {
      try {
        await proses(await cariMarketplace(page, f));
      } catch (e) {
        if (e instanceof SesiTidakValid) throw e;
        log(`  Error Marketplace "${f.keyword}": ${e.message}`);
      }
      await jeda(8, 20);
    }

    // ---- Grup FB
    if (filterGrup.length) {
      try {
        await sinkronGrupJikaPerlu(page);
      } catch (e) {
        if (e instanceof SesiTidakValid) throw e;
        log(`  Gagal sinkron grup: ${e.message}`);
      }
      // Bergiliran: grup yang paling lama belum dicek didahulukan
      const { data: daftarGrup } = await supabase
        .from('grup').select('*').eq('aktif', true)
        .order('terakhir_dicek_at', { ascending: true, nullsFirst: true })
        .limit(MAKS_GRUP_PER_PUTARAN);
      for (const g of daftarGrup || []) {
        try {
          await proses(await cekGrup(page, g, filterGrup));
        } catch (e) {
          if (e instanceof SesiTidakValid) throw e;
          log(`  Error grup "${g.nama || g.id}": ${e.message}`);
        }
        await jeda(8, 20);
      }
    }

    await notif.ringkasan();
    await selesai('ok', totalBaru, null);
    log(`Selesai. ${totalBaru} barang baru.`);
    return true;
  } catch (e) {
    if (e instanceof SesiTidakValid) {
      log(`SESI TIDAK VALID: ${e.message}`);
      await selesai('sesi_invalid', totalBaru, e.message);
      // Kirim peringatan sekali saja, bukan setiap putaran
      if (!runSebelum?.length || runSebelum[0].status !== 'sesi_invalid') {
        await telegram('sendMessage', {
          text: `⚠️ <b>Bot FB berhenti</b>\n${escapeHtml(e.message)}\nLogin ulang dengan <code>npm run export-cookies</code> lalu perbarui sesi.`,
        });
      }
      return false;
    }
    await selesai('error', totalBaru, e.message);
    throw e;
  } finally {
    await tutup();
  }
}

// ================================================================ main
if (require.main === module) {
  (async () => {
    const loopMenit = Number(env.LOOP_MINUTES || 0);

    if (!loopMenit) {
      // Mode sekali jalan (GitHub Actions): jeda awal acak agar jam akses bervariasi
      const tunggu = acak(0, Number(env.START_DELAY_MAX_SEC || 90));
      log(`Mulai dalam ${tunggu.toFixed(0)} detik`);
      await sleep(tunggu * 1000);
      const ok = await satuPutaran().catch((e) => { log('Gagal:', e.message); return false; });
      process.exit(ok ? 0 : 1);
    }

    // Mode terus-menerus (VPS/laptop)
    log(`Mode loop: tiap ±${loopMenit} menit`);
    for (;;) {
      await satuPutaran().catch((e) => log('Gagal:', e.message));
      const menit = loopMenit * acak(0.8, 1.3); // interval acak ±20–30%
      log(`Putaran berikut dalam ${menit.toFixed(1)} menit`);
      await sleep(menit * 60_000);
    }
  })();
}

// Untuk pengujian
module.exports = { parseHarga, hargaDariTeks, adaKataBlacklist, alasanDitolak };
