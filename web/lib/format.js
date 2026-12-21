export function rupiah(n) {
  if (n === null || n === undefined) return '-';
  if (Number(n) === 0) return 'Gratis';
  return 'Rp' + Number(n).toLocaleString('id-ID');
}

const rtf = new Intl.RelativeTimeFormat('id', { numeric: 'auto' });

// "5 menit yang lalu", "kemarin", dst.
export function waktuRelatif(iso) {
  if (!iso) return '-';
  const detik = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  const abs = Math.abs(detik);
  if (abs < 60) return rtf.format(detik, 'second');
  if (abs < 3600) return rtf.format(Math.round(detik / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(detik / 3600), 'hour');
  return rtf.format(Math.round(detik / 86400), 'day');
}

export function waktuLengkap(iso) {
  if (!iso) return '-';
  return new Date(iso).toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

// "1.500.000" atau "1500000" -> 1500000; kosong -> null
export function keAngka(teks) {
  const digit = String(teks ?? '').replace(/\D/g, '');
  return digit ? Number(digit) : null;
}
