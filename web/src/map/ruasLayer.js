import { STATUS_META } from '../lib/status.jsx';

const SRC = 'ruas';
const colorExpr = ['match', ['get', 'status'], ...Object.entries(STATUS_META).flatMap(([k, v]) => [k, v.color]), '#98A2B3'];

// ── Simbol peta jalan & irigasi (revisi 2026-12-14 sore, mengikuti gambar acuan Della) ──
//   Sorotan terpilih   = biru tosca neon
//   WARNA garis/cincin = status preservasi (belum mulai abu · dalam pengerjaan kuning · selesai hijau)
//   BENTUK garis       = jenis: ruas jalan = garis tegas + marka putih putus-putus di tengah (mulai zoom 10–11.5),
//                        saluran irigasi = garis tegas tipis (revisi 15.35: tanpa putus-putus)
//   TITIK perkiraan    = isi warna jenis (jalan abu #525B65, irigasi biru #168AAD), cincin luar warna status
const SRC_TITIK = 'ruas-titik';
const KOSONG = { type: 'FeatureCollection', features: [] };
const LAYER_KLIK = ['ruas-klik', 'ruas-titik', 'ruas-titik-cincin'];
const IRIGASI = ['==', ['get', 'modul'], 'irigasi'];
const BUKAN_IRIGASI = ['!=', ['get', 'modul'], 'irigasi'];
export const WARNA_JENIS = { jalan: '#525B65', irigasi: '#168AAD' };
export const WARNA_SOROT = '#0B2D5B';
/** Sorotan ruas/titik terpilih: biru tosca neon, kontras di atas OSM & semua warna status (permintaan Della 15.39). */
export const WARNA_PILIH = '#00E0F0';
/** Sorotan hover: tosca muda pejal (lebih lembut dari sorotan terpilih). */
export const WARNA_HOVER = '#A5EEF5';
const zoom = (...pasangan) => ['interpolate', ['linear'], ['zoom'], ...pasangan];
const LEBAR_JALAN = zoom(6, 3.5, 9, 5.5, 12, 8, 15, 12, 18, 17);
const TEPI_JALAN = zoom(6, 5.5, 9, 7.5, 12, 10.5, 15, 15, 18, 21);
const LEBAR_MARKA = zoom(6, 0.7, 9, 1.1, 12, 1.6, 15, 2.4, 18, 3.2);
// 2026-12-16 (Della): saluran irigasi setebal ruas jalan (tepi putih + badan), bedanya hanya tanpa marka tengah.
const LEBAR_IRIGASI = LEBAR_JALAN;
const HOVER = ['boolean', ['feature-state', 'hover'], false];
const TIDAK_ADA = ['==', ['get', 'KODE_RUAS'], ''];
/**
 * Kilau ruas/saluran yang BARU berubah (kabar seketika, 2026-12-16; hanya admin): ungu PEJAL bertepi lembut seperti hover
 * (warna transparan menumpuk di tikungan jadi bercak). Denyut = warna bergeser halus antara dua ungu pejal, bukan keburaman.
 */
export const WARNA_BARU = '#7C3AED';
export const WARNA_BARU_MUDA = '#DDD6FE';
export const WARNA_BARU_TUA = '#A78BFA';

/**
 * Fitur peta untuk ruas yang `tampil`: garis dari GeoJSON iServer bila ada, selain itu titik perkiraan (lat/lon).
 * Ruas tanpa garis dan tanpa koordinat tidak bisa dipetakan (dihitung pemanggil sebagai "tanpa lokasi").
 */
export function susunFitur(geo, ruas, tampil) {
  const per = new Map(ruas.map((r) => [r.kode, r]));
  const props = (r) => ({ KODE_RUAS: r.kode, nama: r.nama, status: r.status, modul: r.jenis ?? 'jalan' });
  const garis = (geo?.features ?? []).filter((f) => tampil.has(f.properties.KODE_RUAS) && per.has(f.properties.KODE_RUAS))
    .map((f) => ({ ...f, properties: props(per.get(f.properties.KODE_RUAS)) }));
  const titik = ruas.filter((r) => tampil.has(r.kode) && !r.ada_garis && r.lat != null && r.lon != null)
    .map((r) => ({ type: 'Feature', properties: props(r), geometry: { type: 'Point', coordinates: [r.lon, r.lat] } }));
  return { garis: { type: 'FeatureCollection', features: garis }, titik: { type: 'FeatureCollection', features: titik } };
}

/**
 * Tampil/sembunyi dari legenda, terpisah antara garis dan titik:
 * `lapis.jalan` / `lapis.irigasi` hanya untuk GARIS; `lapis.titik_jalan` / `lapis.titik_irigasi` hanya untuk TITIK perkiraan.
 * Ruas/saluran `kodeDipilih` selalu tetap tampil (supaya zoom ke lokasinya tetap jalan).
 */
