import { Router } from 'express';
import { z } from 'zod';
import { ApiError } from '../util/errors.js';
import { requireRole } from '../auth/middleware.js';
import { muatKisi, keCsvLebar, bacaCsv, periksa, simpanBatch, riwayatRencana } from '../services/rencanaBatch.js';
import { ambilFoto, bacaFoto, MAKS_FOTO } from '../services/foto.js';
import { asalTab } from '../realtime/perubahan.js';
import { bulanTersedia, getRules, kurvaS, listRuasJalan, riwayatRuas, ringkasPaket, ruasSaya, aktivitasBulan, keBulan, jendelaBulan, simpanRealisasi, simpanRencana, sqlJenis } from '../services/progres.js';

const POLA_BULAN = /^\d{4}-(0[1-9]|1[0-2])$/;
const persen = (label) => z.coerce.number({ error: `${label} harus angka` }).min(0, `${label} minimal 0`).max(100, `${label} maksimal 100`);
const teks = z.string().max(500, 'Teks maksimal 500 karakter').optional().nullable();
const dasar = { paket_id: z.coerce.number().int(), ruas_kode: z.string().min(1), periode: z.string().regex(POLA_BULAN, 'Format bulan harus YYYY-MM') };
const bodyRealisasi = z.object({ ...dasar, realisasi_fisik: persen('Realisasi'), catatan: teks, alasan_koreksi: teks,
  foto: z.array(z.string(), { error: 'Format foto tidak valid' }).optional().nullable(), // data URL baru, dicek di services/foto.js
  foto_lama: z.array(z.number().int().positive(), { error: 'Format foto tidak valid' }).max(MAKS_FOTO).optional().nullable(), // id foto isian sebelumnya yang dipertahankan
  konfirmasi_turun: z.boolean().optional() });
const bodyRencana = z.object({ ...dasar, rencana_fisik: persen('Rencana'), alasan: teks });

function parse(schema, body) {
  const r = schema.safeParse(body ?? {});
  if (!r.success) throw new ApiError(400, 'INVALID_INPUT', r.error.issues[0]?.message || 'Data tidak lengkap');
  return r.data;
}

/** Sebutan satuan per jenis: jalan = ruas, irigasi = saluran (spec 2026-12-14). */
export const SEBUTAN = { jalan: 'Ruas', irigasi: 'Saluran', semua: 'Ruas/saluran' };

const pesan = (L) => ({
  FORBIDDEN: [403, `${L} ini bukan bagian paket yang ditugaskan kepada Anda`],
  NOT_FOUND: [404, `${L} tidak ditemukan di paket ini`],
  KONFIRMASI_TURUN: [409, 'Nilai lebih kecil dari realisasi bulan sebelumnya. Pastikan nilainya benar lalu konfirmasi.'],
  FOTO_LAMA_TIDAK_ADA: [400, `Foto lama tidak ditemukan pada ${L.toLowerCase()} ini. Muat ulang halaman lalu coba lagi.`],
});

/** Ubah error layanan ({code}) menjadi ApiError berpesan Indonesia. */
function terjemah(e, pesanAlasan, L = 'Ruas') {
  if (e.code === 'ALASAN_WAJIB') return new ApiError(400, 'ALASAN_WAJIB', pesanAlasan);
  const P = pesan(L);
  if (P[e.code]) return new ApiError(P[e.code][0], e.code, P[e.code][1]);
  return e;
}

/** GET /api/meta: { contoh } = apakah database memuat DATA CONTOH (untuk label di layar). */
export const metaHandler = (pool) => async (req, res) => {
  const x = await pool.query("SELECT EXISTS (SELECT 1 FROM paket WHERE catatan = 'DATA CONTOH') AS contoh");
  res.json({ contoh: x.rows[0].contoh });
};

/** /api/jalan/*: router progres untuk ruas jalan (nama lama, dipakai test). */

/**
 * Router progres satu jenis (spec 2026-12-14): dipasang di /api/jalan (jenis 'jalan'), /api/irigasi ('irigasi'),
 * /api/semua (null = jalan + irigasi). Isinya sama persis untuk ketiganya. Dipasang di belakang requireLogin.
 * @param {{pool: import('pg').Pool, getGeo: () => Promise<object>, jenis?: 'jalan'|'irigasi'|null, logger?: object, now?: () => Date}} deps
 */
