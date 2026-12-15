import { useEffect, useId, useRef } from 'react';

/**
 * Dialog "yakin?" untuk tindakan yang tidak bisa dibatalkan (keluar, hapus akun).
 * Fokus awal di tombol Batal supaya Enter tidak langsung menjalankan tindakan. Tutup: Batal, latar, atau Escape.
 */
export default function Konfirmasi({ judul, children, tombol, bahaya = false, pending = false, error = '', onYa, onBatal }) {
  const id = useId();
  const batal = useRef(null);
  useEffect(() => {
    batal.current?.focus();
    const esc = (e) => { if (e.key === 'Escape' && !pending) onBatal(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onBatal, pending]);
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-aspal/50 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget && !pending) onBatal(); }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby={id} className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
        <h2 id={id} className="text-lg font-bold tracking-tight">{judul}</h2>
        <div className="mt-2 text-sm text-slate-600">{children}</div>
        {error && <p role="alert" className="mt-3 rounded-md bg-rambu/10 px-3 py-2 text-sm text-rambu">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button ref={batal} type="button" onClick={onBatal} disabled={pending}
            className="h-11 rounded-xl border border-slate-200 px-4 text-sm font-semibold hover:bg-kapur disabled:opacity-60">Batal</button>
          <button type="button" onClick={onYa} disabled={pending}
            className={`h-11 rounded-xl px-4 text-sm font-bold text-white disabled:opacity-60 ${bahaya ? 'bg-rambu hover:bg-red-700' : 'bg-aspal hover:bg-aspal-terang'}`}>
            {pending ? 'Memproses…' : tombol}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Dialog konfirmasi keluar, dipakai di menu samping (desktop) dan halaman Akun (HP). */
export function KonfirmasiKeluar({ pending, onYa, onBatal }) {
  return (
    <Konfirmasi judul="Yakin ingin keluar?" tombol="Ya, keluar" pending={pending} onYa={onYa} onBatal={onBatal}>
      Anda perlu masuk lagi dengan username dan kata sandi untuk memakai SIMPRES.
    </Konfirmasi>
  );
}
