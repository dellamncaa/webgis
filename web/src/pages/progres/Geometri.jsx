import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import MapView from '../../map/MapView.jsx';
import { apiFetch } from '../../api/client.js';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { Card, Cari, PageHeader } from '../../components/ui.jsx';
import Konfirmasi from '../../components/Konfirmasi.jsx';
import { addGeometriLayer, fiturUnggah, sorotGeometri, titikPerkiraan, updateGeometri } from '../../map/geometriLayer.js';
import { fitTo } from '../../map/ruasLayer.js';
import { bagianBaru, bagianTanggung, dariGeometri, keGeometri, kosong, pasangEditor } from '../../map/editorGaris.js';
import { BATAS_JARAK, cekLokasiGaris } from '../../progres/jarakGaris.js';
import { PemilihModul } from '../../lib/modul.jsx';

/**
 * Geometri ruas jalan / saluran irigasi (khusus admin, 2026-12-11; irigasi 2026-12-14 dengan alur yang sama persis).
 * Ruas/saluran tanpa garis tampil sebagai titik perkiraan. Admin memberi garis lewat: unggah .zip SHP / .gpkg, gambar di peta,
 * atau QGIS / iDesktopX (WFS iServer `simpres_pg`). Menyimpan ke dataset line_jalan / line_irigasi (database PostGIS simpres).
 * Data selalu diambil segar dari iServer saat halaman dibuka / jendela kembali difokuskan (setelah edit di QGIS/iDesktopX).
 */

/** Istilah & nama kolom per jenis. Yang berbeda antara jalan dan irigasi hanya ini. */
export const KAMUS = {
  jalan: {
    jenis: 'jalan', api: '/api/admin/geometri', satuan: 'ruas', Satuan: 'Ruas', kode: 'kode_ruas', line: 'line_jalan',
    titik: 'titik_perkiraan_jalan', contohKode: 'MYC-P3-07', atribut: 'kode_ruas, nama_ruas, paket, kab_kota', telusur: 'jalan',
    judul: 'Geometri ruas jalan',
  },
  irigasi: {
    jenis: 'irigasi', api: '/api/admin/geometri/irigasi', satuan: 'saluran', Satuan: 'Saluran', kode: 'kode_sal', line: 'line_irigasi',
    titik: 'titik_perkiraan_irigasi', contohKode: 'DI-7302-001-S03', atribut: 'kode_sal, nama_sal, jenis, kode_di, nama_di, paket, kab_kota',
    telusur: 'saluran', judul: 'Geometri saluran irigasi',
  },
};
const KamusCtx = createContext(KAMUS.jalan);
const useKamus = () => useContext(KamusCtx);

// ── Ikon (gaya sama dengan ikon menu samping: garis 2px, 24×24) ──
const PATH = {
  buku: <path d="M2 5a2 2 0 0 1 2-2h5a3 3 0 0 1 3 3v14a2 2 0 0 0-2-2H4a2 2 0 0 1-2-2zM22 5a2 2 0 0 0-2-2h-5a3 3 0 0 0-3 3v14a2 2 0 0 1 2-2h6a2 2 0 0 0 2-2z" />,
  unggah: <path d="M12 15V3M7 8l5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />,
  pensil: <path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />,
  sampah: <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v5M14 11v5" />,
  urung: <path d="M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3" />,
  tambah: <path d="M12 5v14M5 12h14" />,
  kosongkan: <><circle cx="12" cy="12" r="9" /><path d="m15 9-6 6M9 9l6 6" /></>,
  centang: <path d="M20 6 9 17l-5-5" />,
  tutup: <path d="M18 6 6 18M6 6l12 12" />,
  garis: <><path d="M4 18 9 10l5 4 6-9" /><circle cx="4" cy="18" r="1.6" /><circle cx="20" cy="5" r="1.6" /></>,
  titik: <><path d="M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z" /><circle cx="12" cy="9" r="2.5" /></>,
  salin: <><rect x="8" y="8" width="13" height="13" rx="2" /><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" /></>,
  lapisan: <path d="m12 3 9 5-9 5-9-5zM3 13l9 5 9-5" />,
  label: <path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9zM7.5 7.5h.01" />,
  simpan: <path d="M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM7 3v6h8M7 21v-7h10v7" />,
  segar: <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />,
  awas: <path d="M12 3 2 20h20zM12 10v4M12 17h.01" />,
  panah: <path d="M5 12h14M13 6l6 6-6 6" />,
  berkas: <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6" />,
  klik: <path d="m4 4 7 17 2.5-7.5L21 11z" />,
};
function Ikon({ n, className = 'h-4 w-4' }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={`${className} shrink-0`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {PATH[n]}
    </svg>
  );
}

const km = (n) => (n == null ? '–' : `${n.toLocaleString('id-ID', { maximumFractionDigits: 2 })} km`);
const TAB = [['belum', 'Tanpa garis'], ['ada', 'Bergaris'], ['semua', 'Semua']];
const tombol = 'inline-flex h-10 items-center justify-center gap-2 rounded-xl px-3.5 text-sm font-semibold disabled:opacity-50';
const tombolGaris = `${tombol} border border-slate-200 bg-white hover:bg-pemprov-muda`;
const tombolUtama = `${tombol} bg-aspal text-white hover:bg-aspal-terang`;
const KOSONG_FC = { type: 'FeatureCollection', features: [] };

/** Ringkas atribut unggahan (kolom kode/nama dulu). */
function ringkasAtribut(atr = {}) {
  const penting = (k) => /kode|nama|name|ruas|sal/i.test(k);
  return Object.entries(atr).filter(([, v]) => v != null && v !== '')
    .sort(([a], [b]) => Number(!penting(a)) - Number(!penting(b)))
    .slice(0, 2).map(([, v]) => v).join(' · ');
}

// ── Tutorial QGIS / iDesktopX ──
const langkah = (K) => ({
  qgis: [
    ['lapisan', 'Tambah layer WFS', <>Layer › Add Layer › <b>Add WFS Layer</b> › New. Tempel alamat di atas, versi <b>1.0.0</b>.</>],
    ['titik', 'Pilih dua layer', <><b>{K.line}</b> dan <b>{K.titik}</b>. Beri label titik dengan <b>{K.kode}</b>.</>],
    ['pensil', 'Gambar garis', <>Pilih {K.line} › Toggle Editing › <b>Add Line Feature</b>. Telusuri {K.telusur} mulai dari titik perkiraan.</>],
    ['label', 'Isi atribut = titik perkiraan', <>Salin <b>{K.atribut}</b> dari titiknya (atau dari detail {K.satuan} di halaman ini).</>],
    ['simpan', 'Simpan', <><b>Save Layer Edits</b>. Kembali ke halaman ini: {K.satuan} pindah ke tab Bergaris.</>],
  ],
  idesktopx: [
    ['lapisan', 'Buka database simpres', <>Open Database Datasource › <b>PostgreSQL / PostGIS</b>, database <b>simpres</b>. Buka dataset <b>{K.line}</b> di peta.</>],
    ['pensil', 'Gambar garis', <>Jadikan layer {K.line} <b>Editable</b>, lalu gambar garis langsung di {K.line} menelusuri {K.telusur}nya.</>],
    ['label', 'Isi atribut = titik perkiraan', <>Salin <b>{K.atribut}</b> dari detail {K.satuan} di halaman ini (tombol salin). {K.kode} wajib sama persis.</>],
    ['simpan', 'Simpan', <>Simpan; tidak perlu publish ulang. Kembali ke halaman ini: {K.satuan} pindah ke tab Bergaris.</>],
  ],
});

