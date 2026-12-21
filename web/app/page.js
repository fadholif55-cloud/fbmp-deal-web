import Link from 'next/link';
import Nav from '@/components/Nav';
import ItemCard from '@/components/ItemCard';
import SubmitButton from '@/components/SubmitButton';
import { tandaiSemuaDilihat } from '@/app/actions';
import { wajibLogin } from '@/lib/auth';
import { db } from '@/lib/supabase';
import { waktuLengkap, waktuRelatif } from '@/lib/format';

export const dynamic = 'force-dynamic'; // selalu ambil data terbaru

const TAB = [
  { kunci: 'baru', label: 'Belum dilihat' },
  { kunci: 'favorit', label: 'Favorit' },
  { kunci: 'semua', label: 'Semua' },
];

export default async function Beranda({ searchParams }) {
  await wajibLogin();
  const sp = await searchParams;
  const tab = TAB.some((t) => t.kunci === sp?.tab) ? sp.tab : 'baru';
  const cari = String(sp?.q || '').trim();
  const sumber = ['marketplace', 'grup'].includes(sp?.sumber) ? sp.sumber : '';

  const supabase = db();
  let query = supabase.from('items').select('*').order('ditemukan_at', { ascending: false }).limit(120);
  if (tab === 'baru') query = query.eq('dilihat', false);
  if (tab === 'favorit') query = query.eq('favorit', true);
  if (sumber) query = query.eq('sumber', sumber);
  if (cari) query = query.ilike('judul', `%${cari.replace(/[%_]/g, '')}%`);

  const [{ data: items, error }, { data: runs }, { count: jumlahBaru }] = await Promise.all([
    query,
    supabase.from('runs').select('*').order('mulai_at', { ascending: false }).limit(1),
    supabase.from('items').select('id', { count: 'exact', head: true }).eq('dilihat', false),
  ]);
  const runTerakhir = runs?.[0];

  return (
    <>
      <Nav aktif="beranda" />
      <main className="mx-auto max-w-6xl px-4 py-4">
        <StatusScraper run={runTerakhir} />

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg bg-gray-100 p-1">
            {TAB.map((t) => (
              <Link
                key={t.kunci}
                href={`/?tab=${t.kunci}${sumber ? `&sumber=${sumber}` : ''}`}
                className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                  tab === t.kunci ? 'bg-white shadow-sm' : 'text-gray-600'
                }`}
              >
                {t.label}
                {t.kunci === 'baru' && jumlahBaru ? ` (${jumlahBaru})` : ''}
              </Link>
            ))}
          </div>
          {tab === 'baru' && jumlahBaru > 0 && (
            <form action={tandaiSemuaDilihat} className="ml-auto">
              <SubmitButton className="btn-garis py-2" konfirmasi="Tandai semua barang sebagai sudah dilihat?">
                Tandai semua dilihat
              </SubmitButton>
            </form>
          )}
        </div>

        <form className="mt-3 flex gap-2" action="/">
          <input type="hidden" name="tab" value={tab} />
          <input name="q" defaultValue={cari} placeholder="Cari judul…" className="input" aria-label="Cari judul" />
          <select name="sumber" defaultValue={sumber} className="input w-auto" aria-label="Sumber">
            <option value="">Semua sumber</option>
            <option value="marketplace">Marketplace</option>
            <option value="grup">Grup FB</option>
          </select>
          <button className="btn-garis">Cari</button>
        </form>

        {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">Gagal memuat data: {error.message}</p>}

        {items?.length ? (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {items.map((item) => (
              <ItemCard key={item.id} item={item} />
            ))}
          </div>
        ) : (
          !error && (
            <div className="mt-10 text-center text-gray-500">
              <p>Belum ada barang di sini.</p>
              <p className="mt-1 text-sm">
                Pastikan ada filter aktif di halaman{' '}
                <Link href="/filters" className="text-emerald-700 underline">Filter</Link>.
              </p>
            </div>
          )
        )}
      </main>
    </>
  );
}

function StatusScraper({ run }) {
  if (!run) {
    return (
      <p className="rounded-lg bg-gray-100 p-3 text-sm text-gray-600">
        Scraper belum pernah berjalan.
      </p>
    );
  }
  const warna = {
    ok: 'bg-emerald-50 text-emerald-800',
    berjalan: 'bg-blue-50 text-blue-800',
    sesi_invalid: 'bg-red-50 text-red-800',
    error: 'bg-amber-50 text-amber-800',
  }[run.status] || 'bg-gray-100 text-gray-700';
  const teks = {
    ok: `Pengecekan terakhir ${waktuRelatif(run.selesai_at || run.mulai_at)}, ${run.jumlah_baru} barang baru.`,
    berjalan: `Scraper sedang berjalan (mulai ${waktuRelatif(run.mulai_at)}).`,
    sesi_invalid: `Sesi Facebook tidak valid: ${run.pesan}. Login ulang dan perbarui cookie.`,
    error: `Pengecekan terakhir gagal: ${run.pesan}`,
  }[run.status];

  return (
    <p className={`rounded-lg p-3 text-sm ${warna}`} title={waktuLengkap(run.mulai_at)}>
      {teks}
    </p>
  );
}