export function progresRouter({ pool, getGeo, jenis = 'jalan', logger, now = () => new Date(), umumkan = async () => {} }) {
  const r = Router();
  const L = SEBUTAN[jenis ?? 'semua'];

  const kodeBergaris = async () => {
    try {
      const fc = await getGeo();
      return new Set(fc.features.map((f) => f.properties?.KODE_RUAS).filter(Boolean));
    } catch (e) {
      logger?.error?.(e);
      return new Set(); // iServer gagal: data tetap tampil, semua ruas dianggap tanpa garis
    }
  };

  /** bulan dari query, atau laporan terakhir, atau bulan berjalan. */
  const bacaBulan = async (req) => {
    const q = req.query.bulan;
    if (q != null && q !== '') {
      if (!POLA_BULAN.test(q)) throw new ApiError(400, 'INVALID_INPUT', 'Format bulan harus YYYY-MM');
      return q;
    }
    return (await bulanTersedia(pool))[0] ?? keBulan(now());
  };

  const konteks = async (req) => {
    const [bulan, kode, rules] = await Promise.all([bacaBulan(req), kodeBergaris(), getRules(pool)]);
    return { bulan, kodeBergaris: kode, rules, jenis };
  };

  r.get('/ruas', async (req, res) => {
    const k = await konteks(req);
    const [ruas, tersedia] = await Promise.all([listRuasJalan(pool, k), bulanTersedia(pool)]);
    res.json({ bulan: k.bulan, bulanTersedia: tersedia, ruas });
  });

  r.get('/paket/:id', async (req, res) => {
    const id = Number(req.params.id);
    const hasil = Number.isInteger(id) ? await ringkasPaket(pool, id, await konteks(req)) : null;
    if (!hasil) throw new ApiError(404, 'NOT_FOUND', 'Paket tidak ditemukan');
    res.json(hasil);
  });

  r.get('/ruas/:kode/riwayat', async (req, res) => {
    const hasil = await riwayatRuas(pool, req.params.kode);
    if (!hasil) throw new ApiError(404, 'NOT_FOUND', `${L} tidak ditemukan`);
    res.json(hasil);
  });

  /** Foto dokumentasi realisasi (semua peran yang login boleh melihat, sama seperti riwayat). */
  r.get('/foto/:id', async (req, res) => {
    const f = await ambilFoto(pool, req.params.id);
    if (!f) throw new ApiError(404, 'NOT_FOUND', 'Foto tidak ditemukan');
    res.set('content-type', f.mime);
    res.set('cache-control', 'private, max-age=604800, immutable'); // foto tidak pernah diubah
    res.send(f.data);
  });

  r.get('/kurva', async (req, res) => {
    const paketId = req.query.paket ? Number(req.query.paket) : null;
    if (paketId != null && !Number.isInteger(paketId)) throw new ApiError(400, 'INVALID_INPUT', 'Paket tidak valid');
    const kab = /^\d{4}$/.test(req.query.kab ?? '') ? req.query.kab : null;
    res.json(await kurvaS(pool, { paketId, kab, rules: await getRules(pool), jenis }));
  });

  /** Riwayat isian (admin): siapa mengirim/mengedit realisasi & rencana pada bulan itu. */
  r.get('/aktivitas', requireRole('admin'), async (req, res) => {
    const bulan = await bacaBulan(req);
    res.json({ bulan, entri: await aktivitasBulan(pool, bulan, { jenis }) });
  });

  r.get('/ruas-saya', requireRole('pengawas', 'admin'), async (req, res) => {
    const k = await konteks(req);
    res.json({ bulan: k.bulan, paket: await ruasSaya(pool, req.user, k) });
  });

  const kirimRuas = async (req, res, b) => {
    const [kode, rules] = await Promise.all([kodeBergaris(), getRules(pool)]);
    const ruas = (await listRuasJalan(pool, { bulan: b.periode, kodeBergaris: kode, rules, paketIds: [b.paket_id], jenis }))
      .find((x) => x.kode === b.ruas_kode);
    res.status(201).json({ ruas });
    return ruas;
  };

  /** 2026-12-16: kabar seketika (SSE) ke layar lain setelah realisasi/rencana tersimpan. Ringkasan saja, bukan data lengkap. */
  const kabarIsian = (req, tipe, b, ruas, nilai) => umumkan({
    tipe, jenis: ruas?.jenis ?? jenis ?? 'jalan', kode: b.ruas_kode, nama: ruas?.nama ?? b.ruas_kode,
    paket_id: b.paket_id, paket_nama: ruas?.paket?.nama ?? null, periode: b.periode, nilai, status: ruas?.status ?? null,
    oleh: req.user.nama, oleh_id: req.user.id, asal: asalTab(req),
  });

  r.post('/realisasi', requireRole('pengawas', 'admin'), async (req, res) => {
    const b = parse(bodyRealisasi, req.body);
    if (!jendelaBulan(now()).includes(b.periode)) throw new ApiError(400, 'PERIODE_DITOLAK', 'Hanya bulan ini dan bulan lalu yang bisa diisi');
    try {
      b.foto = bacaFoto(b.foto);
    } catch (e) {
      throw new ApiError(400, e.code, e.message);
    }
    b.foto_lama = [...new Set(b.foto_lama ?? [])];
    if (b.foto.length + b.foto_lama.length > MAKS_FOTO) throw new ApiError(400, 'FOTO_TIDAK_VALID', `Foto maksimal ${MAKS_FOTO}`);
    try {
      await simpanRealisasi(pool, req.user, { ...b, jenis }, req.ip);
    } catch (e) {
      throw terjemah(e, 'Isi alasan koreksi: bulan ini sudah pernah diisi', L);
    }
    await kabarIsian(req, 'realisasi', b, await kirimRuas(req, res, b), b.realisasi_fisik);
  });

  r.post('/rencana', requireRole('admin'), async (req, res) => {
    const b = parse(bodyRencana, req.body);
    try {
      await simpanRencana(pool, req.user, { ...b, jenis }, req.ip);
    } catch (e) {
      throw terjemah(e, 'Isi alasan perubahan rencana (mis. Adendum 1)', L);
    }
    await kabarIsian(req, 'rencana', b, await kirimRuas(req, res, b), b.rencana_fisik);
  });

  // ── Admin: rencana per batch (2026-12-15) — pilih paket → ubah (edit langsung / CSV) → periksa → yakin simpan → riwayat ──
  const pilihPaket = (q) => (q === 'semua' ? 'semua' : String(q ?? '').split(',').filter(Boolean));
  const isianBatch = z.object({
    cara: z.enum(['edit', 'csv'], { error: 'Cara tidak dikenal' }),
    csv: z.string().max(2_000_000).optional(),
    baris: z.array(z.object({ paket_id: z.number().int(), kode: z.string().min(1), periode: z.string().regex(/^\d{4}-\d{2}$/), nilai: z.number().min(0).max(100) }))
      .max(20000).optional(),
    alasan: z.string().trim().max(300).optional().nullable(),
  });
  const bacaIsian = (b) => {
    if (b.cara === 'csv') {
      if (!b.csv) throw new ApiError(400, 'CSV_KOSONG', 'Unggah berkas CSV dulu');
      return bacaCsv(b.csv);
    }
    return { baris: (b.baris ?? []).map((x, i) => ({ ...x, no: i + 1 })), galat: [] };
  };

  r.get('/rencana/kisi', requireRole('admin'), async (req, res) => {
    res.json({ paket: await muatKisi(pool, { pilih: pilihPaket(req.query.paket), jenis }) });
  });

  r.get('/rencana/template-batch.csv', requireRole('admin'), async (req, res) => {
    const kisi = await muatKisi(pool, { pilih: pilihPaket(req.query.paket), jenis });
    if (!kisi.length) throw new ApiError(404, 'NOT_FOUND', 'Paket tidak ditemukan');
    const nama = kisi.length === 1 ? kisi[0].kode : req.query.paket === 'semua' ? 'semua-paket' : `${kisi.length}-paket`;
    res.set('content-type', 'text/csv; charset=utf-8');
    res.set('content-disposition', `attachment; filename="rencana-${nama}.csv"`);
    res.send(keCsvLebar(kisi));
  });

  r.post('/rencana/periksa', requireRole('admin'), async (req, res) => {
    const b = parse(isianBatch, req.body);
    const { baris, galat } = bacaIsian(b);
    res.json(await periksa(pool, { baris, galat, jenis }));
  });

  r.post('/rencana/simpan', requireRole('admin'), async (req, res) => {
    const b = parse(isianBatch, req.body);
    const { baris, galat } = bacaIsian(b);
    let hasil;
    try {
      hasil = await simpanBatch(pool, req.user, { baris, galat, cara: b.cara, alasan: b.alasan, jenis, ip: req.ip });
    } catch (e) {
      if (e.galat) return res.status(400).json({ error: { code: e.code, message: e.message }, galat: e.galat });
      throw e;
    }
    res.status(201).json(hasil);
    if (hasil?.disimpan > 0) {
      await umumkan({ tipe: 'rencana_batch', jenis: jenis ?? 'semua', jumlah: hasil.disimpan,
        paket_ids: [...new Set(baris.map((x) => x.paket_id))].slice(0, 60).join(','), oleh: req.user.nama, oleh_id: req.user.id, asal: asalTab(req) });
    }
  });

  r.get('/rencana/riwayat', requireRole('admin'), async (req, res) => {
    const batas = Math.min(Math.max(Number(req.query.batas) || 30, 1), 200);
    res.json({ riwayat: await riwayatRencana(pool, { jenis, batas }) });
  });

  return r;
}
