import { STATUS_META } from '../lib/status.jsx';

/** Filter & ringkasan bersama modul Jalan (spec 2026-12-06 §8.1): semua angka di layar dihitung dari SATU daftar ruas. */

const KUNCI = ['jenis', 'bulan', 'paket', 'kab', 'status', 'q'];
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export const ATURAN_DEFAULT = { selesai_jika_realisasi_gte: 100 };

export function bacaFilter(sp) {
  const jenis = sp.get('jenis');
  return { jenis: jenis === 'jalan' || jenis === 'irigasi' ? jenis : '', // '' = semua (jalan & irigasi), 2026-12-14
    bulan: sp.get('bulan') || null, paket: sp.get('paket') || '', kab: sp.get('kab') || '', status: sp.get('status') || '', q: sp.get('q') || '' };
}

export function tulisFilter(f, dasar = new URLSearchParams()) {
  const sp = new URLSearchParams(dasar);
  for (const k of KUNCI) {
    if (f[k]) sp.set(k, f[k]); else sp.delete(k);
  }
  return sp;
}

/** Filter status juga menerima 'tertinggal' = deviasi < 0 (bukan status, tapi bisa disaring). */
export function saring(ruas, { paket = '', kab = '', status = '', q = '' } = {}) {
  const cari = q.trim().toLowerCase();
  const cocokStatus = (r) => !status || (status === 'tertinggal' ? r.deviasi != null && r.deviasi < 0 : r.status === status);
  return ruas.filter((r) => (!paket || String(r.paket.id) === String(paket))
    && (!kab || r.kab?.kode === kab)
    && cocokStatus(r)
    && (!cari || r.nama.toLowerCase().includes(cari) || r.kode.toLowerCase().includes(cari)));
}

// Salinan aturan api/src/services/status.js (computeStatusRuas & gabung). Angka uji sama di kedua sisi.
const angka = (v) => (v == null || v === '' ? null : Number(v));
const bulat = (n) => Math.round(n * 100) / 100;

/** Status = tahap pekerjaan dari realisasi saja (2026-12-07): belum_mulai · dikerjakan · selesai. */
export function computeStatusRuas({ real }, rules = ATURAN_DEFAULT) {
  const x = angka(real);
  if (x == null || x <= 0) return 'belum_mulai';
  if (x >= rules.selesai_jika_realisasi_gte) return 'selesai';
  return 'dikerjakan';
}

const ikutRataRata = (x) => {
  const r = angka(x.ren);
  const y = angka(x.real);
  return r != null && y != null && !(r === 0 && y === 0);
};

export function gabung(list, rules = ATURAN_DEFAULT) {
  const ikut = list.filter(ikutRataRata);
  if (!ikut.length) return { ren: null, real: null, deviasi: null, status: 'belum_mulai', jumlah: 0 };
  const rata = (k) => bulat(ikut.reduce((a, x) => a + angka(x[k]), 0) / ikut.length);
  const ren = rata('ren');
  const real = rata('real');
  return { ren, real, deviasi: bulat(real - ren), status: computeStatusRuas({ real }, rules), jumlah: ikut.length };
}

/** ISO terbaru dari daftar (null bila semua kosong). */
const terbaru = (xs) => xs.filter(Boolean).sort().at(-1) ?? null;

export function ringkas(ruas) {
  const perStatus = {};
  let garis = 0;
  let titik = 0;
  let tertinggal = 0;
  for (const r of ruas) {
    perStatus[r.status] = (perStatus[r.status] || 0) + 1;
    if (r.deviasi != null && r.deviasi < 0) tertinggal++;
    if (r.ada_garis) garis++; else if (r.lat != null && r.lon != null) titik++;
  }
  return {
    jumlah: ruas.length,
    km: ruas.reduce((a, r) => a + (r.panjang_km ?? 0), 0),
    gabungan: gabung(ruas),
    perStatus,
    tertinggal,
    realTerakhir: terbaru(ruas.map((r) => r.real_diperbarui)),
    renTerakhir: terbaru(ruas.map((r) => r.ren_diperbarui)),
    garis,
    titik,
    tanpaLokasi: ruas.length - garis - titik,
  };
}

export function formatBulan(b) {
  if (!b) return '–';
  const [y, m] = b.split('-').map(Number);
  return `${BULAN[m - 1]} ${y}`;
}

const BULAN_PANJANG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
/** '2026-12' → 'Desember 2026' (pilihan bulan di baris filter). */
export function formatBulanPanjang(b) {
  if (!b) return '–';
  const [y, m] = b.split('-').map(Number);
  return `${BULAN_PANJANG[m - 1]} ${y}`;
}

