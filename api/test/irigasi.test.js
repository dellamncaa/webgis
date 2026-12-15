// Test 2026-12-14: irigasi sama persis dengan jalan (Paket Daerah Irigasi = paket, saluran = ruas).
// iServer dipalsukan (fetch palsu); butuh database KOSONG khusus test seperti test lain (TEST_DATABASE_URL).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db.js';
import { migrate } from '../db/migrate.js';
import { loadConfig } from '../src/config.js';
import { seedIrigasi, susunIrigasi } from '../db/seed/irigasi.js';

const NS = 'http://www.supermap.com/simpres';
const XSD_IRIGASI = `<xsd:schema targetNamespace="${NS}" xmlns:xsd="http://www.w3.org/2001/XMLSchema"><xsd:complexType name="line_irigasi_Type"><xsd:complexContent><xsd:extension base="gml:AbstractFeatureType"><xsd:sequence>
<xsd:element name="the_geom" type="gml:MultiLineStringPropertyType"/><xsd:element name="smuserid" type="xsd:int"/><xsd:element name="smid" type="xsd:int"/>
<xsd:element name="kode_di" type="xsd:string"/><xsd:element name="nama_di" type="xsd:string"/><xsd:element name="kab_kota" type="xsd:string"/>
<xsd:element name="paket" type="xsd:string"/><xsd:element name="kode_sal" type="xsd:string"/><xsd:element name="jenis" type="xsd:string"/>
<xsd:element name="nama_sal" type="xsd:string"/><xsd:element name="panjang_m" type="xsd:double"/><xsd:element name="sumber_geo" type="xsd:string"/>
</xsd:sequence></xsd:extension></xsd:complexContent></xsd:complexType></xsd:schema>`;
const SUKSES = (fid) => `<wfs:WFS_TransactionResponse version="1.0.0" xmlns:wfs="http://www.opengis.net/wfs" xmlns:ogc="http://www.opengis.net/ogc">${
  fid ? `<wfs:InsertResult><ogc:FeatureId fid="${fid}"/></wfs:InsertResult>` : ''}<wfs:TransactionResult><wfs:Status><wfs:SUCCESS/></wfs:Status></wfs:TransactionResult></wfs:WFS_TransactionResponse>`;

const garisAwal = () => [
  { smid: 1, props: { kode_sal: 'DI-7302-001-P01', nama_sal: 'Saluran Induk Bayang-bayang', jenis: 'primer', kode_di: 'DI-7302-001',
    nama_di: 'DI Bayang-bayang', kab_kota: 'Bulukumba', paket: '1', panjang_m: 891.1, sumber_geo: 'OSM' },
  geometry: { type: 'MultiLineString', coordinates: [[[120.14, -5.23], [120.15, -5.24]]] } },
  { smid: 2, props: { kode_sal: 'DI-7302-001-S01', nama_sal: 'Saluran Sekunder Bayang-bayang 1', jenis: 'sekunder', kode_di: 'DI-7302-001',
    nama_di: 'DI Bayang-bayang', kab_kota: 'Bulukumba', paket: '1', panjang_m: 400, sumber_geo: 'OSM' },
  geometry: { type: 'MultiLineString', coordinates: [[[120.15, -5.24], [120.16, -5.245]]] } },
  { smid: 3, props: { kode_sal: 'DI-7311-005-P01', nama_sal: 'Saluran Induk Bengo', jenis: 'primer', kode_di: 'DI-7311-005',
    nama_di: 'DI Bengo', kab_kota: 'Bone', paket: '5', panjang_m: 1200, sumber_geo: 'OSM' },
  geometry: { type: 'MultiLineString', coordinates: [[[119.99, -4.50], [120.00, -4.51]]] } },
];
const titikAwal = () => [
  // saluran bergaris (titiknya harus disembunyikan di web)
  { kode_sal: 'DI-7302-001-P01', nama_sal: 'Saluran Induk Bayang-bayang', jenis: 'primer', kode_di: 'DI-7302-001', nama_di: 'DI Bayang-bayang',
    kab_kota: 'Bulukumba', paket: 1, xy: [120.145, -5.235] },
  // saluran sekunder baru tanpa garis, daerah irigasi lama
  { kode_sal: 'DI-7302-001-S03', nama_sal: 'Saluran Sekunder Bayang-bayang 3', jenis: 'sekunder', kode_di: 'DI-7302-001', nama_di: 'DI Bayang-bayang',
    kab_kota: 'Bulukumba', paket: 1, xy: [120.152, -5.226] },
  // daerah irigasi baru (paket 22) tanpa garis
  { kode_sal: 'DI-7304-022-P01', nama_sal: 'Saluran Induk Kelara', jenis: 'primer', kode_di: 'DI-7304-022', nama_di: 'DI Kelara',
    kab_kota: 'Jeneponto', paket: 22, xy: [119.8, -5.58] },
];
const fc = (features) => ({ type: 'FeatureCollection', features });
const keGeojsonGaris = (xs) => fc(xs.map((f) => ({ type: 'Feature', id: `simpres.line_irigasi.${f.smid}`,
  properties: { smid: f.smid, ...f.props }, geometry: f.geometry })));
