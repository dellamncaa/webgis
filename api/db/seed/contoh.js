import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { BCRYPT_COST } from './admin.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'data', 'contoh');
export const CATATAN_CONTOH = 'DATA CONTOH';
const AWAL = { tahun: 2025, bulan: 1 };   // progres contoh mulai Jan 2025
const AKHIR = { tahun: 2026, bulan: 11 }; // sampai Nov 2026

const sCurve = (x) => 100 * (3 * x * x - 2 * x * x * x);
const r2 = (n) => Math.round(n * 100) / 100;

/** Deret progres bulanan fiktif untuk satu paket (lihat scripts/buat_data_contoh.mjs untuk profil). */
function deretProgres(p) {
  const nBulan = (AKHIR.tahun - AWAL.tahun) * 12 + (AKHIR.bulan - AWAL.bulan) + 1; // 23
  const durasi = p.profil === 'selesai' ? 22 : (p.tahun_selesai - AWAL.tahun + 1) * 12;
  const hasil = [];
  let sebelum = 0;
  for (let i = 0; i < nBulan; i++) {
    const x = Math.min(1, (i + 1) / durasi);
    const rencana = r2(sCurve(x));
    let realisasi = p.profil === 'selesai' ? rencana : rencana + p.profil * ((i + 1) / nBulan);
    realisasi = r2(Math.min(100, Math.max(sebelum, realisasi, 0)));
    sebelum = realisasi;
    const keu = Math.round(p.nilai_kontrak * Math.max(0, realisasi - 3) / 100 * 0.95);
    const bulan0 = AWAL.bulan - 1 + i;
    const periode = `${AWAL.tahun + Math.floor(bulan0 / 12)}-${String((bulan0 % 12) + 1).padStart(2, '0')}-01`;
    hasil.push({ periode, rencana, realisasi, keu });
  }
  return hasil;
}

export const PAKET_BELUM_MULAI = 'MYC-CONTOH-BARU';

/**
 * Mengisi DATA CONTOH per ruas (spec 2026-12-06 §6): ruas, paket MYC, rencana & realisasi bulanan per ruas,
 * plus akun demo pemantau / pengawas (paket MYC-CONTOH-01) / pengawas2 (paket contoh lain). Akun admin tidak disentuh.
 * Sebaran status sengaja lengkap: ruas tanpa paket di GeoJSON masuk paket MYC-CONTOH-BARU (rencana 0 → belum mulai);
 * ruas pertama paket terakhir hanya diberi rencana (→ data belum lengkap).
 * Idempoten: hanya baris bertanda DATA CONTOH yang dihapus & diisi ulang.
 */
