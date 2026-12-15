import { simpanFoto, salinFotoLama } from './foto.js';
import { computeStatusRuas, gabung, DEFAULT_RULES } from './status.js';

/**
 * Sumber tunggal data ruas jalan (spec 2026-12-06 §7) dan saluran irigasi (spec 2026-12-14: irigasi sama persis dengan jalan).
 * Nilai berlaku = baris terbaru per (paket, ruas, periode).
 * Parameter `jenis`: 'jalan' | 'irigasi' | null (= semua). Saluran irigasi disimpan sebagai ruas ber-jenis 'irigasi',
 * Paket Daerah Irigasi sebagai paket ber-jenis 'irigasi'.
 */

export const JENIS = ['jalan', 'irigasi'];
/** Kondisi SQL untuk jenis paket (nilai dari daftar tetap, bukan dari input mentah). */
export const sqlJenis = (jenis, alias = 'p') => (jenis == null ? 'TRUE' : `${alias}.jenis = '${jenis === 'irigasi' ? 'irigasi' : 'jalan'}'`);
// Urutan paket alami: jalan dulu lalu irigasi, awalan kode, lalu nomor di akhir kode (PDI-2 sebelum PDI-10).
export const URUT_PAKET = (a = 'p') => `(${a}.jenis <> 'jalan'), regexp_replace(${a}.kode, '\\d+$', ''), substring(${a}.kode from '\\d+$')::int NULLS FIRST, ${a}.kode`;

const num = (v) => (v == null ? null : Number(v));
const bulat = (n) => (n == null ? null : Math.round(n * 100) / 100);
const iso = (d) => (d == null ? null : new Date(d).toISOString());
export const keBulan = (d) => (d == null ? null : (d instanceof Date ? d.toISOString() : String(d)).slice(0, 7));
export const keTanggal = (bulan) => `${bulan}-01`;

export async function getRules(pool) {
  const r = await pool.query("SELECT nilai FROM pengaturan WHERE kunci='status_rules'");
  return r.rows[0]?.nilai || DEFAULT_RULES;
}

/** Bulan yang punya realisasi (terbaru dulu); bila belum ada realisasi sama sekali, bulan yang punya rencana. */
export async function bulanTersedia(pool) {
  const q = async (t) => (await pool.query(`SELECT DISTINCT to_char(periode,'YYYY-MM') b FROM ${t} ORDER BY b DESC`)).rows.map((r) => r.b);
  const real = await q('realisasi_ruas');
  return real.length ? real : q('rencana_ruas');
}

// Nama pencatat: akun, "(impor data situs lama)", atau "(akun dihapus)".
// Dipakai dengan tabel ber-alias `x`/`y` dan join users ber-alias `xu`/`yu`.
const OLEH = (alias) => `COALESCE(${alias}u.nama, CASE WHEN ${alias}.sumber = 'impor_situs_lama' THEN '(impor data situs lama)'
  WHEN ${alias}.dibuat_oleh IS NULL THEN '(akun dihapus)' END)`;

/**
 * Semua ruas jalan (atau ruas paket tertentu) dengan rencana, realisasi, status, dan KAPAN terakhir diperbarui, pada `bulan`.
 * real = realisasi terbaru dengan periode ≤ bulan; ren = rencana untuk periode laporan itu
 * (belum pernah lapor → rencana terbaru dengan periode ≤ bulan).
 * *_diperbarui = waktu simpan (otomatis) baris yang dipakai; *_oleh = siapa yang menyimpan.
 * @returns {Promise<Array<object>>} RuasRow[]
 */
