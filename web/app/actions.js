'use server';
// Semua aksi tombol & form di dashboard. Berjalan di server,
// dan setiap aksi memeriksa login lebih dulu.
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db } from '@/lib/supabase';
import { buatSesi, hapusSesi, passwordBenar, wajibLogin } from '@/lib/auth';
import { keAngka } from '@/lib/format';

// ---------------------------------------------------------------- login
export async function login(formData) {
  const pw = String(formData.get('password') || '');
  if (!passwordBenar(pw)) {
    await new Promise((r) => setTimeout(r, 1500)); // perlambat tebak-tebakan password
    redirect('/login?salah=1');
  }
  await buatSesi();
  redirect('/');
}

export async function logout() {
  await hapusSesi();
  redirect('/login');
}

// ---------------------------------------------------------------- items
export async function setFavorit(formData) {
  await wajibLogin();
  const id = String(formData.get('id'));
  const nilai = formData.get('nilai') === '1';
  await db().from('items').update({ favorit: nilai }).eq('id', id);
  revalidatePath('/');
}

export async function setDilihat(formData) {
  await wajibLogin();
  const id = String(formData.get('id'));
  const nilai = formData.get('nilai') === '1';
  await db().from('items').update({ dilihat: nilai }).eq('id', id);
  revalidatePath('/');
}

export async function tandaiSemuaDilihat() {
  await wajibLogin();
  await db().from('items').update({ dilihat: true }).eq('dilihat', false);
  revalidatePath('/');
}

export async function hapusItem(formData) {
  await wajibLogin();
  await db().from('items').delete().eq('id', String(formData.get('id')));
  revalidatePath('/');
}

// ---------------------------------------------------------------- filters
export async function simpanFilter(formData) {
  await wajibLogin();
  const keyword = String(formData.get('keyword') || '').trim();
  if (!keyword) redirect('/filters?galat=keyword');

  let hargaMin = keAngka(formData.get('harga_min'));
  let hargaMax = keAngka(formData.get('harga_max'));
  if (hargaMin !== null && hargaMax !== null && hargaMin > hargaMax) {
    [hargaMin, hargaMax] = [hargaMax, hargaMin]; // tukar jika terbalik
  }

  const data = {
    keyword,
    lokasi: String(formData.get('lokasi') || 'jakarta').trim().toLowerCase() || 'jakarta',
    radius_km: keAngka(formData.get('radius_km')),
    harga_min: hargaMin,
    harga_max: hargaMax,
    blacklist: String(formData.get('blacklist') || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
    wajib_keyword_di_judul: formData.get('wajib_keyword_di_judul') === 'on',
    cari_marketplace: formData.get('cari_marketplace') === 'on',
    cari_grup: formData.get('cari_grup') === 'on',
    grup_tanpa_harga: formData.get('grup_tanpa_harga') === 'on',
    aktif: formData.get('aktif') === 'on',
  };
  if (!data.cari_marketplace && !data.cari_grup) redirect('/filters?galat=sumber');

  const id = keAngka(formData.get('id'));
  const q = id ? db().from('filters').update(data).eq('id', id) : db().from('filters').insert(data);
  const { error } = await q;
  if (error) redirect('/filters?galat=simpan');

  revalidatePath('/filters');
  redirect('/filters?ok=1');
}

export async function toggleFilter(formData) {
  await wajibLogin();
  const id = keAngka(formData.get('id'));
  await db().from('filters').update({ aktif: formData.get('nilai') === '1' }).eq('id', id);
  revalidatePath('/filters');
}

export async function hapusFilter(formData) {
  await wajibLogin();
  await db().from('filters').delete().eq('id', keAngka(formData.get('id')));
  revalidatePath('/filters');
}

// ---------------------------------------------------------------- grup
// Terima link lengkap (https://www.facebook.com/groups/jualbelihp/...) atau ID saja
function idDariLinkGrup(teks) {
  const t = String(teks || '').trim();
  const m = t.match(/facebook\.com\/groups\/([^/?#\s]+)/i);
  const id = m ? m[1] : t;
  return /^[\w.-]+$/.test(id) ? id : null;
}

export async function tambahGrup(formData) {
  await wajibLogin();
  const id = idDariLinkGrup(formData.get('link'));
  if (!id) redirect('/grup?galat=link');
  const nama = String(formData.get('nama') || '').trim() || id;
  const { error } = await db()
    .from('grup')
    .upsert({ id, nama, url: `https://www.facebook.com/groups/${id}/`, aktif: true, asal: 'manual' });
  if (error) redirect('/grup?galat=simpan');
  revalidatePath('/grup');
  redirect('/grup?ok=1');
}

export async function toggleGrup(formData) {
  await wajibLogin();
  await db()
    .from('grup')
    .update({ aktif: formData.get('nilai') === '1' })
    .eq('id', String(formData.get('id')));
  revalidatePath('/grup');
}

export async function setSemuaGrup(formData) {
  await wajibLogin();
  await db().from('grup').update({ aktif: formData.get('nilai') === '1' }).neq('id', '');
  revalidatePath('/grup');
}

// Hapus penanda waktu sinkron, sehingga worker mengambil ulang daftar grup di putaran berikutnya
export async function mintaSinkronGrup() {
  await wajibLogin();
  await db().from('pengaturan').upsert({ kunci: 'sinkron_grup_at', nilai: null, diubah_at: new Date().toISOString() });
  revalidatePath('/grup');
  redirect('/grup?sinkron=1');
}
