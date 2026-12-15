// Test 2026-12-11: garis ruas lewat WFS iServer (baca + WFS-T tulis) dan menu admin Geometri ruas.
// iServer dipalsukan (fetch palsu); butuh database KOSONG khusus test seperti test lain (TEST_DATABASE_URL).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db.js';
import { migrate } from '../db/migrate.js';
import { loadConfig } from '../src/config.js';
import { bacaHasilTransaksi, bacaSkema, keFid, keGml } from '../src/iserver/wfs.js';
import { dbf, shp, zip } from './helpers/berkasGis.js';

const NS = 'http://www.supermap.com/simpres';
const XSD = `<xsd:schema targetNamespace="${NS}" xmlns:xsd="http://www.w3.org/2001/XMLSchema"><xsd:complexType name="line_jalan_Type"><xsd:complexContent><xsd:extension base="gml:AbstractFeatureType"><xsd:sequence>
<xsd:element name="the_geom" type="gml:MultiLineStringPropertyType" minOccurs="0"/><xsd:element name="smuserid" type="xsd:int" minOccurs="0"/>
<xsd:element name="smid" type="xsd:int" minOccurs="0"/><xsd:element name="rencana" type="xsd:double" minOccurs="0"/>
<xsd:element name="panjang_km" type="xsd:double" minOccurs="0"/><xsd:element name="paket" type="xsd:int" minOccurs="0"/>
<xsd:element name="nama_ruas" type="xsd:string" minOccurs="0"/><xsd:element name="kode_ruas" type="xsd:string" minOccurs="0"/>
<xsd:element name="kab_kota" type="xsd:string" minOccurs="0"/><xsd:element name="ada_geom" type="xsd:boolean" minOccurs="0"/>
</xsd:sequence></xsd:extension></xsd:complexContent></xsd:complexType><xsd:element name="line_jalan" type="simpres:line_jalan_Type" substitutionGroup="gml:_Feature"/></xsd:schema>`;
const XSD_TITIK = `<xsd:schema targetNamespace="${NS}" xmlns:xsd="http://www.w3.org/2001/XMLSchema"><xsd:complexType name="t"><xsd:complexContent><xsd:extension base="gml:AbstractFeatureType"><xsd:sequence>
<xsd:element name="the_geom" type="gml:PointPropertyType" minOccurs="0"/><xsd:element name="smuserid" type="xsd:int"/><xsd:element name="smid" type="xsd:int"/>
<xsd:element name="paket" type="xsd:int"/><xsd:element name="nama_ruas" type="xsd:string"/><xsd:element name="kode_ruas" type="xsd:string"/><xsd:element name="kab_kota" type="xsd:string"/>
</xsd:sequence></xsd:extension></xsd:complexContent></xsd:complexType></xsd:schema>`;
const SUKSES = (fid) => `<wfs:WFS_TransactionResponse version="1.0.0" xmlns:wfs="http://www.opengis.net/wfs" xmlns:ogc="http://www.opengis.net/ogc">${
  fid ? `<wfs:InsertResult><ogc:FeatureId fid="${fid}"/></wfs:InsertResult>` : ''}<wfs:TransactionResult><wfs:Status><wfs:SUCCESS/></wfs:Status></wfs:TransactionResult></wfs:WFS_TransactionResponse>`;

