import { inflateRawSync } from 'node:zlib';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

/**
 * Membaca garis ruas dari berkas unggahan admin (2026-12-11), tanpa paket npm tambahan:
 *  - .zip berisi Shapefile (.shp + .dbf, sebaiknya .prj; .cpg opsional) — boleh lebih dari satu lapisan
 *  - .gpkg GeoPackage (dibaca dengan node:sqlite bawaan Node 22.13+/24)
 * Koordinat diubah ke EPSG:4326: geografis WGS84/DGN95/SRGI2013 apa adanya; Transverse Mercator (UTM, TM-3) dan
 * Web Mercator dihitung ulang. Sistem koordinat lain ditolak dengan pesan yang jelas.
 * Hasil hanya PRATINJAU: tidak ada yang disimpan sampai admin memasangkan garis ke ruas lalu menekan Simpan.
 */

export const BATAS = { berkasByte: 25 * 1024 * 1024, isiZipByte: 150 * 1024 * 1024, fitur: 500, titik: 200_000 };
const SULSEL = [116.0, -8.0, 122.5, -1.5]; // kotak kasar Sulawesi Selatan + laut sekitarnya (hanya peringatan)

export class GalatImpor extends Error {
  constructor(message) { super(message); this.code = 'BERKAS_TIDAK_VALID'; }
}
const gagal = (m) => { throw new GalatImpor(m); };

// ── ZIP ────────────────────────────────────────────────────────────────────

/** Isi arsip ZIP → Map(namaBerkasKecil → Buffer). Mendukung stored & deflate (bawaan Windows/QGIS/7-Zip). */
export function bacaZip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) gagal('Berkas ZIP rusak atau bukan ZIP.');
  const jumlah = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  if (p === 0xffffffff) gagal('ZIP64 belum didukung. Kompres ulang dengan ZIP biasa.');
  const isi = new Map();
  let total = 0;
  for (let n = 0; n < jumlah; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) gagal('Daftar isi ZIP rusak.');
    const flag = buf.readUInt16LE(p + 8);
    const metode = buf.readUInt16LE(p + 10);
    const ukuranKomp = buf.readUInt32LE(p + 20);
    const ukuran = buf.readUInt32LE(p + 24);
    const pjNama = buf.readUInt16LE(p + 28);
    const pjExtra = buf.readUInt16LE(p + 30);
    const pjKomentar = buf.readUInt16LE(p + 32);
    const lokal = buf.readUInt32LE(p + 42);
    const nama = buf.subarray(p + 46, p + 46 + pjNama).toString(flag & 0x800 ? 'utf8' : 'latin1');
    p += 46 + pjNama + pjExtra + pjKomentar;
    if (nama.endsWith('/') || /(^|\/)__MACOSX\//.test(nama)) continue;
    if (flag & 1) gagal('ZIP berkata sandi tidak didukung.');
    total += ukuran;
    if (total > BATAS.isiZipByte) gagal('Isi ZIP terlalu besar (lebih dari 150 MB setelah diekstrak).');
    if (lokal + 30 > buf.length || buf.readUInt32LE(lokal) !== 0x04034b50) gagal('Isi ZIP rusak.');
    const awal = lokal + 30 + buf.readUInt16LE(lokal + 26) + buf.readUInt16LE(lokal + 28);
    const data = buf.subarray(awal, awal + ukuranKomp);
    let hasil;
    if (metode === 0) hasil = Buffer.from(data);
    else if (metode === 8) {
      try {
        hasil = inflateRawSync(data, { maxOutputLength: Math.max(ukuran, 1) });
      } catch {
        gagal(`Berkas ${nama} di dalam ZIP rusak.`);
      }
    } else gagal(`Metode kompresi ZIP (${metode}) tidak didukung. Kompres ulang dengan ZIP biasa.`);
    isi.set(nama.toLowerCase(), hasil);
  }
  return isi;
}

