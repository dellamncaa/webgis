import { useEffect } from 'react';

/** Lembar modal dari bawah (HP), mis. untuk filter. Tutup lewat tombol, latar, atau Escape. */
export default function Lembar({ judul, onTutup, children }) {
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') onTutup(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onTutup]);
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-slate-900/40" onClick={onTutup}>
      <div role="dialog" aria-modal="true" aria-label={judul} onClick={(e) => e.stopPropagation()}
        className="max-h-[85dvh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 pb-8">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">{judul}</h2>
          <button type="button" onClick={onTutup} className="h-11 rounded-xl px-4 text-sm font-semibold text-pemprov hover:bg-pemprov-muda">Tutup</button>
        </div>
        {children}
      </div>
    </div>
  );
}
