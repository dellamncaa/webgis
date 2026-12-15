// Test 2026-12-15: rencana per batch — kisi banyak paket, template CSV lebar, periksa (pratinjau), simpan setelah yakin, riwayat.
// Butuh database KOSONG khusus test (default postgres://postgres@localhost:5432/simpres_test, ubah lewat TEST_DATABASE_URL).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db.js';
import { migrate } from '../db/migrate.js';
import { loadConfig } from '../src/config.js';
import { bacaCsv, keCsvLebar } from '../src/services/rencanaBatch.js';

const config = loadConfig({
  NODE_ENV: 'test', SESSION_SECRET: 'x'.repeat(40), GEO_SOURCE: 'file',
  DATABASE_URL: process.env.TEST_DATABASE_URL || 'postgres://postgres@localhost:5432/simpres_test',
  ISERVER_URL: 'http://iserver.invalid/iserver', ISERVER_USER: 'u', ISERVER_PASSWORD: 'p',
});
const pool = createPool(config.databaseUrl);
const app = createApp({ config, pool, iserverToken: { get: async () => 'tok' } });
const SANDI = 'Rahasia12345';
let P1; let P2; let PDI;

before(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool);
  const hash = await bcrypt.hash(SANDI, 4);
  await pool.query("INSERT INTO users (username, nama, password_hash, role) VALUES ('admin','Admin',$1,'admin'), ('pengawas1','P',$1,'pengawas')", [hash]);
  await pool.query("INSERT INTO ruas (kode, nama, jenis) VALUES ('R1','Ruas Satu','jalan'), ('R2','Ruas; Dua','jalan'), ('S1','Saluran Satu','irigasi')");
  const pk = (kode, nama, jenis, a, b) => pool.query('INSERT INTO paket (kode, nama, jenis, opd_id, tahun_mulai, tahun_selesai, nilai_kontrak) VALUES ($1,$2,$3,2,$4,$5,0) RETURNING id', [kode, nama, jenis, a, b]);
  P1 = (await pk('MYC-P1', 'Paket 1', 'jalan', 2025, 2026)).rows[0].id;
  P2 = (await pk('MYC-P2', 'Paket 2', 'jalan', 2026, 2026)).rows[0].id;
  PDI = (await pk('PDI-1', 'Paket Daerah Irigasi 1', 'irigasi', 2026, 2026)).rows[0].id;
  await pool.query("INSERT INTO paket_ruas (paket_id, ruas_id) SELECT $1, id FROM ruas WHERE kode IN ('R1','R2')", [P1]);
  await pool.query("INSERT INTO paket_ruas (paket_id, ruas_id) SELECT $1, id FROM ruas WHERE kode = 'R2'", [P2]); // R2 ada di dua paket
  await pool.query("INSERT INTO paket_ruas (paket_id, ruas_id) SELECT $1, id FROM ruas WHERE kode = 'S1'", [PDI]);
  await pool.query("INSERT INTO rencana_ruas (paket_id, ruas_id, periode, rencana_fisik) SELECT $1, id, '2026-01-01', 10 FROM ruas WHERE kode='R1'", [P1]);
});
after(() => pool.end());

const masuk = async (u) => { const a = request.agent(app); assert.equal((await a.post('/api/auth/login').send({ username: u, password: SANDI })).status, 200); return a; };

test('kisi: semua paket (jalan dulu) atau paket pilihan; bulan per masa kontrak; pengawas ditolak', async () => {
  const a = await masuk('admin');
  const semua = (await a.get('/api/semua/rencana/kisi?paket=semua').expect(200)).body.paket;
  assert.deepEqual(semua.map((p) => p.kode), ['MYC-P1', 'MYC-P2', 'PDI-1']);
  assert.equal(semua[0].bulan.length, 24);
  assert.equal(semua[0].ruas.find((r) => r.kode === 'R1').nilai['2026-01'], 10);
  const pilih = (await a.get(`/api/semua/rencana/kisi?paket=${PDI},${P2}`).expect(200)).body.paket;
  assert.deepEqual(pilih.map((p) => p.kode), ['MYC-P2', 'PDI-1']);
  assert.equal((await a.get('/api/jalan/rencana/kisi?paket=semua')).body.paket.length, 2, 'jalur jalan hanya paket jalan');
  await (await masuk('pengawas1')).get('/api/semua/rencana/kisi?paket=semua').expect(403);
});

test('CSV lebar: template bisa dibaca ulang; sel kosong dilewati; angka koma; galat per sel', async () => {
  const a = await masuk('admin');
  const t = await a.get(`/api/semua/rencana/template-batch.csv?paket=${P1}`).expect(200);
  assert.match(t.headers['content-disposition'], /rencana-MYC-P1\.csv/);
  const judul = t.text.replace(/^﻿/, '').split('\r\n')[0];
  assert.equal(judul.split(';').slice(0, 4).join(';'), 'paket;kode;nama;2025-01 (%)');
  assert.ok(judul.endsWith(';alasan'));
  assert.match(t.text, /"Ruas; Dua"/, 'nama berisi ; dikutip');
  const csv = `paket;kode;nama;2026-01 (%);2026-02 (%);alasan\r\nMYC-P1;R1;Ruas Satu;10;12,5;\r\nMYC-P1;R2;x;;abc;\r\n`;
  const { baris, galat } = bacaCsv(csv);
  assert.deepEqual(baris.map((b) => [b.kode, b.periode, b.nilai]), [['R1', '2026-01', 10], ['R1', '2026-02', 12.5]]);
  assert.equal(galat.length, 1);
  assert.match(galat[0].pesan, /2026-02 harus angka/);
  assert.match(bacaCsv('a;b\r\n1;2').galat[0].pesan, /tidak dikenali/);
  assert.ok(keCsvLebar([{ kode: 'X', bulan: ['2026-01'], ruas: [{ kode: 'K', nama: 'N', nilai: { '2026-01': 1.5 } }] }]).includes('X;K;N;1,5;'));
});

