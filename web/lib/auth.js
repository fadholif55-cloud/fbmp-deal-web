// Login sederhana berbasis satu password (APP_PASSWORD).
// Setelah login, browser menyimpan cookie httpOnly berisi HMAC(password, AUTH_SECRET).
// Mengganti APP_PASSWORD atau AUTH_SECRET otomatis mengeluarkan semua perangkat.
import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

const NAMA_COOKIE = 'fbmp_sesi';
const MASA_BERLAKU_DETIK = 60 * 60 * 24 * 30; // 30 hari

function tokenSah() {
  const pw = process.env.APP_PASSWORD;
  const secret = process.env.AUTH_SECRET;
  if (!pw || !secret) throw new Error('APP_PASSWORD dan AUTH_SECRET belum diisi');
  return crypto.createHmac('sha256', secret).update(pw).digest('hex');
}

// Bandingkan dua string tanpa membocorkan info lewat waktu proses
function samaPersis(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

export function passwordBenar(input) {
  return samaPersis(input, process.env.APP_PASSWORD || crypto.randomUUID());
}

export async function sudahLogin() {
  const nilai = (await cookies()).get(NAMA_COOKIE)?.value;
  return Boolean(nilai) && samaPersis(nilai, tokenSah());
}

// Panggil di awal setiap halaman & server action yang dilindungi
export async function wajibLogin() {
  if (!(await sudahLogin())) redirect('/login');
}

export async function buatSesi() {
  (await cookies()).set(NAMA_COOKIE, tokenSah(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: MASA_BERLAKU_DETIK,
  });
}

export async function hapusSesi() {
  (await cookies()).delete(NAMA_COOKIE);
}
