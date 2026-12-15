import { keFid } from '../iserver/wfs.js';

/**
 * Sinkronisasi dataset titik perkiraan di iServer (2026-12-11), mis. `simpres:titik_perkiraan_jalan`.
 * Isinya = satu titik per ruas jalan di daftar aplikasi yang BELUM punya garis di line_jalan dan punya koordinat perkiraan.
 * Admin memakainya sebagai acuan saat menggambar garis di QGIS / iDesktopX (lewat WFS). SIMPRES yang menjaga isinya:
 * ruas yang sudah bergaris → titiknya dihapus; garis dihapus → titik kembali; koordinat/atribut berubah → titik diganti.
 * Titik yang tidak dikenal (kode bukan ruas jalan tanpa garis) atau ganda ikut dihapus supaya dataset selalu bersih.
 */

const bulat = (n) => Math.round(Number(n) * 1e7) / 1e7;
const nomorPaket = (kode) => {
  const m = String(kode ?? '').match(/(\d+)\s*$/);
  return m ? Number(m[1]) : null;
};

/** Ruas yang semestinya punya titik: kode → {geometry, atribut}. */
async function titikSemestinya(pool, kodeBergaris) {
  const { rows } = await pool.query(`
    SELECT r.kode, r.nama, r.lat, r.lon, k.nama kab, (array_agg(p.kode ORDER BY p.kode))[1] pkode
    FROM ruas r
    JOIN paket_ruas pr ON pr.ruas_id = r.id
    JOIN paket p ON p.id = pr.paket_id AND p.jenis = 'jalan'
    LEFT JOIN kab_kota k ON k.id = r.kab_kota_id
    WHERE r.lat IS NOT NULL AND r.lon IS NOT NULL
    GROUP BY r.id, k.nama`);
  const hasil = new Map();
  for (const r of rows) {
    if (kodeBergaris.has(r.kode)) continue;
    hasil.set(r.kode, {
      geometry: { type: 'Point', coordinates: [bulat(r.lon), bulat(r.lat)] },
      atribut: { paket: nomorPaket(r.pkode), nama_ruas: r.nama, kode_ruas: r.kode, kab_kota: r.kab },
    });
  }
  return hasil;
}

const sama = (fitur, mau) => {
  const [x, y] = fitur.geometry?.coordinates ?? [];
  const p = fitur.properties ?? {};
  const a = mau.atribut;
  return bulat(x) === mau.geometry.coordinates[0] && bulat(y) === mau.geometry.coordinates[1]
    && (p.nama_ruas ?? null) === (a.nama_ruas ?? null) && (p.kab_kota ?? null) === (a.kab_kota ?? null)
    && (p.paket == null ? null : Number(p.paket)) === a.paket;
};

/**
 * @param {{pool, getRuasGeo: Function, wfsTitik: object}} o  getRuasGeo harus sudah segar (garis terbaru).
 * @returns {Promise<{tambah:number, hapus:number, tetap:number, total:number}>}
 */
export async function sinkronTitikPerkiraan({ pool, getRuasGeo, wfsTitik }) {
  const fc = await getRuasGeo();
  const kodeBergaris = new Set(fc.features.map((f) => f.properties?.KODE_RUAS).filter(Boolean));
  const mau = await titikSemestinya(pool, kodeBergaris);
  const ada = (await wfsTitik.ambilFitur()).features ?? [];

  const hapus = [];
  const dipertahankan = new Set();
  for (const f of ada) {
    const kode = f.properties?.kode_ruas ?? f.properties?.KODE_RUAS;
    const m = kode ? mau.get(kode) : null;
    if (m && !dipertahankan.has(kode) && sama(f, m)) dipertahankan.add(kode);
    else if (f.id != null) hapus.push(keFid(f.id, wfsTitik.typeName));
  }
  const tambah = [...mau.entries()].filter(([k]) => !dipertahankan.has(k)).map(([, v]) => v);

  if (hapus.length) await wfsTitik.hapus(hapus);
  if (tambah.length) await wfsTitik.tambahBanyak(tambah);
  return { tambah: tambah.length, hapus: hapus.length, tetap: dipertahankan.size, total: mau.size };
}
