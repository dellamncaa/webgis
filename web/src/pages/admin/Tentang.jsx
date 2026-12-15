import paket from '../../../package.json';
import { Card } from '../../components/ui.jsx';

/** Versi dari package.json web (selalu sesuai yang terpasang); versi server dari keputusan stack (CLAUDE.md). */
const versi = (nama) => (paket.dependencies?.[nama] ?? paket.devDependencies?.[nama] ?? '').replace(/^[\^~]/, '');

const IKON = {
  peta: <><path d="m3 6.5 6-2.5 6 2.5 6-2.5v13.5l-6 2.5-6-2.5-6 2.5z" /><path d="M9 4v13.5M15 6.5V20" /></>,
  layar: <><rect x="3" y="4" width="18" height="12.5" rx="2" /><path d="M8.5 20.5h7M12 16.5v4" /></>,
  server: <><rect x="3.5" y="4" width="17" height="7" rx="1.5" /><rect x="3.5" y="13" width="17" height="7" rx="1.5" /><path d="M7.5 7.5h.01M7.5 16.5h.01" /></>,
  data: <><ellipse cx="12" cy="5.5" rx="7.5" ry="2.8" /><path d="M4.5 5.5v13c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-13M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8" /></>,
  gedung: <><path d="M4 20.5h16M6 20.5V8.5l6-4 6 4v12" /><path d="M9.5 20.5v-5h5v5M9.5 11h.01M14.5 11h.01" /></>,
};
const Ikon = ({ n, className = 'h-5 w-5' }) => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className={`${className} shrink-0`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{IKON[n]}</svg>
);

const STACK = [
  { ikon: 'peta', judul: 'Peta & GIS', warna: 'bg-blue-50 text-blue-700', isi: [
    ['SuperMap iServer', '12', 'layanan data spasial, WFS & penyuntingan garis'],
    ['SuperMap iClient for MapLibre', versi('@supermapgis/iclient-maplibregl'), 'pustaka peta web SuperMap'],
    ['MapLibre GL JS', versi('maplibre-gl'), 'penggambar peta di browser'],
    ['OpenStreetMap', '', 'peta dasar'],
  ] },
  { ikon: 'layar', judul: 'Tampilan web', warna: 'bg-pemprov-muda text-pemprov', isi: [
    ['React', versi('react'), 'antarmuka pengguna'],
    ['Vite', versi('vite'), 'alat bangun'],
    ['Tailwind CSS', versi('tailwindcss'), 'gaya tampilan'],
    ['TanStack Query & Table', versi('@tanstack/react-table'), 'pengambilan data, tabel & halaman'],
    ['React Router', versi('react-router'), 'navigasi halaman'],
  ] },
  { ikon: 'server', judul: 'Server aplikasi', warna: 'bg-green-50 text-green-700', isi: [
    ['Node.js', '24 LTS', 'runtime server'],
    ['Express', '5', 'API & proxy iServer'],
  ] },
  { ikon: 'data', judul: 'Basis data', warna: 'bg-amber-50 text-amber-700', isi: [
    ['PostgreSQL + PostGIS', '', 'data paket, ruas/saluran, rencana, realisasi & foto'],
  ] },
];

/** Pengaturan › Tentang aplikasi: pengembang & teknologi yang dipakai. */
export default function Tentang() {
  return (
    <div className="space-y-5">
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-5 bg-pemprov p-6 text-white">
          <img src="/logo-sulsel.svg" alt="" className="h-14 w-14 rounded-2xl bg-white/10 p-1.5" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold tracking-[.08em] text-white/70 uppercase">Tentang aplikasi</p>
            <h2 className="text-xl font-bold">SIMPRES Sulsel</h2>
            <p className="text-sm text-white/80">WebGIS monitoring preservasi jalan &amp; rehabilitasi irigasi · Bappelitbangda Provinsi Sulawesi Selatan</p>
          </div>
        </div>
        <div className="grid gap-4 p-6 md:grid-cols-2">
          <section aria-label="Pengembang" className="flex gap-4">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600"><Ikon n="gedung" /></span>
            <div>
              <p className="text-xs font-semibold tracking-[.06em] text-redup uppercase">Dikembangkan oleh</p>
              <p className="text-lg font-bold">SuperMap Indonesia</p>
              <p className="text-sm text-redup">Perancangan, pengembangan, dan implementasi WebGIS di atas platform SuperMap (iServer, iClient, iDesktopX).</p>
            </div>
          </section>
          <section aria-label="Pemilik" className="flex gap-4">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600"><Ikon n="peta" /></span>
            <div>
              <p className="text-xs font-semibold tracking-[.06em] text-redup uppercase">Untuk</p>
              <p className="text-lg font-bold">Bappelitbangda Prov. Sulawesi Selatan</p>
              <p className="text-sm text-redup">Pemantauan progres fisik paket preservasi jalan dan rehabilitasi daerah irigasi.</p>
            </div>
          </section>
        </div>
      </Card>

      <Card as="section" aria-label="Teknologi yang digunakan" className="p-6">
        <h2 className="font-bold">Teknologi yang digunakan</h2>
        <p className="mt-0.5 text-sm text-redup">Versi tampilan diambil langsung dari paket yang terpasang.</p>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {STACK.map((g) => (
            <div key={g.judul} className="rounded-2xl border border-garis p-4">
              <p className="flex items-center gap-2.5 font-bold"><span className={`grid h-9 w-9 place-items-center rounded-lg ${g.warna}`}><Ikon n={g.ikon} className="h-[18px] w-[18px]" /></span>{g.judul}</p>
              <ul className="mt-3 space-y-2">
                {g.isi.map(([nama, v, ket]) => (
                  <li key={nama} className="flex items-baseline gap-2 text-sm">
                    <span className="font-semibold">{nama}</span>
                    {v && <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">{v}</span>}
                    <span className="ml-auto text-right text-xs text-redup">{ket}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
