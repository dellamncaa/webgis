import { useEffect, useId, useRef, useState } from 'react';

/**
 * Pilihan banyak (dropdown berisi centang), tampilannya sama dengan <Pilih>. Kosong = semua.
 * opsi: [{ nilai, label, ket? }], terpilih: string[], onChange(string[]).
 */
export default function PilihBanyak({ label, semuaTeks, opsi, terpilih, onChange, className = '', kosongTeks = 'Belum ada pilihan' }) {
  const [buka, setBuka] = useState(false);
  const wadah = useRef(null);
  const id = useId();
  useEffect(() => {
    if (!buka) return undefined;
    const luar = (e) => { if (!wadah.current?.contains(e.target)) setBuka(false); };
    const esc = (e) => { if (e.key === 'Escape') setBuka(false); };
    document.addEventListener('mousedown', luar);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', luar); document.removeEventListener('keydown', esc); };
  }, [buka]);
  const set = new Set(terpilih);
  const teks = !terpilih.length ? semuaTeks
    : terpilih.length === 1 ? (opsi.find((o) => o.nilai === terpilih[0])?.label ?? terpilih[0])
      : `${terpilih.length} dipilih`;
  const ubah = (nilai, on) => onChange(on ? [...terpilih, nilai] : terpilih.filter((x) => x !== nilai));
  return (
    <div ref={wadah} className={`relative ${className}`}>
      <button type="button" aria-label={`${label}: ${teks}`} aria-expanded={buka} aria-controls={id} onClick={() => setBuka((x) => !x)}
        className={`flex h-[42px] w-full items-center gap-2 rounded-xl border bg-white pr-3 pl-3.5 text-left text-sm outline-none focus-visible:ring-4 focus-visible:ring-pemprov/15 ${
          terpilih.length ? 'border-pemprov/60 text-pemprov' : 'border-slate-200 text-slate-700'}`}>
        <span className="min-w-0 flex-1 truncate">{teks}</span>
        {terpilih.length > 1 && <span className="rounded-full bg-pemprov px-1.5 text-[11px] font-bold text-white">{terpilih.length}</span>}
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true" className={`shrink-0 transition ${buka ? 'rotate-180' : ''}`}><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {buka && (
        <div id={id} role="group" aria-label={label}
          className="absolute right-0 z-40 mt-1.5 w-72 max-w-[90vw] overflow-hidden rounded-2xl border border-garis bg-white shadow-[0_12px_32px_rgba(23,43,77,.16)]">
          <div className="flex items-center justify-between border-b border-garis px-3 py-2 text-xs">
            <span className="font-semibold text-redup">{label}</span>
            <button type="button" disabled={!terpilih.length} onClick={() => onChange([])} className="font-semibold text-pemprov disabled:opacity-40">Semua</button>
          </div>
          {!opsi.length ? <p className="px-3 py-3 text-sm text-redup">{kosongTeks}</p> : (
            <ul className="max-h-72 overflow-y-auto py-1">
              {opsi.map((o) => (
                <li key={o.nilai}>
                  <label className="flex cursor-pointer items-start gap-2.5 px-3 py-2 hover:bg-slate-50">
                    <input type="checkbox" className="mt-0.5 h-4 w-4 accent-pemprov" checked={set.has(o.nilai)} onChange={(e) => ubah(o.nilai, e.target.checked)} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-aspal">{o.label}</span>
                      {o.ket && <span className="block text-xs text-redup">{o.ket}</span>}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