export const labelStatusFilter = (s) => (s === 'tertinggal' ? 'Tertinggal dari rencana' : STATUS_META[s]?.label ?? s);

/** `I` = istilah modul (lib/modul.jsx); tanpa `I` = istilah jalan (perilaku lama). */
export function judulPeta({ bulanLabel, paketNama = '', kabNama = '', status = '', q = '', ringkas: rk, I = null }) {
  const lokasi = [`${rk.garis} garis`, `${rk.titik} titik perkiraan`, rk.tanpaLokasi ? `${rk.tanpaLokasi} tanpa lokasi` : null].filter(Boolean).join(', ');
  const sub = [
    status ? `Status: ${labelStatusFilter(status)}` : 'Semua status',
    q.trim() && `Cari: "${q.trim()}"`,
    `${rk.jumlah} ${I?.satuan ?? 'ruas'} (${lokasi})`,
  ].filter(Boolean);
  const judul = I ? I.judul.charAt(0).toUpperCase() + I.judul.slice(1) : 'Ruas MYC';
  return { utama: `${judul} · ${paketNama || (I?.semuaPaket ?? 'Semua paket')} · ${kabNama || 'Semua kab/kota'} · ${bulanLabel}`, sub: sub.join(' · ') };
}

/** Daftar paket unik dari ruas (membawa `jenis`): paket jalan dulu, lalu Paket Daerah Irigasi; nomor alami (PDI-2 < PDI-10). */
export function daftarPaket(ruas) {
  const m = new Map();
  for (const r of ruas) if (r.paket && !m.has(r.paket.id)) m.set(r.paket.id, { ...r.paket, jenis: r.jenis ?? 'jalan' });
  return [...m.values()].sort((a, b) => (a.jenis === 'irigasi') - (b.jenis === 'irigasi') || a.kode.localeCompare(b.kode, 'id', { numeric: true }));
}

/** Daftar kab/kota unik dari ruas, urut nama. */
export function daftarKab(ruas) {
  const m = new Map();
  for (const r of ruas) if (r.kab && !m.has(r.kab.kode)) m.set(r.kab.kode, r.kab);
  return [...m.values()].sort((a, b) => a.nama.localeCompare(b.nama));
}

/** Urutan status untuk kolom "Status" di tabel (tahap pekerjaan). */
export const STATUS_ORDER_RUAS = ['belum_mulai', 'dikerjakan', 'selesai'];
/** "Paling tertinggal dulu": deviasi terkecil di atas, tanpa deviasi di bawah (sama dengan api urutTerburuk). */
export const urutTerburuk = (a, b) => {
  const da = a.deviasi ?? Infinity;
  const db = b.deviasi ?? Infinity;
  return (da === db ? 0 : da < db ? -1 : 1) || (a.urutan ?? 1e9) - (b.urutan ?? 1e9);
};

/** Kelompokkan ruas per paket: [{ paket, ruas, gabungan, perStatus, tertinggal }], urut kode paket. */
export function perPaket(ruas) {
  const m = new Map();
  for (const r of ruas) {
    if (!m.has(r.paket.id)) m.set(r.paket.id, { paket: r.paket, jenis: r.jenis ?? 'jalan', ruas: [] });
    m.get(r.paket.id).ruas.push(r);
  }
  return [...m.values()].sort((a, b) => (a.jenis === 'irigasi') - (b.jenis === 'irigasi') || a.paket.kode.localeCompare(b.paket.kode, 'id', { numeric: true }))
    .map((g) => ({ ...g, ...(({ gabungan, perStatus, tertinggal, realTerakhir }) => ({ gabungan, perStatus, tertinggal, realTerakhir }))(ringkas(g.ruas)) }));
}

/** Boleh mengisi realisasi ruas di paket ini? (server tetap memeriksa ulang) */
/** Pengawas hanya melihat ruas paket tugasnya di Peta & Tabel (supaya tidak pusing); peran lain melihat semua. */
export const hanyaTugas = (user) => user?.role === 'pengawas';
/** Ruas milik paket yang ditugaskan kepada pengawas ini. */
export const milikSaya = (user, r) => hanyaTugas(user) && (user.paket_ids ?? []).includes(r.paket.id);
export const ruasTugas = (ruas, user) => (hanyaTugas(user) ? ruas.filter((r) => milikSaya(user, r)) : ruas);

export const bolehIsi = (user, paketId) =>
  user?.role === 'admin' || (user?.role === 'pengawas' && (user.paket_ids ?? []).includes(paketId));
