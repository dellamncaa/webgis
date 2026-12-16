import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import helmet from 'helmet';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import { createLogger, requestLogger } from './util/logger.js';
import { errorHandler, notFound } from './util/errors.js';
import { loadUser } from './auth/middleware.js';
import { authRouter } from './auth/routes.js';
import { iserverProxy } from './iserver/proxy.js';
import { createTokenManager } from './iserver/token.js';
import { createIserverFeatureSource, mapIrigasi, mapJalan } from './iserver/features.js';
import { requireLogin, requireRole } from './auth/middleware.js';
import { createGeoSource, gabungGeo, geoRouter, kosong } from './routes/geo.js';
import { penggunaRouter } from './routes/pengguna.js';
import { progresRouter, metaHandler } from './routes/progres.js';
import { geometriRouter, PROFIL_GEOMETRI } from './routes/geometri.js';
import { createWfsClient, createWfsFeatureSource } from './iserver/wfs.js';
import { createPerubahanHub } from './realtime/perubahan.js';

// Sesi (spec 2026-12-06 §9): tanpa "ingat saya" → cookie sesi browser + habis setelah 2 jam tidak aktif;
// dengan "ingat saya" → 7 hari sejak masuk (diatur di auth/routes.js, dicek di auth/middleware.js).
const SESI_TIDAK_AKTIF_DETIK = 2 * 60 * 60;
const DEFAULT_GEO_RUAS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../data/contoh/ruas_jalan.geojson');
const DEFAULT_WEB_DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/dist');

/**
 * Membuat aplikasi Express. Semua dependensi disuntikkan agar mudah diuji.
 * @param {{config: object, pool?: import('pg').Pool, sessionStore?: object, iserverToken?: object, iserverFetch?: typeof fetch, webDist?: string, logger?: object, now?: () => Date, perubahan?: object}} deps
 * Hub kabar seketika (SSE) tersedia di `app.locals.perubahan` (test memanggil `.tutup()`).
 */
export function createApp({ config, pool, sessionStore, iserverToken, iserverFetch, webDist = DEFAULT_WEB_DIST, geoRuasFile = DEFAULT_GEO_RUAS, geoSaluranFile = null, logger = createLogger({ silent: config.nodeEnv === 'test' }), now = () => new Date(), perubahan }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        'default-src': ["'self'"],
        'img-src': ["'self'", 'data:', 'blob:', 'https://tile.openstreetmap.org'],
        'style-src': ["'self'", "'unsafe-inline'"],
        'worker-src': ["'self'", 'blob:'],
        'connect-src': ["'self'"],
      },
    },
  }));
  app.use(requestLogger(logger));

  app.get('/api/health', (req, res) => res.json({ ok: true }));

  if (pool) {
    const PgStore = connectPgSimple(session);
    app.use(session({
      name: 'sid',
      secret: config.sessionSecret,
      store: sessionStore || new PgStore({
        pool,
        tableName: 'session',
        createTableIfMissing: false,
        pruneSessionInterval: config.nodeEnv === 'test' ? false : 15 * 60,
        ttl: SESI_TIDAK_AKTIF_DETIK,
      }),
      resave: false,
      saveUninitialized: false,
      rolling: true,
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: config.nodeEnv === 'production',
      },
    }));
    app.use(loadUser(pool));
    // Isi realisasi boleh membawa sampai 5 foto (data URL, sudah dikecilkan di HP) → batas lebih besar khusus rute ini.
    app.use(['/api/jalan/realisasi', '/api/irigasi/realisasi', '/api/semua/realisasi'], express.json({ limit: '25mb' }));
    // Simpan garis ruas/saluran (admin) membawa koordinat garis → batas lebih besar khusus rute ini.
    app.use(['/api/admin/geometri/simpan', '/api/admin/geometri/jalan/simpan', '/api/admin/geometri/irigasi/simpan'], express.json({ limit: '15mb' }));
    app.use('/api', express.json({ limit: '1mb' }));
    app.use('/api/auth', authRouter(pool));
    const tokenManager = iserverToken || createTokenManager(config.iserver);
    const geo = createGeoSources({ config, pool, tokenManager, geoRuasFile, geoSaluranFile, logger, fetchFn: iserverFetch });
    geo.semua = gabungGeo([geo.ruas, geo.saluran], logger);
    app.use('/api/geo', requireLogin, geoRouter(geo));
    // 2026-12-16: kabar perubahan seketika (SSE + PostgreSQL LISTEN/NOTIFY), lihat realtime/perubahan.js.
    // Kabar garis dari proses API lain (mis. laptop ↔ server, DB sama) → cache garis di proses ini ikut dibuang.
    const hub = perubahan || createPerubahanHub({ pool, logger,
      saatKabar: (p) => { if (p.tipe === 'geometri') { geo.ruas.segarkan?.(); geo.saluran.segarkan?.(); } } });
    app.locals.perubahan = hub;
    const umumkan = hub.umumkan;
    app.get('/api/perubahan', requireLogin, hub.handler);
    // Spec 2026-12-14: satu router progres yang sama untuk jalan, irigasi, dan gabungan (pemilih Jalan | Irigasi | Semua).
    app.use('/api/jalan', requireLogin, progresRouter({ pool, getGeo: geo.ruas, jenis: 'jalan', logger, now, umumkan }));
    app.use('/api/irigasi', requireLogin, progresRouter({ pool, getGeo: geo.saluran, jenis: 'irigasi', logger, now, umumkan }));
    app.use('/api/semua', requireLogin, progresRouter({ pool, getGeo: geo.semua, jenis: null, logger, now, umumkan }));
    app.get('/api/meta', requireLogin, metaHandler(pool));
    app.use('/api/admin/pengguna', penggunaRouter(pool));
    const sumberGeo = config.geo?.source ?? 'file';
    const geometriIrigasi = geometriRouter({ pool, profil: PROFIL_GEOMETRI.irigasi, getRuasGeo: geo.saluran,
      wfs: geo.wfsIrigasi ?? null, wfsTitik: null, wfsUrl: geo.wfsIrigasi?.endpoint ?? null, sumber: sumberGeo, logger, umumkan });
    const geometriJalan = geometriRouter({ pool, profil: PROFIL_GEOMETRI.jalan, getRuasGeo: geo.ruas,
      wfs: geo.wfs ?? null, wfsTitik: geo.wfsTitik ?? null, wfsUrl: geo.wfs?.endpoint ?? null, sumber: sumberGeo, logger, umumkan });
    app.use('/api/admin/geometri/irigasi', requireRole('admin'), geometriIrigasi);
    app.use('/api/admin/geometri/jalan', requireRole('admin'), geometriJalan);
    app.use('/api/admin/geometri', requireRole('admin'), geometriJalan); // alamat lama (jalan)
    app.use('/iserver', iserverProxy({
      iserverUrl: config.iserver.url,
      tokenManager,
      logger,
    }));
  }

  app.use('/api', notFound);

  // Produksi: Express juga melayani hasil build web (npm run build di folder web).
  if (config.nodeEnv === 'production') {
    app.use(express.static(webDist, { index: false, maxAge: '7d', immutable: true }));
    app.get(/^(?!\/(api|iserver)\/).*/, (req, res) => res.sendFile(path.join(webDist, 'index.html'), { maxAge: 0 }));
  }

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

