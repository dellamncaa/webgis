import { describe, it, expect } from 'vitest';
import { keCsv } from './unduhCsv.js';
import { DATA_RUAS } from '../uji/dataRuas.js';

describe('keCsv', () => {
  it('BOM, pemisah titik koma, header Indonesia, koma desimal, status berlabel, tanggal diperbarui (WITA)', () => {
    const t = keCsv([{ ...DATA_RUAS.ruas[2], real: 95.5, ren: 97, deviasi: -1.5 }, DATA_RUAS.ruas[3]]);
    expect(t.startsWith('﻿')).toBe(true);
    const baris = t.slice(1).trim().split('\r\n');
    expect(baris[0]).toBe('Paket;Kode;Ruas;Kab/kota;Panjang (km);Rencana (%);Rencana diperbarui;Realisasi (%);Realisasi diperbarui;Deviasi;Status;Laporan');
    expect(baris[1]).toBe('Paket 2;C;Ruas Cikoro;Kota Makassar;2;97;20 Nov 2026, 11.00 WITA;95,5;2 Des 2026, 09.30 WITA;-1,5;Dalam pengerjaan;Nov 2026');
    expect(baris[2]).toBe('Paket 2;D;Ruas Doping;Gowa;2;0;20 Nov 2026, 11.00 WITA;;;;Belum mulai;');
  });
  it('nama berisi titik koma atau kutip diberi tanda kutip', () => {
    const t = keCsv([{ ...DATA_RUAS.ruas[0], nama: 'Jl. A; "B"' }]);
    expect(t).toContain(';"Jl. A; ""B""";');
  });
});