test('periksa: pratinjau baru / ubah / tidak berubah / galat, tidak menyimpan apa pun', async () => {
  const a = await masuk('admin');
  const csv = 'paket;kode;nama;2026-01 (%);2026-02 (%);2027-01 (%);alasan\r\n'
    + 'MYC-P1;R1;Ruas Satu;10;20;;\r\n'      // 2026-01 sama, 2026-02 baru
    + 'MYC-P2;R2;Ruas Dua;5;;;\r\n'           // baru
    + 'MYC-P2;R9;??;5;;;\r\n'                 // tidak ada di paket
    + 'PDI-1;S1;Saluran;;;30;\r\n';           // di luar masa kontrak
  const r = (await a.post('/api/semua/rencana/periksa').send({ cara: 'csv', csv }).expect(200)).body;
  assert.deepEqual(r.ringkasan, { baru: 2, ubah: 0, tidakBerubah: 1, galat: 2, paket: 2, ruas: 2 });
  assert.match(r.galat.map((g) => g.pesan).join(' | '), /R9 tidak ada di paket MYC-P2.*di luar masa kontrak PDI-1/);
  const e = (await a.post('/api/semua/rencana/periksa').send({ cara: 'edit', baris: [{ paket_id: P1, kode: 'R1', periode: '2026-01', nilai: 15 }] }).expect(200)).body;
  assert.deepEqual(e.perubahan.map((x) => [x.kode, x.lama, x.baru, x.status]), [['R1', 10, 15, 'ubah']]);
  assert.equal((await pool.query('SELECT count(*)::int n FROM rencana_ruas')).rows[0].n, 1, 'periksa tidak menyimpan');
});

test('simpan: galat → tidak ada yang tersimpan; revisi butuh alasan; berhasil = satu batch + riwayat', async () => {
  const a = await masuk('admin');
  const salah = await a.post('/api/semua/rencana/simpan').send({ cara: 'csv', csv: 'paket;kode;nama;2026-01 (%);alasan\r\nMYC-P1;R1;x;15;\r\nMYC-P1;RX;x;1;\r\n' });
  assert.equal(salah.status, 400);
  assert.equal(salah.body.galat.length, 1);
  const tanpaAlasan = await a.post('/api/semua/rencana/simpan').send({ cara: 'edit', baris: [{ paket_id: P1, kode: 'R1', periode: '2026-01', nilai: 15 }] });
  assert.equal(tanpaAlasan.body.error.code, 'ALASAN_WAJIB');
  assert.equal((await a.post('/api/semua/rencana/simpan').send({ cara: 'edit', baris: [{ paket_id: P1, kode: 'R1', periode: '2026-01', nilai: 10 }] })).body.error.code, 'TIDAK_ADA_PERUBAHAN');
  const ok = await a.post('/api/semua/rencana/simpan').send({ cara: 'edit', alasan: 'Adendum 1', baris: [
    { paket_id: P1, kode: 'R1', periode: '2026-01', nilai: 15 },
    { paket_id: P2, kode: 'R2', periode: '2026-03', nilai: 7.25 },
  ] });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.equal(ok.body.disimpan, 2);
  const kisi = (await a.get(`/api/semua/rencana/kisi?paket=${P1},${P2}`)).body.paket;
  assert.equal(kisi[0].ruas.find((r) => r.kode === 'R1').nilai['2026-01'], 15);
  assert.equal(kisi[1].ruas[0].nilai['2026-03'], 7.25);
  // CSV kedua, R2 di dua paket tanpa kolom paket (format lama) → galat jelas
  const lama = await a.post('/api/semua/rencana/periksa').send({ cara: 'csv', csv: 'kode_ruas;periode;rencana_fisik\r\nR2;2026-04;9\r\nS1;2026-04;9\r\n' });
  assert.match(lama.body.galat[0].pesan, /lebih dari satu paket/);
  assert.equal(lama.body.perubahan[0].paket_kode, 'PDI-1');
  await a.post('/api/semua/rencana/simpan').send({ cara: 'csv', csv: 'paket;kode;nama;2026-04 (%);alasan\r\nPDI-1;S1;x;9;\r\n' }).expect(201);

  const rw = (await a.get('/api/semua/rencana/riwayat').expect(200)).body.riwayat;
  assert.equal(rw[0].cara, 'csv');
  assert.equal(rw[0].jumlah, 1);
  assert.deepEqual(rw[0].paket.map((p) => p.kode), ['PDI-1']);
  assert.equal(rw[1].cara, 'edit');
  assert.equal(rw[1].alasan, 'Adendum 1');
  assert.equal(rw[1].oleh, 'Admin');
  assert.deepEqual(rw[1].perubahan.map((x) => [x.kode, x.periode, x.lama, x.baru]).sort(), [['R1', '2026-01', 10, 15], ['R2', '2026-03', null, 7.25]]);
  assert.equal(rw.at(-1).batch_id, null, 'rencana lama (sebelum ada batch) tetap tampil');
  assert.equal((await a.get('/api/irigasi/rencana/riwayat')).body.riwayat.length, 1, 'jalur irigasi hanya riwayat irigasi');
  const log = (await pool.query("SELECT data FROM audit_log WHERE aksi='rencana_batch' ORDER BY id")).rows;
  assert.equal(log.length, 2);
});
