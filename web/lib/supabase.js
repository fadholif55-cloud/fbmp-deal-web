// Klien Supabase khusus server. Memakai service role key, jadi
// JANGAN pernah diimpor dari komponen 'use client'.
import { createClient } from '@supabase/supabase-js';

export function db() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum diisi');
  return createClient(url, key, { auth: { persistSession: false } });
}
