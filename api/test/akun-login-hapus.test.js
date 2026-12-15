// Test 2026-12-07: pesan login spesifik & hapus akun (migrasi 004).
// Butuh database KOSONG khusus test (default postgres://postgres@localhost:5432/simpres_test, ubah lewat TEST_DATABASE_URL).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db.js';
import { migrate } from '../db/migrate.js';
import { loadConfig } from '../src/config.js';

const config = loadConfig({
  NODE_ENV: 'test', SESSION_SECRET: 'x'.repeat(40), GEO_SOURCE: 'file',
  DATABASE_URL: process.env.TEST_DATABASE_URL || 'postgres://postgres@localhost:5432/simpres_test',
  ISERVER_URL: 'http://iserver.invalid/iserver', ISERVER_USER: 'u', ISERVER_PASSWORD: 'p',
});
const pool = createPool(config.databaseUrl);
const app = createApp({ config, pool, iserverToken: { get: async () => 'tok' } });
const SANDI = 'Rahasia12345';
let ids;

before(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool);
  const hash = await bcrypt.hash(SANDI, 4);
  const ins = (u, role, aktif = true) => pool.query(
    'INSERT INTO users (username, nama, password_hash, role, aktif) VALUES ($1,$1,$2,$3,$4) RETURNING id', [u, hash, role, aktif]);
  ids = {
    admin: (await ins('admin', 'admin')).rows[0].id,
    pengawas: (await ins('pengawas1', 'pengawas')).rows[0].id,
    mati: (await ins('lama', 'pemantau', false)).rows[0].id,
  };
  // riwayat realisasi milik pengawas1 (harus tetap ada setelah akunnya dihapus)
  await pool.query("INSERT INTO ruas (kode, nama) VALUES ('R1','Ruas 1')");
  await pool.query("INSERT INTO paket (kode, nama, jenis, opd_id, tahun_mulai, tahun_selesai, nilai_kontrak) VALUES ('P1','Paket 1','jalan',2,2025,2026,0)");
  await pool.query('INSERT INTO paket_ruas (paket_id, ruas_id) SELECT p.id, r.id FROM paket p, ruas r');
  await pool.query('INSERT INTO penugasan (user_id, paket_id) SELECT $1, id FROM paket', [ids.pengawas]);
  await pool.query("INSERT INTO realisasi_ruas (paket_id, ruas_id, periode, realisasi_fisik, dibuat_oleh) SELECT paket_id, ruas_id, '2026-11-01', 40, $1 FROM paket_ruas", [ids.pengawas]);
});
after(() => pool.end());

const login = (agent, username, password) => agent.post('/api/auth/login').send({ username, password });

test('login: username tidak terdaftar, kata sandi salah, dan akun nonaktif dibedakan', async () => {
  const a = request.agent(app);
  let r = await login(a, 'tidakada', SANDI);
  assert.equal(r.status, 401);
  assert.equal(r.body.error.code, 'USERNAME_NOT_FOUND');
  assert.match(r.body.error.message, /Username tidak terdaftar/);
  r = await login(a, 'admin', 'salah-sekali');
  assert.equal(r.body.error.code, 'WRONG_PASSWORD');
  assert.match(r.body.error.message, /Kata sandi salah/);
  r = await login(a, 'lama', SANDI);
  assert.equal(r.body.error.code, 'ACCOUNT_INACTIVE');
  r = await login(a, 'ADMIN ', SANDI);
  assert.equal(r.status, 200);
});

test('hapus akun: riwayat tetap, penugasan & sesi hilang, tercatat di audit', async () => {
  const p = request.agent(app);
  assert.equal((await login(p, 'pengawas1', SANDI)).status, 200);
  const a = request.agent(app);
  await login(a, 'admin', SANDI);

  assert.equal((await a.delete(`/api/admin/pengguna/${ids.pengawas}`)).status, 204);
  assert.equal((await p.get('/api/auth/me')).status, 401, 'pengguna yang dihapus langsung keluar');
  assert.equal((await pool.query('SELECT count(*)::int n FROM users WHERE id=$1', [ids.pengawas])).rows[0].n, 0);
  assert.equal((await pool.query('SELECT count(*)::int n FROM penugasan')).rows[0].n, 0);
  const real = (await pool.query('SELECT realisasi_fisik, dibuat_oleh FROM realisasi_ruas')).rows;
  assert.deepEqual(real.map((x) => [Number(x.realisasi_fisik), x.dibuat_oleh]), [[40, null]]);
  const log = (await pool.query("SELECT data FROM audit_log WHERE aksi='pengguna_hapus'")).rows[0];
  assert.equal(log.data.username, 'pengawas1');
  assert.equal((await login(request.agent(app), 'pengawas1', SANDI)).body.error.code, 'USERNAME_NOT_FOUND');

  const lagi = await a.delete(`/api/admin/pengguna/${ids.pengawas}`);
  assert.equal(lagi.status, 404);
});

test('hapus akun: tidak bisa hapus diri sendiri; bukan admin ditolak', async () => {
  const a = request.agent(app);
  await login(a, 'admin', SANDI);
  const r = await a.delete(`/api/admin/pengguna/${ids.admin}`);
  assert.equal(r.status, 400);
  assert.equal(r.body.error.code, 'SELF_DELETE');
  assert.equal((await request(app).delete(`/api/admin/pengguna/${ids.mati}`)).status, 401);
});

test('hapus admin terakhir ditolak', async () => {
  const hash = await bcrypt.hash(SANDI, 4);
  const id2 = (await pool.query("INSERT INTO users (username, nama, password_hash, role) VALUES ('admin2','A2',$1,'admin') RETURNING id", [hash])).rows[0].id;
  const a = request.agent(app);
  await login(a, 'admin2', SANDI);
  // admin2 menghapus admin (masih ada admin2) → boleh
  assert.equal((await a.delete(`/api/admin/pengguna/${ids.admin}`)).status, 204);
  // sisa satu admin = dirinya sendiri → SELF_DELETE melindungi; admin terakhir tidak pernah bisa hilang
  assert.equal((await a.delete(`/api/admin/pengguna/${id2}`)).body.error.code, 'SELF_DELETE');
});

test('ganti username (2026-12-15): admin bisa mengganti, username dipakai ditolak, login memakai username baru, tercatat di audit', async () => {
  const a = request.agent(app);
  assert.equal((await login(a, 'admin2', SANDI)).status, 200); // 'admin' sudah dihapus di test sebelumnya
  const u = (await a.post('/api/admin/pengguna').send({ username: 'siti', nama: 'Siti', role: 'pemantau', password: SANDI })).body;
  const r = await a.patch(`/api/admin/pengguna/${u.id}`).send({ username: '  Siti.Aminah ' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.username, 'siti.aminah', 'dinormalkan huruf kecil & dipangkas');
  assert.equal((await a.patch(`/api/admin/pengguna/${u.id}`).send({ username: 'admin2' })).status, 409);
  assert.equal((await a.patch(`/api/admin/pengguna/${u.id}`).send({ username: 'a b' })).status, 400);
  assert.equal((await login(request.agent(app), 'siti', SANDI)).status, 401, 'username lama tidak bisa dipakai');
  assert.equal((await login(request.agent(app), 'siti.aminah', SANDI)).status, 200);
  const log = (await pool.query("SELECT data FROM audit_log WHERE aksi='pengguna_ubah' AND objek_id=$1 ORDER BY id DESC LIMIT 1", [u.id])).rows[0].data;
  assert.equal(log.lama.username, 'siti');
  assert.equal(log.baru.username, 'siti.aminah');
});
