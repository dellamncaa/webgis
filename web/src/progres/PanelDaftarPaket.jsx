import { StatusBadge, STATUS_META, WARNA_TERTINGGAL } from '../lib/status.jsx';
import { formatPersen, formatTanggal } from '../lib/format.js';
import { perPaket } from './filter.js';
import { istilah, TandaJenis } from '../lib/modul.jsx';

function Titik({ color, n, label }) {
  if (!n) return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs text-redup">
      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
      {n} {label}
    </span>
  );
}

const JUDUL = { 'ruas MYC': 'Paket MYC', 'saluran irigasi': 'Paket Daerah Irigasi' };

/** Tanpa pilihan: kartu per paket (dari ruas yang lolos filter). Mode Semua: paket jalan lalu Paket Daerah Irigasi. */
export default function PanelDaftarPaket({ ruas, onPilih, I = istilah('jalan') }) {
  const daftar = perPaket(ruas);
  const campur = new Set(daftar.map((g) => g.jenis)).size > 1;
  return (
    <div className="flex min-h-0 flex-col">
      <div className="border-b border-garis px-5 py-4">
        <h3 className="font-bold">{JUDUL[I.judul] ?? 'Paket'}</h3>
        <p className="text-xs text-redup">Pilih paket untuk melihat {I.satuan === 'ruas' ? 'ruas-ruasnya' : `${I.satuan}-nya`}.</p>
      </div>
      {!daftar.length && <p className="p-5 text-sm text-redup">Ubah atau hapus filter untuk melihat paket.</p>}
      <ul className="min-h-0 flex-1 divide-y divide-garis overflow-y-auto">
        {daftar.map(({ paket, jenis, ruas: rs, gabungan, perStatus, tertinggal, realTerakhir }, i) => (
          <li key={paket.id}>
            {campur && jenis !== daftar[i - 1]?.jenis && (
              <p className={`bg-slate-50 px-5 py-1.5 text-[11px] font-bold tracking-[.08em] ${jenis === 'irigasi' ? 'text-irigasi-gelap' : 'text-jalan'}`}>
                {jenis === 'irigasi' ? 'REHABILITASI IRIGASI' : 'PRESERVASI JALAN'}
              </p>
            )}
            <button type="button" onClick={() => onPilih(paket.id)} className="w-full px-5 py-3.5 text-left hover:bg-pemprov-muda focus-visible:bg-pemprov-muda">
              <span className="flex items-start justify-between gap-3">
                <span>
                  <TandaJenis jenis={jenis} className="mb-1" />
                  <span className="block font-semibold">{paket.nama}</span>
                  <span className="text-xs text-redup">{rs.length} {istilah(jenis).satuan} · realisasi {formatPersen(gabungan.real)} / rencana {formatPersen(gabungan.ren)} · laporan terakhir {formatTanggal(realTerakhir)}</span>
                </span>
                <StatusBadge status={gabungan.status} />
              </span>
              <span className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5">
                <Titik color={WARNA_TERTINGGAL} n={tertinggal} label="tertinggal dari rencana" />
                {['belum_mulai', 'dikerjakan', 'selesai'].map((s) => <Titik key={s} color={STATUS_META[s].color} n={perStatus[s]} label={STATUS_META[s].label.toLowerCase()} />)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
