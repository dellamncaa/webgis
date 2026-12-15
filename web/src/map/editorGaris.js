// Editor garis sederhana untuk MapLibre (2026-12-11, menu admin Geometri ruas) — tanpa paket npm tambahan.
// Klik peta = tambah titik di ujung bagian aktif · seret titik = pindah · klik titik tengah (kecil) = sisipkan titik ·
// klik kanan / ketuk-tahan titik = hapus titik · "Bagian baru" = mulai potongan garis terpisah (MultiLineString).

// ── Fungsi murni (mudah diuji): state = { bagian: [[[x,y],...], ...], aktif: indeks bagian } ──

export const kosong = () => ({ bagian: [[]], aktif: 0 });

const salin = (s) => ({ bagian: s.bagian.map((b) => b.map((p) => [...p])), aktif: s.aktif });

/** State dari geometri GeoJSON (LineString / MultiLineString); bagian aktif = yang terakhir. */
export function dariGeometri(geom) {
  const bagian = geom?.type === 'LineString' ? [geom.coordinates] : geom?.type === 'MultiLineString' ? geom.coordinates : [];
  const b = bagian.map((x) => x.map(([lon, lat]) => [lon, lat]));
  return b.length ? { bagian: b, aktif: b.length - 1 } : kosong();
}

export function tambahTitik(s, p) {
  const n = salin(s);
  n.bagian[n.aktif].push([p[0], p[1]]);
  return n;
}

export function pindahTitik(s, ib, i, p) {
  const n = salin(s);
  n.bagian[ib][i] = [p[0], p[1]];
  return n;
}

/** Sisipkan titik sesudah indeks i pada bagian ib. */
export function sisipTitik(s, ib, i, p) {
  const n = salin(s);
  n.bagian[ib].splice(i + 1, 0, [p[0], p[1]]);
  return n;
}

/** Hapus satu titik; bagian yang jadi kosong dibuang (kecuali satu-satunya). */
export function hapusTitik(s, ib, i) {
  const n = salin(s);
  n.bagian[ib].splice(i, 1);
  if (!n.bagian[ib].length && n.bagian.length > 1) {
    n.bagian.splice(ib, 1);
    n.aktif = Math.min(n.aktif > ib ? n.aktif - 1 : n.aktif, n.bagian.length - 1);
  }
  return n;
}

/** Mulai bagian baru (bila bagian aktif sudah berupa garis ≥ 2 titik). */
export function bagianBaru(s) {
  const n = salin(s);
  if (n.bagian[n.aktif].length < 2) return n;
  n.bagian.push([]);
  n.aktif = n.bagian.length - 1;
  return n;
}

/** Jadikan bagian `ib` aktif (titik baru ditambahkan ke ujungnya). */
export const pilihBagian = (s, ib) => ({ ...salin(s), aktif: ib });

/** Geometri siap simpan: hanya bagian ≥ 2 titik. null bila belum ada garis. */
export function keGeometri(s) {
  const b = s.bagian.filter((x) => x.length >= 2);
  if (!b.length) return null;
  return b.length === 1 ? { type: 'LineString', coordinates: b[0] } : { type: 'MultiLineString', coordinates: b };
}

/** Bagian dengan 1 titik saja (akan diabaikan saat simpan). */
export const bagianTanggung = (s) => s.bagian.filter((x) => x.length === 1).length;

/** Data GeoJSON untuk tampilan: garis, titik sudut, titik tengah. */
export function keTampilan(s) {
  const garis = s.bagian.map((b, ib) => ({ type: 'Feature', properties: { ib, aktif: ib === s.aktif },
    geometry: b.length >= 2 ? { type: 'LineString', coordinates: b } : { type: 'MultiPoint', coordinates: b } }));
  const titik = [];
  const tengah = [];
  s.bagian.forEach((b, ib) => b.forEach((p, i) => {
    titik.push({ type: 'Feature', properties: { ib, i, ujung: ib === s.aktif && i === b.length - 1 }, geometry: { type: 'Point', coordinates: p } });
    if (i + 1 < b.length) {
      const q = b[i + 1];
      tengah.push({ type: 'Feature', properties: { ib, i }, geometry: { type: 'Point', coordinates: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] } });
    }
  }));
  const fc = (features) => ({ type: 'FeatureCollection', features });
  return { garis: fc(garis), titik: fc(titik), tengah: fc(tengah) };
}

// ── Pengikat ke peta MapLibre ──

const SRC = { garis: 'edit-garis', titik: 'edit-titik', tengah: 'edit-tengah' };
const WARNA = '#DB2777'; // merah muda: beda dari warna status ruas (abu/oranye/hijau) dan garis iServer (biru)

/**
 * Pasang editor di peta. `onUbah(state)` dipanggil setiap perubahan (untuk tombol Urungkan & Simpan di React).
 * @returns {{set(state):void, lepas():void}}
 */
