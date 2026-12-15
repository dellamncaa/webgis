// Test 2026-12-09: foto dokumentasi realisasi disimpan di database (migrasi 005).
// Butuh database KOSONG khusus test (default postgres://postgres@localhost:5432/simpres_test, ubah lewat TEST_DATABASE_URL).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db.js';
import { migrate } from '../db/migrate.js';
import { loadConfig } from '../src/config.js';
import { bacaFoto } from '../src/services/foto.js';

const config = loadConfig({
  NODE_ENV: 'test', SESSION_SECRET: 'x'.repeat(40), GEO_SOURCE: 'file',
  DATABASE_URL: process.env.TEST_DATABASE_URL || 'postgres://postgres@localhost:5432/simpres_test',
  ISERVER_URL: 'http://iserver.invalid/iserver', ISERVER_USER: 'u', ISERVER_PASSWORD: 'p',
});
const pool = createPool(config.databaseUrl);
const app = createApp({ config, pool, iserverToken: { get: async () => 'tok' }, now: () => new Date('2026-12-15T02:00:00Z') });
const SANDI = 'Rahasia12345';

// JPEG & PNG terkecil yang sah (cukup untuk cek tanda tangan berkas)
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0xff, 0xd9]);
const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
const dataUrl = (mime, buf) => `data:${mime};base64,${buf.toString('base64')}`;

before(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool);
  const hash = await bcrypt.hash(SANDI, 4);
  const ins = (u, role) => pool.query('INSERT INTO users (username, nama, password_hash, role) VALUES ($1,$1,$2,$3) RETURNING id', [u, hash, role]);
  const pengawas = (await ins('pengawas1', 'pengawas')).rows[0].id;
  await ins('pemantau1', 'pemantau');
  await pool.query("INSERT INTO ruas (kode, nama) VALUES ('R1','Ruas 1')");
  await pool.query("INSERT INTO paket (kode, nama, jenis, opd_id, tahun_mulai, tahun_selesai, nilai_kontrak) VALUES ('P1','Paket 1','jalan',2,2025,2026,0)");
  await pool.query('INSERT INTO paket_ruas (paket_id, ruas_id) SELECT p.id, r.id FROM paket p, ruas r');
  await pool.query('INSERT INTO penugasan (user_id, paket_id) SELECT $1, id FROM paket', [pengawas]);
});
after(() => pool.end());

const masuk = async (username) => {
  const a = request.agent(app);
  assert.equal((await a.post('/api/auth/login').send({ username, password: SANDI })).status, 200);
  return a;
};
const isian = (extra) => ({ paket_id: 1, ruas_kode: 'R1', periode: '2026-12', realisasi_fisik: 35, ...extra });

test('bacaFoto: menolak bukan gambar, label palsu, dan lebih dari 5 foto', () => {
  assert.deepEqual(bacaFoto(undefined), []);
  assert.equal(bacaFoto([dataUrl('image/jpeg', JPEG)])[0].mime, 'image/jpeg');
  assert.throws(() => bacaFoto(['data:text/plain;base64,aGFsbw==']), /bukan gambar/);
  assert.throws(() => bacaFoto([dataUrl('image/jpeg', PNG)]), /rusak atau bukan gambar/, 'isi PNG berlabel JPEG ditolak');
  assert.throws(() => bacaFoto(Array(6).fill(dataUrl('image/jpeg', JPEG))), /maksimal 5/);
});

test('realisasi + 2 foto: tersimpan di database, muncul di riwayat, bisa diambil semua peran yang login', async () => {
  const p = await masuk('pengawas1');
  const r = await p.post('/api/jalan/realisasi').send(isian({ foto: [dataUrl('image/jpeg', JPEG), dataUrl('image/png', PNG)] }));
  assert.equal(r.status, 201, JSON.stringify(r.body));

  const db = (await pool.query('SELECT mime, ukuran, data FROM foto_realisasi ORDER BY urutan')).rows;
  assert.deepEqual(db.map((x) => [x.mime, x.ukuran]), [['image/jpeg', JPEG.length], ['image/png', PNG.length]]);
  assert.ok(db[0].data.equals(JPEG));

  const riwayat = (await p.get('/api/jalan/ruas/R1/riwayat')).body;
  assert.equal(riwayat.realisasi[0].foto.length, 2);
  assert.equal(typeof riwayat.realisasi[0].foto[0], 'number');

  const v = await masuk('pemantau1');
  const f = await v.get(`/api/jalan/foto/${riwayat.realisasi[0].foto[0]}`).buffer(true);
  assert.equal(f.status, 200);
  assert.equal(f.headers['content-type'], 'image/jpeg');
  assert.ok(Buffer.from(f.body).equals(JPEG));

  assert.equal((await request(app).get(`/api/jalan/foto/${riwayat.realisasi[0].foto[0]}`)).status, 401, 'tanpa login ditolak');
  assert.equal((await v.get('/api/jalan/foto/999999')).status, 404);
  assert.equal((await v.get('/api/jalan/foto/abc')).status, 404);
});