const keGeojsonTitik = (xs) => fc(xs.map(({ xy, ...p }, i) => ({ type: 'Feature', id: `simpres.titik_perkiraan_irigasi.${i + 1}`,
  properties: { smid: i + 1, ...p }, geometry: { type: 'Point', coordinates: xy } })));

/** iServer palsu: line_jalan kosong, line_irigasi bisa dibaca & ditulis (WFS-T). */
function iserverPalsu() {
  const s = {};
  s.reset = () => { s.garis = garisAwal(); s.smid = 10; s.transaksi = []; };
  const koordinat = (xml) => [...xml.matchAll(/<gml:coordinates[^>]*>([^<]*)</g)].map((m) => m[1].split(' ').map((p) => p.split(',').map(Number)));
  s.fetch = async (url, init = {}) => {
    const u = new URL(url);
    const json = (o) => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } });
    if (u.pathname.endsWith('/rest/data/featureResults.json')) return json({ features: [] });
    const req = u.searchParams.get('request');
    const tn = u.searchParams.get('typeName');
    if (req === 'GetFeature' && tn === 'simpres:line_irigasi') return json(keGeojsonGaris(s.garis));
    if (req === 'GetFeature') return json(fc([]));
    if (req === 'DescribeFeatureType') return new Response(XSD_IRIGASI, { headers: { 'content-type': 'text/xml' } });
    if (req === 'Transaction') {
      const xml = String(init.body);
      s.transaksi.push(xml);
      const nilai = (k) => xml.match(new RegExp(`<simpres:${k}>([^<]*)</simpres:${k}>`))?.[1];
      if (xml.includes('<wfs:Insert>')) {
        const smid = s.smid++;
        const props = Object.fromEntries(['kode_sal', 'nama_sal', 'jenis', 'kode_di', 'nama_di', 'kab_kota', 'paket', 'panjang_m', 'sumber_geo']
          .map((k) => [k, nilai(k) ?? null]));
        s.garis.push({ smid, props, geometry: { type: 'MultiLineString', coordinates: koordinat(xml) } });
        return new Response(SUKSES(`simpres.line_irigasi.${smid}`));
      }
      if (xml.includes('<wfs:Update')) {
        const id = Number(xml.match(/fid="simpres\.line_irigasi\.(\d+)"/)[1]);
        const f = s.garis.find((x) => x.smid === id);
        const bag = koordinat(xml);
        if (bag.length) f.geometry = { type: 'MultiLineString', coordinates: bag };
        for (const m of xml.matchAll(/<wfs:Property><wfs:Name>(\w+)<\/wfs:Name><wfs:Value>([^<]*)<\/wfs:Value><\/wfs:Property>/g)) {
          if (m[1] !== 'the_geom') f.props[m[1]] = m[2];
        }
        return new Response(SUKSES());
      }
      if (xml.includes('<wfs:Delete')) {
        const ids = [...xml.matchAll(/fid="simpres\.line_irigasi\.(\d+)"/g)].map((m) => Number(m[1]));
        s.garis = s.garis.filter((x) => !ids.includes(x.smid));
        return new Response(SUKSES());
      }
    }
    return new Response('?', { status: 400 });
  };
  s.reset();
  return s;
}

