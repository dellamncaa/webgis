import { useRef } from 'react';

const NAIK = { tutup: 'setengah', setengah: 'penuh', penuh: 'penuh' };
const TURUN = { penuh: 'setengah', setengah: 'tutup', tutup: 'tutup' };
const KLIK = { tutup: 'setengah', setengah: 'penuh', penuh: 'setengah' };
const TINGGI = { tutup: '3.75rem', setengah: '48dvh', penuh: 'calc(100dvh - 4rem - 3.5rem)' };

/**
 * Lembar bawah untuk HP (tanpa library). Pegangan bisa diklik (berganti posisi) atau ditarik (ambang 60 px).
 * Duduk di atas navigasi bawah (4 rem). role="dialog" hanya saat penuh.
 */
export default function BottomSheet({ posisi, onPosisi, judul, children }) {
  const awal = useRef(null);
  const abaikanKlik = useRef(false);
  const penuh = posisi === 'penuh';
  return (
    <div role={penuh ? 'dialog' : undefined} aria-label={penuh ? judul : undefined}
      className="fixed inset-x-0 bottom-16 z-30 flex flex-col rounded-t-2xl border-t border-garis bg-white shadow-[0_-8px_24px_rgba(15,23,42,.12)] transition-[height] duration-200"
      style={{ height: TINGGI[posisi] }}>
      <button type="button" aria-expanded={posisi !== 'tutup'}
        onPointerDown={(e) => { awal.current = e.clientY; }}
        onPointerUp={(e) => {
          if (awal.current == null) return;
          const dy = awal.current - e.clientY;
          awal.current = null;
          if (Math.abs(dy) > 60) { abaikanKlik.current = true; onPosisi(dy > 0 ? NAIK[posisi] : TURUN[posisi]); }
        }}
        onClick={() => { if (abaikanKlik.current) { abaikanKlik.current = false; return; } onPosisi(KLIK[posisi]); }}
        className="flex min-h-[3.75rem] w-full shrink-0 touch-none flex-col items-center justify-center gap-1.5 px-4">
        <span className="h-1.5 w-10 rounded-full bg-slate-300" aria-hidden="true" />
        <span className="text-sm font-semibold">{judul}</span>
      </button>
      <div className="min-h-0 flex-1 overflow-y-auto border-t border-garis" hidden={posisi === 'tutup'}>{children}</div>
    </div>
  );
}
