import { ApiError } from '../util/errors.js';

/**
 * Klien WFS iServer (2026-12-11) untuk dataset garis jalan, dijalankan di SERVER (token tidak pernah ke browser).
 *
 *   Baca : GET  {url}/services/{service}/{wfsPath}?service=WFS&version=1.0.0&request=GetFeature&typeName=…&outputFormat=json
 *   Tulis: POST {url}/services/{service}/{wfsPath}  (WFS-T 1.0.0 Transaction: Insert / Update / Delete)
 *
 * Layanan yang sama dipakai admin di QGIS (WFS-T) dan datanya sama dengan datasource PostGIS yang dibuka di iDesktopX,
 * jadi garis yang ditambah dari web, QGIS, atau iDesktopX semuanya masuk ke satu tabel `line_jalan`.
 * Fakta layanan simpres_pg/wfs100 (dicek 2026-12-11): typeName `simpres:line_jalan`, namespace http://www.supermap.com/simpres,
 * geometri `the_geom` (MultiLineString, EPSG:4326), fid `simpres.line_jalan.<smid>`, outputFormat=json → GeoJSON.
 */

const NS_DEFAULT = (prefix) => `http://www.supermap.com/${prefix}`;
// Kolom sistem SuperMap: diisi iServer sendiri, tidak pernah dikirim saat Insert/Update.
const KOLOM_SISTEM = /^sm/i;

export const escXml = (v) => String(v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

const angka = (n) => {
  const s = Number(n).toFixed(8);
  return s.replace(/\.?0+$/, '');
};

/** Daftar bagian garis dari geometri GeoJSON LineString / MultiLineString (koordinat x,y saja). */
export function bagianGaris(geom) {
  if (!geom) return [];
  if (geom.type === 'LineString') return [geom.coordinates];
  if (geom.type === 'MultiLineString') return geom.coordinates;
  return [];
}

/**
 * GeoJSON → GML2. LineString/MultiLineString → MultiLineString (line_jalan: MultiLineStringPropertyType);
 * Point → Point (titik_perkiraan_jalan: PointPropertyType).
 */
export function keGml(geom, srs = 'EPSG:4326') {
  if (geom?.type === 'Point') {
    const [x, y] = geom.coordinates;
    return `<gml:Point srsName="${escXml(srs)}"><gml:coordinates decimal="." cs="," ts=" ">${angka(x)},${angka(y)}</gml:coordinates></gml:Point>`;
  }
  const parts = bagianGaris(geom);
  if (!parts.length) throw new Error('Geometri harus Point, LineString, atau MultiLineString');
  const anggota = parts.map((p) => `<gml:lineStringMember><gml:LineString><gml:coordinates decimal="." cs="," ts=" ">${
    p.map(([x, y]) => `${angka(x)},${angka(y)}`).join(' ')}</gml:coordinates></gml:LineString></gml:lineStringMember>`).join('');
  return `<gml:MultiLineString srsName="${escXml(srs)}">${anggota}</gml:MultiLineString>`;
}

/** fid WFS dari id fitur: "simpres.line_jalan.5" tetap; angka (smid dari REST) → "<datasource>.<dataset>.<smid>". */
export function keFid(id, typeName) {
  if (id == null) return null;
  const s = String(id);
  return /^\d+$/.test(s) ? `${typeName.replace(':', '.')}.${s}` : s;
}

/** Membaca respons Transaction WFS 1.0.0. Melempar Error berpesan dari iServer bila gagal. */
export function bacaHasilTransaksi(xml) {
  const teks = String(xml ?? '');
  const fid = [...teks.matchAll(/FeatureId[^>]*\bfid="([^"]+)"/g)].map((m) => m[1]);
  if (/<(?:\w+:)?SUCCESS\b/.test(teks) || /<(?:\w+:)?PARTIAL\b/.test(teks)) return { fid };
  const pesan = teks.match(/<(?:\w+:)?(?:Message|ServiceException|ExceptionText)[^>]*>([\s\S]*?)<\/(?:\w+:)?(?:Message|ServiceException|ExceptionText)>/)?.[1]
    ?? (() => { try { const j = JSON.parse(teks); return j?.error?.errorMsg ?? j?.error?.message; } catch { return null; } })();
  const bersih = pesan ? pesan.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/\s+/g, ' ').trim().slice(0, 300) : null;
  throw new Error(bersih ? `iServer menolak perubahan: ${bersih}` : 'iServer menolak perubahan (respons Transaction tidak berisi SUCCESS)');
}

