// Aturan status paket (DBD §3). Fungsi murni: tidak bergantung Express/pg.
export const DEFAULT_RULES = {
  selesai_jika_realisasi_gte: 100,
  terlambat_jika_deviasi_lt: 0,
  kritis_jika_deviasi_lt: -10,
};

export const STATUS_ORDER = ['kritis', 'terlambat', 'belum_ada_data', 'sesuai', 'selesai']; // terburuk dulu

/** @param {{rencana: number|string, realisasi: number|string} | null} p */
export function computeStatus(p, rules = DEFAULT_RULES) {
  if (!p || p.realisasi == null || p.rencana == null) return 'belum_ada_data';
  const rencana = Number(p.rencana);
  const realisasi = Number(p.realisasi);
  if (realisasi >= rules.selesai_jika_realisasi_gte) return 'selesai';
  const deviasi = realisasi - rencana;
  if (deviasi < rules.kritis_jika_deviasi_lt) return 'kritis';
  if (deviasi < rules.terlambat_jika_deviasi_lt) return 'terlambat';
  return 'sesuai';
}

/** Status terburuk dari beberapa paket pada satu ruas. */
export function worstStatus(list) {
  if (!list.length) return 'belum_ada_data';
  return list.reduce((a, b) => (STATUS_ORDER.indexOf(b) < STATUS_ORDER.indexOf(a) ? b : a));
}

// ── Jalan: status per ruas. Irigasi masih memakai computeStatus/STATUS_ORDER di atas. ──
// 2026-12-07 (keputusan Della): status jalan = TAHAP pekerjaan, dihitung dari realisasi saja:
//   belum_mulai (realisasi kosong/0) · dikerjakan (0 < realisasi < 100) · selesai (≥ 100).
// "Sesuai jadwal / Terlambat / Kritis" dihapus karena ambangnya belum disepakati klien;
// ketertinggalan dari rencana ditampilkan sebagai angka DEVIASI (realisasi − rencana), bukan status.

export const STATUS_ORDER_RUAS = ['belum_mulai', 'dikerjakan', 'selesai'];

const angka = (v) => (v == null || v === '' ? null : Number(v));
const bulat = (n) => Math.round(n * 100) / 100;

/** Status satu ruas dari realisasi kumulatif (%). `ren` diterima tapi tidak memengaruhi status. */
export function computeStatusRuas({ real }, rules = DEFAULT_RULES) {
  const x = angka(real);
  if (x == null || x <= 0) return 'belum_mulai';
  if (x >= rules.selesai_jika_realisasi_gte) return 'selesai';
  return 'dikerjakan';
}

/** Ruas yang ikut rata-rata: rencana & realisasi sama-sama terisi, dan tidak keduanya 0. */
export const ikutRataRata = (x) => {
  const r = angka(x.ren);
  const y = angka(x.real);
  return r != null && y != null && !(r === 0 && y === 0);
};

/** Gabungan rata-rata biasa dari ruas yang punya angka. */
export function gabung(list, rules = DEFAULT_RULES) {
  const ikut = list.filter(ikutRataRata);
  if (!ikut.length) return { ren: null, real: null, deviasi: null, status: 'belum_mulai', jumlah: 0 };
  const rata = (k) => bulat(ikut.reduce((a, x) => a + angka(x[k]), 0) / ikut.length);
  const ren = rata('ren');
  const real = rata('real');
  return { ren, real, deviasi: bulat(real - ren), status: computeStatusRuas({ real }, rules), jumlah: ikut.length };
}