function Tutorial({ data, onTutup }) {
  const id = useId();
  const K = useKamus();
  const [alat, setAlat] = useState('qgis');
  const [tersalin, setTersalin] = useState(false);
  const salin = async () => {
    try { await navigator.clipboard.writeText(data.wfs_url); setTersalin(true); } catch { /* clipboard ditolak browser */ }
  };
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onTutup(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onTutup]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-aspal/50 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onTutup(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby={id} className="max-h-full w-full max-w-xl overflow-y-auto rounded-2xl bg-white shadow-xl">
        <div className="flex items-center gap-3 border-b border-garis px-5 py-4">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-pemprov-muda text-pemprov"><Ikon n="buku" /></span>
          <h2 id={id} className="flex-1 text-lg font-bold tracking-tight">Edit {K.satuan} di QGIS / iDesktopX</h2>
          <button type="button" aria-label="Tutup" onClick={onTutup} className="grid h-9 w-9 place-items-center rounded-lg text-redup hover:bg-kapur"><Ikon n="tutup" /></button>
        </div>

        <div className="space-y-5 p-5 text-sm">
          {/* Dari titik ke garis */}
          <section aria-label="Dari titik ke garis" className="rounded-xl bg-kapur p-4">
            <div className="flex items-center justify-between gap-2 text-center text-xs font-semibold">
              <span className="flex flex-1 flex-col items-center gap-1.5"><span className="grid h-10 w-10 place-items-center rounded-full bg-white text-slate-500 shadow-sm"><Ikon n="titik" className="h-5 w-5" /></span>Titik perkiraan</span>
              <Ikon n="panah" className="h-4 w-4 text-slate-400" />
              <span className="flex flex-1 flex-col items-center gap-1.5"><span className="grid h-10 w-10 place-items-center rounded-full bg-white text-[#DB2777] shadow-sm"><Ikon n="pensil" className="h-5 w-5" /></span>Gambar garis,<br />atribut sama</span>
              <Ikon n="panah" className="h-4 w-4 text-slate-400" />
              <span className="flex flex-1 flex-col items-center gap-1.5"><span className="grid h-10 w-10 place-items-center rounded-full bg-white text-pemprov shadow-sm"><Ikon n="garis" className="h-5 w-5" /></span>{K.Satuan} bergaris</span>
            </div>
            <p className="mt-3 text-xs text-slate-600">Atribut garis harus <b>sama dengan titik perkiraan</b>. Terlewat atau salah ketik? Halaman ini menandainya dan bisa menyamakannya.
              Titik perkiraan <b>tidak perlu dihapus</b>: begitu {K.satuan} punya garis, SIMPRES otomatis tidak menampilkannya.</p>
          </section>

          {/* Langkah */}
          <div>
            <div role="tablist" aria-label="Aplikasi" className="mb-3 flex gap-1 rounded-xl bg-slate-100 p-1">
              {[['qgis', 'QGIS'], ['idesktopx', 'iDesktopX']].map(([k, label]) => (
                <button key={k} type="button" role="tab" aria-selected={alat === k} onClick={() => setAlat(k)}
                  className="flex-1 rounded-lg py-1.5 text-sm font-semibold text-redup aria-selected:bg-white aria-selected:text-aspal aria-selected:shadow-sm">{label}</button>
              ))}
            </div>
            {alat === 'qgis' ? (
              <div className="mb-3">
                <p className="mb-1.5 text-xs font-semibold text-redup">Alamat WFS</p>
                <div className="flex items-center gap-2 rounded-xl border border-garis p-1.5 pl-3">
                  <code className="min-w-0 flex-1 truncate text-xs">{data.wfs_url ?? '(belum aktif)'}</code>
                  {data.wfs_url && (
                    <button type="button" onClick={salin} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-pemprov-muda px-2.5 text-xs font-semibold text-pemprov">
                      <Ikon n={tersalin ? 'centang' : 'salin'} className="h-3.5 w-3.5" />{tersalin ? 'Tersalin' : 'Salin'}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <p className="mb-3 flex items-start gap-2 rounded-xl bg-kapur px-3 py-2 text-xs text-slate-600"><Ikon n="awas" className="mt-px h-3.5 w-3.5" />Layer WFS di iDesktopX hanya untuk dibaca. Edit langsung di database PostGIS <b>simpres</b>; minta alamat & akun database ke admin server.</p>
            )}
            <ol className="space-y-3">
              {langkah(K)[alat].map(([ikon, judul, isi], i) => (
                <li key={judul} className="flex gap-3">
                  <span className="relative grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-pemprov-muda text-pemprov">
                    <Ikon n={ikon} />
                    <span className="absolute -top-1.5 -right-1.5 grid h-4 w-4 place-items-center rounded-full bg-pemprov text-[10px] font-bold text-white">{i + 1}</span>
                  </span>
                  <span className="min-w-0 pt-0.5"><b className="block">{judul}</b><span className="text-slate-600">{isi}</span></span>
                </li>
              ))}
            </ol>
          </div>
          <p className="flex items-start gap-2 text-xs text-redup"><Ikon n="segar" className="mt-px h-3.5 w-3.5" />Peta pengguna lain ikut diperbarui paling lama 5 menit.</p>
        </div>
      </div>
    </div>
  );
}

const angkaKm = (n) => n.toLocaleString('id-ID', { maximumFractionDigits: 1 });

/** Keterangan lokasi garis terhadap titik perkiraan ruas (lihat jalan/jarakGaris.js). */
function InfoLokasi({ lokasi, ruas, yakin, onYakin }) {
  const K = useKamus();
  if (!lokasi) return null;
  const { tingkat, jarak_km: j } = lokasi;
  const gaya = { ok: 'text-green-800', perhatian: 'text-amber-900', takdicek: 'text-redup', jauh: 'text-rambu', luar: 'text-rambu' }[tingkat];
  const teks = {
    ok: `${angkaKm(j)} km dari titik perkiraan`,
    perhatian: `${angkaKm(j)} km dari titik perkiraan, periksa lagi`,
    takdicek: `${K.Satuan} tanpa titik perkiraan, jarak tidak bisa dicek`,
    jauh: `Jauh: ${angkaKm(j)} km dari titik perkiraan (batas ${BATAS_JARAK.jauhKm} km)`,
    luar: 'Di luar Sulawesi Selatan, tidak bisa disimpan',
  }[tingkat];
  return (
    <div className="space-y-1">
      <p className={`flex items-center gap-1.5 text-xs ${gaya}`}><Ikon n={tingkat === 'ok' ? 'centang' : tingkat === 'takdicek' ? 'titik' : 'awas'} className="h-3.5 w-3.5" />{teks}</p>
      {lokasi.beda_panjang && ruas?.panjang_km && (
        <p className="flex items-center gap-1.5 text-xs text-amber-900"><Ikon n="awas" className="h-3.5 w-3.5" />Panjang {angkaKm(lokasi.panjang_km)} km, data {K.satuan} {angkaKm(ruas.panjang_km)} km</p>
      )}
      {tingkat === 'jauh' && onYakin && (
        <label className="flex items-center gap-2 text-xs font-semibold text-rambu">
          <input type="checkbox" checked={!!yakin} onChange={(e) => onYakin(e.target.checked)} />Saya yakin garis ini benar
        </label>
      )}
    </div>
  );
}

/** Ringkasan hasil pemeriksaan berkas (dari respons /pratinjau). */
export function ringkasPeriksa(x, perKode = new Map()) {
  const total = x.fitur.length;
  const lokasi = x.fitur.filter((f) => f.saran && perKode.get(f.saran.kode)).map((f) => cekLokasiGaris(perKode.get(f.saran.kode), f.geometry).tingkat);
  const jauh = lokasi.filter((t) => t === 'jauh').length;
  const luar = lokasi.filter((t) => t === 'luar').length;
  const otomatis = x.fitur.filter((f) => f.saran).length;
  const adaAtribut = x.fitur.some((f) => Object.values(f.atribut ?? {}).some((v) => v != null && v !== ''));
  const bergaris = x.fitur.filter((f) => f.saran?.sudah_ada_garis).length;
  const dariLokasi = x.fitur.filter((f) => f.saran?.dasar === 'lokasi').length;
  return { total, otomatis, dariAtribut: otomatis - dariLokasi, dariLokasi, manual: total - otomatis, adaAtribut, bergaris, jauh, luar };
}

const MB = (b) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toLocaleString('id-ID', { maximumFractionDigits: 1 })} MB`);

/** Unggah garis: 1 siapkan berkas (panduan) → 2 periksa otomatis → tombol Unggah aktif bila berkas diterima. */
function DialogUnggah({ ruas, onTutup, onLanjut }) {
  const id = useId();
  const K = useKamus();
  const input = useRef(null);
  const [berkas, setBerkas] = useState(null);
  const [seret, setSeret] = useState(false);
  const periksa = useMutation({
    mutationFn: (file) => apiFetch(`${K.api}/pratinjau?nama=${encodeURIComponent(file.name)}`,
      { method: 'POST', teks: file, contentType: 'application/octet-stream' }),
  });
  const pilih = (f) => {
    if (!f) return;
    setBerkas(f);
    periksa.reset();
    periksa.mutate(f);
  };
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape' && !periksa.isPending) onTutup(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onTutup, periksa.isPending]);
  const x = periksa.data;
  const r = x ? ringkasPeriksa(x, new Map(ruas.map((y) => [y.kode, y]))) : null;
  const Baris = ({ ok = true, warn = false, children }) => (
    <li className="flex items-start gap-2.5">
      <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${warn ? 'bg-amber-100 text-amber-700' : ok ? 'bg-green-100 text-green-700' : 'bg-rambu/10 text-rambu'}`}>
        <Ikon n={warn ? 'awas' : ok ? 'centang' : 'tutup'} className="h-3 w-3" />
      </span>
      <span className="min-w-0">{children}</span>
    </li>
  );
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-aspal/50 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget && !periksa.isPending) onTutup(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby={id} className="flex max-h-full w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
        <div className="flex items-center gap-3 border-b border-garis px-5 py-4">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-pemprov-muda text-pemprov"><Ikon n="unggah" /></span>
          <h2 id={id} className="flex-1 text-lg font-bold tracking-tight">Unggah garis {K.satuan}</h2>
          <button type="button" aria-label="Tutup" onClick={onTutup} className="grid h-9 w-9 place-items-center rounded-lg text-redup hover:bg-kapur"><Ikon n="tutup" /></button>
        </div>

        <div className="space-y-5 overflow-y-auto p-5 text-sm">
          {/* Langkah */}
          <ol className="flex items-center gap-2 text-xs font-semibold" aria-label="Tahapan">
            {['Siapkan berkas', 'Periksa', 'Pasangkan & simpan'].map((t, i) => {
              const aktif = i === (x ? 1 : 0);
              return (
                <li key={t} className="flex flex-1 items-center gap-2">
                  <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${aktif ? 'bg-pemprov text-white' : i < (x ? 1 : 0) ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-redup'}`}>
                    {i < (x ? 1 : 0) ? <Ikon n="centang" className="h-3 w-3" /> : i + 1}
                  </span>
                  <span className={aktif ? 'text-aspal' : 'text-redup'}>{t}</span>
                </li>
              );
            })}
          </ol>

          {/* Ketentuan berkas */}
          <section aria-label="Ketentuan berkas" className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl bg-kapur p-3">
              <p className="flex items-center gap-2 font-semibold"><Ikon n="berkas" className="h-4 w-4 text-pemprov" />Format</p>
              <ul className="mt-1.5 space-y-0.5 text-xs text-slate-600">
                <li><b>.zip</b> Shapefile: .shp + .dbf + <b>.prj</b></li>
                <li>atau <b>.gpkg</b> GeoPackage</li>
                <li>Maks. 25 MB · 500 garis</li>
              </ul>
            </div>
            <div className="rounded-xl bg-kapur p-3">
              <p className="flex items-center gap-2 font-semibold"><Ikon n="garis" className="h-4 w-4 text-pemprov" />Isi</p>
              <ul className="mt-1.5 space-y-0.5 text-xs text-slate-600">
                <li>Hanya <b>garis</b> (bukan titik/poligon)</li>
                <li>Koordinat <b>WGS 84 · EPSG:4326</b>, sama dengan {K.line}</li>
                <li>Satu {K.satuan} = satu garis</li>
              </ul>
            </div>
            <div className="rounded-xl bg-pemprov-muda p-3 sm:col-span-2">
              <p className="flex items-center gap-2 font-semibold text-pemprov"><Ikon n="label" className="h-4 w-4" />Atribut</p>
              <p className="mt-1 text-xs text-slate-700">Boleh tanpa atribut: garis dipasangkan otomatis ke <b>titik perkiraan terdekat</b> (≤ {BATAS_JARAK.perhatianKm} km)
                dan atributnya diambil dari {K.satuan} itu. Kolom <b>{K.kode}</b> (mis. {K.contohKode}) dipakai lebih dulu bila ada.</p>
            </div>
          </section>

          {/* Pilih berkas */}
          <div
            onDragOver={(e) => { e.preventDefault(); setSeret(true); }}
            onDragLeave={() => setSeret(false)}
            onDrop={(e) => { e.preventDefault(); setSeret(false); pilih(e.dataTransfer.files?.[0]); }}
            className={`flex flex-col items-center gap-2 rounded-xl border-2 border-dashed p-5 text-center ${seret ? 'border-pemprov bg-pemprov-muda' : 'border-slate-200'}`}>
            <span className="grid h-10 w-10 place-items-center rounded-full bg-pemprov-muda text-pemprov"><Ikon n="unggah" className="h-5 w-5" /></span>
            {berkas
              ? <p className="font-semibold">{berkas.name} <span className="font-normal text-redup">· {MB(berkas.size)}</span></p>
              : <p className="text-slate-600">Seret berkas ke sini, atau</p>}
            <input ref={input} type="file" accept=".zip,.gpkg" className="hidden" aria-label="Pilih berkas SHP (zip) atau GeoPackage"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; pilih(f); }} />
            <button type="button" onClick={() => input.current?.click()} disabled={periksa.isPending} className={tombolGaris}>
              {berkas ? 'Ganti berkas' : 'Pilih berkas'}</button>
          </div>

          {/* Hasil pemeriksaan */}
          {periksa.isPending && <p role="status" className="text-center text-redup">Memeriksa berkas…</p>}
          {periksa.error && (
            <section aria-label="Hasil pemeriksaan" className="rounded-xl border border-rambu/30 bg-rambu/5 p-3">
              <ul className="space-y-2"><Baris ok={false}><b>Berkas ditolak.</b> {periksa.error.message}</Baris></ul>
            </section>
          )}
          {x && r && (
            <section aria-label="Hasil pemeriksaan" className="rounded-xl border border-garis p-3">
              <p className="mb-2 font-semibold">Hasil pemeriksaan</p>
              <ul className="space-y-2">
                <Baris><b>{r.total} garis</b> terbaca ({x.format === 'gpkg' ? 'GeoPackage' : 'Shapefile'})</Baris>
                {x.lapisan.every((l) => /4326|WGS[_ ]?(19)?84$|GCS_WGS_1984|^WGS 84$/i.test(l.crs))
                  ? <Baris>Sistem koordinat: {x.lapisan.map((l) => l.crs).join(', ')} (EPSG:4326, sama dengan {K.line})</Baris>
                  : <Baris warn>Sistem koordinat {x.lapisan.map((l) => l.crs).join(', ')}: diubah otomatis ke <b>EPSG:4326</b> saat disimpan.</Baris>}
                {!r.adaAtribut && <Baris>Tanpa atribut: dipasangkan lewat titik perkiraan terdekat.</Baris>}
                {r.dariAtribut > 0 && <Baris><b>{r.dariAtribut}</b> garis cocok dari {K.kode} / nama.</Baris>}
                {r.dariLokasi > 0 && <Baris><b>{r.dariLokasi}</b> garis cocok dari titik perkiraan terdekat.</Baris>}
                {r.manual > 0 && <Baris warn><b>{r.manual}</b> garis tidak dekat titik perkiraan mana pun: pilih {K.satuan}nya manual.</Baris>}
                {r.jauh > 0 && <Baris warn><b>{r.jauh}</b> garis lebih dari {BATAS_JARAK.jauhKm} km dari titik perkiraan {K.satuan}nya: periksa saat memasangkan.</Baris>}
                {r.luar > 0 && <Baris ok={false}><b>{r.luar}</b> garis di luar Sulawesi Selatan: tidak bisa disimpan.</Baris>}
                {r.bergaris > 0 && <Baris warn><b>{r.bergaris}</b> {K.satuan} sudah punya garis: perlu centang “Ganti garis lama”.</Baris>}
                {x.peringatan.map((p) => <Baris key={p} warn>{p}</Baris>)}
              </ul>
            </section>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-garis p-4">
          <button type="button" onClick={onTutup} disabled={periksa.isPending} className={tombolGaris}>Batal</button>
          <button type="button" onClick={() => onLanjut(x)} disabled={!x} className={tombolUtama}><Ikon n="unggah" />Unggah</button>
        </div>
      </div>
    </div>
  );
}