const iserver = iserverPalsu();
const config = loadConfig({
  NODE_ENV: 'test', SESSION_SECRET: 'x'.repeat(40), GEO_SOURCE: 'iserver', GEO_CACHE_SECONDS: '300',
  DATABASE_URL: process.env.TEST_DATABASE_URL || 'postgres://postgres@localhost:5432/simpres_test',
  ISERVER_URL: 'http://iserver.palsu/iserver', ISERVER_USER: 'u', ISERVER_PASSWORD: 'p',
});
const pool = createPool(config.databaseUrl);
const app = createApp({ config, pool, iserverToken: { getToken: async () => 'tok-uji', invalidate() {} }, iserverFetch: iserver.fetch,
  now: () => new Date('2026-12-15T02:00:00Z') });
const SANDI = 'Rahasia12345';
const masuk = async (username) => {
  const a = request.agent(app);
  const r = await a.post('/api/auth/login').send({ username, password: SANDI });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return a;
};

before(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool);
  const hash = await bcrypt.hash(SANDI, 4);
  for (const [u, role] of [['admin1', 'admin'], ['pengawas_irigasi', 'pengawas'], ['pengawas_jalan', 'pengawas'], ['pemantau1', 'pemantau']]) {
    await pool.query('INSERT INTO users (username, nama, password_hash, role) VALUES ($1,$1,$2,$3)', [u, hash, role]);
  }
  // satu paket jalan + satu ruas jalan (untuk mode Semua)
  await pool.query("INSERT INTO ruas (kode, nama, lat, lon) VALUES ('MYC-P1-01','Ruas Jalan Satu',-5.16,119.43)");
  await pool.query("INSERT INTO paket (kode, nama, jenis, opd_id, tahun_mulai, tahun_selesai, nilai_kontrak) VALUES ('MYC-P1','Paket 1','jalan',2,2025,2026,0)");
  await pool.query('INSERT INTO paket_ruas (paket_id, ruas_id, urutan) SELECT p.id, r.id, 1 FROM paket p, ruas r');
  await pool.query(`INSERT INTO realisasi_ruas (paket_id, ruas_id, periode, realisasi_fisik, sumber)
    SELECT p.id, r.id, '2026-11-01', 40, 'impor_situs_lama' FROM paket p, ruas r`);
});
beforeEach(() => iserver.reset());
after(() => pool.end());

test('susunIrigasi: paket = nomor paket, saluran dari garis + titik, lokasi dari titik perkiraan', () => {
  const r = susunIrigasi(keGeojsonGaris(garisAwal()), keGeojsonTitik(titikAwal()));
  assert.deepEqual(r.paket.map((p) => [p.kode, p.nama, p.kode_di, p.saluran.length]), [
    ['PDI-1', 'Paket Daerah Irigasi 1', 'DI-7302-001', 3],
    ['PDI-5', 'Paket Daerah Irigasi 5', 'DI-7311-005', 1],
    ['PDI-22', 'Paket Daerah Irigasi 22', 'DI-7304-022', 1],
  ]);
  assert.equal(r.saluran.length, 5);
  assert.equal(r.saluran.filter((s) => s.bergaris).length, 3);
  const p01 = r.saluran.find((s) => s.kode === 'DI-7302-001-P01');
  assert.deepEqual([p01.lon, p01.lat], [120.145, -5.235], 'titik perkiraan diutamakan');
  assert.equal(p01.panjang_km, 0.891);
  assert.equal(p01.kelas, 'primer');
  const bengo = r.saluran.find((s) => s.kode === 'DI-7311-005-P01');
  assert.ok(bengo.lon > 119.99 && bengo.lon < 120.01, 'tanpa titik → titik tengah garis');
  assert.equal(r.saluran.find((s) => s.kode === 'DI-7304-022-P01').panjang_km, null);
});

