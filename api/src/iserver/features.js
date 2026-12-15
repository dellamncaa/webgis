import { ApiError } from '../util/errors.js';

/**
 * Mengambil fitur dataset dari iServer REST Data Service (dijalankan di SERVER, token tidak ke browser)
 * lalu mengubahnya ke GeoJSON. Dipakai /api/geo/ruas & /api/geo/irigasi.
 *
 * iServer: POST {url}/services/{service}/rest/data/featureResults.json?returnContent=true
 *          body {getFeatureMode:'SQL', datasetNames:['datasource:dataset'], queryParameter:{attributeFilter}}
 */

const toNum = (v) => (v == null || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);
const toStr = (v) => (v == null ? '' : String(v));

/** Geometri SuperMap ({type, parts, points:[{x,y}]}) → geometri GeoJSON. */
export function smGeometryToGeoJSON(g) {
  if (!g || !Array.isArray(g.points) || g.points.length === 0) return null;
  const pts = g.points.map((p) => [Number(p.x), Number(p.y)]);
  const parts = Array.isArray(g.parts) && g.parts.length ? g.parts : [pts.length];
  const pieces = [];
  let i = 0;
  for (const n of parts) {
    pieces.push(pts.slice(i, i + n));
    i += n;
  }
  switch (String(g.type).toUpperCase()) {
    case 'POINT':
      return pts.length === 1 ? { type: 'Point', coordinates: pts[0] } : { type: 'MultiPoint', coordinates: pts };
    case 'LINE':
      return pieces.length === 1 ? { type: 'LineString', coordinates: pieces[0] } : { type: 'MultiLineString', coordinates: pieces };
    case 'REGION': {
      // Tiap part ditutup jadi satu cincin; 1 part = Polygon, >1 part = MultiPolygon (tiap part satu poligon, cukup untuk tampilan).
      const rings = pieces.filter((r) => r.length >= 3).map((r) => {
        const [a, b] = [r[0], r[r.length - 1]];
        return a[0] === b[0] && a[1] === b[1] ? r : [...r, a];
      });
      if (!rings.length) return null;
      return rings.length === 1 ? { type: 'Polygon', coordinates: rings } : { type: 'MultiPolygon', coordinates: rings.map((r) => [r]) };
    }
    default:
      return null;
  }
}

/** Fitur SuperMap → {properti (nama kolom huruf kecil), geometri GeoJSON}. */
export function smFeatureToRecord(f) {
  const rec = {};
  (f.fieldNames || []).forEach((n, idx) => { rec[String(n).toLowerCase()] = f.fieldValues?.[idx]; });
  return { rec, geometry: smGeometryToGeoJSON(f.geometry) };
}

/** Pemetaan kolom line_jalan → properti yang dipakai frontend (KODE_RUAS, NAMA_RUAS, KODE_KAB, ...). */
export function mapJalan(rec, { kabKode = {} } = {}) {
  const kab = toStr(rec.kab_kota);
  return {
    MODUL: 'jalan',
    KODE_RUAS: toStr(rec.kode_ruas),
    NAMA_RUAS: toStr(rec.nama_ruas),
    PAKET: toStr(rec.paket),
    KAB_KOTA: kab,
    KODE_KAB: kabKode[kab.toLowerCase()] ?? '',
    PANJANG_KM: toNum(rec.panjang_km),
    RENCANA: toNum(rec.rencana),
    REALISASI: toNum(rec.realisasi),
    DEVIASI: toNum(rec.deviasi),
    FOTO_SBLM: toStr(rec.foto_sblm),
    FOTO_SSDH: toStr(rec.foto_ssdh),
  };
}

/**
 * Pemetaan kolom line_irigasi (2026-12-14: saluran = ruas). Properti dibuat SAMA dengan jalan (KODE_RUAS = kode_sal,
 * NAMA_RUAS = nama_sal) supaya seluruh alur peta/tabel/geometri jalan dipakai apa adanya; atribut khas irigasi ikut.
 */