export async function listRuasJalan(pool, { bulan, kodeBergaris = new Set(), rules = DEFAULT_RULES, paketIds = null, jenis = 'jalan' }) {
  const { rows } = await pool.query(`
    WITH real AS (
      SELECT DISTINCT ON (paket_id, ruas_id) paket_id, ruas_id, periode, realisasi_fisik, dibuat_pada, dibuat_oleh, sumber
      FROM realisasi_ruas WHERE periode <= $1::date
      ORDER BY paket_id, ruas_id, periode DESC, dibuat_pada DESC, id DESC
    ), ren AS (
      SELECT DISTINCT ON (paket_id, ruas_id, periode) paket_id, ruas_id, periode, rencana_fisik, dibuat_pada, dibuat_oleh, sumber
      FROM rencana_ruas WHERE periode <= $1::date
      ORDER BY paket_id, ruas_id, periode, dibuat_pada DESC, id DESC
    )
    SELECT r.kode, r.nama, r.panjang_km, r.lat, r.lon, r.kelas, pr.urutan,
      p.id AS pid, p.kode AS pkode, p.nama AS pnama, p.jenis AS pjenis, k.kode AS kkode, k.nama AS knama,
      COALESCE(pr.kontraktor, p.kontraktor) AS kontraktor,
      to_char(x.periode, 'YYYY-MM') AS periode_laporan, x.realisasi_fisik AS real, x.dibuat_pada AS real_pada,
      ${OLEH('x')} AS real_oleh,
      y.rencana_fisik AS ren, to_char(y.periode, 'YYYY-MM') AS periode_rencana, y.dibuat_pada AS ren_pada,
      ${OLEH('y')} AS ren_oleh,
      ft.ids AS foto_ids, ft.periode AS foto_periode, ft.pada AS foto_pada
    FROM paket_ruas pr
    JOIN ruas r ON r.id = pr.ruas_id
    JOIN paket p ON p.id = pr.paket_id AND ${sqlJenis(jenis)}
    LEFT JOIN kab_kota k ON k.id = r.kab_kota_id
    LEFT JOIN real x ON x.paket_id = pr.paket_id AND x.ruas_id = pr.ruas_id
    LEFT JOIN users xu ON xu.id = x.dibuat_oleh
    LEFT JOIN LATERAL (
      SELECT * FROM ren z WHERE z.paket_id = pr.paket_id AND z.ruas_id = pr.ruas_id
        AND (x.periode IS NULL OR z.periode = x.periode)
      ORDER BY z.periode DESC LIMIT 1
    ) y ON true
    LEFT JOIN users yu ON yu.id = y.dibuat_oleh
    -- foto dokumentasi terakhir (2026-12-14): isian realisasi terbaru s.d. bulan ini yang berfoto (sama dengan panel ruas)
    LEFT JOIN LATERAL (
      SELECT array_agg(f.id ORDER BY f.urutan) AS ids, to_char(rr.periode, 'YYYY-MM') AS periode, rr.dibuat_pada AS pada
      FROM realisasi_ruas rr JOIN foto_realisasi f ON f.realisasi_id = rr.id
      WHERE rr.paket_id = pr.paket_id AND rr.ruas_id = pr.ruas_id AND rr.periode <= $1::date
      GROUP BY rr.id, rr.periode, rr.dibuat_pada
      ORDER BY rr.periode DESC, rr.dibuat_pada DESC, rr.id DESC LIMIT 1
    ) ft ON true
    WHERE ($2::int[] IS NULL OR p.id = ANY($2))
    ORDER BY ${URUT_PAKET()}, pr.urutan NULLS LAST, r.kode`, [keTanggal(bulan), paketIds]);
  return rows.map((x) => {
    const ren = num(x.ren);
    const real = num(x.real);
    return {
      kode: x.kode,
      nama: x.nama,
      jenis: x.pjenis,
      ...(x.kelas ? { kelas: x.kelas } : {}),
      paket: { id: x.pid, kode: x.pkode, nama: x.pnama },
      kab: x.kkode ? { kode: x.kkode, nama: x.knama } : null,
      panjang_km: num(x.panjang_km),
      kontraktor: x.kontraktor,
      ren,
      real,
      deviasi: ren != null && real != null ? bulat(real - ren) : null,
      periode_laporan: x.periode_laporan,
      periode_rencana: x.periode_rencana,
      real_diperbarui: iso(x.real_pada),
      real_oleh: x.real_pada ? x.real_oleh : null,
      ren_diperbarui: iso(x.ren_pada),
      ren_oleh: x.ren_pada ? x.ren_oleh : null,
      status: computeStatusRuas({ ren, real }, rules),
      ada_garis: kodeBergaris.has(x.kode),
      lat: x.lat,
      lon: x.lon,
      urutan: x.urutan,
      foto: x.foto_ids ? { ids: x.foto_ids.map(Number), periode: x.foto_periode, pada: iso(x.foto_pada) } : null,
    };
  });
}

