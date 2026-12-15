import { useState } from 'react';
import { formatPersen } from '../lib/format.js';

const BATAS = 10;

/** Realisasi per kabupaten/kota (batang horizontal, terendah dulu). 10 terendah, sisanya lewat "Tampilkan semua". */
export default function PerKabupaten({ data, accent = '#0B2D5B', nilai = 'fisik' }) {
  const [semua, setSemua] = useState(false);
  if (!data?.length) return <p className="text-sm text-redup">Tidak ada data kabupaten/kota.</p>;
  const tampil = semua ? data : data.slice(0, BATAS);
  return (
    <div>
      <ul className="space-y-2.5" aria-label="Realisasi per kabupaten/kota">
        {tampil.map((k) => (
          <li key={k.kode ?? k.nama} className="grid grid-cols-[minmax(0,10rem)_1fr_3.5rem] items-center gap-3 text-sm">
            <span className="truncate" title={k.nama}>{k.nama ?? 'Tanpa kab/kota'}</span>
            <span className="h-2.5 rounded-full bg-slate-100">
              <span className="block h-2.5 rounded-full" style={{ width: `${Math.min(100, k[nilai] ?? 0)}%`, background: accent }} />
            </span>
            <span className="text-right font-bold tabular-nums">{formatPersen(k[nilai])}</span>
          </li>
        ))}
      </ul>
      {data.length > BATAS && (
        <button type="button" onClick={() => setSemua((v) => !v)} className="mt-4 text-sm font-semibold hover:underline" style={{ color: accent }}>
          {semua ? 'Tampilkan 10 terendah' : `Tampilkan semua (${data.length})`}
        </button>
      )}
    </div>
  );
}