function DaftarRuas({ pilihJenis = null, ruas, tab, setTab, q, setQ, dipilih, onPilih, hitung }) {
  const K = useKamus();
  const tersaring = ruas.filter((r) => (tab === 'semua' || (tab === 'ada' ? r.jumlah_garis > 0 : !r.jumlah_garis))
    && (!q || `${r.kode} ${r.nama} ${r.kab ?? ''}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-3 border-b border-garis p-4">
        {/* Jenis garis yang sedang diedit, menempel di atas daftar supaya admin sadar dataset mana yang diubah (2026-12-15). */}
        {pilihJenis && (
          <div className="border-b border-garis pb-3">
            <p className="mb-1.5 text-[11px] font-bold tracking-[.06em] text-redup uppercase">Garis yang diedit</p>
            {pilihJenis}
          </div>
        )}
        <div role="tablist" aria-label={`Saring ${K.satuan}`} className="flex gap-1 rounded-xl bg-slate-100 p-1">
          {TAB.map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className="flex-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-semibold text-redup aria-selected:bg-white aria-selected:text-aspal aria-selected:shadow-sm">
              {label} ({hitung[k]})
            </button>
          ))}
        </div>
        <Cari label={`Cari ${K.satuan}`} placeholder={`Cari kode / nama ${K.satuan}`} value={q} onChange={setQ} className="w-full" />
      </div>
      <ul className="min-h-0 flex-1 divide-y divide-garis overflow-y-auto" aria-label={`Daftar ${K.satuan}`}>
        {tersaring.map((r) => (
          <li key={r.kode}>
            <button type="button" onClick={() => onPilih(r.kode)} aria-current={dipilih === r.kode ? 'true' : undefined}
              className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 aria-[current=true]:bg-pemprov-muda">
              <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${r.jumlah_garis ? 'bg-pemprov-muda text-pemprov' : 'bg-slate-100 text-slate-500'}`}>
                <Ikon n={r.jumlah_garis ? 'garis' : 'titik'} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{r.nama}</span>
                <span className="block truncate text-xs text-redup">{r.kode} · {K.jenis === 'irigasi' ? r.paket?.nama : r.paket?.kode}</span>
              </span>
              {r.jumlah_garis > 0 && <span className="shrink-0 text-xs text-redup">{km(r.panjang_garis_km)}</span>}
            </button>
          </li>
        ))}
        {!tersaring.length && <li className="p-5 text-sm text-redup">Tidak ada {K.satuan}.</li>}
      </ul>
    </div>
  );
}