/** Urutan "paling tertinggal dulu": deviasi terkecil di atas, ruas tanpa deviasi di bawah, lalu urutan paket. */
export const urutTerburuk = (a, b) => {
  const da = a.deviasi ?? Infinity;
  const db = b.deviasi ?? Infinity;
  return (da === db ? 0 : da < db ? -1 : 1) || (a.urutan ?? 1e9) - (b.urutan ?? 1e9);
};

/** Ringkasan satu paket + ruasnya. null bila paket tidak ada. */
export async function ringkasPaket(pool, id, { bulan, kodeBergaris, rules, jenis = 'jalan' }) {
  const p = (await pool.query(
    `SELECT id, kode, nama, jenis, kontraktor, nilai_kontrak, tahun_mulai, tahun_selesai, catatan FROM paket p WHERE id = $1 AND ${sqlJenis(jenis)}`, [id])).rows[0];
  if (!p) return null;
  const ruas = (await listRuasJalan(pool, { bulan, kodeBergaris, rules, paketIds: [id], jenis: null })).sort(urutTerburuk);
  const perStatus = {};
  for (const r of ruas) perStatus[r.status] = (perStatus[r.status] || 0) + 1;
  return { paket: { ...p, nilai_kontrak: num(p.nilai_kontrak) }, gabungan: gabung(ruas, rules), perStatus, ruas };
}

/** Riwayat rencana & realisasi satu ruas (semua paket), terbaru dulu. `pada` = waktu disimpan. null bila ruas tidak ada. */
/**
 * Aktivitas isian satu bulan (admin): setiap penyimpanan realisasi & rencana untuk periode `bulan`, terbaru dulu.
 * aksi = 'kirim' untuk isian pertama ruas itu di bulan itu, 'edit' untuk isian berikutnya (koreksi).
 */
export async function aktivitasBulan(pool, bulan, { jenis = 'jalan' } = {}) {
  const q = (t, kolom, ekstra) => `
    SELECT '${t === 'realisasi_ruas' ? 'realisasi' : 'rencana'}' jenis, p.jenis modul, x.id, x.paket_id, p.nama paket_nama, r.kode, r.nama,
      x.${kolom} nilai, x.dibuat_pada pada, ${OLEH('x')} oleh, xu.role peran, ${ekstra},
      row_number() OVER (PARTITION BY x.paket_id, x.ruas_id ORDER BY x.dibuat_pada, x.id) ke
    FROM ${t} x JOIN ruas r ON r.id = x.ruas_id JOIN paket p ON p.id = x.paket_id LEFT JOIN users xu ON xu.id = x.dibuat_oleh
    WHERE x.periode = $1::date AND ${sqlJenis(jenis)}`;
  const { rows } = await pool.query(`
    ${q('realisasi_ruas', 'realisasi_fisik', `x.alasan_koreksi alasan, x.catatan,
      (SELECT count(*)::int FROM foto_realisasi f WHERE f.realisasi_id = x.id) foto`)}
    UNION ALL
    ${q('rencana_ruas', 'rencana_fisik', 'x.alasan, NULL::text catatan, 0 foto')}
    ORDER BY pada DESC, id DESC`, [keTanggal(bulan)]);
  return rows.map((x) => ({
    jenis: x.jenis, modul: x.modul, id: Number(x.id), aksi: Number(x.ke) > 1 ? 'edit' : 'kirim',
    paket: { id: x.paket_id, nama: x.paket_nama }, ruas: { kode: x.kode, nama: x.nama },
    nilai: num(x.nilai), pada: iso(x.pada), oleh: x.oleh, peran: x.peran, alasan: x.alasan, catatan: x.catatan, foto: x.foto,
  }));
}