// ── Sistem koordinat ──────────────────────────────────────────────────────

const RAD = Math.PI / 180;
const WGS84 = { a: 6378137, f: 1 / 298.257223563 };
const DATUM_OK = /WGS[_ ]?(19)?84|DGN[_ ]?(19)?95|Geodesi[_ ]Nasional|Indonesia[_ ]?1995|SRGI|ITRF/i;

/** Invers Transverse Mercator (Snyder 1987, rumus 8-18 s.d. 8-25). x,y meter → [lon, lat] derajat. */
export function tmKeGeo(x, y, { a = WGS84.a, f = WGS84.f, k0, lon0, lat0 = 0, fe = 0, fn = 0 }) {
  const e2 = 2 * f - f * f;
  const ep2 = e2 / (1 - e2);
  const m = (phi) => a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * phi
    - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * phi)
    + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * phi)
    - (35 * e2 ** 3 / 3072) * Math.sin(6 * phi));
  const M = m(lat0 * RAD) + (y - fn) / k0;
  const mu = M / (a * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const phi1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
    + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
  const s = Math.sin(phi1); const c = Math.cos(phi1); const t = Math.tan(phi1);
  const C1 = ep2 * c * c; const T1 = t * t;
  const N1 = a / Math.sqrt(1 - e2 * s * s);
  const R1 = a * (1 - e2) / (1 - e2 * s * s) ** 1.5;
  const D = (x - fe) / (N1 * k0);
  const lat = phi1 - (N1 * t / R1) * (D * D / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * D ** 4 / 24
    + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * D ** 6 / 720);
  const lon = lon0 * RAD + (D - (1 + 2 * T1 + C1) * D ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * D ** 5 / 120) / c;
  return [lon / RAD, lat / RAD];
}

const webMercatorKeGeo = (x, y) => [x / 6378137 / RAD, (2 * Math.atan(Math.exp(y / 6378137)) - Math.PI / 2) / RAD];

const param = (wkt, nama) => {
  const m = wkt.match(new RegExp(`PARAMETER\\s*\\[\\s*"${nama}"\\s*,\\s*(-?[\\d.eE+-]+)`, 'i'));
  return m ? Number(m[1]) : null;
};

/**
 * WKT (.prj / gpkg_spatial_ref_sys) → { nama, ubah([x,y]) → [lon,lat] }. Melempar GalatImpor bila tidak didukung.
 */
