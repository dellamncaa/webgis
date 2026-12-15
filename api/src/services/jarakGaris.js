/**
 * Cek lokasi garis ruas terhadap titik perkiraannya (2026-12-11). SALINAN SAMA dengan web/src/jalan/jarakGaris.js —
 * ubah keduanya bersamaan. Server memakai ini untuk menolak / meminta konfirmasi walau browser dilewati.
 *
 * Tingkat:
 *   ok         jarak ≤ 3 km                           → aman
 *   perhatian  3 – 10 km                              → info saja (titik perkiraan bisa di ujung ruas / kurang tepat)
 *   jauh       > 10 km                                → wajib konfirmasi "yakin" per ruas
 *   luar       ada bagian garis di luar Sulawesi Selatan (kotak batas kasar) → tidak bisa disimpan
 *   takdicek   ruas tanpa titik perkiraan             → jarak tidak bisa dicek (tetap boleh, kecuali "luar")
 * Panjang garis jauh berbeda dari panjang data ruas (< 0,5× atau > 2×) → peringatan tambahan, tidak memblokir.
 */

export const BATAS_JARAK = { perhatianKm: 3, jauhKm: 10 };
// Kotak batas kasar Sulawesi Selatan (daratan + Kep. Selayar & Pangkep). Hanya untuk menangkap salah besar (mis. garis di Jawa).
export const KOTAK_SULSEL = [116.8, -7.8, 122.2, -1.8];

const bagian = (g) => (g?.type === 'LineString' ? [g.coordinates] : g?.type === 'MultiLineString' ? g.coordinates : []);

/** Jarak terdekat (km) dari titik [lon,lat] ke garis GeoJSON. Proyeksi lokal equirectangular, cukup untuk skala km. */
export function jarakKeGarisKm([lon0, lat0], geom) {
  const kx = 111.32 * Math.cos((lat0 * Math.PI) / 180);
  const ky = 110.57;
  const xy = ([lon, lat]) => [(lon - lon0) * kx, (lat - lat0) * ky];
  let min = Infinity;
  for (const b of bagian(geom)) {
    for (let i = 0; i < b.length; i++) {
      const [ax, ay] = xy(b[i]);
      if (b.length === 1 || i === b.length - 1) { min = Math.min(min, Math.hypot(ax, ay)); continue; }
      const [bx, by] = xy(b[i + 1]);
      const dx = bx - ax; const dy = by - ay;
      const l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
      min = Math.min(min, Math.hypot(ax + t * dx, ay + t * dy));
    }
  }
  return min;
}

/** Panjang garis (km), haversine. */
export function panjangGarisKm(geom) {
  const R = 6371.0088; const rad = Math.PI / 180;
  let s = 0;
  for (const b of bagian(geom)) {
    for (let i = 1; i < b.length; i++) {
      const [x1, y1] = b[i - 1]; const [x2, y2] = b[i];
      const h = Math.sin(((y2 - y1) * rad) / 2) ** 2 + Math.cos(y1 * rad) * Math.cos(y2 * rad) * Math.sin(((x2 - x1) * rad) / 2) ** 2;
      s += 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
    }
  }
  return s;
}

const diLuar = (geom) => {
  const [x0, y0, x1, y1] = KOTAK_SULSEL;
  return bagian(geom).some((b) => b.some(([x, y]) => x < x0 || x > x1 || y < y0 || y > y1));
};

/**
 * @param {{lat?:number|null, lon?:number|null, panjang_km?:number|null}} ruas  data ruas dari aplikasi
 * @returns {{tingkat:'ok'|'perhatian'|'jauh'|'luar'|'takdicek', jarak_km:number|null, panjang_km:number, beda_panjang:boolean}}
 */
export function cekLokasiGaris(ruas, geom) {
  const panjang = Math.round(panjangGarisKm(geom) * 100) / 100;
  const acuan = Number(ruas?.panjang_km);
  const bedaPanjang = acuan > 0 && panjang > 0 && (panjang < acuan * 0.5 || panjang > acuan * 2);
  const punyaTitik = ruas?.lat != null && ruas?.lon != null;
  const jarak = punyaTitik ? Math.round(jarakKeGarisKm([Number(ruas.lon), Number(ruas.lat)], geom) * 10) / 10 : null;
  let tingkat;
  if (diLuar(geom)) tingkat = 'luar';
  else if (jarak == null) tingkat = 'takdicek';
  else if (jarak > BATAS_JARAK.jauhKm) tingkat = 'jauh';
  else if (jarak > BATAS_JARAK.perhatianKm) tingkat = 'perhatian';
  else tingkat = 'ok';
  return { tingkat, jarak_km: jarak, panjang_km: panjang, beda_panjang: bedaPanjang };
}
