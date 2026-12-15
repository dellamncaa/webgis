/** Angka dari keyboard HP Indonesia: "95,5" dan "95.5" sama-sama 95.5. Kosong → null, bukan angka → NaN. */
export function parseAngka(s) {
  const t = String(s ?? '').trim().replace(/\s/g, '');
  if (!t) return null;
  if (!/^-?\d+([.,]\d+)?$/.test(t)) return NaN;
  return Number(t.replace(',', '.'));
}

const WITA_MS = 8 * 3600 * 1000;
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

/** [bulan berjalan, bulan lalu] menurut WITA (sama dengan aturan server). */
export function bulanIniWita(now = new Date()) {
  const d = new Date(now.getTime() + WITA_MS);
  const ini = d.toISOString().slice(0, 7);
  const lalu = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
  return [ini, lalu];
}

export function namaBulan(b, { tahun = true } = {}) {
  if (!b) return '–';
  const [y, m] = b.split('-').map(Number);
  return tahun ? `${BULAN[m - 1]} ${y}` : BULAN[m - 1];
}