export async function seedContoh(pool, { password }) {
  if (!password) throw new Error('SEED_DEMO_PASSWORD kosong: isi di api/.env (minimal 10 karakter).');
  if (password.length < 10) throw new Error('SEED_DEMO_PASSWORD minimal 10 karakter.');
  const geo = JSON.parse(await readFile(path.join(DIR, 'ruas_jalan.geojson'), 'utf8'));
  const paketList = JSON.parse(await readFile(path.join(DIR, 'paket.json'), 'utf8'));
  const dipakai = new Set(paketList.flatMap((p) => p.ruas));
  const tanpaPaket = geo.features.map((f) => f.properties.KODE_RUAS).filter((k) => !dipakai.has(k));
  const semuaPaket = [...paketList, {
    kode: PAKET_BELUM_MULAI, nama: 'Preservasi Jalan (paket baru, belum mulai)', ruas: tanpaPaket,
    tahun_mulai: 2026, tahun_selesai: 2027, kontraktor: null, nilai_kontrak: 0, sumber_dana: 'APBD Provinsi (contoh)', profil: 'belum',
  }];
  const hash = await bcrypt.hash(password, BCRYPT_COST);

  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const users = [
      ['pemantau', 'Pemantau (demo)', 'pemantau', null],
      ['pengawas', 'Pengawas Paket 01 (demo)', 'pengawas', 'BMBK'],
      ['pengawas2', 'Pengawas paket lain (demo)', 'pengawas', 'BMBK'],
    ];
    const uid = {};
    for (const [u, nama, role, opd] of users) {
      uid[u] = (await c.query(
        `INSERT INTO users (username, nama, password_hash, role, opd_id)
         VALUES ($1,$2,$3,$4,(SELECT id FROM opd WHERE kode=$5))
         ON CONFLICT (username) DO UPDATE SET nama=EXCLUDED.nama, password_hash=EXCLUDED.password_hash,
           role=EXCLUDED.role, opd_id=EXCLUDED.opd_id, aktif=true
         RETURNING id`,
        [u, nama, hash, role, opd],
      )).rows[0].id;
    }
    const opdBmbk = (await c.query("SELECT id FROM opd WHERE kode='BMBK'")).rows[0].id;

    // bersihkan contoh lama (rencana/realisasi/penugasan ikut terhapus lewat CASCADE)
    await c.query('DELETE FROM paket WHERE catatan = $1', [CATATAN_CONTOH]);
    await c.query('DELETE FROM ruas WHERE catatan = $1', [CATATAN_CONTOH]);

    const ruasId = {};
    for (const f of geo.features) {
      const p = f.properties;
      const [lon, lat] = titikTengah(f.geometry);
      ruasId[p.KODE_RUAS] = (await c.query(
        `INSERT INTO ruas (kode, nama, panjang_km, kab_kota_id, catatan, lat, lon)
         VALUES ($1,$2,$3,(SELECT id FROM kab_kota WHERE kode=$4),$5,$6,$7) RETURNING id`,
        [p.KODE_RUAS, p.NAMA_RUAS, p.PANJANG_KM, p.KODE_KAB, CATATAN_CONTOH, lat, lon],
      )).rows[0].id;
    }

    let nRencana = 0;
    let nRealisasi = 0;
    for (const [ip, p] of semuaPaket.entries()) {
      const id = (await c.query(
        `INSERT INTO paket (kode, nama, jenis, opd_id, tahun_mulai, tahun_selesai, kontraktor, nilai_kontrak, sumber_dana,
           tgl_mulai, tgl_selesai, catatan)
         VALUES ($1,$2,'jalan',$3,$4,$5,$6,$7,$8,make_date($4,1,15),make_date($5,12,15),$9) RETURNING id`,
        [p.kode, p.nama, opdBmbk, p.tahun_mulai, p.tahun_selesai, p.kontraktor, p.nilai_kontrak, p.sumber_dana, CATATAN_CONTOH],
      )).rows[0].id;
      const pengawas = p.kode === 'MYC-CONTOH-01' ? uid.pengawas : uid.pengawas2;
      await c.query('INSERT INTO penugasan (user_id, paket_id) VALUES ($1,$2)', [pengawas, id]);
      const terakhir = ip === paketList.length - 1;
      for (const [j, k] of p.ruas.entries()) {
        await c.query('INSERT INTO paket_ruas (paket_id, ruas_id, urutan) VALUES ($1,$2,$3)', [id, ruasId[k], j + 1]);
        if (p.profil === 'belum') {
          await c.query("INSERT INTO rencana_ruas (paket_id, ruas_id, periode, rencana_fisik, sumber, dibuat_pada) VALUES ($1,$2,'2026-11-01',0,'aplikasi','2026-11-01')",
            [id, ruasId[k]]);
          nRencana++;
          continue;
        }
        const geser = j % 2 === 0 ? 2 : -3; // variasi kecil antar-ruas dalam satu paket
        let sebelum = 0;
        for (const g of deretProgres(p)) {
          await c.query(
            `INSERT INTO rencana_ruas (paket_id, ruas_id, periode, rencana_fisik, sumber, dibuat_pada) VALUES ($1,$2,$3,$4,'aplikasi',$3::date)`,
            [id, ruasId[k], g.periode, g.rencana]);
          nRencana++;
          if (terakhir && j === 0) continue; // → data belum lengkap
          const real = p.profil === 'selesai' ? g.realisasi : r2(Math.min(99.5, Math.max(sebelum, g.realisasi + geser, 0)));
          sebelum = real;
          await c.query(
            `INSERT INTO realisasi_ruas (paket_id, ruas_id, periode, realisasi_fisik, catatan, dibuat_oleh, dibuat_pada)
             VALUES ($1,$2,$3,$4,'Laporan bulanan (contoh)',$5,$3::date + interval '25 days')`,
            [id, ruasId[k], g.periode, real, pengawas]);
          nRealisasi++;
        }
      }
    }
    await c.query('COMMIT');
    return { ruas: geo.features.length, paket: semuaPaket.length, rencana: nRencana, realisasi: nRealisasi, users: users.map((u) => u[0]) };
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

/** Titik tengah kasar (rata-rata koordinat) untuk titik perkiraan ruas contoh. */
function titikTengah(g) {
  const pts = g.type === 'MultiLineString' ? g.coordinates.flat() : g.coordinates;
  return [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { loadConfig } = await import('../../src/config.js');
  const { createPool } = await import('../../src/db.js');
  const pool = createPool(loadConfig().databaseUrl);
  try {
    const r = await seedContoh(pool, { password: process.env.SEED_DEMO_PASSWORD });
    console.log(`DATA CONTOH dimuat: ${r.ruas} ruas, ${r.paket} paket, ${r.rencana} rencana & ${r.realisasi} realisasi per ruas. Akun demo: ${r.users.join(', ')}.`);
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
