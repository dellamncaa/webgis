import { describe, it, expect } from 'vitest';
import { parseAngka, bulanIniWita, namaBulan } from './angka.js';

describe('parseAngka', () => {
  it('koma & titik desimal, kosong, bukan angka', () => {
    expect(parseAngka('95,5')).toBe(95.5);
    expect(parseAngka('95.5')).toBe(95.5);
    expect(parseAngka(' 100 ')).toBe(100);
    expect(parseAngka('')).toBeNull();
    expect(parseAngka('abc')).toBeNaN();
    expect(parseAngka('9,5,1')).toBeNaN();
  });
});

describe('bulanIniWita & namaBulan', () => {
  it('bulan berjalan WITA dan bulan lalu (lintas tahun)', () => {
    expect(bulanIniWita(new Date('2026-12-15T10:00:00+08:00'))).toEqual(['2026-12', '2026-11']);
    expect(bulanIniWita(new Date('2026-12-31T17:30:00Z'))).toEqual(['2027-01', '2026-12']); // 01:30 WITA 1 Jan
  });
  it('nama bulan lengkap', () => {
    expect(namaBulan('2026-12')).toBe('Desember 2026');
    expect(namaBulan('2026-12', { tahun: false })).toBe('Desember');
  });
});
