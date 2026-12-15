/** Kurva kecil rencana (garis putus) vs realisasi (garis tegas) dari riwayat progres. */
export default function KurvaMini({ riwayat, width = 320, height = 110 }) {
  const per = new Map();
  for (const r of [...riwayat].reverse()) per.set(r.periode, r); // nilai terbaru per periode, urut naik
  const pts = [...per.values()].sort((a, b) => a.periode.localeCompare(b.periode));
  if (pts.length < 2) return <p className="text-sm text-aspal/60">Belum cukup data untuk kurva.</p>;
  const pad = 6;
  const x = (i) => pad + (i / (pts.length - 1)) * (width - 2 * pad);
  const y = (v) => height - pad - (v / 100) * (height - 2 * pad);
  const line = (key) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join(' ');
  return (
    <figure>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label="Kurva rencana dan realisasi fisik">
        {[0, 50, 100].map((v) => <line key={v} x1={pad} x2={width - pad} y1={y(v)} y2={y(v)} stroke="#172B4D" strokeOpacity=".08" />)}
        <path d={line('rencana_fisik')} fill="none" stroke="#172B4D" strokeOpacity=".55" strokeWidth="1.5" strokeDasharray="4 3" />
        <path d={line('realisasi_fisik')} fill="none" stroke="#168AAD" strokeWidth="2.25" />
      </svg>
      <figcaption className="mt-1 flex gap-4 text-xs text-aspal/70">
        <span><span className="mr-1 inline-block w-4 border-t-2 border-dashed border-aspal/55 align-middle" />Rencana</span>
        <span><span className="mr-1 inline-block w-4 border-t-2 border-blue-600 align-middle" />Realisasi</span>
      </figcaption>
    </figure>
  );
}