/** Urutan elemen & namespace dari DescribeFeatureType (XSD). */
export function bacaSkema(xsd) {
  const teks = String(xsd ?? '');
  const ns = teks.match(/targetNamespace="([^"]+)"/)?.[1] ?? null;
  const kolom = [...teks.matchAll(/<(?:xsd?:)?element\b[^>]*\bname="([^"]+)"[^>]*\btype="([^"]+)"/g)]
    .map((m) => ({ nama: m[1], tipe: m[2] }))
    .filter((k) => !/^gml:_?Feature/i.test(k.tipe));
  return { ns, kolom };
}

/**
 * @param {{url:string, service:string, wfsPath?:string, typeName:string, geomField?:string,
 *   tokenManager?:{getToken():Promise<string>, invalidate():void}, fetchFn?:typeof fetch, logger?:object}} o
 */
export function createWfsClient({ url, service, wfsPath = 'wfs100', typeName, geomField = 'the_geom', tokenManager, fetchFn = fetch, logger }) {
  const endpoint = `${url}/services/${service}/${wfsPath}`;
  const [prefix, dataset] = typeName.includes(':') ? typeName.split(':') : ['simpres', typeName];
  let skema = null;

  async function token() {
    if (!tokenManager?.getToken) return null;
    try {
      return await tokenManager.getToken();
    } catch (e) {
      logger?.error?.(`Token iServer tidak didapat, WFS dicoba tanpa token: ${e.message}`);
      return null;
    }
  }

  /** Permintaan ke WFS dengan token; 401/403 → token diperbarui lalu diulang sekali. */
  async function kirim(query, init = {}) {
    const jalan = async (t) => {
      const q = new URLSearchParams(query);
      if (t) q.set('token', t);
      return fetchFn(`${endpoint}?${q}`, { ...init, signal: AbortSignal.timeout(init.method === 'POST' ? 60_000 : 30_000) });
    };
    let t = await token();
    let res = await jalan(t);
    if ((res.status === 401 || res.status === 403) && t) {
      tokenManager.invalidate();
      t = await token();
      res = await jalan(t);
    }
    return res;
  }

  async function ambilSkema() {
    if (skema) return skema;
    try {
      const res = await kirim({ service: 'WFS', version: '1.0.0', request: 'DescribeFeatureType', typeName });
      if (res.ok) {
        const s = bacaSkema(await res.text());
        if (s.kolom.length) skema = { ns: s.ns ?? NS_DEFAULT(prefix), kolom: s.kolom.map((k) => k.nama) };
      }
    } catch (e) {
      logger?.error?.(`DescribeFeatureType ${typeName} gagal: ${e.message}`);
    }
    return skema ?? { ns: NS_DEFAULT(prefix), kolom: null };
  }

  /** Semua fitur sebagai GeoJSON (properti huruf kecil seperti di PostGIS, id = fid). */
  async function ambilFitur() {
    const res = await kirim({ service: 'WFS', version: '1.0.0', request: 'GetFeature', typeName, outputFormat: 'json', maxFeatures: '100000' },
      { headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`WFS ${dataset}: HTTP ${res.status}`);
    const teks = await res.text();
    let json;
    try {
      json = JSON.parse(teks);
    } catch {
      throw new Error(`WFS ${dataset}: respons bukan GeoJSON`);
    }
    if (!Array.isArray(json?.features)) throw new Error(`WFS ${dataset}: respons tanpa daftar fitur`);
    return json;
  }

  async function transaksi(isi) {
    const { ns } = await ambilSkema();
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<wfs:Transaction service="WFS" version="1.0.0" xmlns:wfs="http://www.opengis.net/wfs" xmlns:gml="http://www.opengis.net/gml" xmlns:ogc="http://www.opengis.net/ogc" xmlns:${prefix}="${escXml(ns)}">${isi}</wfs:Transaction>`;
    let res;
    try {
      res = await kirim({ service: 'WFS', version: '1.0.0', request: 'Transaction' },
        { method: 'POST', headers: { 'content-type': 'text/xml; charset=UTF-8', accept: 'text/xml' }, body: xml });
    } catch (e) {
      throw new ApiError(502, 'ISERVER_UNAVAILABLE', `iServer tidak bisa dihubungi (${e.cause?.code || e.name})`);
    }
    const teks = await res.text();
    if (res.status === 401 || res.status === 403) {
      throw new ApiError(502, 'ISERVER_DITOLAK', 'iServer menolak menyimpan: akun ISERVER_USER tidak punya izin menulis ke layanan WFS');
    }
    try {
      return bacaHasilTransaksi(teks);
    } catch (e) {
      throw new ApiError(502, 'ISERVER_DITOLAK', res.ok ? e.message : `${e.message} (HTTP ${res.status})`);
    }
  }

  /** Elemen atribut sesuai urutan skema (WFS 1.0 memakai xs:sequence); kolom sistem SuperMap dilewati. */
  async function atributXml(atribut, geom) {
    const { kolom } = await ambilSkema();
    const isi = { [geomField]: geom ? keGml(geom) : undefined, ...atribut };
    const urut = kolom ? kolom.filter((k) => k in isi) : Object.keys(isi);
    return urut
      .filter((k) => isi[k] !== undefined && isi[k] !== null && (k === geomField || !KOLOM_SISTEM.test(k)))
      .map((k) => `<${prefix}:${k}>${k === geomField ? isi[k] : escXml(isi[k])}</${prefix}:${k}>`).join('');
  }

  return {
    endpoint,
    typeName,
    ambilFitur,
    /** Tambah satu fitur garis. @returns {Promise<string|null>} fid baru (bila iServer menyebutkannya) */
    async tambah(geometry, atribut) {
      const r = await transaksi(`<wfs:Insert><${prefix}:${dataset}>${await atributXml(atribut, geometry)}</${prefix}:${dataset}></wfs:Insert>`);
      return r.fid[0] ?? null;
    },
    /** Tambah banyak fitur dalam SATU Transaction. @param {Array<{geometry, atribut}>} daftar @returns {Promise<string[]>} fid baru */
    async tambahBanyak(daftar) {
      if (!daftar.length) return [];
      const isi = [];
      for (const f of daftar) isi.push(`<wfs:Insert><${prefix}:${dataset}>${await atributXml(f.atribut, f.geometry)}</${prefix}:${dataset}></wfs:Insert>`);
      return (await transaksi(isi.join(''))).fid;
    },
    /** Ganti geometri (dan atribut lain bila diberikan) satu fitur. */
    async ubah(fid, geometry, atribut = {}) {
      const prop = (n, v) => `<wfs:Property><wfs:Name>${n}</wfs:Name><wfs:Value>${v}</wfs:Value></wfs:Property>`;
      const isi = [
        ...(geometry ? [prop(geomField, keGml(geometry))] : []),
        ...Object.entries(atribut).filter(([k, v]) => v != null && !KOLOM_SISTEM.test(k)).map(([k, v]) => prop(k, escXml(v))),
      ].join('');
      await transaksi(`<wfs:Update typeName="${prefix}:${dataset}">${isi}<ogc:Filter><ogc:FeatureId fid="${escXml(fid)}"/></ogc:Filter></wfs:Update>`);
    },
    /** Hapus fitur (satu atau beberapa fid). */
    async hapus(fids) {
      const daftar = (Array.isArray(fids) ? fids : [fids]).map((f) => `<ogc:FeatureId fid="${escXml(f)}"/>`).join('');
      await transaksi(`<wfs:Delete typeName="${prefix}:${dataset}"><ogc:Filter>${daftar}</ogc:Filter></wfs:Delete>`);
    },
  };
}

/**
 * Sumber fitur jalan lewat WFS dengan cache (sama seperti sumber REST di features.js).
 * WFS gagal → `cadangan` (sumber REST lama) dicoba; keduanya gagal → cache lama; tanpa cache → 502.
 * Fungsi hasil punya `.segarkan()` untuk membuang cache setelah garis diubah.
 */
export function createWfsFeatureSource({ wfs, mapProps, getContext = async () => ({}), ttlMs = 5 * 60 * 1000, cadangan = null, logger, now = Date.now }) {
  let cache = null;
  let cachedAt = 0;
  let inflight = null;

  async function load() {
    let json;
    try {
      json = await wfs.ambilFitur();
    } catch (e) {
      if (!cadangan) throw e;
      logger?.error?.(`WFS gagal (${e.message}); memakai REST Data Service sebagai cadangan`);
      return cadangan();
    }
    const ctx = await getContext();
    const features = [];
    for (const f of json.features) {
      if (!f?.geometry) continue;
      const rec = {};
      for (const [k, v] of Object.entries(f.properties ?? {})) rec[k.toLowerCase()] = v;
      features.push({ type: 'Feature', id: f.id ?? keFid(rec.smid, wfs.typeName), properties: mapProps(rec, ctx), geometry: f.geometry });
    }
    return { type: 'FeatureCollection', sumber: `wfs:${wfs.typeName}`, features };
  }

  async function getFeatures() {
    if (cache && now() - cachedAt < ttlMs) return cache;
    if (!inflight) {
      inflight = load()
        .then((fc) => { cache = fc; cachedAt = now(); return fc; })
        .finally(() => { inflight = null; });
    }
    try {
      return await inflight;
    } catch (e) {
      logger?.error?.(`Gagal mengambil garis jalan dari iServer: ${e.message}`);
      if (cache) return cache;
      throw new ApiError(502, 'ISERVER_UNAVAILABLE', 'Data peta dari iServer sedang tidak tersedia');
    }
  }
  getFeatures.segarkan = () => { cache = null; cachedAt = 0; cadangan?.segarkan?.(); };
  return getFeatures;
}
