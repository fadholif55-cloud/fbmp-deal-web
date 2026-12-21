import { hapusItem, setDilihat, setFavorit } from '@/app/actions';
import { rupiah, waktuLengkap, waktuRelatif } from '@/lib/format';

export default function ItemCard({ item }) {
  return (
    <article
      className={`flex flex-col overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-gray-200 ${
        item.dilihat ? 'opacity-70' : ''
      }`}
    >
      <a href={`/buka/${item.id}`} target="_blank" rel="noopener noreferrer" className="relative block aspect-square bg-gray-100">
        {item.foto_url ? (
          // Foto dari CDN Facebook; link foto bisa kedaluwarsa setelah beberapa hari
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.foto_url}
            alt={item.judul}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
        ) : (
          <span className="flex h-full items-center justify-center text-sm text-gray-400">Tanpa foto</span>
        )}
        {!item.dilihat && (
          <span className="absolute left-2 top-2 rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-semibold text-white">
            Baru
          </span>
        )}
      </a>

      <div className="flex flex-1 flex-col p-3">
        <p className="text-lg font-bold text-emerald-700">
          {item.harga == null ? <span className="text-sm font-medium text-gray-500">Harga tidak tercantum</span> : rupiah(item.harga)}
        </p>
        <h2 className="line-clamp-2 text-sm font-medium">{item.judul}</h2>
        <p className="mt-1 truncate text-xs text-gray-500">
          {item.sumber === 'grup' ? `👥 ${item.grup_nama || 'Grup FB'}` : `📍 ${item.lokasi || '-'}`}
        </p>
        <p className="text-xs text-gray-400" title={waktuLengkap(item.ditemukan_at)}>
          {waktuRelatif(item.ditemukan_at)} · {item.keyword}
        </p>

        <div className="mt-auto flex items-center gap-1 pt-3">
          <a href={`/buka/${item.id}`} target="_blank" rel="noopener noreferrer" className="btn-utama flex-1 px-2 py-2">
            Buka di FB
          </a>
          <form action={setFavorit}>
            <input type="hidden" name="id" value={item.id} />
            <input type="hidden" name="nilai" value={item.favorit ? '0' : '1'} />
            <button
              className="btn-garis px-2.5 py-2"
              aria-label={item.favorit ? 'Hapus dari favorit' : 'Tambah ke favorit'}
              title={item.favorit ? 'Hapus dari favorit' : 'Tambah ke favorit'}
            >
              {item.favorit ? '★' : '☆'}
            </button>
          </form>
          <form action={setDilihat}>
            <input type="hidden" name="id" value={item.id} />
            <input type="hidden" name="nilai" value={item.dilihat ? '0' : '1'} />
            <button
              className="btn-garis px-2.5 py-2"
              aria-label={item.dilihat ? 'Tandai belum dilihat' : 'Tandai sudah dilihat'}
              title={item.dilihat ? 'Tandai belum dilihat' : 'Tandai sudah dilihat'}
            >
              {item.dilihat ? '↺' : '✓'}
            </button>
          </form>
          <form action={hapusItem}>
            <input type="hidden" name="id" value={item.id} />
            <button className="btn-garis px-2.5 py-2 text-red-600" aria-label="Hapus" title="Hapus">
              ✕
            </button>
          </form>
        </div>
      </div>
    </article>
  );
}
