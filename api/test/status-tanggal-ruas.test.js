// Test 2026-12-07: status = tahap pekerjaan (belum mulai / dalam pengerjaan / selesai) + tanggal diperbarui rencana & realisasi.
// Butuh database KOSONG khusus test (default postgres://postgres@localhost:5432/simpres_test, ubah lewat TEST_DATABASE_URL).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createPool } from '../src/db.js';
import { migrate } from '../db/migrate.js';
import { computeStatusRuas, gabung } from '../src/services/status.js';
import { listRuasJalan, riwayatRuas, urutTerburuk } from '../src/services/progres.js';

const pool = createPool(process.env.TEST_DATABASE_URL || 'postgres://postgres@localhost:5432/simpres_test');

test('computeStatusRuas: hanya dari realisasi', () => {
  assert.equal(computeStatusRuas({ ren: 30, real: null }), 'belum_mulai');
  assert.equal(computeStatusRuas({ ren: 0, real: 0 }), 'belum_mulai');
  assert.equal(computeStatusRuas({ ren: 60, real: 10 }), 'dikerjakan');
  assert.equal(computeStatusRuas({ ren: 10, real: 60 }), 'dikerjakan');
  assert.equal(computeStatusRuas({ ren: 90, real: 100 }), 'selesai');
  assert.deepEqual(gabung([{ ren: 100, real: 93.53 }, { ren: 100, real: 33.88 }, { ren: 0, real: 0 }, { ren: 30, real: null }]),
    { ren: 100, real: 63.71, deviasi: -36.29, status: 'dikerjakan', jumlah: 2 });
});

let ids;
before(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool);
  const u = (await pool.query("INSERT INTO users (username, nama, password_hash, role) VALUES ('pengawas1','Pengawas Satu','x','pengawas'), ('admin','Administrator','x','admin') RETURNING id")).rows;
  ids = { pengawas: u[0].id, admin: u[1].id };
  await pool.query("INSERT INTO ruas (kode, nama) VALUES ('A','Ruas A'),('B','Ruas B'),('C','Ruas C')");
  await pool.query("INSERT INTO paket (kode, nama, jenis, opd_id, tahun_mulai, tahun_selesai, nilai_kontrak) VALUES ('P1','Paket 1','jalan',2,2025,2026,0)");
  await pool.query('INSERT INTO paket_ruas (paket_id, ruas_id, urutan) SELECT p.id, r.id, r.id FROM paket p, ruas r');
  const pr = (kode) => `(SELECT 1), (SELECT id FROM ruas WHERE kode='${kode}')`;
  // A: rencana Nov direvisi (yang dipakai = revisi terbaru), realisasi Okt lalu Nov
  await pool.query(`INSERT INTO rencana_ruas (paket_id, ruas_id, periode, rencana_fisik, sumber, dibuat_oleh, dibuat_pada) VALUES
    (${pr('A')}, '2026-11-01', 55, 'impor_situs_lama', NULL, '2026-11-01T00:00:00Z'),
    (${pr('A')}, '2026-11-01', 60, 'aplikasi', ${ids.admin}, '2026-11-20T03:00:00Z'),
    (${pr('B')}, '2026-11-01', 40, 'aplikasi', ${ids.admin}, '2026-11-20T03:00:00Z'),
    (${pr('C')}, '2026-11-01', 0, 'impor_situs_lama', NULL, '2026-11-02T00:00:00Z')`);
  await pool.query(`INSERT INTO realisasi_ruas (paket_id, ruas_id, periode, realisasi_fisik, sumber, dibuat_oleh, dibuat_pada) VALUES
    (${pr('A')}, '2026-10-01', 30, 'impor_situs_lama', NULL, '2026-11-02T01:00:00Z'),
    (${pr('A')}, '2026-11-01', 40, 'aplikasi', ${ids.pengawas}, '2026-12-05T06:15:00Z'),
    (${pr('B')}, '2026-11-01', 100, 'aplikasi', ${ids.pengawas}, '2026-12-01T02:00:00Z')`);
});
after(() => pool.end());

test('listRuasJalan: angka terkini + kapan & oleh siapa diperbarui; status tahap', async () => {
  const ruas = await listRuasJalan(pool, { bulan: '2026-11' });
  const a = ruas.find((x) => x.kode === 'A');
  assert.equal(a.ren, 60, 'rencana revisi terbaru yang dipakai');
  assert.equal(a.real, 40);
  assert.equal(a.deviasi, -20);
  assert.equal(a.status, 'dikerjakan');
  assert.equal(a.ren_diperbarui, '2026-11-20T03:00:00.000Z');
  assert.equal(a.ren_oleh, 'Administrator');
  assert.equal(a.real_diperbarui, '2026-12-05T06:15:00.000Z');
  assert.equal(a.real_oleh, 'Pengawas Satu');
  assert.equal(a.periode_laporan, '2026-11');
  assert.equal(a.periode_rencana, '2026-11');

  const b = ruas.find((x) => x.kode === 'B');
  assert.equal(b.status, 'selesai');

  const c = ruas.find((x) => x.kode === 'C');
  assert.equal(c.status, 'belum_mulai');
  assert.equal(c.real_diperbarui, null);
  assert.equal(c.real_oleh, null);
  assert.equal(c.ren_oleh, '(impor data situs lama)');

  assert.deepEqual([...ruas].sort(urutTerburuk).map((x) => x.kode), ['A', 'B', 'C'], 'paling tertinggal dulu, tanpa deviasi di bawah');
});

test('riwayatRuas: setiap isian membawa waktu simpan & pengisi; urut bulan terbaru dulu', async () => {
  const r = await riwayatRuas(pool, 'A');
  assert.deepEqual(r.realisasi.map((x) => [x.periode, x.nilai, x.oleh, x.pada]), [
    ['2026-11', 40, 'Pengawas Satu', '2026-12-05T06:15:00.000Z'],
    ['2026-10', 30, '(impor data situs lama)', '2026-11-02T01:00:00.000Z'],
  ]);
  assert.deepEqual(r.rencana.map((x) => [x.nilai, x.oleh]), [[60, 'Administrator'], [55, '(impor data situs lama)']]);
});