/** Atribut titik perkiraan ruas/saluran (= kolom titik_perkiraan_*), untuk disalin ke QGIS / iDesktopX. */
function AtributTitik({ r }) {
  const K = useKamus();
  const [tersalin, setTersalin] = useState('');
  const paket = r.paket?.kode?.match(/(\d+)\s*$/)?.[1] ?? '';
  const nilai = K.jenis === 'irigasi'
    ? [['kode_sal', r.kode], ['nama_sal', r.nama], ['jenis', r.kelas ?? ''], ['kode_di', r.paket?.kode_di ?? ''], ['nama_di', r.paket?.nama_di ?? ''],
      ['paket', paket], ['kab_kota', r.kab ?? '']]
    : [['kode_ruas', r.kode], ['nama_ruas', r.nama], ['paket', paket], ['kab_kota', r.kab ?? '']];
  const salin = async (k, v) => { try { await navigator.clipboard.writeText(String(v)); setTersalin(k); } catch { /* ditolak browser */ } };
  return (
    <details className="group rounded-xl bg-white ring-1 ring-garis">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-600">
        <Ikon n="label" className="h-3.5 w-3.5" />Atribut untuk QGIS / iDesktopX<Ikon n="panah" className="ml-auto h-3.5 w-3.5 transition-transform group-open:rotate-90" />
      </summary>
      <dl className="divide-y divide-garis border-t border-garis text-xs">
        {nilai.map(([k, v]) => (
          <div key={k} className="flex items-center gap-2 px-3 py-1.5">
            <dt className="w-20 shrink-0 font-mono text-redup">{k}</dt>
            <dd className="min-w-0 flex-1 truncate font-medium">{v || '–'}</dd>
            <button type="button" aria-label={`Salin ${k}`} onClick={() => salin(k, v)} className="grid h-6 w-6 place-items-center rounded-md text-redup hover:bg-pemprov-muda hover:text-pemprov">
              <Ikon n={tersalin === k ? 'centang' : 'salin'} className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </dl>
    </details>
  );
}

function DetailRuas({ r, bisaEdit, onGambar, onHapus, onTutup }) {
  const K = useKamus();
  const bergaris = r.jumlah_garis > 0;
  return (
    <div className="space-y-3 border-b border-garis bg-slate-50 p-4">
      <div className="flex items-start gap-3">
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${bergaris ? 'bg-pemprov text-white' : 'bg-white text-slate-500 ring-1 ring-garis'}`}>
          <Ikon n={bergaris ? 'garis' : 'titik'} className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-bold leading-snug">{r.nama}</h2>
          <p className="text-xs text-redup">{r.kode} · {K.jenis === 'irigasi' ? r.paket?.nama : r.paket?.kode}{r.kab ? ` · ${r.kab}` : ''}</p>
          <p className="mt-1 text-xs font-semibold text-slate-600">{bergaris ? `Garis ${km(r.panjang_garis_km)}` : 'Titik perkiraan (belum bergaris)'}</p>
        </div>
        <button type="button" aria-label="Tutup detail" onClick={onTutup} className="grid h-8 w-8 place-items-center rounded-lg text-redup hover:bg-white"><Ikon n="tutup" /></button>
      </div>
      <AtributTitik r={r} />
      {r.jumlah_garis > 1 && <p className="flex items-start gap-2 text-xs text-rambu"><Ikon n="awas" className="h-3.5 w-3.5" />Ada {r.jumlah_garis} garis untuk {K.satuan} ini. Gabungkan dulu di QGIS/iDesktopX.</p>}
      {bisaEdit && r.jumlah_garis <= 1 && (
        <div className="flex gap-2">
          <button type="button" onClick={onGambar} className={`${tombolUtama} flex-1`}><Ikon n="pensil" />{bergaris ? 'Edit garis' : 'Gambar garis'}</button>
          {bergaris && <button type="button" onClick={onHapus} aria-label="Hapus garis" title="Hapus garis" className={`${tombolGaris} text-rambu`}><Ikon n="sampah" /></button>}
        </div>
      )}
    </div>
  );
}

function PanelUnggah({ pratinjau, ruas, pasangan, setPasangan, sorot, setSorot, onBatal, onSimpan, pending }) {
  const K = useKamus();
  const perKode = useMemo(() => new Map(ruas.map((r) => [r.kode, r])), [ruas]);
  const dipakai = new Map(Object.entries(pasangan).filter(([, p]) => p.kode).map(([no, p]) => [p.kode, Number(no)]));
  const terpasang = Object.values(pasangan).filter((p) => p.kode);
  const butuhGanti = terpasang.filter((p) => perKode.get(p.kode)?.jumlah_garis === 1 && !p.ganti);
  const ganda = terpasang.filter((p) => perKode.get(p.kode)?.jumlah_garis > 1);
  const lokasiDari = (f) => { const p = pasangan[f.no]; const t = p?.kode ? perKode.get(p.kode) : null; return t ? cekLokasiGaris(t, f.geometry) : null; };
  const lokasi = Object.fromEntries(pratinjau.fitur.map((f) => [f.no, lokasiDari(f)]));
  const luar = pratinjau.fitur.filter((f) => lokasi[f.no]?.tingkat === 'luar').length;
  const belumYakin = pratinjau.fitur.filter((f) => lokasi[f.no]?.tingkat === 'jauh' && !pasangan[f.no]?.yakin).length;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-2 border-b border-garis p-4">
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-orange-50 text-orange-600"><Ikon n="berkas" /></span>
          <div className="min-w-0">
            <h2 className="truncate font-bold">{pratinjau.berkas || 'Berkas unggahan'}</h2>
            <p className="text-xs text-redup">{pratinjau.fitur.length} garis · periksa pasangan lalu simpan</p>
          </div>
        </div>
        {pratinjau.peringatan.map((p) => <p key={p} className="flex items-start gap-2 rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-900"><Ikon n="awas" className="mt-px h-3.5 w-3.5" />{p}</p>)}
      </div>
      <ul className="min-h-0 flex-1 divide-y divide-garis overflow-y-auto" aria-label="Garis unggahan">
        {pratinjau.fitur.map((f) => {
          const p = pasangan[f.no] ?? { kode: '' };
          const target = p.kode ? perKode.get(p.kode) : null;
          return (
            <li key={f.no} onMouseEnter={() => setSorot(f.no)} className={`space-y-2 px-4 py-3 ${sorot === f.no ? 'bg-amber-50' : ''}`}>
              <div className="flex items-baseline gap-2 text-sm">
                <b className="text-orange-600">#{f.no}</b>
                <span className="min-w-0 flex-1 truncate text-xs text-redup">{ringkasAtribut(f.atribut) || <i>tanpa atribut</i>}</span>
                <span className="shrink-0 text-xs text-redup">{km(f.panjang_km)}</span>
              </div>
              <select aria-label={`Pasangkan garis #${f.no} ke ${K.satuan}`} value={p.kode} className="field py-2 text-sm"
                onChange={(e) => setPasangan((x) => ({ ...x, [f.no]: { kode: e.target.value, ganti: false, yakin: false } }))}>
                <option value="">— jangan disimpan —</option>
                {ruas.map((r) => (
                  <option key={r.kode} value={r.kode} disabled={dipakai.has(r.kode) && dipakai.get(r.kode) !== f.no}>
                    {r.kode} · {r.nama}{r.jumlah_garis ? ' (bergaris)' : ''}
                  </option>
                ))}
              </select>
              {f.saran && p.kode === f.saran.kode && (
                <p className="flex items-center gap-1.5 text-[11px] text-redup"><Ikon n={f.saran.dasar === 'lokasi' ? 'titik' : 'label'} className="h-3 w-3" />
                  {f.saran.dasar === 'lokasi' ? 'Otomatis dari titik perkiraan terdekat' : `Otomatis dari kolom ${f.saran.dasar === 'kode' ? K.kode : 'nama'}`}</p>
              )}
              {target?.jumlah_garis === 1 && (
                <label className="flex items-center gap-2 text-xs text-amber-900">
                  <input type="checkbox" checked={!!p.ganti} onChange={(e) => setPasangan((x) => ({ ...x, [f.no]: { ...p, ganti: e.target.checked } }))} />
                  Ganti garis lama
                </label>
              )}
              {target?.jumlah_garis > 1 && <p className="text-xs text-rambu">{K.Satuan} ini punya {target.jumlah_garis} garis. Gabungkan dulu.</p>}
              <InfoLokasi lokasi={lokasi[f.no]} ruas={target} yakin={p.yakin} onYakin={(v) => setPasangan((x) => ({ ...x, [f.no]: { ...p, yakin: v } }))} />
            </li>
          );
        })}
      </ul>
      <div className="space-y-2 border-t border-garis p-4">
        {butuhGanti.length > 0 && <p className="text-xs text-amber-900">Centang “Ganti garis lama” atau pilih “jangan disimpan”.</p>}
        {belumYakin > 0 && <p className="text-xs text-rambu">{belumYakin} garis jauh dari titik perkiraan: centang “Saya yakin” atau ganti pasangannya.</p>}
        {luar > 0 && <p className="text-xs text-rambu">{luar} garis di luar Sulawesi Selatan: pilih “jangan disimpan”.</p>}
        <div className="flex gap-2">
          <button type="button" onClick={onBatal} className={`${tombolGaris} flex-1`}>Batal</button>
          <button type="button" onClick={onSimpan} disabled={pending || !terpasang.length || butuhGanti.length > 0 || ganda.length > 0 || belumYakin > 0 || luar > 0} className={`${tombolUtama} flex-1`}>
            <Ikon n="simpan" />{pending ? 'Menyimpan…' : `Simpan ${terpasang.length} garis`}
          </button>
        </div>
      </div>
    </div>
  );
}