test('foto tidak sah → 400 dan isian realisasi TIDAK tersimpan (satu transaksi)', async () => {
  const p = await masuk('pengawas1');
  const sebelum = (await pool.query('SELECT count(*)::int n FROM realisasi_ruas')).rows[0].n;
  const r = await p.post('/api/jalan/realisasi').send(isian({ realisasi_fisik: 40, alasan_koreksi: 'uji', foto: ['data:image/jpeg;base64,AAAA'] }));
  assert.equal(r.status, 400);
  assert.equal(r.body.error.code, 'FOTO_TIDAK_VALID');
  assert.equal((await pool.query('SELECT count(*)::int n FROM realisasi_ruas')).rows[0].n, sebelum);
});

test('tanpa foto tetap bisa disimpan; riwayat membawa foto: []', async () => {
  const p = await masuk('pengawas1');
  const r = await p.post('/api/jalan/realisasi').send(isian({ realisasi_fisik: 40, alasan_koreksi: 'opname ulang' }));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const riwayat = (await p.get('/api/jalan/ruas/R1/riwayat')).body;
  assert.deepEqual(riwayat.realisasi[0].foto, []);
});

test('body terlalu besar → 413 dengan pesan jelas', async () => {
  const p = await masuk('pengawas1');
  const besar = 'data:image/jpeg;base64,' + 'A'.repeat(26 * 1024 * 1024);
  const r = await p.post('/api/jalan/realisasi').send(isian({ foto: [besar] }));
  assert.equal(r.status, 413);
  assert.equal(r.body.error.code, 'TERLALU_BESAR');
});

test('ruas-saya: isian bulan ini → status terkirim / diedit + kapan, oleh siapa, alasan, jumlah foto', async () => {
  // Di test sebelumnya R1 sudah diisi 2× bulan Desember (35% + 2 foto, lalu koreksi 40% tanpa foto)
  await pool.query("INSERT INTO ruas (kode, nama) VALUES ('R2','Ruas 2')");
  await pool.query("INSERT INTO paket_ruas (paket_id, ruas_id) SELECT 1, id FROM ruas WHERE kode='R2'");
  await pool.query("INSERT INTO ruas (kode, nama) VALUES ('R3','Ruas 3')");
  await pool.query("INSERT INTO paket_ruas (paket_id, ruas_id) SELECT 1, id FROM ruas WHERE kode='R3'");
  const p = await masuk('pengawas1');
  assert.equal((await p.post('/api/jalan/realisasi').send({ ...isian({ ruas_kode: 'R2', realisasi_fisik: 20 }), foto: [dataUrl('image/jpeg', JPEG)] })).status, 201);
  const ruas = (await p.get('/api/jalan/ruas-saya?bulan=2026-12')).body.paket[0].ruas;
  const cari = (k) => ruas.find((x) => x.kode === k);
  assert.equal(cari('R1').isian_bulan.status, 'diedit');
  assert.equal(cari('R1').isian_bulan.jumlah, 2);
  assert.equal(cari('R1').isian_bulan.nilai, 40);
  assert.equal(cari('R1').isian_bulan.alasan, 'opname ulang');
  assert.equal(cari('R1').isian_bulan.oleh, 'pengawas1');
  assert.equal(cari('R1').isian_bulan.foto, 0, 'foto dari isian terakhir');
  assert.ok(cari('R1').isian_bulan.pertama < cari('R1').isian_bulan.terakhir);
  assert.equal(cari('R2').isian_bulan.status, 'terkirim');
  assert.equal(cari('R2').isian_bulan.foto, 1);
  assert.equal(cari('R3').isian_bulan, null);
  assert.equal(cari('R3').sudah_diisi, false);
});

test('daftar ruas membawa foto dokumentasi terakhir (isian berfoto terbaru; koreksi tanpa foto tidak menghapusnya)', async () => {
  const v = await masuk('pengawas1');
  const ruas = (await v.get('/api/jalan/ruas?bulan=2026-12')).body.ruas;
  const cari = (k) => ruas.find((x) => x.kode === k);
  assert.equal(cari('R1').foto.ids.length, 2, 'R1: koreksi terakhir tanpa foto → tetap foto isian sebelumnya');
  assert.equal(cari('R1').foto.periode, '2026-12');
  assert.equal(typeof cari('R1').foto.ids[0], 'number');
  assert.equal(cari('R2').foto.ids.length, 1);
  assert.equal(cari('R3').foto, null);
});

