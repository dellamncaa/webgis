import { Card } from '../components/ui.jsx';
import { formatKm, formatPersen, formatTanggal } from '../lib/format.js';
import { STATUS_META, WARNA_TERTINGGAL, teksDeviasi } from '../lib/status.jsx';
import { istilah } from '../lib/modul.jsx';

function Kartu({ id, label, value, sub, tone, bar, padat }) {
  if (padat) {
    // versi pendek untuk Peta desktop: angka + bilah dalam satu baris, keterangan satu baris (teks lengkap di tooltip)
    return (
      <Card data-testid={id} className="min-w-0 px-4 py-2.5">
        <p className="truncate text-xs text-redup">{label}</p>
        <div className="mt-0.5 flex items-center gap-3">
          <p className="shrink-0 text-[22px] leading-tight font-extrabold tabular-nums" style={tone ? { color: tone } : undefined}>{value}</p>
          {bar != null && (
            <div className="h-1.5 min-w-0 flex-1 rounded-full bg-slate-100" aria-hidden="true">
              <div className="h-1.5 rounded-full bg-pemprov" style={{ width: `${Math.max(0, Math.min(100, bar))}%` }} />
            </div>
          )}
        </div>
        {sub && <p className="mt-0.5 truncate text-xs text-redup" title={sub}>{sub}</p>}
      </Card>
    );
  }
  return (
    <Card data-testid={id} className="w-[80%] max-w-[19rem] shrink-0 snap-start px-4 py-3 md:w-auto md:max-w-none md:px-[18px] md:py-4">
      <p className="text-[13px] text-redup">{label}</p>
      <p className="mt-1 text-[22px] leading-tight font-extrabold tabular-nums md:mt-1.5 md:text-[28px]" style={tone ? { color: tone } : undefined}>{value}</p>
      {bar != null && (
        <div className="mt-2 h-1.5 rounded-full bg-slate-100" aria-hidden="true">
          <div className="h-1.5 rounded-full bg-pemprov" style={{ width: `${Math.max(0, Math.min(100, bar))}%` }} />
        </div>
      )}
      {sub && <p className="mt-1 text-xs text-redup">{sub}</p>}
    </Card>
  );
}

/**
 * Empat kartu dari ruas yang lolos filter (ringkas()). Di HP jadi strip yang bisa digeser.
 * `padat` = kartu pendek (Peta desktop) supaya peta + panel paket muat tanpa gulir di zoom 100%.
 */
export default function KartuRingkas({ rk, padat = false, I = istilah('jalan') }) {
  const g = rk.gabungan;
  const tahap = ['belum_mulai', 'dikerjakan', 'selesai']
    .map((s) => rk.perStatus[s] && `${rk.perStatus[s]} ${STATUS_META[s].label.toLowerCase()}`).filter(Boolean).join(' · ');
  return (
    <div className={padat ? 'grid grid-cols-2 gap-3 xl:grid-cols-4 xl:gap-4' : '-mx-5 flex snap-x scroll-px-5 gap-3 overflow-x-auto px-5 pb-1 md:mx-0 md:grid md:grid-cols-4 md:gap-4 md:overflow-visible md:px-0 md:pb-0'}>
      <Kartu padat={padat} id="kartu-ruas" label={I.Satuan} value={rk.jumlah} sub={[formatKm(rk.km), tahap].filter(Boolean).join(' · ')} />
      <Kartu padat={padat} id="kartu-realisasi" label="Realisasi fisik (rata-rata)" value={formatPersen(g.real)} bar={g.real}
        sub={g.jumlah ? `rencana ${formatPersen(g.ren)} · deviasi ${teksDeviasi(g.deviasi)} · dari ${g.jumlah} ${I.satuan} berangka` : 'belum ada ruas berangka'} />
      <Kartu padat={padat} id="kartu-tertinggal" label="Tertinggal dari rencana" value={rk.tertinggal ?? 0} tone={rk.tertinggal ? WARNA_TERTINGGAL : undefined}
        sub={padat ? `${I.satuan} dengan deviasi minus` : `${I.satuan} dengan realisasi di bawah rencana (deviasi minus)`} />
      <Kartu padat={padat} id="kartu-update" label="Laporan terakhir masuk" value={formatTanggal(rk.realTerakhir)}
        sub={rk.renTerakhir ? `rencana terakhir diubah ${formatTanggal(rk.renTerakhir)}` : 'rencana belum diisi'} />
    </div>
  );
}
