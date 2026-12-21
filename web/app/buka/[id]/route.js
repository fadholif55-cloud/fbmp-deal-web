// /buka/<id>: tandai barang "sudah dilihat", lalu arahkan ke iklan/postingan Facebook.
import { NextResponse } from 'next/server';
import { db } from '@/lib/supabase';
import { sudahLogin } from '@/lib/auth';

export async function GET(request, { params }) {
  const { id } = await params;
  if (!(await sudahLogin())) return NextResponse.redirect(new URL('/login', request.url));
  if (!/^[\w-]+$/.test(id)) return new NextResponse('ID tidak valid', { status: 400 });

  const { data: item } = await db().from('items').update({ dilihat: true }).eq('id', id).select('url').maybeSingle();
  // Hanya arahkan ke facebook.com, jangan ke alamat lain
  const tujuan = item?.url?.startsWith('https://www.facebook.com/')
    ? item.url
    : `https://www.facebook.com/marketplace/item/${id}/`;
  return NextResponse.redirect(tujuan);
}