function BilahEditor({ ruas, state, riwayat, onUrung, onBagian, onBersih, onBatal, onSimpan, pending, error }) {
  const geom = keGeometri(state);
  const tanggung = bagianTanggung(state);
  const lokasi = geom ? cekLokasiGaris(ruas, geom) : null;
  const ikonTombol = 'inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40';
  return (
    <div className="absolute top-3 right-14 left-3 z-10 rounded-2xl bg-white/95 p-2.5 shadow-lg backdrop-blur" role="region" aria-label="Alat gambar garis">
      <div className="flex flex-wrap items-center gap-1">
        <span className="mr-1 flex min-w-0 items-center gap-2 pl-1.5 text-sm"><Ikon n="pensil" className="h-4 w-4 text-[#DB2777]" /><b className="truncate">{ruas.kode}</b></span>
        <span className="mx-1 h-6 w-px bg-garis" aria-hidden="true" />
        <button type="button" onClick={onUrung} disabled={!riwayat} className={ikonTombol}><Ikon n="urung" />Urungkan</button>
        <button type="button" onClick={onBagian} disabled={!geom} className={ikonTombol} title="Mulai potongan garis terpisah"><Ikon n="tambah" />Bagian baru</button>
        <button type="button" onClick={onBersih} disabled={!state.bagian.some((b) => b.length)} className={ikonTombol}><Ikon n="kosongkan" />Kosongkan</button>
        <span className="flex-1" />
        <button type="button" onClick={onBatal} className={tombolGaris}>Batal</button>
        <button type="button" onClick={() => onSimpan(lokasi)} disabled={!geom || pending || lokasi?.tingkat === 'luar'} className={tombolUtama}><Ikon n="centang" />{pending ? 'Menyimpan…' : 'Simpan garis'}</button>
      </div>
      <p className="mt-1.5 flex items-center gap-1.5 px-1.5 text-xs text-redup"><Ikon n="klik" className="h-3.5 w-3.5" />Klik = tambah titik · seret = pindah · klik titik tengah = sisip · klik kanan = hapus</p>
      {lokasi && <div className="mt-1.5 px-1.5"><InfoLokasi lokasi={lokasi} ruas={ruas} /></div>}
      {tanggung > 0 && <p className="mt-1 px-1.5 text-xs text-amber-900">Bagian berisi 1 titik akan diabaikan.</p>}
      {error && <p role="alert" className="mt-2 rounded-md bg-rambu/10 px-3 py-2 text-sm text-rambu">{error}</p>}
    </div>
  );
}