test('seedIrigasi: menulis paket & saluran jenis irigasi; aman diulang', async () => {
  const data = { garis: keGeojsonGaris(garisAwal()), titik: keGeojsonTitik(titikAwal()) };
  const r1 = await seedIrigasi(pool, data);
  assert.equal(r1.paket, 3);
  assert.equal(r1.saluran, 5);
  assert.equal(r1.paket_ruas_baru, 5);
  const r2 = await seedIrigasi(pool, data);
  assert.equal(r2.paket_ruas_baru, 0);
  const p = (await pool.query("SELECT kode, nama, jenis, kode_di, nama_di, catatan FROM paket WHERE jenis='irigasi' ORDER BY id")).rows;
  assert.equal(p.length, 3);
  assert.deepEqual(p[0], { kode: 'PDI-1', nama: 'Paket Daerah Irigasi 1', jenis: 'irigasi', kode_di: 'DI-7302-001', nama_di: 'DI Bayang-bayang', catatan: 'DATA CONTOH' });
  const s = (await pool.query("SELECT count(*)::int n FROM ruas WHERE jenis='irigasi'")).rows[0].n;
  assert.equal(s, 5);
  const kab = (await pool.query("SELECT k.nama FROM ruas r JOIN kab_kota k ON k.id = r.kab_kota_id WHERE r.kode='DI-7304-022-P01'")).rows[0];
  assert.equal(kab.nama, 'Jeneponto');
  // penugasan untuk test berikutnya
  await pool.query(`INSERT INTO penugasan (user_id, paket_id) SELECT u.id, p.id FROM users u, paket p
    WHERE (u.username='pengawas_irigasi' AND p.kode='PDI-1') OR (u.username='pengawas_jalan' AND p.kode='MYC-P1')`);
});

test('trigger: saluran irigasi tidak bisa masuk paket jalan', async () => {
  await assert.rejects(pool.query(`INSERT INTO paket_ruas (paket_id, ruas_id)
    SELECT p.id, r.id FROM paket p, ruas r WHERE p.kode='MYC-P1' AND r.kode='DI-7304-022-P01'`), /tidak sama dengan jenis paket/);
});

test('GET /api/irigasi/ruas: saluran dengan alur & bentuk data yang sama dengan ruas jalan', async () => {
  const a = await masuk('pemantau1');
  const r = await a.get('/api/irigasi/ruas').expect(200);
  assert.equal(r.body.ruas.length, 5);
  assert.ok(r.body.ruas.every((x) => x.jenis === 'irigasi'));
  const p01 = r.body.ruas.find((x) => x.kode === 'DI-7302-001-P01');
  assert.equal(p01.ada_garis, true);
  assert.equal(p01.kelas, 'primer');
  assert.equal(p01.paket.nama, 'Paket Daerah Irigasi 1');
  assert.equal(p01.status, 'belum_mulai');
  assert.equal(r.body.ruas.find((x) => x.kode === 'DI-7304-022-P01').ada_garis, false, 'hanya titik perkiraan');
  // urutan paket alami: PDI-1, PDI-5, PDI-22
  assert.deepEqual([...new Set(r.body.ruas.map((x) => x.paket.kode))], ['PDI-1', 'PDI-5', 'PDI-22']);
  // jalan tidak tercampur
  const j = await a.get('/api/jalan/ruas').expect(200);
  assert.deepEqual(j.body.ruas.map((x) => x.jenis), ['jalan']);
});

test('GET /api/semua/ruas: jalan + irigasi dalam satu daftar; garis keduanya terbaca', async () => {
  const a = await masuk('pemantau1');
  const r = await a.get('/api/semua/ruas').expect(200);
  assert.equal(r.body.ruas.length, 6);
  assert.deepEqual([...new Set(r.body.ruas.map((x) => x.jenis))], ['jalan', 'irigasi']);
  const g = await a.get('/api/geo/semua').expect(200);
  assert.ok(g.body.features.some((f) => f.properties.MODUL === 'irigasi' && f.properties.KODE_RUAS === 'DI-7302-001-P01'));
  const gi = await a.get('/api/geo/irigasi').expect(200);
  assert.equal(gi.body.features.length, 3);
  assert.equal(gi.body.features[0].properties.NAMA_RUAS, 'Saluran Induk Bayang-bayang');
  assert.equal(gi.body.features[0].properties.KODE_KAB, '7302');
});

