/**
 * Rencana per batch (2026-12-15): admin memilih semua paket atau beberapa paket, mengubah rencana (edit langsung di aplikasi
 * atau lewat CSV/Excel), MEMERIKSA pratinjau perubahan, lalu menyimpan setelah yakin. Riwayat semua perubahan rencana
 * (termasuk sebelum ada batch) bisa ditampilkan per kelompok simpanan.
 *
 * Format CSV "lebar" (satu baris per ruas/saluran, satu kolom per bulan) supaya mudah diedit di Excel:
 *   paket;kode;nama;2025-01 (%);2025-02 (%);…;alasan
 * Sel kosong = tidak diubah. Format lama "panjang" (kode_ruas;periode;rencana_fisik;alasan) tetap diterima.
 */
import { ApiError } from '../util/errors.js';
import { sqlJenis, URUT_PAKET } from './progres.js';
import { parseRencanaCsv } from './imporRencana.js';

const KOLOM_BULAN = /^(\d{4})-(\d{2})(?:\s*\(%\))?$/;
const bulanPaket = (p) => {
  const out = [];
  for (let t = p.tahun_mulai; t <= p.tahun_selesai; t++) for (let m = 1; m <= 12; m++) out.push(`${t}-${String(m).padStart(2, '0')}`);
  return out;
};
const angka = (s) => {
  const v = String(s ?? '').trim().replace(/\s|%/g, '');
  if (v === '') return null;
  if (!/^-?\d+([.,]\d+)?$/.test(v)) return NaN;
  return Number(v.replace(',', '.'));
};
const sama = (a, b) => a != null && b != null && Math.abs(a - b) < 0.005;
const CARA_LAMA = { aplikasi: 'edit', impor_csv: 'csv', impor_situs_lama: 'situs_lama' };

/** Paket yang dipilih: `pilih` = 'semua' atau daftar id. Urut jalan dulu, lalu nomor paket. */
export async function paketTerpilih(db, { pilih, jenis = null }) {
  const ids = pilih === 'semua' ? null : [...new Set(pilih)].map(Number).filter(Number.isInteger);
  if (ids && !ids.length) throw new ApiError(400, 'PAKET_KOSONG', 'Pilih minimal satu paket');
  const { rows } = await db.query(
    `SELECT p.id, p.kode, p.nama, p.jenis, p.tahun_mulai, p.tahun_selesai FROM paket p
     WHERE ${sqlJenis(jenis)} AND ($1::int[] IS NULL OR p.id = ANY($1)) ORDER BY ${URUT_PAKET()}`, [ids]);
  return rows;
}

/** Kisi rencana untuk banyak paket sekaligus: per paket daftar bulan kontrak & ruas/saluran dengan nilai terakhirnya. */
export async function muatKisi(db, opsi) {
  const paket = await paketTerpilih(db, opsi);
  if (!paket.length) return [];
  const ids = paket.map((p) => p.id);
  const ruas = (await db.query(
    `SELECT pr.paket_id, r.id, r.kode, r.nama FROM paket_ruas pr JOIN ruas r ON r.id = pr.ruas_id
     WHERE pr.paket_id = ANY($1) ORDER BY pr.paket_id, pr.urutan NULLS LAST, r.kode`, [ids])).rows;
  const nilai = (await db.query(
    `SELECT DISTINCT ON (paket_id, ruas_id, periode) paket_id, ruas_id, to_char(periode,'YYYY-MM') b, rencana_fisik
     FROM rencana_ruas WHERE paket_id = ANY($1) ORDER BY paket_id, ruas_id, periode, dibuat_pada DESC, id DESC`, [ids])).rows;
  const per = new Map(ruas.map((x) => [`${x.paket_id}:${x.id}`, {}]));
  for (const x of nilai) { const m = per.get(`${x.paket_id}:${x.ruas_id}`); if (m) m[x.b] = Number(x.rencana_fisik); }
  return paket.map((p) => ({
    id: p.id, kode: p.kode, nama: p.nama, jenis: p.jenis, bulan: bulanPaket(p),
    ruas: ruas.filter((x) => x.paket_id === p.id).map((x) => ({ kode: x.kode, nama: x.nama, nilai: per.get(`${p.id}:${x.id}`) })),
  }));
}

