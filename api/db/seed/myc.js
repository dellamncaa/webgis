import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

/**
 * Mengisi paket MYC jalan dari data situs lama (keputusan 2026-12-06, docs/10_DECISIONS_STATUS.md):
 * - ruas  ← data/raw/situs-lama/jalan_ruas_semua.csv (84 ruas, kode SEMENTARA MYC-P<paket>-<no>)
 * - paket ← 6 paket; kontraktor & nilai kontrak = jumlah anggaran spot (road-preservation.json); masa kontrak sementara 2025–2026
 * - progres per ruas (spec 2026-12-06 §6) ← rencana & realisasi situs lama sebagai periode 2026-11-01,
 *   sumber 'impor_situs_lama'. Ruas 0/0 hanya mendapat rencana 0 (tanpa realisasi) → status "Belum mulai".
 *   Realisasi > 100 dipotong 100 dengan catatan nilai asli. Titik perkiraan (LAT/LNG) & urutan ikut diisi.
 *
 * AMAN DIULANG: ruas & paket di-upsert berdasarkan kode; rencana/realisasi impor hanya ditambahkan bila ruas itu
 * belum punya baris impor_situs_lama → isian lewat aplikasi tidak pernah dihapus/ditimpa.
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const DEFAULT_CSV = path.join(ROOT, 'data', 'raw', 'situs-lama', 'jalan_ruas_semua.csv');
export const DEFAULT_JSON = path.join(ROOT, 'data', 'raw', 'situs-lama', 'road-preservation.json');
export const CATATAN_RUAS = 'MYC situs lama (kode ruas sementara)';
export const PERIODE_IMPOR = '2026-11-01';
export const MASA_SEMENTARA = { mulai: 2025, selesai: 2026 };

const num = (v) => {
  if (v == null || v === '') return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const fmtId = (n) => String(n).replace('.', ',');

/** CSV sederhana (koma, tanda kutip ganda). Baris pertama = header. BOM dibuang. */
export function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  const t = text.replace(/^﻿/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x !== '')) rows.push(row);
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
}

/** "Rp 1.0 Miliar" / "Rp 750 Juta" / "Rp 1.250.000.000" → rupiah (number) atau null. */
export function parseRupiah(s) {
  if (!s) return null;
  const t = String(s).toLowerCase().replace(/rp\.?/g, '').trim();
  const m = t.match(/^([\d.,]+)\s*(miliar|milyar|juta|m|jt)?$/);
  if (!m) return null;
  const satuan = m[2];
  if (!satuan) return num(m[1].replace(/\./g, '').replace(',', '.'));
  const v = num(m[1]);
  if (v == null) return null;
  return Math.round(v * (/^(miliar|milyar|m)$/.test(satuan) ? 1e9 : 1e6));
}

/** Menyusun ruas & paket dari isi file (fungsi murni, mudah diuji). */
export function susunData(csvText, jsonText) {
  const urutan = {};
  const ruas = parseCsv(csvText).map((r) => {
    const real = num(r.REALISASI);
    return {
      kode: r.KODE_RUAS,
      nama: r.NAMA_RUAS,
      paket: Number(r.PAKET),
      kab: r.KAB_KOTA,
      panjang_km: num(r.PANJANG_KM),
      lat: num(r.LAT),
      lon: num(r.LNG),
      ren: num(r.RENCANA),
      real: real != null && real > 100 ? 100 : real,
      catatanImpor: real != null && real > 100 ? `nilai asli ${fmtId(real)}` : null,
    };
  }).filter((r) => r.kode && Number.isInteger(r.paket));
  for (const r of ruas) { urutan[r.paket] = (urutan[r.paket] ?? 0) + 1; r.urutan = urutan[r.paket]; }

  const situs = JSON.parse(jsonText);
  const paket = situs.paketList.map((pk) => {
    const id = Number(pk.id);
    const spots = (pk.ruasJalan || []).flatMap((r) => r.spotPerbaikan || []);
    const anggaran = spots.map((s) => parseRupiah(s.anggaran)).filter((v) => v != null);
    const kontraktor = [...new Set(spots.map((s) => (s.kontraktor || '').trim()).filter(Boolean))].join('; ') || null;
    const anggota = ruas.filter((r) => r.paket === id);
    const nilai = anggaran.reduce((a, v) => a + v, 0);
    const kurang = [!kontraktor && 'kontraktor', !nilai && 'nilai kontrak', 'masa kontrak'].filter(Boolean);
    return {
      kode: `MYC-P${id}`,
      nama: (pk.namaPaket || `Paket ${id} - Preservasi Jalan`).trim(),
      kontraktor,
      nilai_kontrak: nilai,
      ruas: anggota.map((r) => r.kode),
      catatan: `MYC situs lama. Nilai kontrak = jumlah anggaran spot (${anggaran.length} spot). `
        + `Masa kontrak sementara ${MASA_SEMENTARA.mulai}–${MASA_SEMENTARA.selesai}. Perlu dilengkapi dari BM&BK: ${kurang.join(', ')}.`,
    };
  });
  return { ruas, paket };
}

