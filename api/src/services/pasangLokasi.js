import { jarakKeGarisKm, cekLokasiGaris, BATAS_JARAK } from './jarakGaris.js';

/**
 * Pasangkan garis ke ruas lewat titik perkiraan terdekat (2026-12-11).
 * Dipakai bila garis tidak punya atribut kode_ruas/nama yang cocok: unggahan SHP/GPKG tanpa atribut, atau garis yang
 * digambar di QGIS/iDesktopX tanpa mengisi kode_ruas. Atribut ruas lalu diambil dari daftar ruas (= titik perkiraannya).
 *
 * Aturan: hanya ruas yang BELUM bergaris dan punya titik perkiraan; jarak ≤ 3 km (BATAS_JARAK.perhatianKm);
 * satu ruas untuk satu garis. Pasangan dipilih dari yang terdekat lebih dulu (global), jadi dua garis berdekatan tidak
 * berebut ruas yang sama. Garis di luar Sulsel tidak dipasangkan.
 *
 * @param {Array<{id:any, geometry:object}>} garis
 * @param {Array<{kode, lat, lon, jumlah_garis?:number}>} ruas  kandidat (yang bergaris dilewati)
 * @param {{maxKm?:number, terpakai?:Set<string>}} o
 * @returns {Map<any, {kode:string, jarak_km:number}>}  id garis → ruas
 */
export function pasangkanTerdekat(garis, ruas, { maxKm = BATAS_JARAK.perhatianKm, terpakai = new Set() } = {}) {
  const calon = ruas.filter((r) => !r.jumlah_garis && r.lat != null && r.lon != null && !terpakai.has(r.kode));
  const pasangan = [];
  for (const g of garis) {
    if (!g.geometry) continue;
    for (const r of calon) {
      if (cekLokasiGaris(r, g.geometry).tingkat === 'luar') continue;
      const j = jarakKeGarisKm([Number(r.lon), Number(r.lat)], g.geometry);
      if (j <= maxKm) pasangan.push({ id: g.id, kode: r.kode, jarak: j });
    }
  }
  pasangan.sort((a, b) => a.jarak - b.jarak);
  const hasil = new Map();
  const dipakai = new Set(terpakai);
  for (const p of pasangan) {
    if (hasil.has(p.id) || dipakai.has(p.kode)) continue;
    hasil.set(p.id, { kode: p.kode, jarak_km: Math.round(p.jarak * 10) / 10 });
    dipakai.add(p.kode);
  }
  return hasil;
}
