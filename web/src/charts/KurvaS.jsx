import { formatPeriode, formatPersen } from '../lib/format.js';

/** Kurva S gabungan: rencana (putus-putus) vs realisasi (tegas) per bulan. `data` = [{periode:'YYYY-MM', ren, real, jumlah}] dari /api/jalan/kurva. */
export default function KurvaS({ data, width = 640, height = 260 }) {
  if (!data?.length) return <p className="text-sm text-aspal/60">Belum ada laporan progres.</p>;
  const pad = { l: 40, r: 16, t: 12, b: 28 };
  const w = width - pad.l - pad.r;
  const h = height - pad.t - pad.b;
  const n = data.length;
  const x = (i) => pad.l + (n === 1 ? w / 2 : (i / (n - 1)) * w);
  const y = (v) => pad.t + h - (Math.max(0, Math.min(100, v ?? 0)) / 100) * h;
  const line = (k) => data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d[k]).toFixed(1)}`).join(' ');
  const step = Math.max(1, Math.ceil(n / 8));
  const akhir = data[n - 1];
  return (
    <figure>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img"
        aria-label={`Kurva S: ${formatPeriode(akhir.periode)} rencana ${formatPersen(akhir.ren)}, realisasi ${formatPersen(akhir.real)}`}>
        {[0, 25, 50, 75, 100].map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={width - pad.r} y1={y(v)} y2={y(v)} stroke="#172B4D" strokeOpacity={v ? '.08' : '.25'} />
            <text x={pad.l - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#172B4D" fillOpacity=".6">{v}%</text>
          </g>
        ))}
        {data.map((d, i) => (i % step === 0 || i === n - 1) && (
          <text key={d.periode} x={x(i)} y={height - 8} textAnchor={n > 1 && i === 0 ? 'start' : n > 1 && i === n - 1 ? 'end' : 'middle'} fontSize="11" fill="#172B4D" fillOpacity=".6">{formatPeriode(d.periode)}</text>
        ))}
        {n > 1 && <path d={line('ren')} fill="none" stroke="#172B4D" strokeOpacity=".55" strokeWidth="2" strokeDasharray="5 4" />}
        {n > 1 && <path d={line('real')} fill="none" stroke="#168AAD" strokeWidth="2.75" />}
        {data.map((d, i) => (
          <g key={d.periode}>
            <circle cx={x(i)} cy={y(d.ren)} r="3.5" fill="#fff" stroke="#172B4D" strokeOpacity=".55" strokeWidth="1.5">
              <title>{`${formatPeriode(d.periode)} · rencana ${formatPersen(d.ren)}`}</title>
            </circle>
            <circle cx={x(i)} cy={y(d.real)} r="4" fill="#168AAD">
              <title>{`${formatPeriode(d.periode)} · realisasi ${formatPersen(d.real)} · rata-rata ${d.jumlah} ruas`}</title>
            </circle>
          </g>
        ))}
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-aspal/70">
        <span><span className="mr-1.5 inline-block w-5 border-t-2 border-dashed border-aspal/55 align-middle" />Rencana {formatPersen(akhir.ren)}</span>
        <span><span className="mr-1.5 inline-block w-5 border-t-[3px] border-blue-600 align-middle" />Realisasi {formatPersen(akhir.real)}</span>
        {n < 2 && <span>Kurva tergambar setelah ada laporan untuk 2 bulan atau lebih.</span>}
        {n > 1 && <span>Rata-rata biasa ruas yang berangka; ruas yang belum lapor di suatu bulan memakai laporan terakhirnya.</span>}
      </figcaption>
    </figure>
  );
}
