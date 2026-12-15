import { describe, it, expect } from 'vitest';
import { formatRupiah, formatRupiahRingkas, formatPersen, formatPeriode, formatKm } from './format.js';

describe('format', () => {
  it('rupiah lengkap dengan titik ribuan', () => {
    expect(formatRupiah(1234567890)).toBe('Rp 1.234.567.890');
    expect(formatRupiah(0)).toBe('Rp 0');
    expect(formatRupiah(null)).toBe('–');
  });
  it('rupiah ringkas: miliar (M) & triliun (T)', () => {
    expect(formatRupiahRingkas(85_300_000_000)).toBe('Rp 85,3 M');
    expect(formatRupiahRingkas(1_211_618_525_531)).toBe('Rp 1,21 T');
  });
  it('persen 1 desimal gaya Indonesia', () => {
    expect(formatPersen(54.48)).toBe('54,5%');
    expect(formatPersen(100)).toBe('100,0%');
    expect(formatPersen(null)).toBe('–');
  });
  it('periode bulan Indonesia', () => {
    expect(formatPeriode('2026-11-01')).toBe('Nov 2026');
    expect(formatPeriode('2025-08-01')).toBe('Agu 2025');
    expect(formatPeriode(null)).toBe('–');
  });
  it('kilometer', () => {
    expect(formatKm(962.534)).toBe('962,5 km');
  });
});