export async function riwayatRuas(pool, kode) {
  const ruas = (await pool.query('SELECT id FROM ruas WHERE kode = $1', [kode])).rows[0];
  if (!ruas) return null;
  const q = (t, kolom, ket) => pool.query(`
    SELECT x.id, x.paket_id, to_char(x.periode,'YYYY-MM') periode, x.${kolom} nilai, ${ket}, x.sumber,
      ${OLEH('x')} oleh,
      x.dibuat_pada pada
    FROM ${t} x LEFT JOIN users xu ON xu.id = x.dibuat_oleh
    WHERE x.ruas_id = $1 ORDER BY x.periode DESC, x.dibuat_pada DESC, x.id DESC`, [ruas.id]); // urutan bulan terbaru dulu dipakai form IsiRealisasi
  const [ren, real] = await Promise.all([
    q('rencana_ruas', 'rencana_fisik', 'x.alasan'),
    q('realisasi_ruas', 'realisasi_fisik', `x.catatan, x.alasan_koreksi,
      (SELECT coalesce(array_agg(f.id ORDER BY f.urutan), '{}') FROM foto_realisasi f WHERE f.realisasi_id = x.id) foto`),
  ]);
  const ubah = (r) => ({ ...r, id: Number(r.id), nilai: num(r.nilai), pada: iso(r.pada), ...(r.foto ? { foto: r.foto.map(Number) } : {}) });
  return { rencana: ren.rows.map(ubah), realisasi: real.rows.map(ubah) };
}

/**
 * Kurva S gabungan per bulan (rata-rata biasa): rencana bulan itu (tidak dibawa maju),
 * realisasi terbaru ≤ bulan itu (dibawa maju).
 */
export async function kurvaS(pool, { paketId = null, kab = null, rules = DEFAULT_RULES, jenis = 'jalan' } = {}) {
  const filter = `JOIN paket p ON p.id = t.paket_id AND ${sqlJenis(jenis)}
    JOIN ruas r ON r.id = t.ruas_id LEFT JOIN kab_kota k ON k.id = r.kab_kota_id
    WHERE ($1::int IS NULL OR t.paket_id = $1) AND ($2::text IS NULL OR k.kode = $2)`;
  const ambil = (tabel, kolom) => pool.query(`
    SELECT DISTINCT ON (t.paket_id, t.ruas_id, t.periode) t.paket_id || ':' || t.ruas_id AS kunci,
      to_char(t.periode,'YYYY-MM') periode, t.${kolom} nilai
    FROM ${tabel} t ${filter}
    ORDER BY t.paket_id, t.ruas_id, t.periode, t.dibuat_pada DESC, t.id DESC`, [paketId, kab]);
  const [ren, real] = await Promise.all([ambil('rencana_ruas', 'rencana_fisik'), ambil('realisasi_ruas', 'realisasi_fisik')]);
  const bulan = [...new Set([...ren.rows, ...real.rows].map((x) => x.periode))].sort();
  const kunci = [...new Set([...ren.rows, ...real.rows].map((x) => x.kunci))];
  const renMap = new Map(ren.rows.map((x) => [`${x.kunci}|${x.periode}`, num(x.nilai)]));
  const realPer = {};
  for (const x of real.rows) (realPer[x.kunci] ??= []).push([x.periode, num(x.nilai)]); // urut naik per kunci
  return bulan.map((b) => {
    const list = kunci.map((k) => {
      const riwayat = realPer[k] ?? [];
      let realNilai = null;
      for (const [p, v] of riwayat) if (p <= b) realNilai = v;
      return { ren: renMap.get(`${k}|${b}`) ?? null, real: realNilai };
    });
    const g = gabung(list, rules);
    return { periode: b, ren: g.ren, real: g.real, jumlah: g.jumlah };
  }).filter((x) => x.jumlah > 0);
}

