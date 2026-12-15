import { formatPersen } from './format.js';

// Warna aman buta warna (lihat rencana Fase 1, Global Constraints).
// Status jalan (2026-12-07): TAHAP pekerjaan dari realisasi — Belum mulai · Dalam pengerjaan · Selesai.
// Ketertinggalan dari rencana tidak dijadikan status; tampil sebagai angka deviasi (lihat <Deviasi>).
export const STATUS_META = {
  // palet 2026-12-14: Belum #98A2B3 · Sedang #F4B740 · Baik #237A57 · Rusak #DC4545. `teks` = versi gelap untuk tulisan (kontras ≥ 4.5:1).
  belum_mulai: { label: 'Belum mulai', color: '#98A2B3', teks: '#4C5668' },
  dikerjakan: { label: 'Dalam pengerjaan', color: '#F4B740', teks: '#8F5D0E' },
  selesai: { label: 'Selesai', color: '#237A57', teks: '#1D6648' },
  // modul irigasi (dimatikan sementara, aturannya belum berubah)
  sesuai: { label: 'Sesuai jadwal', color: '#237A57', teks: '#1D6648' },
  terlambat: { label: 'Terlambat', color: '#F4B740', teks: '#8F5D0E' },
  kritis: { label: 'Kritis', color: '#DC4545', teks: '#A12A2A' },
  belum_ada_data: { label: 'Belum ada data', color: '#98A2B3', teks: '#4C5668' },
};
/** Status ruas jalan, urutan tampil di legenda & filter. */
export const STATUS_KEYS = ['belum_mulai', 'dikerjakan', 'selesai'];
/** Status DI irigasi (belum berubah). */
export const STATUS_KEYS_IRIGASI = ['selesai', 'sesuai', 'terlambat', 'kritis', 'belum_ada_data'];

export function StatusBadge({ status }) {
  const m = STATUS_META[status] ?? STATUS_META.belum_mulai;
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold"
      style={{ color: m.teks ?? m.color, backgroundColor: `${m.color}24` }}>
      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: m.color }} aria-hidden="true" />
      {m.label}
    </span>
  );
}

export const WARNA_TERTINGGAL = '#DC4545';
export const WARNA_LEBIH_CEPAT = '#237A57';

/** Teks deviasi bertanda: "−7,5%" / "+2,0%" / "0,0%" / "–". */
export function teksDeviasi(d) {
  if (d == null) return '–';
  if (d < 0) return `−${formatPersen(Math.abs(d))}`;
  return `${d > 0 ? '+' : ''}${formatPersen(d)}`;
}

/** Arti deviasi dalam kata-kata, untuk keterangan di bawah angka. */
export function artiDeviasi(d) {
  if (d == null) return 'belum bisa dihitung';
  if (d < 0) return 'tertinggal dari rencana';
  if (d > 0) return 'lebih cepat dari rencana';
  return 'sama dengan rencana';
}

/**
 * Deviasi (realisasi − rencana): angka bertanda; merah bila minus (tertinggal), hijau bila plus.
 * `keterangan` = tampilkan juga artinya dalam kata-kata.
 */
export function Deviasi({ nilai, keterangan = false, className = '' }) {
  const warna = nilai == null || nilai === 0 ? undefined : nilai < 0 ? WARNA_TERTINGGAL : WARNA_LEBIH_CEPAT;
  return (
    <span className={`tabular-nums ${className}`} style={warna ? { color: warna } : undefined}
      title={`Deviasi = realisasi − rencana: ${artiDeviasi(nilai)}`}>
      <span className="font-semibold">{teksDeviasi(nilai)}</span>
      {keterangan && <span className="ml-1 font-normal">({artiDeviasi(nilai)})</span>}
    </span>
  );
}
