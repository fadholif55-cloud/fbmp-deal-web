import Link from 'next/link';
import { logout } from '@/app/actions';

export default function Nav({ aktif }) {
  const kelas = (nama) =>
    `rounded-lg px-3 py-2 text-sm font-medium ${
      aktif === nama ? 'bg-emerald-50 text-emerald-700' : 'text-gray-600 hover:bg-gray-100'
    }`;

  return (
    <header className="sticky top-0 z-10 border-b border-gray-200 bg-white/90 backdrop-blur">
      <nav className="mx-auto flex max-w-6xl items-center gap-1 px-4 py-2">
        <Link href="/" className="mr-auto font-bold text-emerald-700">
          Barang Murah
        </Link>
        <Link href="/" className={kelas('beranda')}>Hasil</Link>
        <Link href="/filters" className={kelas('filter')}>Filter</Link>
        <Link href="/grup" className={kelas('grup')}>Grup</Link>
        <form action={logout}>
          <button className="rounded-lg px-3 py-2 text-sm text-gray-500 hover:bg-gray-100">Keluar</button>
        </form>
      </nav>
    </header>
  );
}