/** Ruas di paket yang ditugaskan (admin: semua paket jalan), dikelompokkan per paket, dengan tanda sudah diisi `bulan`. */
export async function ruasSaya(pool, user, { bulan, kodeBergaris, rules, jenis = 'jalan' }) {
  const paketIds = user.role === 'admin'
    ? (await pool.query(`SELECT id FROM paket p WHERE ${sqlJenis(jenis)}`)).rows.map((r) => r.id)
    : (await pool.query(`SELECT t.paket_id FROM penugasan t JOIN paket p ON p.id = t.paket_id WHERE t.user_id = $1 AND ${sqlJenis(jenis)}`,
      [user.id])).rows.map((r) => r.paket_id);
  if (!paketIds.length) return [];
  const ruas = await listRuasJalan(pool, { bulan, kodeBergaris, rules, paketIds, jenis });
  // Isian bulan ini per ruas: 1 isian = "terkirim", >1 = "diedit" (koreksi menambah baris baru, yang lama tetap tersimpan).
  const urutBaru = 'ORDER BY x.dibuat_pada DESC, x.id DESC';
  const isian = new Map((await pool.query(
    `SELECT x.paket_id || ':' || r.kode k, count(*)::int jumlah, min(x.dibuat_pada) pertama, max(x.dibuat_pada) terakhir,
       (array_agg(${OLEH('x')} ${urutBaru}))[1] oleh,
       (array_agg(x.realisasi_fisik ${urutBaru}))[1] nilai,
       (array_agg(x.alasan_koreksi ${urutBaru}))[1] alasan,
       (array_agg((SELECT count(*)::int FROM foto_realisasi f WHERE f.realisasi_id = x.id) ${urutBaru}))[1] foto
     FROM realisasi_ruas x JOIN ruas r ON r.id = x.ruas_id LEFT JOIN users xu ON xu.id = x.dibuat_oleh
     WHERE x.periode = $1::date AND x.paket_id = ANY($2) GROUP BY 1`, [keTanggal(bulan), paketIds])).rows
    .map((x) => [x.k, { jumlah: x.jumlah, status: x.jumlah > 1 ? 'diedit' : 'terkirim', pertama: iso(x.pertama), terakhir: iso(x.terakhir),
      oleh: x.oleh, nilai: num(x.nilai), alasan: x.alasan, foto: x.foto }]));
  const per = new Map();
  for (const r of ruas) {
    if (!per.has(r.paket.id)) per.set(r.paket.id, { ...r.paket, jenis: r.jenis, ruas: [] });
    const i = isian.get(`${r.paket.id}:${r.kode}`) ?? null;
    per.get(r.paket.id).ruas.push({ ...r, sudah_diisi: !!i, isian_bulan: i });
  }
  return [...per.values()];
}

// ── Tulis (spec §7–8): append-only, dalam transaksi, tercatat di audit_log ──

const ZONA_WITA_MS = 8 * 3600 * 1000;

/** Bulan berjalan (WITA) dan bulan sebelumnya, format YYYY-MM. */
export function jendelaBulan(now) {
  const d = new Date(now.getTime() + ZONA_WITA_MS);
  const ini = d.toISOString().slice(0, 7);
  const lalu = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
  return [ini, lalu];
}

/** Cari pasangan paket–ruas (jenis paket sesuai, null = jenis apa pun); null bila ruas tidak ada di paket itu. */
async function pasangan(c, paketId, kode, jenis = 'jalan') {
  return (await c.query(
    `SELECT pr.paket_id, pr.ruas_id FROM paket_ruas pr JOIN ruas r ON r.id = pr.ruas_id
     JOIN paket p ON p.id = pr.paket_id AND ${sqlJenis(jenis)} WHERE pr.paket_id = $1 AND r.kode = $2`, [paketId, kode])).rows[0] ?? null;
}

async function transaksi(pool, fn) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const hasil = await fn(c);
    await c.query('COMMIT');
    return hasil;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

/**
 * Simpan realisasi kumulatif satu ruas. Melempar {code} 'FORBIDDEN' | 'NOT_FOUND' | 'ALASAN_WAJIB' (lihat routes/progres.js).
 * @param {{paket_id:number, ruas_kode:string, periode:string, realisasi_fisik:number, catatan?:string, alasan_koreksi?:string}} b
 */
