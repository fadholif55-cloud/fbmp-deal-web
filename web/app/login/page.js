import { redirect } from 'next/navigation';
import { login } from '@/app/actions';
import { sudahLogin } from '@/lib/auth';
import SubmitButton from '@/components/SubmitButton';

export const dynamic = 'force-dynamic';

export default async function LoginPage({ searchParams }) {
  if (await sudahLogin()) redirect('/');
  const sp = await searchParams;

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <form action={login} className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-sm ring-1 ring-gray-200">
        <h1 className="text-xl font-bold">Pemburu Barang Murah</h1>
        <p className="mt-1 text-sm text-gray-600">Masukkan password untuk membuka dashboard.</p>

        <label htmlFor="password" className="label mt-6">Password</label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          autoFocus
          className="input"
        />
        {sp?.salah && <p className="mt-2 text-sm text-red-600">Password salah. Coba lagi.</p>}

        <SubmitButton className="btn-utama mt-5 w-full">Masuk</SubmitButton>
      </form>
    </main>
  );
}