export function saringLapis({ garis = KOSONG, titik = KOSONG }, lapis = {}, kodeDipilih = '') {
  const dipilih = (f) => !!kodeDipilih && f.properties.KODE_RUAS === kodeDipilih;
  const boleh = (kunci) => (f) => lapis[kunci(f.properties.modul)] !== false || dipilih(f);
  return {
    garis: { ...garis, features: garis.features.filter(boleh((m) => m)) },
    titik: { ...titik, features: titik.features.filter(boleh((m) => `titik_${m}`)) },
  };
}

export function addRuasLayer(map, { garis = KOSONG, titik = KOSONG } = {}, { onClick } = {}) {
  map.addSource(SRC, { type: 'geojson', data: garis, promoteId: 'KODE_RUAS' });
  map.addSource(SRC_TITIK, { type: 'geojson', data: titik, promoteId: 'KODE_RUAS' });
  const lapis = (def) => map.addLayer(def);
  const bulat = { 'line-cap': 'round', 'line-join': 'round' };
  // kilau ruas yang baru berubah (2026-12-16): pita ungu pejal bertepi lembut paling bawah (bentuk sama dengan hover), berdenyut warna
  lapis({ id: 'ruas-baru', type: 'line', source: SRC, filter: TIDAK_ADA, layout: bulat,
    paint: { 'line-color': WARNA_BARU_TUA, 'line-width': zoom(6, 16, 12, 24, 18, 36), 'line-blur': 2 } });
  // sorotan ruas terpilih: pita biru tosca neon di bawah semua garis
  lapis({ id: 'ruas-hilite', type: 'line', source: SRC, filter: ['==', ['get', 'KODE_RUAS'], ''], layout: bulat,
    paint: { 'line-color': WARNA_PILIH, 'line-width': zoom(6, 13, 12, 20, 18, 30), 'line-opacity': 0.9 } });
  // sorotan saat kursor di atas garis
  // Sorotan saat kursor di atas garis (2026-12-15): warna PEJAL tosca muda, bukan navy transparan. Garis transparan yang lebar
  // menumpuk pada dirinya sendiri di tikungan rapat sehingga muncul bercak gelap; warna pejal tidak bisa menumpuk.
  lapis({ id: 'ruas-hover', type: 'line', source: SRC, layout: bulat,
    paint: { 'line-color': WARNA_HOVER, 'line-width': zoom(6, 14, 12, 21, 18, 32), 'line-blur': 2, 'line-opacity': ['case', HOVER, 1, 0] } });
  // Jalan: tepi putih (pemisah dari peta dasar) → badan warna status → marka tengah putih putus-putus
  lapis({ id: 'ruas-casing', type: 'line', source: SRC, layout: bulat, // tepi putih jalan & saluran (2026-12-16)
    paint: { 'line-color': '#FFFFFF', 'line-width': TEPI_JALAN, 'line-opacity': 0.95 } });
  lapis({ id: 'ruas-line', type: 'line', source: SRC, filter: BUKAN_IRIGASI, layout: bulat,
    paint: { 'line-color': colorExpr, 'line-width': LEBAR_JALAN } });
  lapis({ id: 'ruas-marka', type: 'line', source: SRC, filter: BUKAN_IRIGASI, layout: { 'line-cap': 'butt', 'line-join': 'round' },
    paint: { 'line-color': '#FFFFFF', 'line-width': LEBAR_MARKA, 'line-dasharray': [4, 3.5], 'line-opacity': zoom(10, 0, 11.5, 1) } });
  // Irigasi: garis tegas warna status setebal jalan (tanpa marka putus-putus)
  lapis({ id: 'ruas-line-irigasi', type: 'line', source: SRC, filter: IRIGASI, layout: bulat,
    paint: { 'line-color': colorExpr, 'line-width': LEBAR_IRIGASI } });
  // area klik tak terlihat yang lebih lebar dari garis (saluran tipis tetap mudah diklik)
  lapis({ id: 'ruas-klik', type: 'line', source: SRC, layout: bulat,
    paint: { 'line-color': 'rgba(0,0,0,0)', 'line-width': zoom(6, 14, 12, 20, 18, 28) } });
  // Titik perkiraan: kilau baru berubah → sorotan → cincin tebal warna status → isi warna jenis (tanpa celah putih)
  lapis({ id: 'ruas-titik-baru', type: 'circle', source: SRC_TITIK, filter: TIDAK_ADA,
    paint: { 'circle-radius': zoom(6, 15, 12, 20, 18, 26), 'circle-color': WARNA_BARU_TUA, 'circle-blur': 0.35 } });
  lapis({ id: 'ruas-titik-hilite', type: 'circle', source: SRC_TITIK, filter: ['==', ['get', 'KODE_RUAS'], ''],
    paint: { 'circle-radius': zoom(6, 14, 12, 19, 18, 26), 'circle-color': WARNA_PILIH, 'circle-opacity': 0.85 } });
  // hover titik (2026-12-15): cahaya tosca muda pejal di belakang cincin, sama dengan hover garis; ukuran titik tidak melompat.
  lapis({ id: 'ruas-titik-hover', type: 'circle', source: SRC_TITIK,
    paint: { 'circle-radius': zoom(6, 14, 12, 18, 18, 23), 'circle-color': WARNA_HOVER, 'circle-blur': 0.35, 'circle-opacity': ['case', HOVER, 1, 0] } });
  lapis({ id: 'ruas-titik-cincin', type: 'circle', source: SRC_TITIK,
    paint: { 'circle-radius': zoom(6, 8, 12, 11, 18, 15),
      'circle-color': colorExpr, 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 1 } });
  lapis({ id: 'ruas-titik', type: 'circle', source: SRC_TITIK,
    paint: { 'circle-radius': zoom(6, 4.6, 12, 6.4, 18, 8.8),
      'circle-color': ['match', ['get', 'modul'], 'irigasi', WARNA_JENIS.irigasi, WARNA_JENIS.jalan] } });

  let hover = null;
  const aturHover = (baru) => {
    if (hover?.source === baru?.source && hover?.id === baru?.id) return; // kursor masih di garis yang sama: tidak menggambar ulang
    if (hover) map.setFeatureState(hover, { hover: false });
    if (baru) map.setFeatureState(baru, { hover: true });
    hover = baru;
  };
  for (const id of LAYER_KLIK) {
    map.on('click', id, (e) => onClick?.(e.features[0].properties.KODE_RUAS));
    map.on('mousemove', id, (e) => {
      map.getCanvas().style.cursor = 'pointer';
      const f = e.features?.[0];
      if (f?.id != null) aturHover({ source: f.source, id: f.id });
    });
    map.on('mouseleave', id, () => { map.getCanvas().style.cursor = ''; aturHover(null); });
  }
}