/** CSV lebar untuk Excel (pemisah ;, koma desimal, BOM). Kolom bulan = gabungan bulan kontrak semua paket terpilih. */
export function keCsvLebar(kisi) {
  const bulan = [...new Set(kisi.flatMap((p) => p.bulan))].sort();
  const sel = (v) => (v == null ? '' : String(v).replace('.', ','));
  const kutip = (s) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const baris = [['paket', 'kode', 'nama', ...bulan.map((b) => `${b} (%)`), 'alasan'].join(';')];
  for (const p of kisi) for (const r of p.ruas) baris.push([p.kode, r.kode, kutip(r.nama), ...bulan.map((b) => sel(r.nilai[b])), ''].join(';'));
  return `﻿${baris.join('\r\n')}\r\n`;
}

/** Baca CSV lebar (atau format lama panjang) → baris {no, paket_kode, kode, periode, nilai, alasan} + galat per baris. */
export function bacaCsv(text) {
  const t = String(text ?? '').replace(/^﻿/, '');
  const judul = (t.split(/\r?\n/)[0] ?? '').toLowerCase();
  if (judul.includes('kode_ruas') && judul.includes('periode')) {
    const { baris, galat } = parseRencanaCsv(t);
    return { baris: baris.map((b) => ({ no: b.no, paket_kode: null, kode: b.kode_ruas, periode: b.periode, nilai: b.rencana_fisik, alasan: b.alasan })), galat };
  }
  const sep = (judul.match(/;/g) || []).length >= (judul.match(/,/g) || []).length ? ';' : ',';
  const pecah = [];
  let row = [], cell = '', q = false, no = 1, mulai = 1;
  const dorong = () => { row.push(cell); if (row.some((x) => x.trim() !== '')) pecah.push({ no: mulai, sel: row.map((x) => x.trim()) }); row = []; cell = ''; };
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else { if (c === '\n') no++; cell += c; } }
    else if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; dorong(); no++; mulai = no; }
    else cell += c;
  }
  dorong();
  const [head, ...isi] = pecah;
  const kolom = (head?.sel ?? []).map((h) => h.toLowerCase());
  const iPaket = kolom.indexOf('paket');
  const iKode = kolom.indexOf('kode');
  const iAlasan = kolom.indexOf('alasan');
  const bulan = kolom.map((h, i) => [i, KOLOM_BULAN.exec(h)]).filter(([, m]) => m && Number(m[2]) >= 1 && Number(m[2]) <= 12).map(([i, m]) => [i, `${m[1]}-${m[2]}`]);
  if (iPaket < 0 || iKode < 0 || !bulan.length) {
    return { baris: [], galat: [{ no: 1, pesan: 'Baris judul tidak dikenali. Pakai template dari tombol "Unduh template CSV" (kolom paket; kode; nama; bulan…; alasan)' }] };
  }
  const baris = [];
  const galat = [];
  for (const { no: n, sel } of isi) {
    const paket = sel[iPaket] ?? '';
    const kode = sel[iKode] ?? '';
    const alasan = iAlasan >= 0 ? (sel[iAlasan] || null) : null;
    if (!kode) { galat.push({ no: n, pesan: 'Kolom kode kosong' }); continue; }
    for (const [i, periode] of bulan) {
      const v = angka(sel[i]);
      if (v == null) continue;
      if (!Number.isFinite(v) || v < 0 || v > 100) galat.push({ no: n, kode, periode, pesan: `Rencana ${periode} harus angka 0–100 (tertulis "${sel[i]}")` });
      else baris.push({ no: n, paket_kode: paket || null, kode, periode, nilai: v, alasan });
    }
  }
  return { baris, galat };
}

/**
 * Periksa sekumpulan nilai rencana terhadap database: cari paket & ruas/saluran, cek bulan masuk masa kontrak, bandingkan
 * dengan nilai terakhir. Tidak menyimpan apa pun.
 * baris: {no?, paket_id? | paket_kode?, kode, periode, nilai, alasan?}
 */