test('edit: foto lama dipertahankan (disalin ke isian baru) + foto baru; isian lama tetap punya fotonya', async () => {
  const p = await masuk('pengawas1');
  const sebelum = (await p.get('/api/jalan/ruas/R2/riwayat')).body.realisasi[0];
  assert.equal(sebelum.foto.length, 1);
  const r = await p.post('/api/jalan/realisasi').send(isian({ ruas_kode: 'R2', realisasi_fisik: 25, alasan_koreksi: 'tambah foto',
    foto_lama: sebelum.foto, foto: [dataUrl('image/png', PNG)] }));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const rw = (await p.get('/api/jalan/ruas/R2/riwayat')).body.realisasi;
  assert.equal(rw[0].foto.length, 2);
  assert.deepEqual(rw[1].foto, sebelum.foto, 'isian lama tidak berubah');
  const isi = (await pool.query('SELECT f.data, f.mime FROM foto_realisasi f WHERE realisasi_id = $1 ORDER BY urutan', [rw[0].id])).rows;
  assert.ok(isi[0].data.equals(JPEG), 'foto lama di urutan pertama');
  assert.equal(isi[1].mime, 'image/png');
});

test('edit: foto lama milik ruas lain ditolak dan tidak ada yang tersimpan', async () => {
  const p = await masuk('pengawas1');
  const fotoR1 = (await pool.query("SELECT f.id FROM foto_realisasi f JOIN realisasi_ruas x ON x.id=f.realisasi_id JOIN ruas r ON r.id=x.ruas_id WHERE r.kode='R1' LIMIT 1")).rows[0].id;
  const n = (await pool.query('SELECT count(*)::int n FROM realisasi_ruas')).rows[0].n;
  const r = await p.post('/api/jalan/realisasi').send(isian({ ruas_kode: 'R2', realisasi_fisik: 26, alasan_koreksi: 'x', foto_lama: [Number(fotoR1)] }));
  assert.equal(r.status, 400);
  assert.equal(r.body.error.code, 'FOTO_LAMA_TIDAK_ADA');
  assert.equal((await pool.query('SELECT count(*)::int n FROM realisasi_ruas')).rows[0].n, n);
});

test('nilai turun dari bulan sebelumnya: tanpa konfirmasi 409; dengan konfirmasi boleh tanpa alasan', async () => {
  await pool.query("INSERT INTO realisasi_ruas (paket_id, ruas_id, periode, realisasi_fisik) SELECT 1, id, '2026-11-01', 50 FROM ruas WHERE kode='R3'");
  const p = await masuk('pengawas1');
  const tolak = await p.post('/api/jalan/realisasi').send(isian({ ruas_kode: 'R3', realisasi_fisik: 30 }));
  assert.equal(tolak.status, 409);
  assert.equal(tolak.body.error.code, 'KONFIRMASI_TURUN');
  const ok = await p.post('/api/jalan/realisasi').send(isian({ ruas_kode: 'R3', realisasi_fisik: 30, konfirmasi_turun: true }));
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
});

test('aktivitas (admin): setiap isian realisasi & rencana bulan itu, kirim vs edit, oleh siapa; pengawas ditolak', async () => {
  const hash = await bcrypt.hash(SANDI, 4);
  await pool.query("INSERT INTO users (username, nama, password_hash, role) VALUES ('admin1','Admin Satu',$1,'admin')", [hash]);
  const a = await masuk('admin1');
  assert.equal((await a.post('/api/jalan/rencana').send({ paket_id: 1, ruas_kode: 'R3', periode: '2026-12', rencana_fisik: 60 })).status, 201);
  const { entri } = (await a.get('/api/jalan/aktivitas?bulan=2026-12')).body;
  assert.equal(entri[0].jenis, 'rencana');
  assert.equal(entri[0].oleh, 'Admin Satu');
  assert.equal(entri[0].peran, 'admin');
  const r1 = entri.filter((x) => x.jenis === 'realisasi' && x.ruas.kode === 'R1');
  assert.deepEqual(r1.map((x) => x.aksi), ['edit', 'kirim'], 'terbaru dulu: koreksi lalu kirim pertama');
  assert.equal(r1[1].foto, 2);
  assert.equal(r1[0].alasan, 'opname ulang');
  assert.equal(r1[0].oleh, 'pengawas1');
  assert.ok(entri.every((x) => x.paket.nama === 'Paket 1'));
  const p = await masuk('pengawas1');
  assert.equal((await p.get('/api/jalan/aktivitas?bulan=2026-12')).status, 403);
});
