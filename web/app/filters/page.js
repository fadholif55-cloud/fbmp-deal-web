import Link from 'next/link';
import Nav from '@/components/Nav';
import SubmitButton from '@/components/SubmitButton';
import { hapusFilter, simpanFilter, toggleFilter } from '@/app/actions';
import { wajibLogin } from '@/lib/auth';
import { db } from '@/lib/supabase';
import { rupiah } from '@/lib/format';

export const dynamic = 'force-dynamic';

const PESAN_GALAT = {
  keyword: 'Keyword wajib diisi.',
  simpan: 'Gagal menyimpan filter. Coba lagi.',
  sumber: 'Pilih minimal satu sumber: Marketplace atau Grup.',
};

export default async function FilterPage({ searchParams }) {
  await wajibLogin();
  const sp = await searchParams;
  const { data: filters, error } = await db().from('filters').select('*').order('id');
  const sedangDiedit = filters?.find((f) => String(f.id) === String(sp?.edit));

  return (
    <>
      <Nav aktif="filter" />
      <main className="mx-auto grid max-w-6xl gap-6 px-4 py-4 lg:grid-cols-[380px_1fr]">
        <section>
          <h1 className="text-lg font-bold">{sedangDiedit ? 'Ubah filter' : 'Tambah filter'}</h1>
          {sp?.ok && <p className="mt-2 rounded-lg bg-emerald-50 p-2 text-sm text-emerald-800">Filter tersimpan.</p>}
          {sp?.galat && <p className="mt-2 rounded-lg bg-red-50 p-2 text-sm text-red-700">{PESAN_GALAT[sp.galat]}</p>}
          {/* key memaksa form di-reset saat berpindah filter yang diedit */}
          <FormFilter key={sedangDiedit?.id || 'baru'} f={sedangDiedit} />
        </section>

        <section>
          <h2 className="text-lg font-bold">Daftar filter</h2>
          {error && <p className="mt-2 text-sm text-red-700">Gagal memuat: {error.message}</p>}
          {!filters?.length && !error && (
            <p className="mt-2 text-sm text-gray-500">Belum ada filter. Tambahkan lewat form.</p>
          )}
          <ul className="mt-3 space-y-3">
            {filters?.map((f) => (
              <li key={f.id} className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-gray-200">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      {f.keyword}{' '}
                      <span className={`ml-1 rounded-full px-2 py-0.5 text-xs ${f.aktif ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-200 text-gray-600'}`}>
                        {f.aktif ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </p>
                    <p className="mt-1 text-sm text-gray-600">
                      {f.lokasi}{f.radius_km ? ` · ${f.radius_km} km` : ''} · {rupiah(f.harga_min ?? 0)} – {f.harga_max != null ? rupiah(f.harga_max) : 'tanpa batas'}
                    </p>
                    <p className="mt-1 text-xs text-gray-500">
                      Sumber: {[f.cari_marketplace !== false && 'Marketplace', f.cari_grup && 'Grup'].filter(Boolean).join(' + ')}
                    </p>
                    {f.blacklist?.length > 0 && (
                      <p className="mt-1 text-xs text-gray-500">Blacklist: {f.blacklist.join(', ')}</p>
                    )}
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link href={`/filters?edit=${f.id}`} className="btn-garis py-1.5">Ubah</Link>
                  <form action={toggleFilter}>
                    <input type="hidden" name="id" value={f.id} />
                    <input type="hidden" name="nilai" value={f.aktif ? '0' : '1'} />
                    <SubmitButton className="btn-garis py-1.5">{f.aktif ? 'Nonaktifkan' : 'Aktifkan'}</SubmitButton>
                  </form>
                  <form action={hapusFilter}>
                    <input type="hidden" name="id" value={f.id} />
                    <SubmitButton className="btn-garis py-1.5 text-red-600" konfirmasi={`Hapus filter "${f.keyword}"?`}>
                      Hapus
                    </SubmitButton>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </>
  );
}

function FormFilter({ f }) {
  return (
    <form action={simpanFilter} className="mt-3 space-y-4 rounded-xl bg-white p-4 shadow-sm ring-1 ring-gray-200">
      {f && <input type="hidden" name="id" value={f.id} />}

      <div>
        <label htmlFor="keyword" className="label">Kata kunci</label>
        <input id="keyword" name="keyword" required defaultValue={f?.keyword} placeholder="contoh: iphone 11" className="input" />
      </div>

      <div className="grid grid-cols-[1fr_110px] gap-3">
        <div>
          <label htmlFor="lokasi" className="label">Lokasi</label>
          <input id="lokasi" name="lokasi" defaultValue={f?.lokasi ?? 'jakarta'} placeholder="jakarta" className="input" />
        </div>
        <div>
          <label htmlFor="radius_km" className="label">Radius (km)</label>
          <input id="radius_km" name="radius_km" inputMode="numeric" defaultValue={f?.radius_km ?? ''} placeholder="40" className="input" />
        </div>
      </div>
      <p className="-mt-2 text-xs text-gray-500">
        Lokasi diambil dari link Marketplace. Contoh: facebook.com/marketplace/<b>surabaya</b>/… berarti isi <b>surabaya</b>. Bisa juga berupa angka ID kota.
      </p>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="harga_min" className="label">Harga min (Rp)</label>
          <input id="harga_min" name="harga_min" inputMode="numeric" defaultValue={f?.harga_min ?? ''} placeholder="500000" className="input" />
        </div>
        <div>
          <label htmlFor="harga_max" className="label">Harga maks (Rp)</label>
          <input id="harga_max" name="harga_max" inputMode="numeric" defaultValue={f?.harga_max ?? ''} placeholder="2500000" className="input" />
        </div>
      </div>

      <div>
        <label htmlFor="blacklist" className="label">Kata pengecualian</label>
        <input
          id="blacklist"
          name="blacklist"
          defaultValue={f?.blacklist?.join(', ') ?? 'minus, dp, dicari, rusak, kredit, icloud'}
          placeholder="minus, dp, dicari"
          className="input"
        />
        <p className="mt-1 text-xs text-gray-500">Pisahkan dengan koma. Iklan yang judulnya memuat kata ini diabaikan.</p>
      </div>

      <fieldset className="rounded-lg border border-gray-200 p-3">
        <legend className="px-1 text-sm font-medium text-gray-700">Cari di</legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="cari_marketplace" defaultChecked={f?.cari_marketplace ?? true} className="h-4 w-4" />
          Marketplace
        </label>
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input type="checkbox" name="cari_grup" defaultChecked={f?.cari_grup ?? true} className="h-4 w-4" />
          Grup FB yang aktif (lihat menu Grup)
        </label>
        <label className="mt-2 flex items-start gap-2 text-sm">
          <input type="checkbox" name="grup_tanpa_harga" defaultChecked={f?.grup_tanpa_harga ?? false} className="mt-0.5 h-4 w-4" />
          <span>Tampilkan juga postingan grup yang harganya tidak tercantum</span>
        </label>
        <p className="mt-2 text-xs text-gray-500">Lokasi & radius hanya berlaku untuk Marketplace.</p>
      </fieldset>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="wajib_keyword_di_judul" defaultChecked={f?.wajib_keyword_di_judul ?? true} className="h-4 w-4" />
        Semua kata kunci harus ada di judul
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="aktif" defaultChecked={f?.aktif ?? true} className="h-4 w-4" />
        Aktif
      </label>

      <div className="flex gap-2">
        <SubmitButton className="btn-utama flex-1">{f ? 'Simpan perubahan' : 'Tambah filter'}</SubmitButton>
        {f && <Link href="/filters" className="btn-garis">Batal</Link>}
      </div>
    </form>
  );
}
