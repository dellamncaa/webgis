import { fileURLToPath } from 'node:url';

/**
 * Seed irigasi (spec 2026-12-14: irigasi sama persis dengan jalan). DATA CONTOH.
 * Sumber: WFS iServer `line_irigasi` (garis saluran) + `titik_perkiraan_irigasi` (titik perkiraan saluran).
 *   - Paket Daerah Irigasi N  ← atribut `paket` (angka; bila kosong: 3 angka terakhir kode_di), kode aplikasi `PDI-N`
 *   - Saluran (= ruas jenis 'irigasi') ← kode_sal, nama_sal, jenis (primer/sekunder → kolom kelas), kab_kota, panjang_m
 *   - Lokasi perkiraan (lat/lon) ← titik perkiraan saluran; saluran bergaris tanpa titik → titik tengah garisnya
 * Rencana & realisasi TIDAK diisi (mulai kosong, diisi lewat web). Aman diulang: data yang ada diperbarui, tidak ada yang dihapus.
 */

const TAHUN = { mulai: 2025, selesai: 2027 }; // masa kontrak sementara (data contoh MYP 2025–2027)
const CATATAN = 'DATA CONTOH';

const teks = (v) => (v == null ? '' : String(v).trim());
const huruf = (props) => Object.fromEntries(Object.entries(props ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
const nomorPaket = (p) => {
  const n = Number(teks(p.paket));
  if (Number.isInteger(n) && n > 0) return n;
  const m = teks(p.kode_di).match(/(\d+)$/);
  return m ? Number(m[1]) : null;
};

/** Titik tengah (simpul tengah) garis GeoJSON → [lon, lat]. */
function titikTengah(geom) {
  const bag = geom?.type === 'LineString' ? [geom.coordinates] : geom?.type === 'MultiLineString' ? geom.coordinates : [];
  const semua = bag.flat();
  return semua.length ? semua[Math.floor(semua.length / 2)] : null;
}

/** Panjang garis (km), haversine. */
function panjangKm(geom) {
  const bag = geom?.type === 'LineString' ? [geom.coordinates] : geom?.type === 'MultiLineString' ? geom.coordinates : [];
  const R = 6371;
  const rad = (d) => (d * Math.PI) / 180;
  let km = 0;
  for (const b of bag) {
    for (let i = 1; i < b.length; i++) {
      const [x1, y1] = b[i - 1];
      const [x2, y2] = b[i];
      const h = Math.sin(rad(y2 - y1) / 2) ** 2 + Math.cos(rad(y1)) * Math.cos(rad(y2)) * Math.sin(rad(x2 - x1) / 2) ** 2;
      km += 2 * R * Math.asin(Math.sqrt(h));
    }
  }
  return km;
}

/**
 * Susun paket & saluran dari dua FeatureCollection (garis & titik). Fungsi murni (dipakai test).
 * @returns {{paket: Array, saluran: Array, galat: string[]}}
 */
export function susunIrigasi(garis, titik) {
  const per = new Map();
  const galat = [];
  const ambil = (f, dariGaris) => {
    const p = huruf(f.properties);
    const kode = teks(p.kode_sal);
    if (!kode) { galat.push(`${dariGaris ? 'Garis' : 'Titik'} tanpa kode_sal dilewati`); return; }
    const lama = per.get(kode) ?? { kode };
    const isi = (k, v) => { if (lama[k] == null || lama[k] === '') lama[k] = v; };
    isi('nama', teks(p.nama_sal) || kode);
    isi('kelas', teks(p.jenis).toLowerCase() || null);
    isi('kode_di', teks(p.kode_di) || null);
    isi('nama_di', teks(p.nama_di) || null);
    isi('kab', teks(p.kab_kota) || null);
    isi('paket', nomorPaket(p));
    if (dariGaris) {
      lama.bergaris = true;
      const m = Number(p.panjang_m);
      isi('panjang_km', Number.isFinite(m) && m > 0 ? Math.round(m) / 1000 : Math.round(panjangKm(f.geometry) * 1000) / 1000);
      lama.tengah ??= titikTengah(f.geometry);
    } else if (f.geometry?.type === 'Point') {
      lama.titik = f.geometry.coordinates; // titik perkiraan diutamakan untuk lokasi
    }
    per.set(kode, lama);
  };
  for (const f of garis.features ?? []) ambil(f, true);
  for (const f of titik.features ?? []) ambil(f, false);

  const paket = new Map();
  const saluran = [];
  for (const s of [...per.values()].sort((a, b) => a.kode.localeCompare(b.kode))) {
    if (s.paket == null) { galat.push(`Saluran ${s.kode}: nomor paket tidak diketahui, dilewati`); continue; }
    const [lon, lat] = s.titik ?? s.tengah ?? [null, null];
    saluran.push({ kode: s.kode, nama: s.nama, kelas: s.kelas, kab: s.kab, panjang_km: s.panjang_km ?? null,
      lat, lon, paket: s.paket, bergaris: !!s.bergaris });
    if (!paket.has(s.paket)) {
      paket.set(s.paket, { nomor: s.paket, kode: `PDI-${s.paket}`, nama: `Paket Daerah Irigasi ${s.paket}`,
        kode_di: s.kode_di, nama_di: s.nama_di, saluran: [] });
    }
    paket.get(s.paket).saluran.push(s.kode);
  }
  return { paket: [...paket.values()].sort((a, b) => a.nomor - b.nomor), saluran, galat };
}

/** Tulis ke database dalam satu transaksi. Mengembalikan ringkasan. */
export async function seedIrigasi(pool, { garis, titik }) {
  const { paket, saluran, galat } = susunIrigasi(garis, titik);
  const c = await pool.connect();
  const hasil = { paket: paket.length, saluran: saluran.length, bergaris: saluran.filter((s) => s.bergaris).length,
    paket_ruas_baru: 0, kab_tak_dikenal: [], galat };
  try {
    await c.query('BEGIN');
    const opd = (await c.query("SELECT id FROM opd WHERE kode='SDACKTR'")).rows[0];
    if (!opd) throw new Error('OPD SDACKTR tidak ada: jalankan npm run db:migrate dulu');
    const bentrok = (await c.query("SELECT kode FROM ruas WHERE kode = ANY($1) AND jenis <> 'irigasi'", [saluran.map((s) => s.kode)])).rows;
    if (bentrok.length) throw new Error(`Kode saluran sudah dipakai ruas jalan: ${bentrok.map((x) => x.kode).join(', ')}`);
    const kab = Object.fromEntries((await c.query('SELECT id, nama FROM kab_kota')).rows.map((r) => [r.nama.toLowerCase(), r.id]));

    const ruasId = {};
    const urutan = {};
    for (const s of saluran) {
      const kabId = s.kab ? kab[s.kab.toLowerCase()] ?? null : null;
      if (kabId == null && s.kab) hasil.kab_tak_dikenal.push(`${s.kode}: ${s.kab}`);
      const x = await c.query(
        `INSERT INTO ruas (kode, nama, panjang_km, kab_kota_id, catatan, lat, lon, jenis, kelas)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'irigasi',$8)
         ON CONFLICT (kode) DO UPDATE SET nama=EXCLUDED.nama, panjang_km=COALESCE(EXCLUDED.panjang_km, ruas.panjang_km),
           kab_kota_id=EXCLUDED.kab_kota_id, catatan=EXCLUDED.catatan, lat=EXCLUDED.lat, lon=EXCLUDED.lon, kelas=EXCLUDED.kelas
         RETURNING id`,
        [s.kode, s.nama, s.panjang_km, kabId, CATATAN, s.lat, s.lon, s.kelas]);
      ruasId[s.kode] = x.rows[0].id;
    }
    for (const p of paket) {
      // Kontraktor & nilai kontrak tidak ditimpa bila admin sudah mengisinya.
      const x = await c.query(
        `INSERT INTO paket (kode, nama, jenis, opd_id, tahun_mulai, tahun_selesai, nilai_kontrak, sumber_dana, catatan, kode_di, nama_di)
         VALUES ($1,$2,'irigasi',$3,$4,$5,0,'APBD Prov. Sulsel (MYP)',$6,$7,$8)
         ON CONFLICT (kode) DO UPDATE SET nama=EXCLUDED.nama, kode_di=EXCLUDED.kode_di, nama_di=EXCLUDED.nama_di
         RETURNING id, jenis`,
        [p.kode, p.nama, opd.id, TAHUN.mulai, TAHUN.selesai, CATATAN, p.kode_di, p.nama_di]);
      if (x.rows[0].jenis !== 'irigasi') throw new Error(`Kode paket ${p.kode} sudah dipakai paket jalan`);
      let n = 0;
      for (const k of p.saluran) {
        n++;
        urutan[k] = n;
        const y = await c.query(
          `INSERT INTO paket_ruas (paket_id, ruas_id, urutan) VALUES ($1,$2,$3)
           ON CONFLICT (paket_id, ruas_id) DO UPDATE SET urutan=EXCLUDED.urutan RETURNING (xmax = 0) AS baru`,
          [x.rows[0].id, ruasId[k], n]);
        if (y.rows[0].baru) hasil.paket_ruas_baru++;
      }
    }
    await c.query("INSERT INTO audit_log (aksi, objek, data) VALUES ('seed_irigasi', 'paket', $1)",
      [JSON.stringify({ paket: hasil.paket, saluran: hasil.saluran, bergaris: hasil.bergaris })]);
    await c.query('COMMIT');
    return hasil;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { loadConfig } = await import('../../src/config.js');
  const { createPool } = await import('../../src/db.js');
  const { createTokenManager } = await import('../../src/iserver/token.js');
  const { createWfsClient } = await import('../../src/iserver/wfs.js');
  const config = loadConfig();
  const g = config.geo;
  const tokenManager = createTokenManager(config.iserver);
  const wfs = (dataset) => createWfsClient({ url: config.iserver.url, service: g.service, wfsPath: g.wfsPath ?? 'wfs100',
    typeName: `${g.datasource}:${dataset}`, tokenManager });
  const pool = createPool(config.databaseUrl);
  try {
    console.log(`Membaca ${g.datasource}:${g.datasetIrigasi} dan ${g.datasource}:${g.datasetTitikIrigasi} dari WFS ${g.service}/${g.wfsPath}…`);
    const [garis, titik] = await Promise.all([wfs(g.datasetIrigasi).ambilFitur(), wfs(g.datasetTitikIrigasi).ambilFitur()]);
    const r = await seedIrigasi(pool, { garis, titik });
    console.log(`Irigasi dimuat: ${r.paket} Paket Daerah Irigasi, ${r.saluran} saluran (${r.bergaris} bergaris, `
      + `${r.saluran - r.bergaris} hanya titik perkiraan), ${r.paket_ruas_baru} relasi paket–saluran baru. Rencana & realisasi kosong.`);
    if (r.kab_tak_dikenal.length) console.log(`Kab/kota tidak dikenal (kab_kota_id kosong): ${r.kab_tak_dikenal.join('; ')}`);
    if (r.galat.length) console.log(`Catatan: ${r.galat.join('; ')}`);
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
