import { z } from 'zod';

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  SESSION_SECRET: z.string({ error: 'SESSION_SECRET wajib diisi' }).min(32, 'SESSION_SECRET minimal 32 karakter'),
  DATABASE_URL: z.string({ error: 'DATABASE_URL wajib diisi' }).min(1, 'DATABASE_URL wajib diisi'),
  ISERVER_URL: z.url({ error: 'ISERVER_URL wajib berupa URL' }),
  ISERVER_USER: z.string({ error: 'ISERVER_USER wajib diisi' }).min(1, 'ISERVER_USER wajib diisi'),
  ISERVER_PASSWORD: z.string({ error: 'ISERVER_PASSWORD wajib diisi' }).min(1, 'ISERVER_PASSWORD wajib diisi'),
  ISERVER_CLIENT_TYPE: z.string().default('RequestIP'),
  ISERVER_TOKEN_MINUTES: z.coerce.number().int().min(10).default(60),
  SEED_ADMIN_PASSWORD: z.string().optional(),
  SEED_ADMIN_SM_PASSWORD: z.string().optional(), // akun admin_sm (administrator sistem, SuperMap)
  // Sumber geometri peta: 'iserver' (REST Data Service) atau 'file' (GeoJSON contoh, dipakai test)
  GEO_SOURCE: z.enum(['iserver', 'file']).default('iserver'),
  ISERVER_DATA_SERVICE: z.string().regex(/^[\w-]+$/, 'ISERVER_DATA_SERVICE hanya huruf/angka/_/-').default('simpres_pg'),
  ISERVER_DATASOURCE: z.string().regex(/^[\w-]+$/, 'ISERVER_DATASOURCE hanya huruf/angka/_/-').default('simpres'),
  ISERVER_DATASET_JALAN: z.string().regex(/^[\w-]+$/).default('line_jalan'),
  ISERVER_DATASET_IRIGASI: z.string().regex(/^[\w-]+$/).default('line_irigasi'),
  GEO_CACHE_SECONDS: z.coerce.number().int().min(0).default(300),
  // 2026-12-11: garis jalan (dan sejak 2026-12-14 garis saluran irigasi) dibaca lewat WFS (default) atau REST Data Service lama.
  // Penulisan garis (admin) selalu lewat WFS-T.
  ISERVER_JALAN_VIA: z.enum(['wfs', 'rest']).default('wfs'),
  ISERVER_WFS: z.string().regex(/^[\w-]+$/, 'ISERVER_WFS hanya huruf/angka/_/-').default('wfs100'),
  // Dataset titik perkiraan (ruas tanpa garis) di layanan WFS yang sama, diisi & dijaga SIMPRES. Kosongkan untuk mematikan.
  ISERVER_DATASET_TITIK: z.string().regex(/^[\w-]*$/, 'ISERVER_DATASET_TITIK hanya huruf/angka/_/-').default('titik_perkiraan_jalan'),
  // 2026-12-14: titik perkiraan saluran irigasi (dibaca seed irigasi; acuan admin di QGIS/iDesktopX).
  ISERVER_DATASET_TITIK_IRIGASI: z.string().regex(/^[\w-]*$/, 'ISERVER_DATASET_TITIK_IRIGASI hanya huruf/angka/_/-').default('titik_perkiraan_irigasi'),
});

/** Membaca & memvalidasi variabel lingkungan. Melempar Error yang menyebut nama variabel yang bermasalah. */
export function loadConfig(env = process.env) {
  const r = schema.safeParse(env);
  if (!r.success) {
    const lines = r.error.issues.map((i) => `- ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Konfigurasi .env tidak valid:\n${lines.join('\n')}`);
  }
  const e = r.data;
  return {
    port: e.PORT,
    nodeEnv: e.NODE_ENV,
    sessionSecret: e.SESSION_SECRET,
    databaseUrl: e.DATABASE_URL,
    iserver: {
      url: e.ISERVER_URL.replace(/\/+$/, ''),
      user: e.ISERVER_USER,
      password: e.ISERVER_PASSWORD,
      clientType: e.ISERVER_CLIENT_TYPE,
      tokenMinutes: e.ISERVER_TOKEN_MINUTES,
    },
    geo: {
      source: e.GEO_SOURCE,
      service: e.ISERVER_DATA_SERVICE,
      datasource: e.ISERVER_DATASOURCE,
      datasetJalan: e.ISERVER_DATASET_JALAN,
      datasetIrigasi: e.ISERVER_DATASET_IRIGASI,
      cacheMs: e.GEO_CACHE_SECONDS * 1000,
      jalanVia: e.ISERVER_JALAN_VIA,
      wfsPath: e.ISERVER_WFS,
      datasetTitik: e.ISERVER_DATASET_TITIK,
      datasetTitikIrigasi: e.ISERVER_DATASET_TITIK_IRIGASI,
    },
    seedAdminPassword: e.SEED_ADMIN_PASSWORD,
    seedAdminSmPassword: e.SEED_ADMIN_SM_PASSWORD,
  };
}