export async function periksa(db, { baris, galat: galatAwal = [], jenis = null }) {
  const paket = (await db.query(`SELECT p.id, p.kode, p.nama, p.jenis, p.tahun_mulai, p.tahun_selesai FROM paket p WHERE ${sqlJenis(jenis)}`)).rows;
  const pId = new Map(paket.map((p) => [p.id, p]));
  const pKode = new Map(paket.map((p) => [p.kode.toLowerCase(), p]));
  const anggota = (await db.query(
    `SELECT pr.paket_id, r.id, r.kode, r.nama FROM paket_ruas pr JOIN ruas r ON r.id = pr.ruas_id`)).rows.filter((x) => pId.has(x.paket_id));
  const ruasDi = new Map(anggota.map((x) => [`${x.paket_id}:${x.kode}`, x]));
  const paketRuas = new Map();
  for (const x of anggota) paketRuas.set(x.kode, [...(paketRuas.get(x.kode) ?? []), x.paket_id]);
  const terakhir = new Map((await db.query(
    `SELECT DISTINCT ON (paket_id, ruas_id, periode) paket_id || ':' || ruas_id || ':' || to_char(periode,'YYYY-MM') k, rencana_fisik
     FROM rencana_ruas ORDER BY paket_id, ruas_id, periode, dibuat_pada DESC, id DESC`)).rows.map((x) => [x.k, Number(x.rencana_fisik)]));

  const galat = [...galatAwal];
  const perubahan = [];
  const dilihat = new Map();
  let tidakBerubah = 0;
  for (const b0 of baris) {
    const b = { ...b0, nilai: Math.round(Number(b0.nilai) * 100) / 100 };
    const no = b.no ?? null;
    let p = b.paket_id != null ? pId.get(Number(b.paket_id)) : b.paket_kode ? pKode.get(String(b.paket_kode).toLowerCase()) : null;
    if (!p && b.paket_id == null && !b.paket_kode) {
      const di = paketRuas.get(b.kode) ?? [];
      if (di.length === 1) p = pId.get(di[0]);
      else if (di.length > 1) { galat.push({ no, kode: b.kode, pesan: `${b.kode} ada di lebih dari satu paket; isi kolom paket` }); continue; }
    }
    if (!p) { galat.push({ no, kode: b.kode, pesan: b.paket_kode ? `Paket tidak dikenal: ${b.paket_kode}` : `Kode tidak dikenal: ${b.kode}` }); continue; }
    const r = ruasDi.get(`${p.id}:${b.kode}`);
    if (!r) { galat.push({ no, kode: b.kode, pesan: `${b.kode} tidak ada di paket ${p.kode}` }); continue; }
    if (!bulanPaket(p).includes(b.periode)) { galat.push({ no, kode: b.kode, periode: b.periode, pesan: `${b.periode} di luar masa kontrak ${p.kode} (${p.tahun_mulai}–${p.tahun_selesai})` }); continue; }
    const kunci = `${p.id}:${r.id}:${b.periode}`;
    if (dilihat.has(kunci)) { galat.push({ no, kode: b.kode, periode: b.periode, pesan: `${b.kode} ${b.periode} terisi dua kali (baris ${dilihat.get(kunci) ?? '?'})` }); continue; }
    dilihat.set(kunci, no);
    const lama = terakhir.has(kunci) ? terakhir.get(kunci) : null;
    if (sama(lama, b.nilai)) { tidakBerubah++; continue; }
    perubahan.push({ no, paket_id: p.id, paket_kode: p.kode, paket_nama: p.nama, jenis: p.jenis, ruas_id: r.id, kode: r.kode, nama: r.nama,
      periode: b.periode, lama, baru: b.nilai, status: lama == null ? 'baru' : 'ubah', alasan: b.alasan ?? null });
  }
  galat.sort((a, b) => (a.no ?? 0) - (b.no ?? 0));
  const ringkasan = {
    baru: perubahan.filter((x) => x.status === 'baru').length,
    ubah: perubahan.filter((x) => x.status === 'ubah').length,
    tidakBerubah,
    galat: galat.length,
    paket: new Set(perubahan.map((x) => x.paket_id)).size,
    ruas: new Set(perubahan.map((x) => `${x.paket_id}:${x.ruas_id}`)).size,
  };
  return { ringkasan, perubahan, galat };
}