export async function simpanRealisasi(pool, user, b, ip) {
  return transaksi(pool, async (c) => {
    if (user.role !== 'admin') {
      const tugas = await c.query('SELECT 1 FROM penugasan WHERE user_id = $1 AND paket_id = $2', [user.id, b.paket_id]);
      if (!tugas.rowCount) throw Object.assign(new Error('forbidden'), { code: 'FORBIDDEN' });
    }
    const pr = await pasangan(c, b.paket_id, b.ruas_kode, b.jenis === undefined ? 'jalan' : b.jenis);
    if (!pr) throw Object.assign(new Error('not found'), { code: 'NOT_FOUND' });
    const tgl = keTanggal(b.periode);
    const sudah = (await c.query('SELECT 1 FROM realisasi_ruas WHERE paket_id=$1 AND ruas_id=$2 AND periode=$3',
      [pr.paket_id, pr.ruas_id, tgl])).rowCount > 0;
    const sebelum = (await c.query(
      `SELECT realisasi_fisik FROM realisasi_ruas WHERE paket_id=$1 AND ruas_id=$2 AND periode < $3
       ORDER BY periode DESC, dibuat_pada DESC, id DESC LIMIT 1`, [pr.paket_id, pr.ruas_id, tgl])).rows[0];
    const turun = sebelum != null && b.realisasi_fisik < Number(sebelum.realisasi_fisik);
    // Mengedit isian bulan yang sama wajib alasan. Nilai lebih kecil dari bulan sebelumnya boleh, asal dikonfirmasi pengisi.
    if (sudah && !b.alasan_koreksi?.trim()) throw Object.assign(new Error('alasan'), { code: 'ALASAN_WAJIB' });
    if (turun && !b.konfirmasi_turun) throw Object.assign(new Error('konfirmasi'), { code: 'KONFIRMASI_TURUN' });
    const baru = await c.query(
      `INSERT INTO realisasi_ruas (paket_id, ruas_id, periode, realisasi_fisik, catatan, alasan_koreksi, dibuat_oleh)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [pr.paket_id, pr.ruas_id, tgl, b.realisasi_fisik, b.catatan?.trim() || null, b.alasan_koreksi?.trim() || null, user.id]);
    const realisasiId = baru.rows[0].id;
    const foto = b.foto ?? [];
    const lama = await salinFotoLama(c, realisasiId, b.foto_lama ?? [], { paketId: pr.paket_id, ruasId: pr.ruas_id });
    await simpanFoto(c, realisasiId, foto, lama + 1);
    await c.query(
      "INSERT INTO audit_log (user_id, aksi, objek, objek_id, data, ip) VALUES ($1,'realisasi_ruas','ruas',$2,$3,$4)",
      [user.id, b.ruas_kode, { paket_id: b.paket_id, periode: b.periode, nilai: b.realisasi_fisik, koreksi: sudah, turun, foto: foto.length, foto_lama: lama }, ip]);
    return Number(realisasiId);
  });
}

/** Simpan rencana kumulatif satu sel (admin). Mengubah sel yang sudah berisi wajib alasan. */
export async function simpanRencana(pool, user, b, ip) {
  return transaksi(pool, async (c) => {
    const pr = await pasangan(c, b.paket_id, b.ruas_kode, b.jenis === undefined ? 'jalan' : b.jenis);
    if (!pr) throw Object.assign(new Error('not found'), { code: 'NOT_FOUND' });
    const tgl = keTanggal(b.periode);
    const sudah = (await c.query('SELECT 1 FROM rencana_ruas WHERE paket_id=$1 AND ruas_id=$2 AND periode=$3',
      [pr.paket_id, pr.ruas_id, tgl])).rowCount > 0;
    if (sudah && !b.alasan?.trim()) throw Object.assign(new Error('alasan'), { code: 'ALASAN_WAJIB' });
    await c.query(
      'INSERT INTO rencana_ruas (paket_id, ruas_id, periode, rencana_fisik, alasan, dibuat_oleh) VALUES ($1,$2,$3,$4,$5,$6)',
      [pr.paket_id, pr.ruas_id, tgl, b.rencana_fisik, b.alasan?.trim() || null, user.id]);
    await c.query(
      "INSERT INTO audit_log (user_id, aksi, objek, objek_id, data, ip) VALUES ($1,'rencana_ruas','ruas',$2,$3,$4)",
      [user.id, b.ruas_kode, { paket_id: b.paket_id, periode: b.periode, nilai: b.rencana_fisik, revisi: sudah }, ip]);
  });
}