/** iServer palsu: WFS (GetFeature json, DescribeFeatureType, Transaction) + REST featureResults (cadangan). */
function iserverPalsu() {
  const s = { fitur: [], titik: [], smid: 1, wfsMati: false, tolakTulis: false, transaksi: [] };
  s.reset = () => {
    s.fitur = [{ smid: 1, props: { kode_ruas: 'R1', nama_ruas: 'Ruas 1', kab_kota: 'Kota Makassar', paket: 1 },
      geometry: { type: 'LineString', coordinates: [[119.43, -5.16], [119.44, -5.17]] } }];
    s.titik = [{ smid: 1, props: { kode_ruas: 'R1', nama_ruas: 'Ruas 1', kab_kota: 'Kota Makassar', paket: 3 }, geometry: { type: 'Point', coordinates: [119.43, -5.16] } },
      { smid: 2, props: { kode_ruas: 'ASING', nama_ruas: 'x', kab_kota: null, paket: 1 }, geometry: { type: 'Point', coordinates: [119, -5] } }];
    s.smidTitik = 3;
    s.smid = 2; s.wfsMati = false; s.tolakTulis = false; s.transaksi = [];
  };
  const koordinat = (xml) => [...xml.matchAll(/<gml:coordinates[^>]*>([^<]*)</g)].map((m) => m[1].split(' ').map((p) => p.split(',').map(Number)));
  s.fetch = async (url, init = {}) => {
    const u = new URL(url);
    const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
    if (u.pathname.endsWith('/rest/data/featureResults.json')) {
      return json({ features: s.fitur.map((f) => ({ ID: f.smid, fieldNames: ['SMID', 'KODE_RUAS', 'NAMA_RUAS', 'KAB_KOTA'],
        fieldValues: [String(f.smid), f.props.kode_ruas, f.props.nama_ruas, f.props.kab_kota],
        geometry: { type: 'LINE', parts: [f.geometry.coordinates.length], points: f.geometry.coordinates.map(([x, y]) => ({ x, y })) } })) }, 201);
    }
    if (!u.pathname.endsWith('/simpres_pg/wfs100')) return new Response('?', { status: 404 });
    if (s.wfsMati) return new Response('mati', { status: 500 });
    const req = u.searchParams.get('request');
    const tn = u.searchParams.get('typeName');
    if (req === 'GetFeature' && tn === 'simpres:titik_perkiraan_jalan') {
      return json({ type: 'FeatureCollection', features: s.titik.map((f) => ({ type: 'Feature', id: `simpres.titik_perkiraan_jalan.${f.smid}`,
        properties: { smid: f.smid, ...f.props }, geometry: f.geometry })) });
    }
    if (req === 'DescribeFeatureType' && tn === 'simpres:titik_perkiraan_jalan') return new Response(XSD_TITIK, { headers: { 'content-type': 'text/xml' } });
    if (req === 'GetFeature') {
      return json({ type: 'FeatureCollection', features: s.fitur.map((f) => ({ type: 'Feature', id: `simpres.line_jalan.${f.smid}`,
        properties: { smid: f.smid, smgeoparam: null, ...f.props }, geometry: f.geometry })) });
    }
    if (req === 'DescribeFeatureType') return new Response(XSD, { headers: { 'content-type': 'text/xml' } });
    if (req === 'Transaction') {
      const xml = String(init.body);
      if (!xml.includes('titik_perkiraan_jalan')) s.transaksi.push({ xml, token: u.searchParams.get('token') });
      if (s.tolakTulis) return new Response('<ServiceExceptionReport><ServiceException>Permission denied</ServiceException></ServiceExceptionReport>', { status: 200 });
      const fidDari = (x) => [...x.matchAll(/fid="simpres\.line_jalan\.(\d+)"/g)].map((m) => Number(m[1]));
      if (xml.includes('titik_perkiraan_jalan')) {
        s.transaksiTitik = (s.transaksiTitik ?? 0) + 1;
        const ids = [...xml.matchAll(/fid="simpres\.titik_perkiraan_jalan\.(\d+)"/g)].map((m) => Number(m[1]));
        s.titik = s.titik.filter((x) => !ids.includes(x.smid));
        const fid = [];
        for (const ins of xml.match(/<wfs:Insert>[^]*?<\/wfs:Insert>/g) ?? []) {
          const nilai = (k) => ins.match(new RegExp(`<simpres:${k}>([^<]*)</simpres:${k}>`))?.[1];
          const [x, y] = ins.match(/<gml:Point[^>]*><gml:coordinates[^>]*>([^<]*)</)[1].split(',').map(Number);
          const smid = s.smidTitik++;
          s.titik.push({ smid, props: { kode_ruas: nilai('kode_ruas'), nama_ruas: nilai('nama_ruas'), kab_kota: nilai('kab_kota') ?? null, paket: Number(nilai('paket')) },
            geometry: { type: 'Point', coordinates: [x, y] } });
          fid.push(`simpres.titik_perkiraan_jalan.${smid}`);
        }
        s.xmlTitik = xml;
        return new Response(SUKSES(fid[0]).replace('<wfs:InsertResult>', `<wfs:InsertResult>${fid.slice(1).map((f) => `<ogc:FeatureId fid="${f}"/>`).join('')}`));
      }
      if (xml.includes('<wfs:Insert>')) {
        const nilai = (k) => xml.match(new RegExp(`<simpres:${k}>([^<]*)</simpres:${k}>`))?.[1];
        const bag = koordinat(xml);
        const smid = s.smid++;
        s.fitur.push({ smid, props: { kode_ruas: nilai('kode_ruas'), nama_ruas: nilai('nama_ruas'), kab_kota: nilai('kab_kota'), paket: Number(nilai('paket')) },
          geometry: bag.length === 1 ? { type: 'LineString', coordinates: bag[0] } : { type: 'MultiLineString', coordinates: bag } });
        return new Response(SUKSES(`simpres.line_jalan.${smid}`));
      }
      if (xml.includes('<wfs:Update')) {
        const [id] = fidDari(xml);
        const bag = koordinat(xml);
        const f = s.fitur.find((x) => x.smid === id);
        if (bag.length) f.geometry = bag.length === 1 ? { type: 'LineString', coordinates: bag[0] } : { type: 'MultiLineString', coordinates: bag };
        for (const m of xml.matchAll(/<wfs:Property><wfs:Name>(\w+)<\/wfs:Name><wfs:Value>([^<]*)<\/wfs:Value><\/wfs:Property>/g)) {
          if (m[1] !== 'the_geom') f.props[m[1]] = m[2];
        }
        return new Response(SUKSES());
      }
      if (xml.includes('<wfs:Delete')) {
        const ids = fidDari(xml);
        s.fitur = s.fitur.filter((x) => !ids.includes(x.smid));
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
const app = createApp({ config, pool, iserverToken: { getToken: async () => 'tok-uji', invalidate() {} }, iserverFetch: iserver.fetch });
const SANDI = 'Rahasia12345';

before(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool);
  const hash = await bcrypt.hash(SANDI, 4);
  for (const [u, role] of [['admin1', 'admin'], ['pengawas1', 'pengawas']]) {
    await pool.query('INSERT INTO users (username, nama, password_hash, role) VALUES ($1,$1,$2,$3)', [u, hash, role]);
  }
  await pool.query(`INSERT INTO ruas (kode, nama, panjang_km, kab_kota_id, lat, lon) VALUES
    ('R1','Ruas 1',1.5,(SELECT id FROM kab_kota WHERE kode='7371'),-5.16,119.43),
    ('R2','Jl. Perintis Kemerdekaan',2.25,(SELECT id FROM kab_kota WHERE kode='7371'),-5.10,119.50),
    ('R3','Ruas Tiga',NULL,NULL,NULL,NULL)`);
  await pool.query("INSERT INTO paket (kode, nama, jenis, opd_id, tahun_mulai, tahun_selesai, nilai_kontrak) VALUES ('MYC-P3','Paket 3','jalan',2,2025,2026,0)");
  await pool.query('INSERT INTO paket_ruas (paket_id, ruas_id, urutan) SELECT p.id, r.id, r.id FROM paket p, ruas r');
});
beforeEach(async () => { iserver.reset(); await request(app).get('/api/health'); });
after(() => pool.end());

const masuk = async (username) => {
  const a = request.agent(app);
  assert.equal((await a.post('/api/auth/login').send({ username, password: SANDI })).status, 200);
  return a;
};
const segarkan = (a) => a.post('/api/admin/geometri/segarkan');
const GARIS = { type: 'LineString', coordinates: [[119.5, -5.1], [119.51, -5.11], [119.52, -5.115]] };
const GARIS_R1 = { type: 'LineString', coordinates: [[119.431, -5.161], [119.44, -5.175]] }; // dekat titik perkiraan R1

test('wfs.js: GML MultiLineString, fid, skema, dan respons Transaction', () => {
  assert.equal(keGml({ type: 'LineString', coordinates: [[119.1, -5.2], [119.300000001, -5]] }),
    '<gml:MultiLineString srsName="EPSG:4326"><gml:lineStringMember><gml:LineString><gml:coordinates decimal="." cs="," ts=" ">119.1,-5.2 119.3,-5</gml:coordinates></gml:LineString></gml:lineStringMember></gml:MultiLineString>');
  assert.equal(keGml({ type: 'Point', coordinates: [119.5, -5.1] }), '<gml:Point srsName="EPSG:4326"><gml:coordinates decimal="." cs="," ts=" ">119.5,-5.1</gml:coordinates></gml:Point>');
  assert.throws(() => keGml({ type: 'Polygon', coordinates: [] }), /Point, LineString/);
  assert.equal(keFid(7, 'simpres:line_jalan'), 'simpres.line_jalan.7');
  assert.equal(keFid('simpres.line_jalan.7', 'simpres:line_jalan'), 'simpres.line_jalan.7');
  const sk = bacaSkema(XSD);
  assert.equal(sk.ns, NS);
  assert.deepEqual(sk.kolom.map((k) => k.nama).slice(0, 3), ['the_geom', 'smuserid', 'smid']);
  assert.deepEqual(bacaHasilTransaksi(SUKSES('simpres.line_jalan.9')).fid, ['simpres.line_jalan.9']);
  assert.throws(() => bacaHasilTransaksi('<wfs:Status><wfs:FAILED/></wfs:Status><wfs:Message>kolom salah</wfs:Message>'), /kolom salah/);
});

test('peta jalan membaca garis lewat WFS; R1 bergaris, R2 & R3 tanpa garis (titik perkiraan)', async () => {
  const a = await masuk('pengawas1');
  await segarkan(await masuk('admin1'));
  const geo = (await a.get('/api/geo/ruas')).body;
  assert.equal(geo.sumber, 'wfs:simpres:line_jalan');
  assert.equal(geo.features[0].properties.KODE_RUAS, 'R1');
  assert.equal(geo.features[0].properties.KODE_KAB, '7371');
  const ruas = (await a.get('/api/jalan/ruas')).body.ruas;
  assert.deepEqual(ruas.map((x) => [x.kode, x.ada_garis]), [['R1', true], ['R2', false], ['R3', false]]);
});

test('WFS gagal → REST Data Service lama dipakai sebagai cadangan (peta tetap tampil)', async () => {
  iserver.wfsMati = true;
  const adm = await masuk('admin1');
  const r = await segarkan(adm);
  assert.equal(r.status, 200);
  assert.match(r.body.sumber, /^iserver:simpres_pg/);
  assert.equal((await adm.get('/api/geo/ruas')).body.features[0].properties.KODE_RUAS, 'R1');
});

test('menu Geometri ruas hanya untuk admin', async () => {
  const p = await masuk('pengawas1');
  assert.equal((await p.get('/api/admin/geometri')).status, 403);
  assert.equal((await p.post('/api/admin/geometri/simpan').send({})).status, 403);
  assert.equal((await request(app).get('/api/admin/geometri')).status, 401);
});

test('GET daftar: status garis per ruas + alamat WFS untuk QGIS', async () => {
  const adm = await masuk('admin1');
  const d = (await adm.get('/api/admin/geometri?segar=1')).body;
  assert.equal(d.bisa_edit, true);
  assert.equal(d.wfs_url, 'http://iserver.palsu/iserver/services/simpres_pg/wfs100');
  assert.equal(d.type_name, 'simpres:line_jalan');
  assert.deepEqual(d.ruas.map((x) => [x.kode, x.jumlah_garis, x.paket.kode]), [['R1', 1, 'MYC-P3'], ['R2', 0, 'MYC-P3'], ['R3', 0, 'MYC-P3']]);
  assert.equal(d.garis.features.length, 1);
  assert.equal(JSON.stringify(d).includes('tok-uji'), false, 'token iServer tidak pernah ke browser');
});

test('unggah SHP → pratinjau + saran pasangan (kode & nama), tanpa menyimpan apa pun', async () => {
  const adm = await masuk('admin1');
  const berkas = zip({
    'ruas.shp': shp([[[[119.5, -5.1], [119.51, -5.11]]], [[[119.6, -5.2], [119.61, -5.21]]], [[[119.7, -5.3], [119.71, -5.31]]]]),
    'ruas.dbf': dbf(['KODE_RUAS', 'NAMA'], [{ KODE_RUAS: 'r1' }, { NAMA: 'Jalan Perintis Kemerdekaan' }, { NAMA: 'tidak dikenal' }]),
  });
  const r = await adm.post('/api/admin/geometri/pratinjau').set('content-type', 'application/octet-stream').set('x-nama-berkas', 'ruas.zip').send(berkas);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.fitur.map((f) => f.saran), [
    { kode: 'R1', dasar: 'kode', sudah_ada_garis: true },
    { kode: 'R2', dasar: 'nama', sudah_ada_garis: false },
    null,
  ]);
  assert.equal(iserver.transaksi.length, 0);
  const salah = await adm.post('/api/admin/geometri/pratinjau').set('content-type', 'application/octet-stream').send(Buffer.from('halo'));
  assert.equal(salah.status, 400);
  assert.match(salah.body.error.message, /Format tidak dikenali/);
});

test('simpan: ruas tanpa garis → WFS-T Insert (atribut dari daftar ruas, urut skema, dengan token); titik perkiraan jadi garis', async () => {
  const adm = await masuk('admin1');
  const r = await adm.post('/api/admin/geometri/simpan').send({ sumber: 'gambar', items: [{ kode: 'R2', geometry: GARIS }] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.hasil.map((h) => [h.kode, h.ok, h.aksi]), [['R2', true, 'tambah']]);
  const t = iserver.transaksi[0];
  assert.equal(t.token, 'tok-uji');
  assert.match(t.xml, /xmlns:simpres="http:\/\/www\.supermap\.com\/simpres"/);
  assert.match(t.xml, /<simpres:line_jalan><simpres:the_geom><gml:MultiLineString[^]*<simpres:panjang_km>2\.25<\/simpres:panjang_km><simpres:paket>3<\/simpres:paket><simpres:nama_ruas>Jl\. Perintis Kemerdekaan<\/simpres:nama_ruas><simpres:kode_ruas>R2<\/simpres:kode_ruas><simpres:kab_kota>Kota Makassar<\/simpres:kab_kota><simpres:ada_geom>true<\/simpres:ada_geom><\/simpres:line_jalan>/);
  assert.doesNotMatch(t.xml, /<simpres:sm/, 'kolom sistem SuperMap tidak dikirim');
  const ruas = (await adm.get('/api/jalan/ruas')).body.ruas;
  assert.equal(ruas.find((x) => x.kode === 'R2').ada_garis, true, 'cache dibuang setelah simpan');
  const log = (await pool.query("SELECT objek_id, data FROM audit_log WHERE aksi='geometri_ruas' ORDER BY id DESC LIMIT 1")).rows[0];
  assert.equal(log.objek_id, 'R2');
  assert.equal(log.data.aksi, 'tambah');
  assert.equal(log.data.sumber, 'gambar');
});

test('simpan: ruas yang sudah bergaris wajib "ganti"; dengan ganti → WFS-T Update geometri saja', async () => {
  const adm = await masuk('admin1');
  const tolak = await adm.post('/api/admin/geometri/simpan').send({ sumber: 'unggah', items: [{ kode: 'R1', geometry: GARIS_R1 }] });
  assert.equal(tolak.status, 400);
  assert.equal(tolak.body.hasil[0].kode_galat, 'SUDAH_ADA');
  assert.equal(iserver.transaksi.length, 0);
  const ok = await adm.post('/api/admin/geometri/simpan').send({ sumber: 'unggah', berkas: 'ruas.zip', items: [{ kode: 'R1', geometry: GARIS_R1, ganti: true }] });
  assert.equal(ok.body.hasil[0].aksi, 'ganti');
  assert.match(iserver.transaksi[0].xml, /<wfs:Update typeName="simpres:line_jalan"><wfs:Property><wfs:Name>the_geom<\/wfs:Name>[^]*<ogc:FeatureId fid="simpres\.line_jalan\.1"\/>/);
  assert.deepEqual(iserver.fitur[0].geometry.coordinates, GARIS_R1.coordinates);
});

test('simpan: hasil per ruas (ruas tak dikenal, iServer menolak) dan validasi masukan', async () => {
  const adm = await masuk('admin1');
  const campur = await adm.post('/api/admin/geometri/simpan').send({ sumber: 'unggah', items: [
    { kode: 'TIDAKADA', geometry: GARIS }, { kode: 'R3', geometry: GARIS }] });
  assert.equal(campur.status, 200);
  assert.deepEqual(campur.body.hasil.map((h) => [h.kode, h.ok]), [['TIDAKADA', false], ['R3', true]]);
  iserver.tolakTulis = true;
  const ditolak = await adm.post('/api/admin/geometri/simpan').send({ sumber: 'gambar', items: [{ kode: 'R2', geometry: GARIS }] });
  assert.equal(ditolak.status, 400);
  assert.match(ditolak.body.hasil[0].pesan, /Permission denied/);
  const luar = await adm.post('/api/admin/geometri/simpan').send({ sumber: 'gambar', items: [{ kode: 'R2', geometry: { type: 'LineString', coordinates: [[770061, 9428956], [770100, 9428900]] } }] });
  assert.equal(luar.status, 400);
  assert.match(luar.body.error.message, /di luar wilayah Indonesia/);
  const titik = await adm.post('/api/admin/geometri/simpan').send({ sumber: 'gambar', items: [{ kode: 'R2', geometry: { type: 'Point', coordinates: [119, -5] } }] });
  assert.equal(titik.status, 400);
  const kembar = await adm.post('/api/admin/geometri/simpan').send({ sumber: 'gambar', items: [{ kode: 'R2', geometry: GARIS }, { kode: 'R2', geometry: GARIS }] });
  assert.match(kembar.body.error.message, /satu garis/);
});

test('hapus garis → WFS-T Delete; ruas kembali jadi titik perkiraan', async () => {
  const adm = await masuk('admin1');
  assert.equal((await adm.delete('/api/admin/geometri/ruas/R2')).status, 404, 'R2 belum bergaris');
  const r = await adm.delete('/api/admin/geometri/ruas/R1');
  assert.equal(r.status, 200);
  assert.match(iserver.transaksi[0].xml, /<wfs:Delete typeName="simpres:line_jalan"><ogc:Filter><ogc:FeatureId fid="simpres\.line_jalan\.1"\/>/);
  assert.equal(iserver.fitur.length, 0);
  const ruas = (await adm.get('/api/jalan/ruas')).body.ruas;
  assert.equal(ruas.find((x) => x.kode === 'R1').ada_garis, false);
});

test('ISERVER_JALAN_VIA=rest: perilaku lama (REST) tetap bisa dipilih', async () => {
  const c = loadConfig({ ...process.env, NODE_ENV: 'test', SESSION_SECRET: 'x'.repeat(40), DATABASE_URL: config.databaseUrl,
    ISERVER_URL: 'http://iserver.palsu/iserver', ISERVER_USER: 'u', ISERVER_PASSWORD: 'p', ISERVER_JALAN_VIA: 'rest' });
  const app2 = createApp({ config: c, pool, iserverToken: { getToken: async () => 't', invalidate() {} }, iserverFetch: iserver.fetch });
  const a = request.agent(app2);
  await a.post('/api/auth/login').send({ username: 'admin1', password: SANDI });
  assert.match((await a.get('/api/geo/ruas')).body.sumber, /^iserver:simpres_pg/);
});

test('titik perkiraan: sinkron mengisi titik ruas tanpa garis, membuang titik ruas bergaris/asing; idempoten', async () => {
  const adm = await masuk('admin1');
  const r = await adm.post('/api/admin/geometri/sinkron-titik');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  // R1 bergaris → titiknya dihapus; ASING dihapus; R2 punya lat/lon → ditambah; R3 tanpa koordinat → tidak ada titik
  assert.deepEqual({ tambah: r.body.tambah, hapus: r.body.hapus, tetap: r.body.tetap, total: r.body.total }, { tambah: 1, hapus: 2, tetap: 0, total: 1 });
  assert.deepEqual(iserver.titik.map((t) => [t.props.kode_ruas, t.props.paket, t.props.kab_kota, t.geometry.coordinates]), [['R2', 3, 'Kota Makassar', [119.5, -5.1]]]);
  assert.match(iserver.xmlTitik, /<simpres:titik_perkiraan_jalan><simpres:the_geom><gml:Point srsName="EPSG:4326"><gml:coordinates[^>]*>119\.5,-5\.1<\/gml:coordinates><\/gml:Point><\/simpres:the_geom><simpres:paket>3<\/simpres:paket><simpres:nama_ruas>/);
  const lagi = await adm.post('/api/admin/geometri/sinkron-titik');
  assert.deepEqual([lagi.body.tambah, lagi.body.hapus, lagi.body.tetap], [0, 0, 1], 'tidak ada perubahan kedua kali');
  assert.equal((await (await masuk('pengawas1')).post('/api/admin/geometri/sinkron-titik')).status, 403);
});

test('titik perkiraan di iServer TIDAK diubah saat garis disimpan / dihapus (SIMPRES yang menyembunyikannya)', async () => {
  const adm = await masuk('admin1');
  await adm.post('/api/admin/geometri/sinkron-titik');
  const sebelum = iserver.transaksiTitik;
  const s1 = await adm.post('/api/admin/geometri/simpan').send({ sumber: 'gambar', items: [{ kode: 'R2', geometry: GARIS }] });
  assert.equal(s1.body.hasil[0].ok, true);
  assert.equal((await adm.delete('/api/admin/geometri/ruas/R1')).status, 200);
  await adm.post('/api/admin/geometri/segarkan');
  assert.equal(iserver.transaksiTitik, sebelum, 'tidak ada Transaction ke titik_perkiraan_jalan');
  assert.deepEqual(iserver.titik.map((t) => t.props.kode_ruas), ['R2']);
  // di SIMPRES, R2 kini bergaris (titiknya tidak ditampilkan), R1 kembali titik perkiraan
  const ruas = (await adm.get('/api/jalan/ruas')).body.ruas;
  assert.deepEqual(ruas.filter((x) => ['R1', 'R2'].includes(x.kode)).map((x) => [x.kode, x.ada_garis]), [['R1', false], ['R2', true]]);
});

test('lokasi garis: > 10 km dari titik perkiraan wajib "yakin"; di luar Sulsel ditolak; 3–10 km boleh', async () => {
  const { cekLokasiGaris, jarakKeGarisKm } = await import('../src/services/jarakGaris.js');
  assert.ok(Math.abs(jarakKeGarisKm([119.5, -5.1], { type: 'LineString', coordinates: [[119.6, -5.2], [119.6, -5.0]] }) - 11.0) < 0.2);
  assert.equal(cekLokasiGaris({ lat: -5.1, lon: 119.5, panjang_km: 2 }, GARIS).tingkat, 'ok');
  assert.equal(cekLokasiGaris({ lat: -5.1, lon: 119.45, panjang_km: 2 }, GARIS).tingkat, 'perhatian');
  assert.equal(cekLokasiGaris({ lat: null, lon: null }, GARIS).tingkat, 'takdicek');
  assert.equal(cekLokasiGaris({ lat: -5.1, lon: 119.5, panjang_km: 30 }, GARIS).beda_panjang, true);
  const JAWA = { type: 'LineString', coordinates: [[106.8, -6.2], [106.81, -6.21]] };
  assert.equal(cekLokasiGaris({ lat: -5.1, lon: 119.5 }, JAWA).tingkat, 'luar');

  const adm = await masuk('admin1');
  const JAUH = { type: 'LineString', coordinates: [[119.9, -4.5], [119.91, -4.51]] }; // ± 80 km dari R2, masih di Sulsel
  const r1 = await adm.post('/api/admin/geometri/simpan').send({ sumber: 'gambar', items: [{ kode: 'R2', geometry: JAUH }] });
  assert.equal(r1.status, 400);
  assert.equal(r1.body.hasil[0].kode_galat, 'JAUH_DARI_TITIK');
  assert.match(r1.body.hasil[0].pesan, /km dari titik perkiraan/);
  assert.equal(iserver.transaksi.length, 0);
  const r2 = await adm.post('/api/admin/geometri/simpan').send({ sumber: 'gambar', items: [{ kode: 'R2', geometry: JAUH, yakin: true }] });
  assert.equal(r2.body.hasil[0].ok, true);
  const log = (await pool.query("SELECT data FROM audit_log WHERE aksi='geometri_ruas' ORDER BY id DESC LIMIT 1")).rows[0].data;
  assert.equal(log.tingkat_lokasi, 'jauh');
  assert.ok(log.jarak_titik_km > 70);
  const r3 = await adm.post('/api/admin/geometri/simpan').send({ sumber: 'unggah', items: [{ kode: 'R3', geometry: JAWA, yakin: true }] });
  assert.equal(r3.body.hasil[0].kode_galat, 'DI_LUAR_SULSEL', 'di luar Sulsel tetap ditolak walau "yakin"');
});

test('unggah tanpa atribut: garis dipasangkan otomatis ke titik perkiraan terdekat (≤ 3 km)', async () => {
  const adm = await masuk('admin1');
  // garis #1 melewati titik perkiraan R2 (119.50, -5.10); garis #2 jauh dari semua titik
  const berkas = zip({ 'polos.shp': shp([[[[119.499, -5.099], [119.51, -5.11]]], [[[119.9, -4.5], [119.91, -4.51]]]]) });
  const r = await adm.post('/api/admin/geometri/pratinjau').set('content-type', 'application/octet-stream').send(berkas);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.fitur[0].saran, { kode: 'R2', dasar: 'lokasi', jarak_km: 0, sudah_ada_garis: false });
  assert.equal(r.body.fitur[1].saran, null);
});

test('garis dari QGIS tanpa kode_ruas: disarankan dari titik terdekat, "lengkapi" mengisi atributnya (geometri tidak diubah)', async () => {
  const adm = await masuk('admin1');
  iserver.fitur.push({ smid: 50, props: { kode_ruas: null }, geometry: { type: 'LineString', coordinates: [[119.5005, -5.1005], [119.52, -5.12]] } });
  iserver.fitur.push({ smid: 51, props: { kode_ruas: '' }, geometry: { type: 'LineString', coordinates: [[119.95, -4.4], [119.96, -4.41]] } });
  const d = (await adm.get('/api/admin/geometri?segar=1')).body;
  assert.deepEqual(d.tanpa_kode.map((g) => [g.fid, g.saran?.kode ?? null]), [['simpres.line_jalan.50', 'R2'], ['simpres.line_jalan.51', null]]);
  assert.equal(d.tanpa_kode[0].saran.nama, 'Jl. Perintis Kemerdekaan');

  const jauh = await adm.post('/api/admin/geometri/lengkapi').send({ items: [{ fid: 'simpres.line_jalan.51', kode: 'R2' }] });
  assert.equal(jauh.body.hasil[0].kode_galat, 'JAUH_DARI_TITIK');

  const r = await adm.post('/api/admin/geometri/lengkapi').send({ items: [{ fid: 'simpres.line_jalan.50', kode: 'R2' }] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const t = iserver.transaksi.at(-1).xml;
  assert.match(t, /<wfs:Update typeName="simpres:line_jalan"><wfs:Property><wfs:Name>kode_ruas<\/wfs:Name><wfs:Value>R2<\/wfs:Value>/);
  assert.doesNotMatch(t, /the_geom/, 'geometri tidak disentuh');
  assert.match(t, /<wfs:Name>nama_ruas<\/wfs:Name><wfs:Value>Jl\. Perintis Kemerdekaan</);
  const d2 = (await adm.get('/api/admin/geometri?segar=1')).body;
  assert.equal(d2.ruas.find((x) => x.kode === 'R2').jumlah_garis, 1);
  assert.deepEqual(d2.tanpa_kode.map((g) => g.fid), ['simpres.line_jalan.51']);
  const dobel = await adm.post('/api/admin/geometri/lengkapi').send({ items: [{ fid: 'simpres.line_jalan.51', kode: 'R2' }] });
  assert.equal(dobel.body.hasil[0].kode_galat, 'SUDAH_ADA');
  assert.equal((await (await masuk('pengawas1')).post('/api/admin/geometri/lengkapi').send({})).status, 403);
});

test('atribut garis harus sama dengan titik perkiraan: beda terdeteksi, "samakan" memperbaiki tanpa ubah kode/geometri', async () => {
  const adm = await masuk('admin1');
  // R1 di iServer: paket 1, sedangkan titik perkiraan R1 (paket MYC-P3) → paket 3
  const d = (await adm.get('/api/admin/geometri?segar=1')).body;
  const b = d.beda_atribut.find((x) => x.kode === 'R1');
  assert.deepEqual(b.beda, ['paket']);
  assert.deepEqual(b.seharusnya, { nama_ruas: 'Ruas 1', paket: 3, kab_kota: 'Kota Makassar' });
  const r = await adm.post('/api/admin/geometri/samakan').send({ fids: [b.fid] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const t = iserver.transaksi.at(-1).xml;
  assert.match(t, /<wfs:Name>paket<\/wfs:Name><wfs:Value>3<\/wfs:Value>/);
  assert.doesNotMatch(t, /the_geom|kode_ruas/);
  assert.equal((await adm.get('/api/admin/geometri?segar=1')).body.beda_atribut.length, 0);
  const lagi = await adm.post('/api/admin/geometri/samakan').send({ fids: [b.fid] });
  assert.equal(lagi.body.hasil[0].kode_galat, 'NOT_FOUND');
  // ganti garis dari web juga menyamakan atribut
  iserver.fitur[0].props.nama_ruas = 'salah ketik';
  await adm.post('/api/admin/geometri/simpan').send({ sumber: 'gambar', items: [{ kode: 'R1', geometry: GARIS_R1, ganti: true }] });
  assert.equal(iserver.fitur[0].props.nama_ruas, 'Ruas 1');
});