export function mapIrigasi(rec, { kabKode = {} } = {}) {
  const kab = toStr(rec.kab_kota);
  const m = toNum(rec.panjang_m);
  return {
    MODUL: 'irigasi',
    KODE_RUAS: toStr(rec.kode_sal),
    NAMA_RUAS: toStr(rec.nama_sal),
    PAKET: toStr(rec.paket),
    KAB_KOTA: kab,
    KODE_KAB: kabKode[kab.toLowerCase()] ?? '',
    PANJANG_KM: m == null ? null : Math.round(m) / 1000,
    KELAS: toStr(rec.jenis).toLowerCase(),
    KODE_DI: toStr(rec.kode_di),
    NAMA_DI: toStr(rec.nama_di),
    SUMBER_GEO: toStr(rec.sumber_geo),
  };
}

/**
 * Sumber fitur satu dataset iServer, dengan cache di memori (default 5 menit) agar
 * perubahan di PostgreSQL/PostGIS ikut tampil tanpa restart server.
 * Bila iServer gagal dan cache lama ada → cache lama dipakai (peta tetap tampil).
 *
 * @param {{url: string, service: string, datasource: string, dataset: string,
 *   mapProps: (rec: object, ctx: object) => object, getContext?: () => Promise<object>,
 *   tokenManager?: {getToken(): Promise<string>, invalidate(): void}, ttlMs?: number,
 *   fetchFn?: typeof fetch, logger?: object, now?: () => number}} o
 * @returns {() => Promise<object>} fungsi yang mengembalikan FeatureCollection
 */
export function createIserverFeatureSource({
  url, service, datasource, dataset, mapProps, getContext = async () => ({}),
  tokenManager, ttlMs = 5 * 60 * 1000, fetchFn = fetch, logger, now = Date.now,
}) {
  const endpoint = `${url}/services/${service}/rest/data/featureResults.json`;
  const body = JSON.stringify({
    getFeatureMode: 'SQL',
    datasetNames: [`${datasource}:${dataset}`],
    // '1=1': kolom PostGIS huruf kecil (smid), 'SMID > 0' ditolak iServer (HTTP 400)
    queryParameter: { attributeFilter: '1=1' },
    maxFeatures: 100000,
  });
  let cache = null;
  let cachedAt = 0;
  let inflight = null;

  async function getTokenSafe() {
    if (!tokenManager) return null;
    try {
      return await tokenManager.getToken();
    } catch (e) {
      // Layanan data boleh publik; tanpa token tetap dicoba.
      logger?.error?.(`Token iServer tidak didapat, mencoba tanpa token: ${e.message}`);
      return null;
    }
  }

  async function request(token) {
    const q = new URLSearchParams({ returnContent: 'true', fromIndex: '0', toIndex: '99999' });
    if (token) q.set('token', token);
    return fetchFn(`${endpoint}?${q}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body,
      signal: AbortSignal.timeout(30_000),
    });
  }

  async function load() {
    let token = await getTokenSafe();
    let res = await request(token);
    if (res.status === 401 && token) {
      tokenManager.invalidate();
      token = await getTokenSafe();
      res = await request(token);
    }
    if (!res.ok) throw new Error(`iServer ${dataset}: HTTP ${res.status}`);
    const json = await res.json();
    if (json?.succeed === false || json?.error) throw new Error(`iServer ${dataset}: ${json?.error?.errorMsg || 'permintaan gagal'}`);
    const ctx = await getContext();
    const features = [];
    for (const f of json.features || []) {
      const { rec, geometry } = smFeatureToRecord(f);
      if (!geometry) continue;
      features.push({ type: 'Feature', id: f.ID ?? rec.smid, properties: mapProps(rec, ctx), geometry });
    }
    return { type: 'FeatureCollection', sumber: `iserver:${service}/${datasource}:${dataset}`, features };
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
      logger?.error?.(`Gagal mengambil ${dataset} dari iServer: ${e.message}`);
      if (cache) return cache;
      throw new ApiError(502, 'ISERVER_UNAVAILABLE', 'Data peta dari iServer sedang tidak tersedia');
    }
  }
  // Buang cache (dipakai setelah admin mengubah garis, atau tombol "Muat ulang dari iServer").
  getFeatures.segarkan = () => { cache = null; cachedAt = 0; };
  return getFeatures;
}