test('realisasi saluran: pengawas paket daerah irigasi bisa mengisi; pengawas jalan ditolak; jenis salah → 404', async () => {
  const pdi1 = (await pool.query("SELECT id FROM paket WHERE kode='PDI-1'")).rows[0].id;
  const myc = (await pool.query("SELECT id FROM paket WHERE kode='MYC-P1'")).rows[0].id;
  const body = { paket_id: pdi1, ruas_kode: 'DI-7302-001-S03', periode: '2026-12', realisasi_fisik: 25, catatan: 'mulai galian' };
  const pi = await masuk('pengawas_irigasi');
  const ok = await pi.post('/api/irigasi/realisasi').send(body).expect(201);
  assert.equal(ok.body.ruas.real, 25);
  assert.equal(ok.body.ruas.status, 'dikerjakan');
  assert.equal(ok.body.ruas.jenis, 'irigasi');

  const pj = await masuk('pengawas_jalan');
  const tolak = await pj.post('/api/irigasi/realisasi').send({ ...body, realisasi_fisik: 30, alasan_koreksi: 'x' }).expect(403);
  assert.match(tolak.body.error.message, /^Saluran ini bukan bagian paket/);
  // saluran dikirim lewat /api/jalan → tidak ditemukan sebagai ruas jalan
  const a = await masuk('admin1');
  await a.post('/api/jalan/realisasi').send({ ...body, alasan_koreksi: 'x' }).expect(404);
  // jalur gabungan menerima keduanya
  await a.post('/api/semua/realisasi').send({ paket_id: myc, ruas_kode: 'MYC-P1-01', periode: '2026-12', realisasi_fisik: 55 }).expect(201);

  // Ruas saya: pengawas irigasi hanya melihat Paket Daerah Irigasi tugasnya
  const saya = await pi.get('/api/semua/ruas-saya?bulan=2026-12').expect(200);
  assert.deepEqual(saya.body.paket.map((p) => [p.kode, p.jenis]), [['PDI-1', 'irigasi']]);
  assert.equal(saya.body.paket[0].ruas.find((x) => x.kode === 'DI-7302-001-S03').isian_bulan.status, 'terkirim');

  // riwayat & aktivitas (admin) dengan penanda modul
  const akt = await a.get('/api/semua/aktivitas?bulan=2026-12').expect(200);
  assert.deepEqual(akt.body.entri.map((e) => e.modul).sort(), ['irigasi', 'jalan']);
  const aktIrigasi = await a.get('/api/irigasi/aktivitas?bulan=2026-12').expect(200);
  assert.deepEqual(aktIrigasi.body.entri.map((e) => e.ruas.kode), ['DI-7302-001-S03']);
});

test('kurva S: per jenis dan gabungan (rata-rata biasa ruas + saluran)', async () => {
  // aturan sama dengan jalan: hanya ruas/saluran yang punya rencana & realisasi ikut rata-rata
  await pool.query(`INSERT INTO rencana_ruas (paket_id, ruas_id, periode, rencana_fisik)
    SELECT pr.paket_id, pr.ruas_id, '2026-12-01', CASE r.kode WHEN 'MYC-P1-01' THEN 60 ELSE 30 END
    FROM paket_ruas pr JOIN ruas r ON r.id = pr.ruas_id WHERE r.kode IN ('MYC-P1-01','DI-7302-001-S03')`);
  const a = await masuk('pemantau1');
  const ir = (await a.get('/api/irigasi/kurva').expect(200)).body;
  assert.deepEqual(ir.map((x) => [x.periode, x.ren, x.real]), [['2026-12', 30, 25]]);
  const semua = (await a.get('/api/semua/kurva').expect(200)).body;
  const des = semua.find((x) => x.periode === '2026-12');
  assert.deepEqual([des.ren, des.real, des.jumlah], [45, 40, 2], 'rata-rata biasa (60+30)/2 dan (55+25)/2');
});