export function crsDariWkt(wkt) {
  const w = String(wkt ?? '').trim();
  if (!w) return null;
  const datum = w.match(/DATUM\s*\[\s*"([^"]+)"/i)?.[1] ?? '';
  const sferoid = w.match(/SPHEROID\s*\[\s*"[^"]*"\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  const ell = sferoid ? { a: Number(sferoid[1]), f: Number(sferoid[2]) ? 1 / Number(sferoid[2]) : 0 } : WGS84;
  const namaCrs = w.match(/^\s*\w+\s*\[\s*"([^"]+)"/)?.[1] ?? 'tanpa nama';
  if (/^\s*(GEOGCS|GEOGCRS|GEODCRS)\b/i.test(w)) {
    if (!DATUM_OK.test(datum) && !DATUM_OK.test(namaCrs)) {
      gagal(`Sistem koordinat ${namaCrs} (datum ${datum || '?'}) belum didukung. Ubah dulu ke EPSG:4326 (WGS 84) di QGIS/iDesktopX.`);
    }
    return { nama: namaCrs, ubah: (p) => p };
  }
  if (!/^\s*(PROJCS|PROJCRS)\b/i.test(w)) gagal(`Sistem koordinat tidak dikenali: ${namaCrs}`);
  if (datum && !DATUM_OK.test(datum)) {
    gagal(`Datum ${datum} belum didukung (hanya WGS 84 / DGN95 / SRGI2013). Ubah dulu ke EPSG:4326 di QGIS/iDesktopX.`);
  }
  const satuan = [...w.matchAll(/UNIT\s*\[\s*"([^"]+)"\s*,\s*([\d.eE+-]+)/gi)].at(-1);
  if (satuan && Math.abs(Number(satuan[2]) - 1) > 1e-9) gagal(`Satuan ${satuan[1]} belum didukung (harus meter).`);
  const proyeksi = w.match(/PROJECTION\s*\[\s*"([^"]+)"/i)?.[1] ?? w.match(/METHOD\s*\[\s*"([^"]+)"/i)?.[1] ?? '';
  if (/Transverse[_ ]Mercator/i.test(proyeksi)) {
    const k0 = param(w, 'scale_factor') ?? param(w, 'Scale factor at natural origin');
    const lon0 = param(w, 'central_meridian') ?? param(w, 'Longitude of natural origin');
    if (k0 == null || lon0 == null) gagal(`Parameter proyeksi ${namaCrs} tidak lengkap.`);
    const o = { ...ell, k0, lon0, lat0: param(w, 'latitude_of_origin') ?? param(w, 'Latitude of natural origin') ?? 0,
      fe: param(w, 'false_easting') ?? 0, fn: param(w, 'false_northing') ?? 0 };
    return { nama: namaCrs, ubah: ([x, y]) => tmKeGeo(x, y, o) };
  }
  if (/Mercator_Auxiliary_Sphere|Popular_Visualisation|Pseudo[_ -]Mercator/i.test(`${proyeksi} ${namaCrs}`)
    || (/Mercator/i.test(proyeksi) && /Web|3857|Auxiliary/i.test(namaCrs))) {
    return { nama: namaCrs, ubah: ([x, y]) => webMercatorKeGeo(x, y) };
  }
  gagal(`Proyeksi ${proyeksi || namaCrs} belum didukung. Ubah dulu ke EPSG:4326 (WGS 84) di QGIS/iDesktopX.`);
  return null;
}

/** Kode EPSG (GeoPackage tanpa WKT) → CRS. */
export function crsDariEpsg(kode) {
  const k = Number(kode);
  if (k === 4326 || k === 4755 || k === 9470) return { nama: `EPSG:${k}`, ubah: (p) => p };
  if (k === 3857 || k === 900913) return { nama: 'EPSG:3857', ubah: ([x, y]) => webMercatorKeGeo(x, y) };
  if ((k > 32600 && k <= 32660) || (k > 32700 && k <= 32760)) {
    const zona = k % 100;
    const selatan = k > 32700;
    const o = { ...WGS84, k0: 0.9996, lon0: zona * 6 - 183, fe: 500000, fn: selatan ? 10_000_000 : 0 };
    return { nama: `WGS 84 / UTM ${zona}${selatan ? 'S' : 'N'}`, ubah: ([x, y]) => tmKeGeo(x, y, o) };
  }
  gagal(`EPSG:${k} belum didukung. Ubah dulu ke EPSG:4326 (WGS 84) di QGIS/iDesktopX.`);
  return null;
}

/** Tanpa info sistem koordinat: terima hanya bila semua titik berada di rentang derajat. */
function tebakCrs(semuaTitik) {
  const derajat = semuaTitik.every(([x, y]) => Math.abs(x) <= 180 && Math.abs(y) <= 90);
  if (!derajat) gagal('Sistem koordinat tidak diketahui (tidak ada .prj) dan koordinatnya bukan derajat. Sertakan berkas .prj atau ubah ke EPSG:4326.');
  return { nama: 'EPSG:4326 (dianggap, tanpa .prj)', ubah: (p) => p };
}

// ── Shapefile ──────────────────────────────────────────────────────────────

const JENIS_SHP = { 0: 'kosong', 1: 'titik', 3: 'garis', 5: 'poligon', 8: 'multititik', 11: 'titik', 13: 'garis', 15: 'poligon', 18: 'multititik', 21: 'titik', 23: 'garis', 25: 'poligon', 28: 'multititik', 31: 'multipatch' };

/** .shp → daftar geometri (array bagian koordinat, atau null). Hanya PolyLine (3/13/23). */
export function bacaShp(buf) {
  if (buf.length < 100 || buf.readInt32BE(0) !== 9994) gagal('Berkas .shp rusak.');
  const jenis = buf.readInt32LE(32);
  if (![3, 13, 23].includes(jenis)) gagal(`Lapisan berisi ${JENIS_SHP[jenis] ?? `tipe ${jenis}`}, bukan garis. Ruas jalan harus berupa garis (polyline).`);
  const hasil = [];
  let p = 100;
  while (p + 8 <= buf.length) {
    const pj = buf.readInt32BE(p + 4) * 2;
    const c = p + 8;
    p = c + pj;
    if (p > buf.length) gagal('Berkas .shp terpotong.');
    const t = buf.readInt32LE(c);
    if (t === 0) { hasil.push(null); continue; }
    const nBag = buf.readInt32LE(c + 36);
    const nTitik = buf.readInt32LE(c + 40);
    if (nBag < 0 || nTitik < 0 || c + 44 + nBag * 4 + nTitik * 16 > p) gagal('Rekaman .shp rusak.');
    const awal = [];
    for (let i = 0; i < nBag; i++) awal.push(buf.readInt32LE(c + 44 + i * 4));
    const pt = c + 44 + nBag * 4;
    const bagian = awal.map((a, i) => {
      const akhir = i + 1 < nBag ? awal[i + 1] : nTitik;
      const ks = [];
      for (let j = a; j < akhir; j++) ks.push([buf.readDoubleLE(pt + j * 16), buf.readDoubleLE(pt + j * 16 + 8)]);
      return ks;
    });
    hasil.push(bagian);
  }
  return hasil;
}

function pengurai(enc) {
  const e = String(enc ?? '').trim().toUpperCase();
  if (!e || /UTF-?8|65001/.test(e)) return null; // null = coba UTF-8 dulu
  if (/1252|ANSI|LATIN|8859/.test(e)) return new TextDecoder('windows-1252');
  try { return new TextDecoder(e.toLowerCase()); } catch { return null; }
}

/** .dbf → array objek atribut (urutan rekaman sama dengan .shp). */
export function bacaDbf(buf, cpg) {
  if (!buf || buf.length < 32) return [];
  const n = buf.readUInt32LE(4);
  const pjHeader = buf.readUInt16LE(8);
  const pjRekam = buf.readUInt16LE(10);
  const kolom = [];
  for (let p = 32; p + 32 <= pjHeader && buf[p] !== 0x0d; p += 32) {
    const nama = buf.subarray(p, p + 11).toString('latin1').replace(/\0.*$/s, '').trim();
    kolom.push({ nama, tipe: String.fromCharCode(buf[p + 11]), pj: buf[p + 16] });
  }
  const utf8 = new TextDecoder('utf-8', { fatal: true });
  const cadangan = new TextDecoder('windows-1252');
  const dec = pengurai(cpg);
  const teks = (b) => {
    if (dec) return dec.decode(b);
    try { return utf8.decode(b); } catch { return cadangan.decode(b); }
  };
  const hasil = [];
  for (let i = 0; i < n; i++) {
    let p = pjHeader + i * pjRekam;
    if (p + pjRekam > buf.length) break;
    const rec = {};
    p += 1; // penanda hapus
    for (const k of kolom) {
      const raw = teks(buf.subarray(p, p + k.pj)).trim();
      p += k.pj;
      if (k.tipe === 'N' || k.tipe === 'F') rec[k.nama] = raw === '' || /^\*+$/.test(raw) ? null : Number(raw);
      else if (k.tipe === 'L') rec[k.nama] = /^[YyTt]$/.test(raw) ? true : /^[NnFf]$/.test(raw) ? false : null;
      else if (k.tipe === 'D') rec[k.nama] = /^\d{8}$/.test(raw) ? `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6)}` : null;
      else rec[k.nama] = raw;
    }
    hasil.push(rec);
  }
  return hasil;
}

function lapisanShp(isi) {
  const per = new Map();
  for (const [nama, data] of isi) {
    const m = nama.match(/^(.*)\.(shp|dbf|prj|cpg)$/);
    if (!m) continue;
    if (!per.has(m[1])) per.set(m[1], {});
    per.get(m[1])[m[2]] = data;
  }
  const lapisan = [...per.entries()].filter(([, x]) => x.shp);
  if (!lapisan.length) gagal('Tidak ada berkas .shp di dalam ZIP.');
  return lapisan.map(([nama, x]) => {
    const geom = bacaShp(x.shp);
    const atr = x.dbf ? bacaDbf(x.dbf, x.cpg?.toString('latin1')) : [];
    return { nama: path.posix.basename(nama), prj: x.prj?.toString('latin1') ?? null, peringatan: x.dbf ? [] : [`${nama}.dbf tidak ada: atribut kosong`],
      fitur: geom.map((g, i) => ({ bagian: g, atribut: atr[i] ?? {} })) };
  });
}

// ── GeoPackage ─────────────────────────────────────────────────────────────

/** Isi kolom geometri GeoPackage (header GP + WKB) → array bagian garis, atau null. */
export function bacaGpkgGeom(buf) {
  if (!buf || buf.length < 8) return null;
  if (buf[0] !== 0x47 || buf[1] !== 0x50) gagal('Geometri GeoPackage tidak valid.');
  const flag = buf[3];
  if (flag & 0x10) return null; // geometri kosong
  const env = [0, 32, 48, 48, 64][(flag >> 1) & 7];
  if (env == null) gagal('Header geometri GeoPackage tidak valid.');
  return bacaWkb(buf, 8 + env).bagian;
}

/** WKB (ISO & EWKB) LineString / MultiLineString → { bagian, akhir }. */
export function bacaWkb(buf, mulai = 0) {
  let p = mulai;
  const le = buf[p] === 1; p += 1;
  const u32 = () => { const v = le ? buf.readUInt32LE(p) : buf.readUInt32BE(p); p += 4; return v; };
  const f64 = () => { const v = le ? buf.readDoubleLE(p) : buf.readDoubleBE(p); p += 8; return v; };
  let t = u32();
  let dim = 2;
  if (t & 0x80000000) dim++;
  if (t & 0x40000000) dim++;
  if (t & 0x20000000) u32(); // SRID EWKB
  t &= 0x0fffffff;
  if (t >= 3000) { dim = 4; t -= 3000; } else if (t >= 2000) { dim = 3; t -= 2000; } else if (t >= 1000) { dim = 3; t -= 1000; }
  const garis = () => {
    const n = u32();
    if (n > BATAS.titik) gagal('Garis terlalu banyak titik.');
    const ks = [];
    for (let i = 0; i < n; i++) {
      const x = f64(); const y = f64();
      p += 8 * (dim - 2);
      ks.push([x, y]);
    }
    return ks;
  };
  if (t === 2) return { bagian: [garis()], akhir: p };
  if (t === 5) {
    const n = u32();
    const bagian = [];
    for (let i = 0; i < n; i++) {
      const sub = bacaWkb(buf, p);
      bagian.push(...sub.bagian);
      p = sub.akhir;
    }
    return { bagian, akhir: p };
  }
  const nama = { 1: 'titik', 3: 'poligon', 4: 'multititik', 6: 'multipoligon', 7: 'koleksi geometri' }[t] ?? `tipe ${t}`;
  gagal(`Lapisan berisi ${nama}, bukan garis. Ruas jalan harus berupa garis (LineString).`);
  return null;
}

const qid = (s) => `"${String(s).replace(/"/g, '""')}"`;

async function lapisanGpkg(buf) {
  let sqlite;
  try {
    sqlite = await import('node:sqlite');
  } catch {
    gagal('Server belum bisa membaca GeoPackage (butuh Node.js 22.13 atau lebih baru). Unggah sebagai ZIP Shapefile.');
  }
  if (buf.subarray(0, 16).toString('latin1') !== 'SQLite format 3\0') gagal('Berkas .gpkg rusak atau bukan GeoPackage.');
  const dir = await mkdtemp(path.join(tmpdir(), 'simpres-gpkg-'));
  const file = path.join(dir, 'unggah.gpkg');
  await writeFile(file, buf);
  let db;
  try {
    db = new sqlite.DatabaseSync(file, { readOnly: true });
    let kolomGeom;
    try {
      kolomGeom = db.prepare(`SELECT c.table_name t, g.column_name kolom, COALESCE(g.srs_id, c.srs_id) srs,
          s.organization org, s.organization_coordsys_id kode, s.definition wkt
        FROM gpkg_contents c JOIN gpkg_geometry_columns g ON g.table_name = c.table_name
        LEFT JOIN gpkg_spatial_ref_sys s ON s.srs_id = COALESCE(g.srs_id, c.srs_id)
        WHERE c.data_type = 'features'`).all();
    } catch {
      gagal('Berkas bukan GeoPackage (tabel gpkg_contents tidak ada).');
    }
    if (!kolomGeom.length) gagal('GeoPackage tidak berisi lapisan fitur.');
    return kolomGeom.map((l) => {
      const baris = db.prepare(`SELECT * FROM ${qid(l.t)} LIMIT ${BATAS.fitur + 1}`).all();
      const fitur = baris.map((r) => {
        const atribut = {};
        for (const [k, v] of Object.entries(r)) {
          if (k === l.kolom) continue;
          atribut[k] = v instanceof Uint8Array ? null : typeof v === 'bigint' ? Number(v) : v;
        }
        const g = r[l.kolom];
        return { bagian: g ? bacaGpkgGeom(Buffer.from(g)) : null, atribut };
      });
      const wkt = l.wkt && !/^undefined$/i.test(l.wkt) ? l.wkt : null;
      return { nama: l.t, prj: wkt, epsg: /^epsg$/i.test(l.org ?? '') ? l.kode : null, srs: l.srs, peringatan: [], fitur };
    });
  } finally {
    db?.close();
    await rm(dir, { recursive: true, force: true });
  }
}

// ── Gabungan ───────────────────────────────────────────────────────────────

/** Panjang garis (km) di bola WGS84 (haversine), cukup untuk pratinjau. */
export function panjangKm(bagian) {
  let m = 0;
  for (const b of bagian) {
    for (let i = 1; i < b.length; i++) {
      const [x1, y1] = b[i - 1]; const [x2, y2] = b[i];
      const dLat = (y2 - y1) * RAD; const dLon = (x2 - x1) * RAD;
      const h = Math.sin(dLat / 2) ** 2 + Math.cos(y1 * RAD) * Math.cos(y2 * RAD) * Math.sin(dLon / 2) ** 2;
      m += 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h)));
    }
  }
  return Math.round(m) / 1000;
}