function DialogHasil({ hasil, onTutup }) {
  const id = useId();
  const ok = hasil.filter((h) => h.ok).length;
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-aspal/50 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onTutup(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby={id} className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
        <h2 id={id} className="text-lg font-bold tracking-tight">Hasil penyimpanan garis</h2>
        <p className="mt-1 text-sm text-redup">{ok} dari {hasil.length} garis tersimpan.</p>
        <ul className="mt-3 max-h-64 space-y-1.5 overflow-y-auto text-sm">
          {hasil.map((h) => (
            <li key={h.kode} className="flex items-start gap-2">
              <span className={`mt-0.5 grid h-4 w-4 place-items-center rounded-full ${h.ok ? 'bg-green-100 text-green-700' : 'bg-rambu/10 text-rambu'}`}><Ikon n={h.ok ? 'centang' : 'tutup'} className="h-3 w-3" /></span>
              <span><b>{h.kode}</b> <span className="text-slate-600">{h.ok ? ({ ganti: 'garis diganti', lengkapi: 'atribut dilengkapi', samakan: 'atribut disamakan' }[h.aksi] ?? 'garis ditambahkan') : h.pesan}</span></span>
            </li>
          ))}
        </ul>
        <div className="mt-5 flex justify-end"><button type="button" onClick={onTutup} className={tombolUtama}>Selesai</button></div>
      </div>
    </div>
  );
}

/**
 * Halaman Geometri garis: pilih Jalan atau Irigasi di panel daftar, di atas tab Tanpa garis/Bergaris/Semua (garis jalan & saluran
 * disimpan di dataset berbeda). Pemilih hanya tampil saat tidak sedang menggambar/mengedit.
 * Pilihan awal dari alamat `?jenis=irigasi`, selain itu Jalan. Isi halaman dibuat ulang (key) saat jenis berganti
 * supaya tidak ada sisa pilihan/gambar.
 */
export default function Geometri() {
  const [sp, setSp] = useSearchParams();
  const pilih = sp.get('jenis') === 'irigasi' ? 'irigasi' : 'jalan';
  const setPilih = (j) => setSp((prev) => { const n = new URLSearchParams(prev); n.set('jenis', j); return n; }, { replace: true });
  return (
    <KamusCtx.Provider value={KAMUS[pilih]}>
      <IsiGeometri key={pilih}
        pilihJenis={<PemilihModul pilihan={['jalan', 'irigasi']} nilai={pilih} onUbah={setPilih} label="Jenis garis yang diedit" penuh
          labelTombol={{ jalan: 'Ruas jalan', irigasi: 'Saluran irigasi' }} />} />
    </KamusCtx.Provider>
  );
}

