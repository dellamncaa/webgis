// Test 2026-12-11: pembaca SHP (ZIP) & GeoPackage + konversi koordinat ke EPSG:4326 (tanpa database).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bacaBerkasGaris, crsDariEpsg, crsDariWkt, tmKeGeo } from '../src/services/geometriImpor.js';
import { dbf, gpkg, shp, WKT_UTM50S, zip } from './helpers/berkasGis.js';

// Titik acuan dihitung dengan pyproj 3.x: (119.4360643, -5.1615961) ↔ UTM 50S (770061.6578, 9428956.3329)
//                                         ↔ DGN95 / TM-3 zona 50.2 EPSG:23838 (303776.6592, 929225.5749)
const ACUAN = [119.4360643, -5.1615961];
const UTM = [770061.6577914911, 9428956.332921922];
const TM3 = [303776.6592191478, 929225.5749247283];
const WKT_TM3 = 'PROJCS["DGN_1995_Indonesia_TM-3_Zone_50.2",GEOGCS["GCS_DGN_1995",DATUM["D_Datum_Geodesi_Nasional_1995",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",200000.0],PARAMETER["False_Northing",1500000.0],PARAMETER["Central_Meridian",118.5],PARAMETER["Scale_Factor",0.9999],PARAMETER["Latitude_Of_Origin",0.0],UNIT["Meter",1.0]]';
const dekat = (a, b, tol = 1e-7) => assert.ok(Math.abs(a[0] - b[0]) < tol && Math.abs(a[1] - b[1]) < tol, `${a} ≉ ${b}`);

test('Transverse Mercator: UTM 50S & TM-3 50.2 (DGN95) cocok dengan pyproj sampai 1e-7 derajat (±1 cm)', () => {
  dekat(tmKeGeo(...UTM, { k0: 0.9996, lon0: 117, fe: 500000, fn: 10_000_000 }), ACUAN);
  dekat(crsDariWkt(WKT_UTM50S).ubah(UTM), ACUAN);
  dekat(crsDariWkt(WKT_TM3).ubah(TM3), ACUAN);
  dekat(crsDariEpsg(32750).ubah(UTM), ACUAN);
  dekat(crsDariEpsg(3857).ubah([0, 0]), [0, 0]);
});

test('sistem koordinat yang belum didukung ditolak dengan pesan jelas', () => {
  assert.throws(() => crsDariWkt('GEOGCS["ID74",DATUM["Indonesian_Datum_1974",SPHEROID["Indonesian 1974",6378160,298.247]]]'), /belum didukung/);
  assert.throws(() => crsDariWkt(WKT_UTM50S.replace('UNIT["Meter",1.0]', 'UNIT["Foot_US",0.3048006096012192]')), /Satuan/);
  assert.throws(() => crsDariWkt('PROJCS["x",GEOGCS["g",DATUM["D_WGS_1984"]],PROJECTION["Lambert_Conformal_Conic"]]'), /belum didukung/);
  assert.throws(() => crsDariEpsg(2154), /EPSG:2154 belum didukung/);
});