const bulat7 = (n) => Math.round(n * 1e7) / 1e7;

/** Geometri GeoJSON dari bagian garis (1 bagian = LineString). */
export const keGeojson = (bagian) => (bagian.length === 1
  ? { type: 'LineString', coordinates: bagian[0] }
  : { type: 'MultiLineString', coordinates: bagian });

/**
 * Berkas unggahan → pratinjau garis dalam EPSG:4326.
 * @returns {Promise<{berkas:string, format:string, lapisan:Array<{nama, crs, jumlah}>, fitur:Array<object>, peringatan:string[]}>}
 */
export async function bacaBerkasGaris(buf, namaBerkas = '') {
  if (!buf?.length) gagal('Berkas kosong.');
  if (buf.length > BATAS.berkasByte) gagal('Berkas terlalu besar (maksimal 25 MB).');
  const zip = buf.readUInt32LE(0) === 0x04034b50;
  const gpkg = buf.subarray(0, 16).toString('latin1') === 'SQLite format 3\0';
  if (!zip && !gpkg) gagal('Format tidak dikenali. Unggah .zip berisi Shapefile (.shp, .dbf, .prj) atau .gpkg (GeoPackage).');
  let lapisan;
  let format = 'gpkg';
  if (zip) {
    const isi = bacaZip(buf);
    const gpkgDiZip = [...isi.keys()].find((k) => k.endsWith('.gpkg'));
    if ([...isi.keys()].some((k) => k.endsWith('.shp')) || !gpkgDiZip) { format = 'shp'; lapisan = lapisanShp(isi); }
    else lapisan = await lapisanGpkg(isi.get(gpkgDiZip));
  } else {
    lapisan = await lapisanGpkg(buf);
  }
  const peringatan = [];
  const fitur = [];
  const ringkas = [];
  let titik = 0;
  for (const l of lapisan) {
    peringatan.push(...l.peringatan);
    const ada = l.fitur.filter((f) => f.bagian?.some((b) => b.length >= 2));
    const kosong = l.fitur.length - ada.length;
    if (kosong) peringatan.push(`${l.nama}: ${kosong} fitur tanpa geometri garis dilewati`);
    let crs;
    if (l.prj) crs = crsDariWkt(l.prj);
    else if (l.epsg) crs = crsDariEpsg(l.epsg);
    else crs = tebakCrs(ada.flatMap((f) => f.bagian.flat()));
    ringkas.push({ nama: l.nama, crs: crs.nama, jumlah: ada.length });
    for (const f of ada) {
      if (fitur.length >= BATAS.fitur) gagal(`Terlalu banyak fitur (maksimal ${BATAS.fitur}). Pisahkan berkasnya.`);
      const bagian = f.bagian.filter((b) => b.length >= 2).map((b) => b.map((p) => crs.ubah(p).map(bulat7)));
      titik += bagian.reduce((s, b) => s + b.length, 0);
      if (titik > BATAS.titik) gagal('Garis terlalu rinci (lebih dari 200.000 titik). Sederhanakan dulu (Simplify) di QGIS/iDesktopX.');
      const luar = bagian.flat().some(([x, y]) => !(Number.isFinite(x) && Number.isFinite(y)) || Math.abs(x) > 180 || Math.abs(y) > 90);
      if (luar) gagal(`${l.nama}: hasil konversi koordinat tidak masuk akal. Periksa sistem koordinat (.prj) berkasnya.`);
      const atribut = Object.fromEntries(Object.entries(f.atribut).slice(0, 30)
        .map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, 200) : v]));
      fitur.push({ no: fitur.length + 1, lapisan: l.nama, geometry: keGeojson(bagian), atribut, panjang_km: panjangKm(bagian),
        titik: bagian.reduce((s, b) => s + b.length, 0) });
    }
  }
  if (!fitur.length) gagal('Tidak ada garis yang bisa dibaca dari berkas ini.');
  const [x0, y0, x1, y1] = SULSEL;
  const diLuar = fitur.filter((f) => bagianDari(f.geometry).flat().some(([x, y]) => x < x0 || x > x1 || y < y0 || y > y1)).length;
  if (diLuar) peringatan.push(`${diLuar} garis berada (sebagian) di luar Sulawesi Selatan. Periksa sistem koordinatnya.`);
  return { berkas: namaBerkas, format, lapisan: ringkas, fitur, peringatan };
}

const bagianDari = (g) => (g.type === 'LineString' ? [g.coordinates] : g.coordinates);
