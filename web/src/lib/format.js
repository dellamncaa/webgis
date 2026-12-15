const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const id = (n, d = 0) => Number(n).toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });

export const formatRupiah = (n) => (n == null ? '–' : `Rp ${id(Math.round(n))}`);
export function formatRupiahRingkas(n) {
  if (n == null) return '–';
  if (Math.abs(n) >= 1e12) return `Rp ${id(n / 1e12, 2)} T`;
  if (Math.abs(n) >= 1e9) return `Rp ${id(n / 1e9, 1)} M`;
  if (Math.abs(n) >= 1e6) return `Rp ${id(n / 1e6, 1)} jt`;
  return formatRupiah(n);
}
export const formatPersen = (n) => (n == null ? '–' : `${id(n, 1)}%`);
export const formatKm = (n) => (n == null ? '–' : `${id(n, 1)} km`);
export function formatPeriode(s) {
  if (!s) return '–';
  const [y, m] = s.split('-').map(Number);
  return `${BULAN[m - 1]} ${y}`;
}

// Tanggal simpan (ISO dari server) ditampilkan dalam WITA, zona kerja Sulawesi Selatan.
const ZONA = 'Asia/Makassar';
const bagian = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: ZONA, year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return { tgl: Number(p.day), bln: Number(p.month), thn: Number(p.year), jam: `${p.hour}.${p.minute}` };
};

/** "7 Des 2026" (WITA); "–" bila kosong. */
export function formatTanggal(iso) {
  if (!iso) return '–';
  const b = bagian(iso);
  return b ? `${b.tgl} ${BULAN[b.bln - 1]} ${b.thn}` : '–';
}

/** "7 Des 2026, 14.20 WITA"; "–" bila kosong. */
export function formatWaktu(iso) {
  if (!iso) return '–';
  const b = bagian(iso);
  return b ? `${b.tgl} ${BULAN[b.bln - 1]} ${b.thn}, ${b.jam} WITA` : '–';
}

/** "14.20" (jam WITA); "–" bila kosong. */
export function formatJam(iso) {
  const b = iso ? bagian(iso) : null;
  return b ? b.jam : '–';
}
