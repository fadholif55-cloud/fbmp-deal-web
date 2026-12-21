import Nav from '@/components/Nav';
import SubmitButton from '@/components/SubmitButton';
import { mintaSinkronGrup, setSemuaGrup, tambahGrup, toggleGrup } from '@/app/actions';
import { wajibLogin } from '@/lib/auth';
import { db } from '@/lib/supabase';
import { waktuLengkap, waktuRelatif } from '@/lib/format';

export const dynamic = 'force-dynamic';

const PESAN_GALAT = {
  link: 'Link grup tidak dikenali. Contoh: https://www.facebook.com/groups/jualbelihpjakarta',
  simpan: 'Gagal menyimpan grup. Coba lagi.',
};

export default async function GrupPage({ searchParams }) {
  await wajibLogin();
  const sp = await searchParams;
  const supabase = db();
  const [{ data: grup, error }, { data: sinkron }] = await Promise.all([
    supabase.from('grup').select('*').order('aktif', { ascending: false }).order('nama'),
    supabase.from('pengaturan').select('nilai').eq('kunci', 'sinkron_grup_at').maybeSingle(),
  ]);
  const jumlahAktif = grup?.filter((g) => g.aktif).length || 0;

  return (
    <>
      <Nav aktif="grup" />
      <main className="mx-auto grid max-w-6xl gap-6 px-4 py-4 lg:grid-cols-[380px_1fr]">
        <section className="space-y-4">
          <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-gray-200">
            <h1 className="text-lg font-bold">Grup yang saya ikuti</h1>
            <p className="mt-1 text-sm text-gray-600">
              Bot mengambil daftar grup dari akun Facebook-nya sekali sehari.
              Sinkron terakhir: <b>{sinkron?.nilai ? waktuRelatif(sinkron.nilai) : 'menunggu putaran berikutnya'}</b>.
            </p>
            {sp?.sinkron && (
              <p className="mt-2 rounded-lg bg-emerald-50 p-2 text-sm text-emerald-800">
                Daftar grup akan diambil ulang pada putaran scraper berikutnya.
              </p>
            )}
            <form action={mintaSinkronGrup} className="mt-3">
              <SubmitButton className="btn-garis w-full">Ambil ulang daftar grup</SubmitButton>
            </form>
          </div>

          <form action={tambahGrup} className="space-y-3 rounded-xl bg-white p-4 shadow-sm ring-1 ring-gray-200">
            <h2 className="font-bold">Tambah grup manual</h2>
            {sp?.ok && <p className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-800">Grup tersimpan.</p>}
            {sp?.galat && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{PESAN_GALAT[sp.galat]}</p>}
            <div>
              <label htmlFor="link" className="label">Link grup</label>
              <input id="link" name="link" required placeholder="https://www.facebook.com/groups/..." className="input" />
            </div>
            <div>
              <label htmlFor="nama" className="label">Nama (opsional)</label>
              <input id="nama" name="nama" placeholder="Jual Beli HP Jakarta" className="input" />
            </div>
            <p className="text-xs text-gray-500">Akun bot harus sudah menjadi anggota grup privat. Bot tidak bergabung otomatis.</p>
            <SubmitButton className="btn-utama w-full">Tambah grup</SubmitButton>
          </form>
        </section>

        <section>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-auto text-lg font-bold">
              Daftar grup <span className="text-sm font-normal text-gray-500">({jumlahAktif} aktif dari {grup?.length || 0})</span>
            </h2>
            {grup?.length > 0 && (
              <>
                <form action={setSemuaGrup}>
                  <input type="hidden" name="nilai" value="1" />
                  <SubmitButton className="btn-garis py-1.5">Aktifkan semua</SubmitButton>
                </form>
                <form action={setSemuaGrup}>
                  <input type="hidden" name="nilai" value="0" />
                  <SubmitButton className="btn-garis py-1.5" konfirmasi="Nonaktifkan semua grup?">Nonaktifkan semua</SubmitButton>
                </form>
              </>
            )}
          </div>
          <p className="mt-1 text-xs text-gray-500">
            Tiap putaran, bot memeriksa beberapa grup aktif secara bergiliran (yang paling lama belum dicek lebih dulu).
            Nonaktifkan grup yang bukan grup jual-beli agar giliran lebih cepat.
          </p>

          {error && <p className="mt-2 text-sm text-red-700">Gagal memuat: {error.message}</p>}
          {!grup?.length && !error && (
            <p className="mt-4 text-sm text-gray-500">
              Belum ada grup. Tunggu putaran scraper berikutnya (perlu minimal satu filter dengan sumber Grup), atau tambah manual.
            </p>
          )}

          <ul className="mt-3 divide-y divide-gray-100 overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-gray-200">
            {grup?.map((g) => (
              <li key={g.id} className="flex items-center gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <a href={g.url} target="_blank" rel="noopener noreferrer" className={`block truncate text-sm font-medium hover:underline ${g.aktif ? '' : 'text-gray-400'}`}>
                    {g.nama || g.id}
                  </a>
                  <p className="text-xs text-gray-500" title={g.terakhir_dicek_at ? waktuLengkap(g.terakhir_dicek_at) : ''}>
                    {g.terakhir_dicek_at ? `Dicek ${waktuRelatif(g.terakhir_dicek_at)}` : 'Belum pernah dicek'}
                    {g.asal === 'manual' ? ' · manual' : ''}
                  </p>
                </div>
                <form action={toggleGrup}>
                  <input type="hidden" name="id" value={g.id} />
                  <input type="hidden" name="nilai" value={g.aktif ? '0' : '1'} />
                  <SubmitButton
                    className={`btn py-1.5 ${g.aktif ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
                    aria-label={g.aktif ? `Nonaktifkan ${g.nama}` : `Aktifkan ${g.nama}`}
                  >
                    {g.aktif ? 'Aktif' : 'Nonaktif'}
                  </SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </>
  );
}