test('ZIP Shapefile (UTM 50S, .prj, deflate): garis dikonversi, atribut terbaca, fitur kosong dilewati', async () => {
  const berkas = zip({
    'data/ruas.shp': shp([[[UTM, [UTM[0] + 500, UTM[1] - 300]]], null, [[UTM, [UTM[0] + 10, UTM[1]]], [[UTM[0] + 20, UTM[1]], [UTM[0] + 30, UTM[1]]]]]),
    'data/ruas.dbf': dbf(['KODE_RUAS', 'NAMA'], [{ KODE_RUAS: 'MYC-P1-02', NAMA: 'Jl. Perintis Kemerdékaan' }, { KODE_RUAS: 'x' }, { KODE_RUAS: '', NAMA: 'dua bagian' }]),
    'data/ruas.prj': Buffer.from(WKT_UTM50S),
    '__MACOSX/data/._ruas.shp': Buffer.from('sampah'),
  });
  const r = await bacaBerkasGaris(berkas, 'ruas.zip');
  assert.equal(r.format, 'shp');
  assert.deepEqual(r.lapisan, [{ nama: 'ruas', crs: 'WGS_1984_UTM_Zone_50S', jumlah: 2 }]);
  assert.equal(r.fitur.length, 2);
  dekat(r.fitur[0].geometry.coordinates[0], ACUAN);
  assert.equal(r.fitur[0].geometry.type, 'LineString');
  assert.equal(r.fitur[0].atribut.NAMA, 'Jl. Perintis Kemerdékaan', 'teks UTF-8 terbaca');
  assert.ok(r.fitur[0].panjang_km > 0.5 && r.fitur[0].panjang_km < 0.65);
  assert.equal(r.fitur[1].geometry.type, 'MultiLineString');
  assert.match(r.peringatan.join(' '), /1 fitur tanpa geometri/);
});

test('ZIP tanpa .prj: koordinat derajat diterima, koordinat meter ditolak', async () => {
  const derajat = await bacaBerkasGaris(zip({ 'a.shp': shp([[[ACUAN, [119.45, -5.17]]]]) }, { deflate: false }));
  assert.match(derajat.lapisan[0].crs, /dianggap/);
  assert.match(derajat.peringatan.join(' '), /a\.dbf tidak ada/);
  await assert.rejects(bacaBerkasGaris(zip({ 'a.shp': shp([[[UTM, [UTM[0] + 1, UTM[1]]]]]) })), /tidak ada \.prj/);
});

test('poligon, ZIP tanpa .shp, dan berkas asing ditolak', async () => {
  await assert.rejects(bacaBerkasGaris(zip({ 'p.shp': shp([[[ACUAN, [119.45, -5.17], [119.44, -5.18], ACUAN]]], 5) })), /poligon, bukan garis/);
  await assert.rejects(bacaBerkasGaris(zip({ 'catatan.txt': Buffer.from('hai') })), /Tidak ada berkas \.shp/);
  await assert.rejects(bacaBerkasGaris(Buffer.from('bukan berkas gis')), /Format tidak dikenali/);
  await assert.rejects(bacaBerkasGaris(Buffer.alloc(0)), /kosong/);
});

test('GeoPackage EPSG:4326 dan UTM 50S (EPSG:32750 tanpa WKT)', async () => {
  const a = await bacaBerkasGaris(gpkg({ fitur: [{ bagian: [[ACUAN, [119.45, -5.17]]], kode: 'MYC-P2-01', nama: 'Ruas A' }, { bagian: null }] }), 'a.gpkg');
  assert.equal(a.format, 'gpkg');
  assert.equal(a.fitur.length, 1);
  assert.equal(a.fitur[0].atribut.kode_ruas, 'MYC-P2-01');
  assert.equal(a.fitur[0].lapisan, 'ruas_baru');
  dekat(a.fitur[0].geometry.coordinates[0], ACUAN);

  const b = await bacaBerkasGaris(gpkg({ srs: { id: 32750, org: 'EPSG', kode: 32750, wkt: 'undefined' },
    fitur: [{ bagian: [[UTM, [UTM[0] + 100, UTM[1]]], [[UTM[0] + 200, UTM[1]], [UTM[0] + 300, UTM[1]]]] }] }));
  assert.equal(b.lapisan[0].crs, 'WGS 84 / UTM 50S');
  assert.equal(b.fitur[0].geometry.type, 'MultiLineString');
  dekat(b.fitur[0].geometry.coordinates[0][0], ACUAN);
});

test('garis di luar Sulawesi Selatan → peringatan (tidak ditolak)', async () => {
  const r = await bacaBerkasGaris(gpkg({ fitur: [{ bagian: [[[106.8, -6.2], [106.81, -6.21]]] }] }));
  assert.match(r.peringatan.join(' '), /di luar Sulawesi Selatan/);
});
