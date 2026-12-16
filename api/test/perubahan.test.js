// Test 2026-12-16: kabar perubahan seketika (SSE GET /api/perubahan + PostgreSQL LISTEN/NOTIFY).
// Butuh database KOSONG khusus test (default postgres://postgres@localhost:5432/simpres_test, ubah lewat TEST_DATABASE_URL).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db.js';
import { migrate } from '../db/migrate.js';
import { loadConfig } from '../src/config.js';
import { createPerubahanHub } from '../src/realtime/perubahan.js';

const config = loadConfig({
  NODE_ENV: 'test', SESSION_SECRET: 'x'.repeat(40), GEO_SOURCE: 'file',
  DATABASE_URL: process.env.TEST_DATABASE_URL || 'postgres://postgres@localhost:5432/simpres_test',
  ISERVER_URL: 'http://iserver.invalid/iserver', ISERVER_USER: 'u', ISERVER_PASSWORD: 'p',
});
const SANDI = 'Rahasia12345';
const now = () => new Date('2026-12-15T02:00:00Z');

// Dua "proses API" terpisah dengan pool sendiri-sendiri, memakai database yang sama (seperti laptop dev ↔ server).
const poolA = createPool(config.databaseUrl);
const poolB = createPool(config.databaseUrl);
const appA = createApp({ config, pool: poolA, iserverToken: { get: async () => 'tok' }, now });
const appB = createApp({ config, pool: poolB, iserverToken: { get: async () => 'tok' }, now });
let srvA;
let srvB;
const terbuka = [];

const dengar = (app) => new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
const alamat = (s) => `http://127.0.0.1:${s.address().port}`;

before(async () => {
  await poolA.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(poolA);
  const hash = await bcrypt.hash(SANDI, 4);
  const ins = (u, nama, role) => poolA.query('INSERT INTO users (username, nama, password_hash, role) VALUES ($1,$2,$3,$4) RETURNING id', [u, nama, hash, role]);
  const pengawas = (await ins('pengawas1', 'Pengawas Satu', 'pengawas')).rows[0].id;
  await ins('pemantau1', 'Pemantau Satu', 'pemantau');
  await poolA.query("INSERT INTO ruas (kode, nama) VALUES ('R1','Ruas Satu')");
  await poolA.query("INSERT INTO paket (kode, nama, jenis, opd_id, tahun_mulai, tahun_selesai, nilai_kontrak) VALUES ('P1','Paket 1','jalan',2,2025,2026,0)");
  await poolA.query('INSERT INTO paket_ruas (paket_id, ruas_id) SELECT p.id, r.id FROM paket p, ruas r');
  await poolA.query('INSERT INTO penugasan (user_id, paket_id) SELECT $1, id FROM paket', [pengawas]);
  srvA = await dengar(appA);
  srvB = await dengar(appB);
});

after(async () => {
  for (const t of terbuka) t.tutup();
  await appA.locals.perubahan.tutup();
  await appB.locals.perubahan.tutup();
  await new Promise((r) => srvA.close(r));
  await new Promise((r) => srvB.close(r));
  srvA.closeAllConnections?.();
  srvB.closeAllConnections?.();
  await poolA.end();
  await poolB.end();
});

