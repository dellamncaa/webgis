import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../api/client.js';
import { Deviasi, StatusBadge } from '../lib/status.jsx';
import { formatPersen, formatRupiah, formatTanggal } from '../lib/format.js';
import { ringkas, urutTerburuk } from './filter.js';
import { istilah, TandaJenis, urlApi, useModul } from '../lib/modul.jsx';

/** Paket dipilih: ringkasan (dari ruas yang lolos filter) + daftar ruasnya, paling tertinggal dulu. */
export default function PanelPaket({ paketId, ruas, onKembali, onPilihRuas }) {
  const { modul } = useModul();
  const meta = useQuery({ queryKey: ['jalan-paket-meta', modul, paketId], queryFn: () => apiFetch(`${urlApi(modul)}/paket/${paketId}`) });
  const p = meta.data?.paket;
  const jenis = ruas[0]?.jenis ?? p?.jenis ?? (modul === 'irigasi' ? 'irigasi' : 'jalan');
  const S = istilah(jenis).satuan;
  const nama = ruas[0]?.paket.nama ?? p?.nama ?? 'Paket';
  const rk = ringkas(ruas);
  const urut = [...ruas].sort(urutTerburuk);
  const tanpaGaris = ruas.length > 0 && ruas.every((r) => !r.ada_garis);
  return (
    <section aria-label={`Paket ${nama}`} role="complementary" className="flex min-h-0 flex-col">
      <div className="border-b border-garis px-5 py-4">
        <button type="button" onClick={onKembali} aria-label="Kembali ke semua paket"
          className="-ml-2 mb-3 inline-flex max-w-full items-center gap-1 rounded-lg px-2 py-1 text-sm font-semibold text-pemprov hover:bg-pemprov-muda">
          <span aria-hidden="true">‹</span><span className="truncate">Semua paket</span>
        </button>
        <div className="mb-1.5"><TandaJenis jenis={jenis} /></div>
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-lg leading-snug font-bold">{nama}</h3>
          <StatusBadge status={rk.gabungan.status} />
        </div>
        <p className="mt-1 text-sm">Realisasi <b>{formatPersen(rk.gabungan.real)}</b> · rencana {formatPersen(rk.gabungan.ren)} · deviasi <Deviasi nilai={rk.gabungan.deviasi} />
          <span className="text-redup"> (rata-rata {rk.gabungan.jumlah} {S} berangka)</span></p>
        <p className="mt-0.5 text-xs text-redup">
          {rk.tertinggal ? `${rk.tertinggal} ${S} tertinggal dari rencana · ` : ''}laporan terakhir {formatTanggal(rk.realTerakhir)}
        </p>
        {p && (
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
            <dt className="text-redup">Kontraktor</dt><dd>{p.kontraktor ?? 'belum diisi'}</dd>
            <dt className="text-redup">Nilai kontrak</dt><dd>{p.nilai_kontrak ? formatRupiah(p.nilai_kontrak) : 'belum diisi'}</dd>
            <dt className="text-redup">Masa kontrak</dt><dd>{p.tahun_mulai}–{p.tahun_selesai}</dd>
          </dl>
        )}
        {tanpaGaris && <p className="mt-2 rounded-lg bg-kapur px-3 py-2 text-xs text-redup">{S.charAt(0).toUpperCase() + S.slice(1)} paket ini belum punya garis di peta; tampil sebagai titik perkiraan.</p>}
      </div>
      {!ruas.length && <p className="p-5 text-sm text-redup">Tidak ada {S} paket ini yang cocok dengan filter.</p>}
      <ul className="min-h-0 flex-1 divide-y divide-garis overflow-y-auto">
        {urut.map((r) => (
          <li key={r.kode}>
            <button type="button" onClick={() => onPilihRuas(r.kode)} className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left hover:bg-pemprov-muda">
              <span className="min-w-0">
                <span className="block truncate font-medium">{r.nama}</span>
                <span className="text-xs text-redup">{r.kab?.nama ?? '–'} · {formatPersen(r.real)} / {formatPersen(r.ren)} · update {formatTanggal(r.real_diperbarui)}</span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <StatusBadge status={r.status} />
                <Deviasi nilai={r.deviasi} className="text-xs" />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