test('rencana admin untuk Paket Daerah Irigasi + daftar paket penugasan memuat kedua jenis', async () => {
  const a = await masuk('admin1');
  const pdi1 = (await pool.query("SELECT id FROM paket WHERE kode='PDI-1'")).rows[0].id;
  const kisi = (await a.get(`/api/irigasi/rencana/kisi?paket=${pdi1}`).expect(200)).body;
  assert.equal(kisi.paket.length, 1);
  assert.equal(kisi.paket[0].nama, 'Paket Daerah Irigasi 1');
  assert.equal(kisi.paket[0].ruas.length, 3);
  assert.equal((await a.get(`/api/jalan/rencana/kisi?paket=${pdi1}`).expect(200)).body.paket.length, 0, 'jalur jalan tidak memuat paket irigasi');
  await a.post('/api/irigasi/rencana').send({ paket_id: pdi1, ruas_kode: 'DI-7302-001-P01', periode: '2026-12', rencana_fisik: 10 }).expect(201);
  const paket = (await a.get('/api/admin/pengguna/paket').expect(200)).body;
  assert.deepEqual(paket.map((p) => p.kode), ['MYC-P1', 'PDI-1', 'PDI-5', 'PDI-22']);
  assert.deepEqual(paket.map((p) => p.jenis), ['jalan', 'irigasi', 'irigasi', 'irigasi']);
});

test('geometri irigasi: daftar saluran + titik perkiraan; tambah garis saluran bertitik lewat WFS-T dengan atribut titik', async () => {
  const a = await masuk('admin1');
  const g = await a.get('/api/admin/geometri/irigasi').expect(200);
  assert.equal(g.body.jenis, 'irigasi');
  assert.equal(g.body.kolom_kode, 'kode_sal');
  assert.equal(g.body.type_name, 'simpres:line_irigasi');
  assert.equal(g.body.ruas.length, 5);
  assert.deepEqual(g.body.ruas.filter((x) => !x.jumlah_garis).map((x) => x.kode).sort(), ['DI-7302-001-S03', 'DI-7304-022-P01']);
  assert.equal(g.body.beda_atribut.length, 0, 'atribut garis sama dengan titik perkiraan');

  const simpan = await a.post('/api/admin/geometri/irigasi/simpan').send({ sumber: 'gambar', items: [
    { kode: 'DI-7302-001-S03', geometry: { type: 'LineString', coordinates: [[120.152, -5.226], [120.158, -5.229]] } },
  ] }).expect(200);
  assert.equal(simpan.body.berhasil, 1);
  const baru = iserver.garis.find((f) => f.props.kode_sal === 'DI-7302-001-S03');
  assert.deepEqual({ ...baru.props, panjang_m: undefined }, { kode_sal: 'DI-7302-001-S03', nama_sal: 'Saluran Sekunder Bayang-bayang 3', jenis: 'sekunder',
    kode_di: 'DI-7302-001', nama_di: 'DI Bayang-bayang', kab_kota: 'Bulukumba', paket: '1', panjang_m: undefined, sumber_geo: 'SIMPRES' });
  assert.ok(Number(baru.props.panjang_m) > 500);
  // garis lain (jalan) tidak tersentuh, dan web melihat saluran itu bergaris
  const r = await a.get('/api/irigasi/ruas').expect(200);
  assert.equal(r.body.ruas.find((x) => x.kode === 'DI-7302-001-S03').ada_garis, true);

  // salah atribut → terdeteksi & bisa disamakan
  iserver.garis.find((f) => f.smid === 3).props.paket = '9';
  const g2 = await a.get('/api/admin/geometri/irigasi?segar=1').expect(200);
  assert.deepEqual(g2.body.beda_atribut.map((b) => [b.kode, b.beda]), [['DI-7311-005-P01', ['paket']]]);
  await a.post('/api/admin/geometri/irigasi/samakan').send({ fids: [g2.body.beda_atribut[0].fid] }).expect(200);
  assert.equal(iserver.garis.find((f) => f.smid === 3).props.paket, '5');

  // hapus garis → saluran kembali jadi titik perkiraan
  await a.delete('/api/admin/geometri/irigasi/ruas/DI-7302-001-S03').expect(200);
  assert.ok(!iserver.garis.some((f) => f.props.kode_sal === 'DI-7302-001-S03'));
  // jalur jalan tidak memuat saluran
  const gj = await a.get('/api/admin/geometri/jalan').expect(200);
  assert.deepEqual(gj.body.ruas.map((x) => x.kode), ['MYC-P1-01']);
});