/** Menulis ke database dalam satu transaksi. Mengembalikan ringkasan jumlah baris. */
export async function seedMyc(pool, { csvPath = DEFAULT_CSV, jsonPath = DEFAULT_JSON } = {}) {
  const [csvText, jsonText] = await Promise.all([readFile(csvPath, 'utf8'), readFile(jsonPath, 'utf8')]);
  const { ruas, paket } = susunData(csvText, jsonText);
  const c = await pool.connect();
  const hasil = { ruas: 0, paket: 0, paket_ruas: 0, rencana_baru: 0, realisasi_baru: 0, kab_tak_dikenal: [] };
  const perKode = Object.fromEntries(ruas.map((r) => [r.kode, r]));
  try {
    await c.query('BEGIN');
    const opd = (await c.query("SELECT id FROM opd WHERE kode='BMBK'")).rows[0];
    if (!opd) throw new Error('OPD BMBK tidak ada: jalankan npm run db:migrate dulu');
    const kab = Object.fromEntries((await c.query('SELECT id, nama FROM kab_kota')).rows.map((r) => [r.nama.toLowerCase(), r.id]));

    const ruasId = {};
    for (const r of ruas) {
      const kabId = kab[r.kab.toLowerCase()] ?? null;
      if (kabId == null && r.kab) hasil.kab_tak_dikenal.push(`${r.kode}: ${r.kab}`);
      const x = await c.query(
        `INSERT INTO ruas (kode, nama, panjang_km, kab_kota_id, catatan, lat, lon) VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (kode) DO UPDATE SET nama=EXCLUDED.nama, panjang_km=EXCLUDED.panjang_km,
           kab_kota_id=EXCLUDED.kab_kota_id, catatan=EXCLUDED.catatan, lat=EXCLUDED.lat, lon=EXCLUDED.lon
         RETURNING id`,
        [r.kode, r.nama, r.panjang_km, kabId, CATATAN_RUAS, r.lat, r.lon],
      );
      ruasId[r.kode] = x.rows[0].id;
      hasil.ruas++;
    }

    for (const p of paket) {
      const x = await c.query(
        `INSERT INTO paket (kode, nama, jenis, opd_id, tahun_mulai, tahun_selesai, kontraktor, nilai_kontrak, sumber_dana, catatan)
         VALUES ($1,$2,'jalan',$3,$4,$5,$6,$7,'APBD Prov. Sulsel (MYC)',$8)
         ON CONFLICT (kode) DO UPDATE SET nama=EXCLUDED.nama, opd_id=EXCLUDED.opd_id, tahun_mulai=EXCLUDED.tahun_mulai,
           tahun_selesai=EXCLUDED.tahun_selesai, kontraktor=EXCLUDED.kontraktor, nilai_kontrak=EXCLUDED.nilai_kontrak,
           catatan=EXCLUDED.catatan
         RETURNING id`,
        [p.kode, p.nama, opd.id, MASA_SEMENTARA.mulai, MASA_SEMENTARA.selesai, p.kontraktor, p.nilai_kontrak, p.catatan],
      );
      const id = x.rows[0].id;
      hasil.paket++;
      for (const k of p.ruas) {
        const r = perKode[k];
        const rid = ruasId[k];
        const y = await c.query(
          `INSERT INTO paket_ruas (paket_id, ruas_id, urutan) VALUES ($1,$2,$3)
           ON CONFLICT (paket_id, ruas_id) DO UPDATE SET urutan=EXCLUDED.urutan RETURNING (xmax = 0) AS baru`,
          [id, rid, r.urutan]);
        if (y.rows[0].baru) hasil.paket_ruas++;
        const ada = async (t) => (await c.query(
          `SELECT 1 FROM ${t} WHERE paket_id=$1 AND ruas_id=$2 AND sumber='impor_situs_lama' LIMIT 1`, [id, rid])).rowCount > 0;
        if (r.ren != null && !(await ada('rencana_ruas'))) {
          await c.query(
            "INSERT INTO rencana_ruas (paket_id, ruas_id, periode, rencana_fisik, sumber) VALUES ($1,$2,$3,$4,'impor_situs_lama')",
            [id, rid, PERIODE_IMPOR, r.ren]);
          hasil.rencana_baru++;
        }
        const nolNol = !r.ren && !r.real;
        if (r.real != null && !nolNol && !(await ada('realisasi_ruas'))) {
          await c.query(
            "INSERT INTO realisasi_ruas (paket_id, ruas_id, periode, realisasi_fisik, catatan, sumber) VALUES ($1,$2,$3,$4,$5,'impor_situs_lama')",
            [id, rid, PERIODE_IMPOR, r.real, r.catatanImpor]);
          hasil.realisasi_baru++;
        }
      }
    }
    await c.query(
      "INSERT INTO audit_log (aksi, objek, data) VALUES ('seed_myc', 'paket', $1)",
      [JSON.stringify({ ruas: hasil.ruas, paket: hasil.paket, rencana_baru: hasil.rencana_baru, realisasi_baru: hasil.realisasi_baru })],
    );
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
  const pool = createPool(loadConfig().databaseUrl);
  try {
    const r = await seedMyc(pool);
    console.log(`Paket MYC dimuat: ${r.ruas} ruas, ${r.paket} paket, ${r.paket_ruas} relasi paket-ruas baru, `
      + `${r.rencana_baru} rencana & ${r.realisasi_baru} realisasi per ruas baru (Nov 2026; yang sudah ada dilewati).`);
    if (r.kab_tak_dikenal.length) console.log(`Kab/kota tidak dikenal (kab_kota_id kosong): ${r.kab_tak_dikenal.join('; ')}`);
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
