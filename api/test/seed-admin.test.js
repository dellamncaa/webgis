// Test 2026-12-15: akun admin bawaan — admin (Bappelitbangda) & admin_sm (administrator sistem, SuperMap).
// Butuh database KOSONG khusus test (default postgres://postgres@localhost:5432/simpres_test, ubah lewat TEST_DATABASE_URL).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db.js';
import { migrate } from '../db/migrate.js';
import { loadConfig } from '../src/config.js';
import { seedAdmin } from '../db/seed/admin.js';

const config = loadConfig({
  NODE_ENV: 'test', SESSION_SECRET: 'x'.repeat(40), GEO_SOURCE: 'file',
  DATABASE_URL: process.env.TEST_DATABASE_URL || 'postgres://postgres@localhost:5432/simpres_test',
  ISERVER_URL: 'http://iserver.invalid/iserver', ISERVER_USER: 'u', ISERVER_PASSWORD: 'p',
  SEED_ADMIN_SM_PASSWORD: 'SandiSuperMap123',
});
const pool = createPool(config.databaseUrl);
const app = createApp({ config, pool, iserverToken: { get: async () => 'tok' } });

before(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool);
});
after(() => pool.end());

test('config membaca SEED_ADMIN_SM_PASSWORD', () => {
  assert.equal(config.seedAdminSmPassword, 'SandiSuperMap123');
});

test('admin_sm dibuat berperan admin, bisa login, dan tidak ditimpa saat seed diulang', async () => {
  assert.deepEqual(await seedAdmin(pool, 'SandiBappeda123', 'admin'), { created: true });
  assert.deepEqual(await seedAdmin(pool, 'SandiSuperMap123', 'admin_sm'), { created: true });
  assert.deepEqual(await seedAdmin(pool, 'SandiLainLagi123', 'admin_sm'), { created: false });
  const u = (await pool.query("SELECT nama, role FROM users WHERE username='admin_sm'")).rows[0];
  assert.deepEqual(u, { nama: 'Administrator Sistem (SuperMap)', role: 'admin' });
  const r = await request(app).post('/api/auth/login').send({ username: 'admin_sm', password: 'SandiSuperMap123' }).expect(200);
  assert.equal(r.body.user.role, 'admin');
  await request(app).post('/api/auth/login').send({ username: 'admin_sm', password: 'SandiLainLagi123' }).expect(401);
});

test('password admin_sm wajib minimal 10 karakter', async () => {
  await assert.rejects(seedAdmin(pool, 'pendek', 'admin_sm'), /SEED_ADMIN_SM_PASSWORD minimal 10 karakter/);
  await assert.rejects(seedAdmin(pool, '', 'admin_sm'), /SEED_ADMIN_SM_PASSWORD kosong/);
});