/** Sumber geometri: iServer (WFS, cadangan REST Data Service) atau file GeoJSON contoh. */
function createGeoSources({ config, pool, tokenManager, geoRuasFile, geoSaluranFile, logger, fetchFn = fetch }) {
  const geo = config.geo ?? { source: 'file' };
  if (geo.source !== 'iserver') return { ruas: createGeoSource(geoRuasFile), saluran: geoSaluranFile ? createGeoSource(geoSaluranFile) : kosong };
  // nama kab/kota di iServer (mis. "Kota Makassar") → kode BPS dari tabel kab_kota (dipakai filter kabupaten)
  const getContext = async () => {
    const rows = (await pool.query('SELECT kode, nama FROM kab_kota')).rows;
    return { kabKode: Object.fromEntries(rows.map((r) => [r.nama.toLowerCase(), r.kode])) };
  };
  const common = { url: config.iserver.url, service: geo.service, datasource: geo.datasource,
    tokenManager, ttlMs: geo.cacheMs, getContext, logger, fetchFn };
  const ruasRest = createIserverFeatureSource({ ...common, dataset: geo.datasetJalan, mapProps: mapJalan });
  // 2026-12-11: garis jalan lewat WFS (layanan yang sama bisa diedit admin di QGIS/iDesktopX); REST jadi cadangan bila WFS gagal.
  const wfs = createWfsClient({ url: config.iserver.url, service: geo.service, wfsPath: geo.wfsPath ?? 'wfs100',
    typeName: `${geo.datasource}:${geo.datasetJalan}`, tokenManager, fetchFn, logger });
  const ruas = (geo.jalanVia ?? 'wfs') === 'wfs'
    ? createWfsFeatureSource({ wfs, mapProps: mapJalan, getContext, ttlMs: geo.cacheMs, cadangan: ruasRest, logger })
    : ruasRest;
  // Titik perkiraan untuk acuan admin di QGIS/iDesktopX (dataset titik di WFS yang sama, diisi SIMPRES).
  const wfsTitik = geo.datasetTitik
    ? createWfsClient({ url: config.iserver.url, service: geo.service, wfsPath: geo.wfsPath ?? 'wfs100',
      typeName: `${geo.datasource}:${geo.datasetTitik}`, tokenManager, fetchFn, logger })
    : null;
  // 2026-12-14: garis saluran irigasi lewat WFS dengan cara yang sama persis (cadangan REST).
  const saluranRest = createIserverFeatureSource({ ...common, dataset: geo.datasetIrigasi, mapProps: mapIrigasi });
  const wfsIrigasi = createWfsClient({ url: config.iserver.url, service: geo.service, wfsPath: geo.wfsPath ?? 'wfs100',
    typeName: `${geo.datasource}:${geo.datasetIrigasi}`, tokenManager, fetchFn, logger });
  const saluran = (geo.jalanVia ?? 'wfs') === 'wfs'
    ? createWfsFeatureSource({ wfs: wfsIrigasi, mapProps: mapIrigasi, getContext, ttlMs: geo.cacheMs, cadangan: saluranRest, logger })
    : saluranRest;
  return { wfs, wfsTitik, wfsIrigasi, ruas, saluran };
}