function IsiGeometri({ pilihJenis = null }) {
  const K = useKamus();
  const { user } = useAuth();
  const qc = useQueryClient();
  // segar=1: selalu ambil langsung dari iServer, jadi hasil edit di QGIS/iDesktopX terlihat begitu admin kembali ke halaman ini.
  const q = useQuery({ queryKey: ['geometri-admin', K.jenis], queryFn: () => apiFetch(`${K.api}?segar=1`),
    enabled: user?.role === 'admin', refetchOnWindowFocus: true });
  const [tab, setTab] = useState('belum');
  const [cari, setCari] = useState('');
  const [dipilih, setDipilih] = useState('');
  const [mode, setMode] = useState('lihat'); // lihat | gambar | unggah
  const [tutorial, setTutorial] = useState(false);
  const [pratinjau, setPratinjau] = useState(null);
  const [pasangan, setPasangan] = useState({});
  const [sorot, setSorot] = useState(-1);
  const [tanya, setTanya] = useState(null); // {jenis:'hapus'|'simpan-unggah'|'batal-gambar'}
  const [hasil, setHasil] = useState(null);
  const [pesan, setPesan] = useState('');
  const [galat, setGalat] = useState('');
  const [editState, setEditState] = useState(kosong());
  const [jumlahRiwayat, setJumlahRiwayat] = useState(0);
  const riwayat = useRef([]); // state editor sebelumnya, untuk Urungkan (maks. 50 langkah)
  const terakhir = useRef(kosong());
  const editor = useRef(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const d = q.data;
  const ruas = useMemo(() => d?.ruas ?? [], [d]);
  const r = ruas.find((x) => x.kode === dipilih) ?? null;
  const hitung = useMemo(() => ({ belum: ruas.filter((x) => !x.jumlah_garis).length, ada: ruas.filter((x) => x.jumlah_garis).length, semua: ruas.length }), [ruas]);
  useEffect(() => { if (!pesan) return undefined; const t = setTimeout(() => setPesan(''), 5000); return () => clearTimeout(t); }, [pesan]);

  // ── Peta ──
  const [map, setMap] = useState(null);
  const onReady = useCallback((m) => {
    addGeometriLayer(m, {
      onPilihRuas: (kode) => { if (modeRef.current === 'lihat') setDipilih(kode); },
      onPilihUnggah: (no) => { if (modeRef.current === 'unggah') setSorot(no); },
    });
    setMap(m);
  }, []);
  const lapisan = useMemo(() => ({
    garis: d?.garis ?? KOSONG_FC,
    titik: titikPerkiraan(ruas),
    unggah: mode === 'unggah' ? fiturUnggah(pratinjau?.fitur, pasangan) : undefined,
    redup: mode !== 'lihat',
  }), [d, ruas, mode, pratinjau, pasangan]);
  useEffect(() => { if (map) updateGeometri(map, lapisan); }, [map, lapisan]);
  const sudahZoom = useRef(false);
  useEffect(() => { // sekali saat data pertama tiba: tampilkan semua garis & titik perkiraan
    if (!map || !d || sudahZoom.current) return;
    sudahZoom.current = true;
    fitTo(map, { garis: lapisan.garis, titik: lapisan.titik }, () => true, { maxZoom: 11 });
  }, [map, d]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (map) sorotGeometri(map, { kode: mode === 'lihat' ? dipilih : '', no: mode === 'unggah' ? sorot : -1 }); }, [map, dipilih, sorot, mode]);
  useEffect(() => {
    if (!map || mode !== 'lihat' || !r) return;
    fitTo(map, { garis: lapisan.garis, titik: lapisan.titik }, (f) => f.properties.KODE_RUAS === r.kode, { maxZoom: 14 });
  }, [map, r?.kode]); // eslint-disable-line react-hooks/exhaustive-deps

  const segarkanData = async () => {
    await qc.invalidateQueries({ queryKey: ['geometri-admin'] });
    qc.invalidateQueries({ queryKey: ['geo-ruas'] });
    qc.invalidateQueries({ queryKey: ['jalan-ruas'] });
  };

  // ── Gambar / edit ──
  const mulaiGambar = () => {
    const awal = r.jumlah_garis ? dariGeometri(d.garis.features.find((f) => f.properties.KODE_RUAS === r.kode)?.geometry) : kosong();
    setEditState(awal); setGalat(''); setMode('gambar');
  };
  useEffect(() => {
    if (!map || mode !== 'gambar') return undefined;
    riwayat.current = [];
    setJumlahRiwayat(0);
    terakhir.current = editState;
    editor.current = pasangEditor(map, editState, (n) => {
      riwayat.current = [...riwayat.current.slice(-49), terakhir.current];
      terakhir.current = n;
      setJumlahRiwayat(riwayat.current.length);
      setEditState(n);
    });
    if (r?.jumlah_garis) fitTo(map, { garis: lapisan.garis, titik: lapisan.titik }, (f) => f.properties.KODE_RUAS === r.kode, { maxZoom: 15 });
    else if (r?.lat != null) map.flyTo({ center: [r.lon, r.lat], zoom: 14, duration: 600 });
    return () => { editor.current?.lepas(); editor.current = null; };
  }, [map, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const setEditor = (n) => editor.current?.set(n);
  const urung = () => {
    const sebelumnya = riwayat.current.pop();
    if (!sebelumnya || !editor.current) return;
    editor.current.set(sebelumnya, { diam: true });
    terakhir.current = sebelumnya;
    setJumlahRiwayat(riwayat.current.length);
    setEditState(sebelumnya);
  };
  const selesaiGambar = () => { setMode('lihat'); setTanya(null); setGalat(''); };

  const simpan = useMutation({ mutationFn: (body) => apiFetch(`${K.api}/simpan`, { method: 'POST', body }) });
  // Garis > 10 km dari titik perkiraan → tanya dulu (server juga menolak tanpa "yakin").
  const mintaSimpanGambar = (lokasi) => {
    if (lokasi?.tingkat === 'jauh') setTanya({ jenis: 'jauh-gambar', jarak: lokasi.jarak_km });
    else simpanGambar(false);
  };
  const simpanGambar = async (yakin) => {
    setGalat('');
    setTanya(null);
    try {
      const x = await simpan.mutateAsync({ sumber: 'gambar', items: [{ kode: r.kode, geometry: keGeometri(editState), ganti: r.jumlah_garis === 1, yakin }] });
      await segarkanData();
      selesaiGambar();
      setPesan(x.hasil[0].aksi === 'ganti' ? `Garis ${r.kode} diperbarui.` : `Garis ${r.kode} tersimpan.`);
    } catch (e) {
      setGalat(e.data?.hasil?.[0]?.pesan ?? e.message);
    }
  };

  // ── Unggah ──
  const [dialogUnggah, setDialogUnggah] = useState(false);
  const mulaiPasang = (x) => {
    setDialogUnggah(false);
    setPratinjau(x);
    setPasangan(Object.fromEntries(x.fitur.map((f) => [f.no, { kode: f.saran?.kode ?? '', ganti: false }])));
    setSorot(-1); setDipilih(''); setMode('unggah');
    if (map) fitTo(map, { garis: fiturUnggah(x.fitur), titik: KOSONG_FC }, () => true, { maxZoom: 14 });
  };
  const itemUnggah = () => pratinjau.fitur.filter((f) => pasangan[f.no]?.kode)
    .map((f) => ({ kode: pasangan[f.no].kode, geometry: f.geometry, ganti: !!pasangan[f.no].ganti, yakin: !!pasangan[f.no].yakin }));
  const simpanUnggah = async () => {
    try {
      const x = await simpan.mutateAsync({ sumber: 'unggah', berkas: pratinjau.berkas, items: itemUnggah() });
      setHasil(x.hasil);
    } catch (e) {
      setHasil(e.data?.hasil ?? [{ kode: 'Gagal', ok: false, pesan: e.message }]);
    }
    setTanya(null);
    await segarkanData();
    setMode('lihat'); setPratinjau(null); setPasangan({});
  };

  const hapus = useMutation({
    mutationFn: (kode) => apiFetch(`${K.api}/ruas/${encodeURIComponent(kode)}`, { method: 'DELETE' }),
    onSuccess: async (_, kode) => { setTanya(null); await segarkanData(); setPesan(`Garis ${kode} dihapus.`); },
  });

  const samakan = useMutation({
    mutationFn: (fids) => apiFetch(`${K.api}/samakan`, { method: 'POST', body: { fids } }),
    onSettled: async (x, e) => { setTanya(null); setHasil(x?.hasil ?? e?.data?.hasil ?? (e ? [{ kode: 'Gagal', ok: false, pesan: e.message }] : null)); await segarkanData(); },
  });
  const lengkapi = useMutation({
    mutationFn: (items) => apiFetch(`${K.api}/lengkapi`, { method: 'POST', body: { items } }),
    onSettled: async (x, e) => { setTanya(null); setHasil(x?.hasil ?? e?.data?.hasil ?? (e ? [{ kode: 'Gagal', ok: false, pesan: e.message }] : null)); await segarkanData(); },
  });

  if (user?.role !== 'admin') return <Navigate to="/peta" replace />;
  const bisaEdit = !!d?.bisa_edit;
  const ringkasUnggah = mode === 'unggah' && pratinjau ? (() => {
    const it = itemUnggah();
    const ganti = it.filter((x) => x.ganti).length;
    return { total: it.length, ganti, baru: it.length - ganti, jauh: it.filter((x) => x.yakin).map((x) => x.kode) };
  })() : null;
  const asing = d?.lainnya ?? [];
  const tanpaKode = d?.tanpa_kode ?? [];
  const bisaDilengkapi = tanpaKode.filter((g) => g.saran);
  const beda = d?.beda_atribut ?? [];

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5 md:px-7 md:py-5">
      <PageHeader modul={K.jenis} crumb={`Geometri ${K.satuan}`} title={K.judul}>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button type="button" onClick={() => setTutorial(true)} className={tombolGaris}><Ikon n="buku" />Cara edit di QGIS / iDesktopX</button>
          <button type="button" onClick={() => setDialogUnggah(true)} disabled={!bisaEdit || mode !== 'lihat'} className={tombolUtama}>
            <Ikon n="unggah" />Unggah SHP / GPKG</button>
        </div>
      </PageHeader>

      {d && !bisaEdit && <p role="note" className="flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900"><Ikon n="awas" />Mode baca saja: layanan WFS iServer tidak aktif.</p>}
      {hapus.error && <p role="alert" className="flex items-center gap-2 rounded-xl bg-rambu/10 px-4 py-2.5 text-sm text-rambu"><Ikon n="awas" />{hapus.error.message}</p>}
      {asing.length > 0 && mode === 'lihat' && (
        <p role="note" className="flex items-start gap-2 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          <Ikon n="awas" className="mt-0.5 h-4 w-4" />
          <span>{asing.length} garis di iServer punya {K.kode} yang tidak ada di daftar {K.satuan}: <b>{asing.map((x) => x.kode).join(', ')}</b>. Perbaiki {K.kode}-nya di QGIS/iDesktopX.</span>
        </p>
      )}
      {tanpaKode.length > 0 && mode === 'lihat' && (
        <div role="note" className="flex flex-wrap items-center gap-3 rounded-xl bg-pemprov-muda px-4 py-2.5 text-sm text-pemprov-gelap">
          <Ikon n="label" className="h-4 w-4" />
          <span className="min-w-0 flex-1"><b>{tanpaKode.length} garis</b> dari QGIS/iDesktopX belum punya {K.kode}.
            {bisaDilengkapi.length < tanpaKode.length && ` ${tanpaKode.length - bisaDilengkapi.length} tidak dekat titik perkiraan mana pun: isi ${K.kode} manual.`}</span>
          {bisaEdit && bisaDilengkapi.length > 0 && (
            <button type="button" onClick={() => setTanya({ jenis: 'lengkapi' })} className={tombolUtama}><Ikon n="label" />Lengkapi atribut</button>
          )}
        </div>
      )}
      {beda.length > 0 && mode === 'lihat' && (
        <div role="note" className="flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          <Ikon n="awas" className="h-4 w-4" />
          <span className="min-w-0 flex-1"><b>{beda.length} garis</b> atributnya beda dari titik perkiraan: {beda.map((b) => b.kode).join(', ')}.</span>
          {bisaEdit && <button type="button" onClick={() => setTanya({ jenis: 'samakan' })} className={tombolUtama}><Ikon n="centang" />Samakan atribut</button>}
        </div>
      )}
      {pesan && <p role="status" className="flex items-center gap-2 rounded-xl bg-green-50 px-4 py-2.5 text-sm text-green-800"><Ikon n="centang" />{pesan}</p>}

      <div className="flex min-h-0 flex-1 flex-col gap-4 lg:min-h-[420px] lg:flex-row">
        <Card className="flex min-h-[360px] flex-col overflow-hidden lg:w-[360px] lg:shrink-0">
          {q.isLoading && <p className="p-5 text-sm text-redup">Memuat {K.satuan} & garis…</p>}
          {q.isError && <p role="alert" className="p-5 text-sm text-rambu">{q.error.message}</p>}
          {d && mode === 'unggah' && pratinjau && (
            <PanelUnggah pratinjau={pratinjau} ruas={ruas} pasangan={pasangan} setPasangan={setPasangan} sorot={sorot} setSorot={setSorot}
              pending={simpan.isPending} onBatal={() => { setMode('lihat'); setPratinjau(null); }} onSimpan={() => setTanya({ jenis: 'simpan-unggah' })} />
          )}
          {d && mode !== 'unggah' && (<>
            {r && mode === 'lihat' && <DetailRuas r={r} bisaEdit={bisaEdit} onGambar={mulaiGambar} onHapus={() => setTanya({ jenis: 'hapus' })} onTutup={() => setDipilih('')} />}
            {mode === 'lihat' && <DaftarRuas pilihJenis={pilihJenis} ruas={ruas} tab={tab} setTab={setTab} q={cari} setQ={setCari} dipilih={dipilih} onPilih={setDipilih} hitung={hitung} />}
            {mode === 'gambar' && r && (
              <div className="space-y-4 p-4 text-sm">
                <div>
                  <p className="text-xs font-semibold text-[#DB2777]">{r.jumlah_garis ? 'Edit garis' : 'Gambar garis'}</p>
                  <h2 className="font-bold leading-snug">{r.nama}</h2>
                  <p className="text-xs text-redup">{r.kode} · {K.jenis === 'irigasi' ? r.paket?.nama : r.paket?.kode}{r.kab ? ` · ${r.kab}` : ''}</p>
                </div>
                <ul className="space-y-2.5 text-slate-600">
                  <li className="flex items-center gap-2.5"><Ikon n="titik" className="h-4 w-4 text-slate-400" />Mulai dari titik perkiraan</li>
                  <li className="flex items-center gap-2.5"><Ikon n="klik" className="h-4 w-4 text-slate-400" />Klik sepanjang {K.telusur}</li>
                  <li className="flex items-center gap-2.5"><Ikon n="centang" className="h-4 w-4 text-slate-400" />Simpan garis</li>
                </ul>
                <p className="text-xs text-redup">Atribut {K.satuan} terisi otomatis.</p>
              </div>
            )}
          </>)}
        </Card>

        <Card as="section" aria-label={`Peta geometri ${K.satuan}`} className="relative flex min-h-[420px] flex-1 flex-col overflow-hidden lg:min-h-0">
          <div className="relative min-h-0 flex-1">
            <div className="absolute inset-0"><MapView className="h-full w-full" onReady={onReady} /></div>
            {mode === 'gambar' && r && (
              <BilahEditor ruas={r} state={editState} riwayat={jumlahRiwayat} pending={simpan.isPending} error={galat}
                onUrung={urung} onBagian={() => setEditor(bagianBaru(editState))} onBersih={() => setEditor(kosong())}
                onBatal={() => (jumlahRiwayat ? setTanya({ jenis: 'batal-gambar' }) : selesaiGambar())} onSimpan={mintaSimpanGambar} />
            )}
            {mode !== 'gambar' && (
              <div className="pointer-events-none absolute bottom-8 left-3 space-y-1 rounded-xl bg-white/95 px-3 py-2 text-xs shadow">
                {mode === 'lihat' ? (<>
                  <p className="flex items-center gap-2"><span className="h-1 w-5 rounded bg-pemprov" aria-hidden="true" />Bergaris ({hitung.ada})</p>
                  <p className="flex items-center gap-2"><span className="mx-1.5 h-2.5 w-2.5 rounded-full bg-slate-400" aria-hidden="true" />Titik perkiraan ({hitung.belum})</p>
                </>) : (<>
                  <p className="flex items-center gap-2"><span className="w-5 border-t-4 border-dashed border-orange-600" aria-hidden="true" />Akan disimpan</p>
                  <p className="flex items-center gap-2"><span className="w-5 border-t-4 border-dashed border-slate-500" aria-hidden="true" />Belum dipasangkan</p>
                </>)}
              </div>
            )}
          </div>
        </Card>
      </div>

      {tutorial && d && <Tutorial data={d} onTutup={() => setTutorial(false)} />}
      {dialogUnggah && <DialogUnggah ruas={ruas} onTutup={() => setDialogUnggah(false)} onLanjut={mulaiPasang} />}
      {tanya?.jenis === 'hapus' && r && (
        <Konfirmasi judul={`Hapus garis ${r.kode}?`} tombol="Ya, hapus garis" bahaya pending={hapus.isPending} error={hapus.error?.message}
          onYa={() => hapus.mutate(r.kode)} onBatal={() => setTanya(null)}>
          {K.Satuan} kembali tampil sebagai titik perkiraan. Data progres tidak terpengaruh.
        </Konfirmasi>
      )}
      {tanya?.jenis === 'simpan-unggah' && ringkasUnggah && (
        <Konfirmasi judul={`Simpan ${ringkasUnggah.total} garis?`} tombol="Ya, simpan" pending={simpan.isPending}
          onYa={simpanUnggah} onBatal={() => setTanya(null)}>
          {ringkasUnggah.baru} garis baru{ringkasUnggah.ganti ? `, ${ringkasUnggah.ganti} mengganti garis lama` : ''}. Langsung tampil di peta semua pengguna.
          {ringkasUnggah.jauh.length > 0 && <span className="mt-2 block text-rambu">Jauh dari titik perkiraan: {ringkasUnggah.jauh.join(', ')}.</span>}
        </Konfirmasi>
      )}
      {tanya?.jenis === 'samakan' && (
        <Konfirmasi judul={`Samakan atribut ${beda.length} garis?`} tombol="Ya, samakan" pending={samakan.isPending}
          onYa={() => samakan.mutate(beda.map((b) => b.fid))} onBatal={() => setTanya(null)}>
          Disamakan dengan titik perkiraan. {K.kode} dan garisnya tidak diubah.
          <ul className="mt-2 max-h-48 space-y-1.5 overflow-y-auto">
            {beda.map((b) => (
              <li key={b.fid}><b>{b.kode}</b>{b.beda.map((k) => (
                <span key={k} className="block text-xs"><span className="font-mono text-redup">{k}</span>: <s className="text-rambu">{String(b.sekarang[k] || '–')}</s> → {String(b.seharusnya[k] ?? '–')}</span>
              ))}</li>
            ))}
          </ul>
        </Konfirmasi>
      )}
      {tanya?.jenis === 'lengkapi' && (
        <Konfirmasi judul={`Lengkapi atribut ${bisaDilengkapi.length} garis?`} tombol="Ya, lengkapi" pending={lengkapi.isPending}
          onYa={() => lengkapi.mutate(bisaDilengkapi.map((g) => ({ fid: g.fid, kode: g.saran.kode })))} onBatal={() => setTanya(null)}>
          Atribut diambil dari titik perkiraan terdekat. Garisnya tidak diubah.
          <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto">
            {bisaDilengkapi.map((g) => <li key={g.fid}><b>{g.saran.kode}</b> · {g.saran.nama} <span className="text-redup">({angkaKm(g.saran.jarak_km)} km)</span></li>)}
          </ul>
        </Konfirmasi>
      )}
      {tanya?.jenis === 'jauh-gambar' && r && (
        <Konfirmasi judul="Garis jauh dari titik perkiraan" tombol="Ya, simpan" bahaya pending={simpan.isPending}
          onYa={() => simpanGambar(true)} onBatal={() => setTanya(null)}>
          Garis {r.kode} berjarak <b>{angkaKm(tanya.jarak)} km</b> dari titik perkiraannya (batas {BATAS_JARAK.jauhKm} km).
          Pastikan {K.satuan} yang dipilih sudah benar. Yakin ingin menyimpan?
        </Konfirmasi>
      )}
      {tanya?.jenis === 'batal-gambar' && (
        <Konfirmasi judul="Buang gambar garis?" tombol="Ya, buang" bahaya onYa={selesaiGambar} onBatal={() => setTanya(null)}>
          Garis yang digambar belum disimpan.
        </Konfirmasi>
      )}
      {hasil && <DialogHasil hasil={hasil} onTutup={() => setHasil(null)} />}
    </div>
  );
}
