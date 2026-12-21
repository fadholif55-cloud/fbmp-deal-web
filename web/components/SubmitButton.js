'use client';
// Tombol submit yang otomatis nonaktif saat form sedang diproses.
// Prop `konfirmasi` memunculkan dialog "Yakin?" sebelum mengirim.
import { useFormStatus } from 'react-dom';

export default function SubmitButton({ children, className = 'btn-utama', konfirmasi, ...rest }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={className}
      onClick={(e) => {
        if (konfirmasi && !window.confirm(konfirmasi)) e.preventDefault();
      }}
      {...rest}
    >
      {pending ? '…' : children}
    </button>
  );
}
