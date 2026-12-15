// Pembuat berkas GIS kecil untuk test (Shapefile dalam ZIP, GeoPackage) supaya test tidak butuh berkas biner.
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { deflateRawSync } from 'node:zlib';

export const WKT_UTM50S = 'PROJCS["WGS_1984_UTM_Zone_50S",GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",500000.0],PARAMETER["False_Northing",10000000.0],PARAMETER["Central_Meridian",117.0],PARAMETER["Scale_Factor",0.9996],PARAMETER["Latitude_Of_Origin",0.0],UNIT["Meter",1.0]]';
export const WKT_4326 = 'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]';

/** .shp PolyLine (atau tipe lain lewat `tipe`) dari daftar fitur [[bagian...]]. */
export function shp(fitur, tipe = 3) {
  const rekaman = fitur.map((bagian, i) => {
    if (!bagian) { const b = Buffer.alloc(12); b.writeInt32BE(i + 1, 0); b.writeInt32BE(2, 4); b.writeInt32LE(0, 8); return b; }
    const n = bagian.reduce((s, x) => s + x.length, 0);
    const isi = Buffer.alloc(44 + bagian.length * 4 + n * 16);
    isi.writeInt32LE(tipe, 0);
    isi.writeInt32LE(bagian.length, 36);
    isi.writeInt32LE(n, 40);
    let j = 0;
    bagian.forEach((b, k) => { isi.writeInt32LE(j, 44 + k * 4); j += b.length; });
    let p = 44 + bagian.length * 4;
    for (const b of bagian) for (const [x, y] of b) { isi.writeDoubleLE(x, p); isi.writeDoubleLE(y, p + 8); p += 16; }
    const h = Buffer.alloc(8); h.writeInt32BE(i + 1, 0); h.writeInt32BE(isi.length / 2, 4);
    return Buffer.concat([h, isi]);
  });
  const header = Buffer.alloc(100);
  header.writeInt32BE(9994, 0);
  header.writeInt32BE((100 + rekaman.reduce((s, r) => s + r.length, 0)) / 2, 24);
  header.writeInt32LE(1000, 28);
  header.writeInt32LE(tipe, 32);
  return Buffer.concat([header, ...rekaman]);
}

/** .dbf dengan kolom teks (C, panjang 50). */
export function dbf(kolom, baris) {
  const pj = 50;
  const head = Buffer.alloc(32 + kolom.length * 32 + 1);
  head[0] = 3;
  head.writeUInt32LE(baris.length, 4);
  head.writeUInt16LE(head.length, 8);
  head.writeUInt16LE(1 + kolom.length * pj, 10);
  kolom.forEach((k, i) => {
    head.write(k, 32 + i * 32, 'latin1');
    head[32 + i * 32 + 11] = 'C'.charCodeAt(0);
    head[32 + i * 32 + 16] = pj;
  });
  head[head.length - 1] = 0x0d;
  const isi = baris.map((r) => {
    const b = Buffer.alloc(1 + kolom.length * pj, 0x20);
    kolom.forEach((k, i) => Buffer.from(String(r[k] ?? ''), 'utf8').copy(b, 1 + i * pj, 0, pj));
    return b;
  });
  return Buffer.concat([head, ...isi, Buffer.from([0x1a])]);
}

/** ZIP sederhana; `deflate` true = metode 8. */
export function zip(berkas, { deflate = true } = {}) {
  const lokal = []; const pusat = []; let ofs = 0;
  for (const [nama, data] of Object.entries(berkas)) {
    const n = Buffer.from(nama);
    const komp = deflate ? deflateRawSync(data) : data;
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt16LE(deflate ? 8 : 0, 8);
    l.writeUInt32LE(komp.length, 18); l.writeUInt32LE(data.length, 22); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 6); c.writeUInt16LE(deflate ? 8 : 0, 10);
    c.writeUInt32LE(komp.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(ofs, 42);
    lokal.push(l, n, komp); pusat.push(c, n);
    ofs += 30 + n.length + komp.length;
  }
  const cd = Buffer.concat(pusat);
  const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(pusat.length / 2, 8); e.writeUInt16LE(pusat.length / 2, 10);
  e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(ofs, 16);
  return Buffer.concat([...lokal, cd, e]);
}

/** Geometri GeoPackage (header GP tanpa envelope + WKB LineString/MultiLineString little-endian). */
function gpGeom(bagian, srs) {
  const garis = (b) => {
    const x = Buffer.alloc(9 + b.length * 16); x[0] = 1; x.writeUInt32LE(2, 1); x.writeUInt32LE(b.length, 5);
    b.forEach(([a, c], i) => { x.writeDoubleLE(a, 9 + i * 16); x.writeDoubleLE(c, 17 + i * 16); });
    return x;
  };
  let wkb;
  if (bagian.length === 1) wkb = garis(bagian[0]);
  else { const h = Buffer.alloc(9); h[0] = 1; h.writeUInt32LE(5, 1); h.writeUInt32LE(bagian.length, 5); wkb = Buffer.concat([h, ...bagian.map(garis)]); }
  const gp = Buffer.alloc(8); gp.write('GP', 0, 'latin1'); gp[3] = 0x01; gp.writeInt32LE(srs, 4);
  return Buffer.concat([gp, wkb]);
}

/** GeoPackage satu lapisan garis. `srs` = {id, org, kode, wkt}. */
export function gpkg({ tabel = 'ruas_baru', srs = { id: 4326, org: 'EPSG', kode: 4326, wkt: WKT_4326 }, fitur }) {
  const dir = mkdtempSync(path.join(tmpdir(), 'uji-gpkg-'));
  const file = path.join(dir, 'a.gpkg');
  const db = new DatabaseSync(file);
  db.exec(`CREATE TABLE gpkg_spatial_ref_sys (srs_name TEXT, srs_id INTEGER PRIMARY KEY, organization TEXT, organization_coordsys_id INTEGER, definition TEXT, description TEXT);
    CREATE TABLE gpkg_contents (table_name TEXT PRIMARY KEY, data_type TEXT, identifier TEXT, srs_id INTEGER);
    CREATE TABLE gpkg_geometry_columns (table_name TEXT, column_name TEXT, geometry_type_name TEXT, srs_id INTEGER, z INTEGER, m INTEGER);
    CREATE TABLE "${tabel}" (fid INTEGER PRIMARY KEY, geom BLOB, kode_ruas TEXT, nama TEXT);`);
  db.prepare('INSERT INTO gpkg_spatial_ref_sys VALUES (?,?,?,?,?,?)').run('x', srs.id, srs.org, srs.kode, srs.wkt, null);
  db.prepare("INSERT INTO gpkg_contents VALUES (?, 'features', ?, ?)").run(tabel, tabel, srs.id);
  db.prepare("INSERT INTO gpkg_geometry_columns VALUES (?, 'geom', 'LINESTRING', ?, 0, 0)").run(tabel, srs.id);
  const ins = db.prepare(`INSERT INTO "${tabel}" (geom, kode_ruas, nama) VALUES (?,?,?)`);
  for (const f of fitur) ins.run(f.bagian ? gpGeom(f.bagian, srs.id) : null, f.kode ?? null, f.nama ?? null);
  db.close();
  const buf = readFileSync(file);
  rmSync(dir, { recursive: true, force: true });
  return buf;
}
