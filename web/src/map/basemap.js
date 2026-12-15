// Peta dasar: OpenStreetMap saja, tanpa pilihan (keputusan Della 2026-12-14 15.39).
// Untuk pengembangan/demo. Produksi: tile dari iServer (02_TRD §4).
export const BASEMAP = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 19,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [
    { id: 'latar', type: 'background', paint: { 'background-color': '#F5F7FA' } },
    { id: 'osm', type: 'raster', source: 'osm' },
  ],
};