/** Login lewat HTTP sungguhan → cookie sesi "sid=…". */
async function masuk(srv, username) {
  const r = await fetch(`${alamat(srv)}/api/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password: SANDI }),
  });
  assert.equal(r.status, 200);
  await r.text(); // tunggu respons selesai: express-session baru selesai menyimpan sesi saat respons diakhiri
  return r.headers.getSetCookie().map((c) => c.split(';')[0]).find((c) => c.startsWith('sid='));
}

/** Membuka aliran SSE dan mengumpulkan event-nya. */
function bukaSse(srv, cookie) {
  const events = [];
  const penunggu = [];
  let status;
  let headers;
  const req = http.get(`${alamat(srv)}/api/perubahan`, { headers: cookie ? { cookie } : {} }, (res) => {
    status = res.statusCode;
    headers = res.headers;
    let sisa = '';
    res.setEncoding('utf8');
    res.on('data', (d) => {
      sisa += d;
      let i;
      while ((i = sisa.indexOf('\n\n')) >= 0) {
        const blok = sisa.slice(0, i);
        sisa = sisa.slice(i + 2);
        const ev = { event: 'message', data: null };
        for (const baris of blok.split('\n')) {
          if (baris.startsWith('event: ')) ev.event = baris.slice(7);
          else if (baris.startsWith('data: ')) ev.data = JSON.parse(baris.slice(6));
        }
        if (blok.startsWith(':') || blok.startsWith('retry:')) continue;
        events.push(ev);
        for (const p of [...penunggu]) if (p.cocok(ev)) { penunggu.splice(penunggu.indexOf(p), 1); p.resolve(ev); }
      }
    });
    res.on('end', () => { for (const p of penunggu) p.resolve(null); });
  });
  req.on('error', () => {});
  const h = {
    events,
    get status() { return status; },
    get headers() { return headers; },
    tunggu(cocok, ms = 3000) {
      const ada = events.find(cocok);
      if (ada) return Promise.resolve(ada);
      return new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error(`event tidak datang dalam ${ms} ms; diterima: ${JSON.stringify(events)}`)), ms);
        penunggu.push({ cocok, resolve: (e) => { clearTimeout(t); resolve(e); } });
      });
    },
    tutup() { req.destroy(); },
  };
  terbuka.push(h);
  return h;
}

const tunggu = (ms) => new Promise((r) => setTimeout(r, ms));
const sampai = async (cek, ms = 3000) => {
  const batas = Date.now() + ms;
  while (!cek()) { if (Date.now() > batas) throw new Error('waktu habis'); await tunggu(20); }
};

test('GET /api/perubahan tanpa login → 401', async () => {
  const r = await fetch(`${alamat(srvA)}/api/perubahan`);
  assert.equal(r.status, 401);
});

test('realisasi tersimpan → penonton di proses yang sama DAN di proses API lain menerima kabar seketika', async () => {
  const kukiPemantau = await masuk(srvA, 'pemantau1');
  const lokal = bukaSse(srvA, kukiPemantau);
  const lain = bukaSse(srvB, kukiPemantau); // sesi ada di DB yang sama → berlaku di kedua proses
  await lokal.tunggu((e) => e.event === 'siap');
  await lain.tunggu((e) => e.event === 'siap');
  assert.equal(lokal.status, 200);
  assert.match(lokal.headers['content-type'], /text\/event-stream/);
  assert.match(lokal.headers['cache-control'], /no-transform/);
  // koneksi LISTEN dibuka begitu ada penonton
  await sampai(() => appA.locals.perubahan.mendengar && appB.locals.perubahan.mendengar);

  const kukiPengawas = await masuk(srvA, 'pengawas1');
  const t0 = Date.now();
  const r = await fetch(`${alamat(srvA)}/api/jalan/realisasi`, {
    method: 'POST', headers: { 'content-type': 'application/json', cookie: kukiPengawas, 'x-simpres-tab': 'tab-hp-1' },
    body: JSON.stringify({ paket_id: 1, ruas_kode: 'R1', periode: '2026-12', realisasi_fisik: 42 }),
  });
  assert.equal(r.status, 201);

  for (const p of [lokal, lain]) {
    const ev = await p.tunggu((e) => e.event === 'perubahan');
    assert.equal(ev.data.tipe, 'realisasi');
    assert.equal(ev.data.kode, 'R1');
    assert.equal(ev.data.nama, 'Ruas Satu');
    assert.equal(ev.data.paket_id, 1);
    assert.equal(ev.data.paket_nama, 'Paket 1');
    assert.equal(ev.data.jenis, 'jalan');
    assert.equal(ev.data.nilai, 42);
    assert.equal(ev.data.status, 'dikerjakan');
    assert.equal(ev.data.oleh, 'Pengawas Satu');
    assert.equal(typeof ev.data.oleh_id, 'number');
    assert.equal(ev.data.asal, 'tab-hp-1', 'id tab pengirim ikut (tab itu sendiri tidak menampilkan notifikasi)');
    assert.ok(ev.data.waktu);
  }
  assert.ok(Date.now() - t0 < 2000, 'kabar sampai dalam hitungan milidetik, bukan menunggu polling');
  lokal.tutup();
  lain.tutup();
  await sampai(() => appA.locals.perubahan.jumlahPenonton === 0 && appB.locals.perubahan.jumlahPenonton === 0);
});

test('koneksi SSE yang terbuka lama TIDAK memperpanjang sesi (aturan 2 jam tidak aktif tetap berlaku)', async () => {
  const kuki = await masuk(srvA, 'pemantau1');
  const sid = decodeURIComponent(kuki.slice(4)).replace(/^s:/, '').split('.')[0];
  const sebelum = (await poolA.query('SELECT expire FROM session WHERE sid = $1', [sid])).rows[0].expire;
  await tunggu(1100);
  const sse = bukaSse(srvA, kuki);
  await sse.tunggu((e) => e.event === 'siap');
  assert.equal(sse.headers['set-cookie'], undefined, 'tidak ada cookie sesi baru');
  sse.tutup();
  await sampai(() => appA.locals.perubahan.jumlahPenonton === 0);
  await tunggu(100);
  const sesudah = (await poolA.query('SELECT expire FROM session WHERE sid = $1', [sid])).rows[0].expire;
  assert.equal(sesudah.getTime(), sebelum.getTime());
});

test('rencana batch → satu kabar ringkas (jumlah perubahan & paket)', async () => {
  const admin = await bcrypt.hash(SANDI, 4);
  await poolA.query("INSERT INTO users (username, nama, password_hash, role) VALUES ('admin1','Admin Satu',$1,'admin')", [admin]);
  const kukiPemantau = await masuk(srvA, 'pemantau1');
  const sse = bukaSse(srvA, kukiPemantau);
  await sse.tunggu((e) => e.event === 'siap');
  await sampai(() => appA.locals.perubahan.mendengar);
  const kukiAdmin = await masuk(srvA, 'admin1');
  const r = await fetch(`${alamat(srvA)}/api/jalan/rencana/simpan`, {
    method: 'POST', headers: { 'content-type': 'application/json', cookie: kukiAdmin },
    body: JSON.stringify({ cara: 'edit', baris: [{ paket_id: 1, kode: 'R1', periode: '2026-12', nilai: 50 }] }),
  });
  assert.equal(r.status, 201, await r.clone().text());
  const ev = await sse.tunggu((e) => e.event === 'perubahan' && e.data.tipe === 'rencana_batch');
  assert.equal(ev.data.jumlah, 1);
  assert.equal(ev.data.paket_ids, '1');
  assert.equal(ev.data.oleh, 'Admin Satu');
  sse.tutup();
});

test('hub: NOTIFY gagal → penonton lokal tetap diberi tahu, umumkan tidak pernah melempar error', async () => {
  const tulisan = [];
  const resPalsu = { status() { return this; }, set() { return this; }, flushHeaders() {}, write: (t) => tulisan.push(t), end() {}, on() {} };
  const reqPalsu = { on() {}, socket: null };
  const poolRusak = { options: {}, query: async () => { throw new Error('DB mati'); } };
  const hub = createPerubahanHub({ pool: poolRusak, buatKlien: () => ({ on() {}, connect: async () => { throw new Error('DB mati'); }, end: async () => {} }), jedaSambungMs: 60_000 });
  hub.handler(reqPalsu, resPalsu);
  await hub.umumkan({ tipe: 'realisasi', kode: 'X', nama: 'n'.repeat(500) });
  const ev = tulisan.find((t) => t.startsWith('event: perubahan'));
  assert.ok(ev, 'kabar lokal terkirim');
  const data = JSON.parse(ev.split('data: ')[1]);
  assert.equal(data.kode, 'X');
  assert.equal(data.nama.length, 160, 'teks dipotong supaya muat batas NOTIFY');
  await hub.tutup();
});