/** Simpan batch setelah admin yakin. Diperiksa ulang di server; gagal seluruhnya bila ada galat (satu transaksi). */
export async function simpanBatch(pool, user, { baris, galat: galatAwal = [], cara, alasan, jenis = null, ip }) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query('LOCK TABLE rencana_ruas IN SHARE ROW EXCLUSIVE MODE');
    const h = await periksa(c, { baris, galat: galatAwal, jenis });
    if (h.galat.length) throw Object.assign(new ApiError(400, 'RENCANA_GALAT', `Ada ${h.galat.length} isian bermasalah; tidak ada yang disimpan`), { galat: h.galat });
    if (!h.perubahan.length) throw new ApiError(400, 'TIDAK_ADA_PERUBAHAN', 'Tidak ada nilai rencana yang berubah');
    const alasanBatch = alasan?.trim() || null;
    if (h.perubahan.some((x) => x.status === 'ubah' && !x.alasan) && !alasanBatch) {
      throw new ApiError(400, 'ALASAN_WAJIB', 'Isi alasan perubahan (mis. Adendum 1): ada rencana lama yang direvisi');
    }
    const paketIds = [...new Set(h.perubahan.map((x) => x.paket_id))];
    const batchId = (await c.query('INSERT INTO rencana_batch (cara, alasan, jumlah, paket_ids, dibuat_oleh) VALUES ($1,$2,$3,$4,$5) RETURNING id',
      [cara, alasanBatch, h.perubahan.length, paketIds, user.id])).rows[0].id;
    const sumber = cara === 'csv' ? 'impor_csv' : 'aplikasi';
    for (const x of h.perubahan) {
      await c.query('INSERT INTO rencana_ruas (paket_id, ruas_id, periode, rencana_fisik, alasan, sumber, dibuat_oleh, batch_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
        [x.paket_id, x.ruas_id, `${x.periode}-01`, x.baru, x.alasan ?? alasanBatch, sumber, user.id, batchId]);
    }
    await c.query("INSERT INTO audit_log (user_id, aksi, objek, objek_id, data, ip) VALUES ($1,'rencana_batch','rencana_batch',$2,$3,$4)",
      [user.id, String(batchId), { cara, baru: h.ringkasan.baru, ubah: h.ringkasan.ubah, paket_ids: paketIds }, ip]);
    await c.query('COMMIT');
    return { batch_id: Number(batchId), disimpan: h.perubahan.length, ringkasan: h.ringkasan };
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

/**
 * Riwayat seluruh perubahan rencana, dikelompokkan per simpanan (batch). Perubahan sebelum ada batch dikelompokkan per
 * pengguna + sumber + menit yang sama. `lama` = nilai sebelum perubahan itu.
 */
export async function riwayatRencana(db, { jenis = null, batas = 30 } = {}) {
  const { rows } = await db.query(`
    WITH x AS (
      SELECT rr.*, lag(rr.rencana_fisik) OVER (PARTITION BY rr.paket_id, rr.ruas_id, rr.periode ORDER BY rr.dibuat_pada, rr.id) AS lama
      FROM rencana_ruas rr
    ), g AS (
      SELECT x.*, COALESCE('B' || x.batch_id, 'L' || COALESCE(x.dibuat_oleh, 0) || '-' || x.sumber || '-' || to_char(date_trunc('minute', x.dibuat_pada), 'YYYYMMDDHH24MI')) AS grup
      FROM x JOIN paket p ON p.id = x.paket_id AND ${sqlJenis(jenis)}
    ), atas AS (
      SELECT grup FROM g GROUP BY grup ORDER BY max(dibuat_pada) DESC LIMIT $1
    )
    SELECT g.grup, g.batch_id, g.sumber, g.alasan, g.dibuat_pada, to_char(g.periode, 'YYYY-MM') AS periode, g.rencana_fisik, g.lama,
      p.kode AS pkode, p.nama AS pnama, p.jenis, r.kode, r.nama, u.username, u.nama AS unama, b.cara, b.alasan AS balasan, g.dibuat_oleh
    FROM g JOIN atas USING (grup)
    JOIN paket p ON p.id = g.paket_id JOIN ruas r ON r.id = g.ruas_id
    LEFT JOIN users u ON u.id = g.dibuat_oleh LEFT JOIN rencana_batch b ON b.id = g.batch_id
    ORDER BY g.dibuat_pada DESC, p.kode, r.kode, g.periode`, [batas]);
  const grup = new Map();
  for (const x of rows) {
    if (!grup.has(x.grup)) {
      grup.set(x.grup, {
        id: x.grup, batch_id: x.batch_id == null ? null : Number(x.batch_id), cara: x.cara ?? CARA_LAMA[x.sumber] ?? 'edit',
        waktu: new Date(x.dibuat_pada).toISOString(),
        oleh: x.unama ?? (x.sumber === 'impor_situs_lama' ? '(impor data situs lama)' : x.dibuat_oleh == null ? '(akun dihapus)' : '–'),
        username: x.username ?? null, alasan: x.balasan ?? x.alasan ?? null, paket: [], perubahan: [],
      });
    }
    const g = grup.get(x.grup);
    if (!g.paket.some((p) => p.kode === x.pkode)) g.paket.push({ kode: x.pkode, nama: x.pnama, jenis: x.jenis });
    g.perubahan.push({ paket_kode: x.pkode, jenis: x.jenis, kode: x.kode, nama: x.nama, periode: x.periode,
      lama: x.lama == null ? null : Number(x.lama), baru: Number(x.rencana_fisik), alasan: x.alasan });
  }
  return [...grup.values()].map((g) => ({ ...g, jumlah: g.perubahan.length }));
}
