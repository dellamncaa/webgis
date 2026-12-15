// Lapisan peta untuk menu admin Geometri ruas (2026-12-11):
// garis iServer (biru), titik perkiraan ruas tanpa garis (abu), garis unggahan pratinjau (oranye putus-putus).

const KOSONG = { type: 'FeatureCollection', features: [] };
const LAYER_RUAS = ['g-garis', 'g-titik'];

/** Titik perkiraan untuk ruas yang belum punya garis di iServer. */
export function titikPerkiraan(ruas) {
  return { type: 'FeatureCollection', features: ruas.filter((r) => !r.jumlah_garis && r.lat != null && r.lon != null)
    .map((r) => ({ type: 'Feature', properties: { KODE_RUAS: r.kode }, geometry: { type: 'Point', coordinates: [r.lon, r.lat] } })) };
}

/** Garis pratinjau unggahan; `pasangan` = { [no]: {kode} } → properti `dipasang`. */
export function fiturUnggah(fitur = [], pasangan = {}) {
  return { type: 'FeatureCollection', features: fitur.map((f) => ({ type: 'Feature', geometry: f.geometry,
    properties: { no: f.no, dipasang: !!pasangan[f.no]?.kode } })) };
}

export function addGeometriLayer(map, { onPilihRuas, onPilihUnggah } = {}) {
  map.addSource('g-garis', { type: 'geojson', data: KOSONG });
  map.addSource('g-titik', { type: 'geojson', data: KOSONG });
  map.addSource('g-unggah', { type: 'geojson', data: KOSONG });
  map.addLayer({ id: 'g-garis-tepi', type: 'line', source: 'g-garis', layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 5, 12, 10] } });
  map.addLayer({ id: 'g-garis-hilite', type: 'line', source: 'g-garis', filter: ['==', ['get', 'KODE_RUAS'], ''],
    paint: { 'line-color': '#00E0F0', 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 10, 12, 16], 'line-opacity': 0.85 } });
  map.addLayer({ id: 'g-garis', type: 'line', source: 'g-garis', layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#525B65', 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 3, 12, 6] } });
  map.addLayer({ id: 'g-titik-hilite', type: 'circle', source: 'g-titik', filter: ['==', ['get', 'KODE_RUAS'], ''],
    paint: { 'circle-radius': 15, 'circle-color': '#00E0F0', 'circle-opacity': 0.6 } });
  map.addLayer({ id: 'g-titik', type: 'circle', source: 'g-titik',
    paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 5, 12, 8], 'circle-color': '#98A2B3',
      'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 } });
  map.addLayer({ id: 'g-unggah-hilite', type: 'line', source: 'g-unggah', filter: ['==', ['get', 'no'], -1],
    paint: { 'line-color': '#00E0F0', 'line-width': 12, 'line-opacity': 0.8 } });
  map.addLayer({ id: 'g-unggah', type: 'line', source: 'g-unggah', layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': ['case', ['get', 'dipasang'], '#F59E0B', '#667085'], 'line-width': 4, 'line-dasharray': [2, 1.5] } });

  for (const id of LAYER_RUAS) {
    map.on('click', id, (e) => onPilihRuas?.(e.features[0].properties.KODE_RUAS));
    map.on('mouseenter', id, () => { if (!map.getLayer('edit-titik')) map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', id, () => { if (!map.getLayer('edit-titik')) map.getCanvas().style.cursor = ''; });
  }
  map.on('click', 'g-unggah', (e) => onPilihUnggah?.(e.features[0].properties.no));
}

export function updateGeometri(map, { garis = KOSONG, titik = KOSONG, unggah = KOSONG, redup = false } = {}) {
  map.getSource('g-garis')?.setData(garis);
  map.getSource('g-titik')?.setData(titik);
  map.getSource('g-unggah')?.setData(unggah);
  if (map.getLayer('g-garis')) map.setPaintProperty('g-garis', 'line-opacity', redup ? 0.35 : 1);
}

export function sorotGeometri(map, { kode = '', no = -1 } = {}) {
  for (const id of ['g-garis-hilite', 'g-titik-hilite']) if (map.getLayer(id)) map.setFilter(id, ['==', ['get', 'KODE_RUAS'], kode ?? '']);
  if (map.getLayer('g-unggah-hilite')) map.setFilter('g-unggah-hilite', ['==', ['get', 'no'], no ?? -1]);
}