export function updateRuas(map, { garis = KOSONG, titik = KOSONG } = {}) {
  map.getSource(SRC)?.setData(garis);
  map.getSource(SRC_TITIK)?.setData(titik);
}

export function highlightRuas(map, kode) {
  for (const id of ['ruas-hilite', 'ruas-titik-hilite']) {
    if (map.getLayer(id)) map.setFilter(id, ['==', ['get', 'KODE_RUAS'], kode ?? '']);
  }
}

/** Kilau ungu pada ruas/saluran yang baru berubah (`kode` = daftar KODE_RUAS; kosong = tidak ada). */
export function sorotBaru(map, kode = []) {
  const f = kode.length ? ['in', ['get', 'KODE_RUAS'], ['literal', [...kode]]] : TIDAK_ADA;
  for (const id of ['ruas-baru', 'ruas-titik-baru']) if (map.getLayer(id)) map.setFilter(id, f);
}

/** Campur dua warna hex (`t` 0–1). */
export function campurWarna(a, b, t) {
  const x = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [p, q] = [x(a), x(b)];
  return `#${p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

/** Denyut kilau: `fase` 0–1 → warna pejal dari ungu muda ke ungu (tanpa transparansi → tidak berbercak). */
export function denyutBaru(map, fase) {
  const w = campurWarna(WARNA_BARU_MUDA, WARNA_BARU_TUA, Math.max(0, Math.min(1, fase)));
  if (map.getLayer('ruas-baru')) map.setPaintProperty('ruas-baru', 'line-color', w);
  if (map.getLayer('ruas-titik-baru')) map.setPaintProperty('ruas-titik-baru', 'circle-color', w);
}

/** Batas [[minX,minY],[maxX,maxY]] fitur yang lolos `pred` (LineString, MultiLineString, dll.); null bila kosong. */
export function boundsOf(fc, pred = () => true) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const walk = (c) => {
    if (typeof c[0] === 'number') {
      const [x, y] = c;
      minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
    } else for (const k of c) walk(k);
  };
  for (const f of fc.features) if (f.geometry && pred(f)) walk(f.geometry.coordinates);
  return minX === Infinity ? null : [[minX, minY], [maxX, maxY]];
}

/** Zoom ke garis + titik yang lolos `pred` (ruas pendek → dekat, panjang → jauh); tidak melakukan apa pun bila kosong. */
export function fitTo(map, { garis = KOSONG, titik = KOSONG }, pred = () => true, { maxZoom = 11 } = {}) {
  const b = boundsOf({ type: 'FeatureCollection', features: [...garis.features, ...titik.features] }, pred);
  // Seluruh garis/titik dimuatkan ke peta; maxZoom hanya membatasi titik tunggal / garis sangat pendek.
  if (b) map.fitBounds(b, { padding: 70, maxZoom, duration: 700 });
}