export function pasangEditor(map, awal, onUbah) {
  let s = awal;
  const tampil = () => {
    const t = keTampilan(s);
    for (const k of Object.keys(SRC)) map.getSource(SRC[k])?.setData(t[k]);
  };
  const ubah = (n) => { s = n; tampil(); onUbah?.(s); };

  const t0 = keTampilan(s);
  for (const k of Object.keys(SRC)) map.addSource(SRC[k], { type: 'geojson', data: t0[k] });
  map.addLayer({ id: 'edit-garis-tepi', type: 'line', source: SRC.garis, filter: ['==', ['geometry-type'], 'LineString'],
    layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 7 } });
  map.addLayer({ id: 'edit-garis', type: 'line', source: SRC.garis, filter: ['==', ['geometry-type'], 'LineString'],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': WARNA, 'line-width': ['case', ['get', 'aktif'], 4.5, 3], 'line-opacity': ['case', ['get', 'aktif'], 1, 0.7] } });
  map.addLayer({ id: 'edit-tengah', type: 'circle', source: SRC.tengah,
    paint: { 'circle-radius': 4, 'circle-color': '#ffffff', 'circle-stroke-color': WARNA, 'circle-stroke-width': 1.5, 'circle-opacity': 0.9 } });
  map.addLayer({ id: 'edit-titik', type: 'circle', source: SRC.titik,
    paint: { 'circle-radius': ['case', ['get', 'ujung'], 8, 6], 'circle-color': ['case', ['get', 'ujung'], WARNA, '#ffffff'],
      'circle-stroke-color': WARNA, 'circle-stroke-width': 2.5 } });

  let seret = null; // {ib, i}
  let diseret = false;
  let akhirSeret = 0; // klik yang menyusul seret (bila browser mengirimnya) diabaikan
  let tahan = null;
  const kursor = (c) => { map.getCanvas().style.cursor = c; };
  const fiturDi = (e, layer) => map.queryRenderedFeatures(e.point, { layers: [layer] })[0] ?? null;

  const mulaiSeret = (e) => {
    const f = fiturDi(e, 'edit-titik');
    if (!f) return;
    e.preventDefault();
    seret = { ib: f.properties.ib, i: f.properties.i };
    diseret = false;
    map.dragPan.disable();
    kursor('grabbing');
    if (e.type === 'touchstart') {
      // ketuk-tahan (± 0,6 detik tanpa digeser) = hapus titik
      const { ib, i } = seret;
      tahan = setTimeout(() => { if (!diseret) { seret = null; map.dragPan.enable(); ubah(hapusTitik(s, ib, i)); } }, 600);
    }
  };
  const gerak = (e) => {
    if (!seret) return;
    diseret = true;
    clearTimeout(tahan);
    s = pindahTitik(s, seret.ib, seret.i, [e.lngLat.lng, e.lngLat.lat]);
    tampil();
  };
  const selesaiSeret = () => {
    clearTimeout(tahan);
    if (!seret) return;
    seret = null;
    map.dragPan.enable();
    kursor('');
    if (diseret) { akhirSeret = Date.now(); diseret = false; onUbah?.(s); }
  };
  const klik = (e) => {
    if (Date.now() - akhirSeret < 300) return;
    if (fiturDi(e, 'edit-titik')) return;
    const m = fiturDi(e, 'edit-tengah');
    if (m) { ubah(sisipTitik(s, m.properties.ib, m.properties.i, [e.lngLat.lng, e.lngLat.lat])); return; }
    ubah(tambahTitik(s, [e.lngLat.lng, e.lngLat.lat]));
  };
  const klikKanan = (e) => {
    const f = fiturDi(e, 'edit-titik');
    if (f) { e.preventDefault(); ubah(hapusTitik(s, f.properties.ib, f.properties.i)); }
  };
  const masuk = () => { if (!seret) kursor('move'); };
  const keluar = () => { if (!seret) kursor('crosshair'); };

  const dblZoom = map.doubleClickZoom.isEnabled();
  map.doubleClickZoom.disable();
  kursor('crosshair');
  map.on('mousedown', 'edit-titik', mulaiSeret);
  map.on('touchstart', 'edit-titik', mulaiSeret);
  map.on('mousemove', gerak);
  map.on('touchmove', gerak);
  map.on('mouseup', selesaiSeret);
  map.on('touchend', selesaiSeret);
  map.on('click', klik);
  map.on('contextmenu', klikKanan);
  map.on('mouseenter', 'edit-titik', masuk);
  map.on('mouseleave', 'edit-titik', keluar);

  return {
    /** Ganti isi editor. `diam` = tanpa memanggil onUbah (dipakai Urungkan). */
    set(n, { diam = false } = {}) { if (diam) { s = n; tampil(); } else ubah(n); },
    lepas() {
      clearTimeout(tahan);
      map.off('mousedown', 'edit-titik', mulaiSeret);
      map.off('touchstart', 'edit-titik', mulaiSeret);
      map.off('mousemove', gerak);
      map.off('touchmove', gerak);
      map.off('mouseup', selesaiSeret);
      map.off('touchend', selesaiSeret);
      map.off('click', klik);
      map.off('contextmenu', klikKanan);
      map.off('mouseenter', 'edit-titik', masuk);
      map.off('mouseleave', 'edit-titik', keluar);
      for (const id of ['edit-titik', 'edit-tengah', 'edit-garis', 'edit-garis-tepi']) if (map.getLayer(id)) map.removeLayer(id);
      for (const id of Object.values(SRC)) if (map.getSource(id)) map.removeSource(id);
      map.dragPan.enable();
      if (dblZoom) map.doubleClickZoom.enable();
      kursor('');
    },
  };
}
