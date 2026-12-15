import { describe, it, expect } from 'vitest';
import { bacaFilter, tulisFilter, saring, ringkas, judulPeta, formatBulan, gabung, computeStatusRuas, urutTerburuk } from './filter.js';

const R = (kode, o = {}) => ({
  kode, nama: `Ruas ${kode}`, paket: { id: o.paket ?? 1, kode: `P${o.paket ?? 1}`, nama: `Paket ${o.paket ?? 1}` },
  kab: { kode: o.kab ?? '7306', nama: 'Gowa' }, panjang_km: o.km ?? 2, ren: o.ren ?? null, real: o.real ?? null,
  deviasi: o.ren != null && o.real != null ? Math.round((o.real - o.ren) * 100) / 100 : null,
  status: o.status ?? 'belum_mulai', ada_garis: o.garis ?? false, lat: o.lat ?? null, lon: o.lat == null ? null : 119,
  real_diperbarui: o.realPada ?? null, ren_diperbarui: o.renPada ?? null, urutan: o.urutan,
});

describe('bacaFilter / tulisFilter', () => {
  it('pulang-pergi lewat URL; kunci kosong tidak ditulis', () => {
    const f = bacaFilter(new URLSearchParams('bulan=2026-11&paket=2&q=palopo'));
    expect(f).toEqual({ jenis: '', bulan: '2026-11', paket: '2', kab: '', status: '', q: 'palopo' });
    expect(tulisFilter(f).toString()).toBe('bulan=2026-11&paket=2&q=palopo');
    expect(bacaFilter(new URLSearchParams('')).bulan).toBeNull();
  });
});

describe('saring', () => {
  const list = [
    R('A-1', { paket: 1, kab: '7306', status: 'dikerjakan', ren: 60, real: 40 }),
    R('B-2', { paket: 2, kab: '7371', status: 'selesai', ren: 100, real: 100 }),
  ];
  it('per paket, kab, status, dan kata cari (nama/kode, tanpa beda huruf besar)', () => {
    expect(saring(list, { paket: '2' }).map((x) => x.kode)).toEqual(['B-2']);
    expect(saring(list, { kab: '7306' }).map((x) => x.kode)).toEqual(['A-1']);
    expect(saring(list, { status: 'selesai' }).map((x) => x.kode)).toEqual(['B-2']);
    expect(saring(list, { q: 'ruas a' }).map((x) => x.kode)).toEqual(['A-1']);
    expect(saring(list, { q: 'b-2' }).map((x) => x.kode)).toEqual(['B-2']);
    expect(saring(list, {})).toHaveLength(2);
  });
  it('status "tertinggal" = deviasi minus (bukan status tersimpan)', () => {
    expect(saring(list, { status: 'tertinggal' }).map((x) => x.kode)).toEqual(['A-1']);
  });
});

describe('aturan status & gabungan (sama dengan api/src/services/status.js)', () => {
  it('computeStatusRuas: tahap pekerjaan dari realisasi saja', () => {
    expect(computeStatusRuas({ ren: 0, real: 0 })).toBe('belum_mulai');
    expect(computeStatusRuas({ ren: 30, real: null })).toBe('belum_mulai');
    expect(computeStatusRuas({ ren: 60, real: 49 })).toBe('dikerjakan');
    expect(computeStatusRuas({ ren: 10, real: 60 })).toBe('dikerjakan');
    expect(computeStatusRuas({ ren: 50, real: 100 })).toBe('selesai');
  });
  it('gabung: rata-rata biasa hanya dari ruas yang punya angka', () => {
    expect(gabung([{ ren: 100, real: 93.53 }, { ren: 100, real: 33.88 }, { ren: 0, real: 0 }, { ren: 30, real: null }]))
      .toEqual({ ren: 100, real: 63.71, deviasi: -36.29, status: 'dikerjakan', jumlah: 2 });
  });
  it('urutTerburuk: deviasi paling minus dulu, tanpa deviasi di bawah', () => {
    const xs = [R('X', { ren: 50, real: 50, urutan: 1 }), R('Y'), R('Z', { ren: 60, real: 40, urutan: 3 })];
    expect([...xs].sort(urutTerburuk).map((x) => x.kode)).toEqual(['Z', 'X', 'Y']);
  });
});

describe('ringkas', () => {
  it('kosong → semua nol, tanpa error', () => {
    expect(ringkas([])).toEqual({ jumlah: 0, km: 0, gabungan: { ren: null, real: null, deviasi: null, status: 'belum_mulai', jumlah: 0 },
      perStatus: {}, tertinggal: 0, realTerakhir: null, renTerakhir: null, garis: 0, titik: 0, tanpaLokasi: 0 });
  });
  it('ruas belum mulai tidak memengaruhi gabungan; tertinggal & tanggal terakhir dihitung', () => {
    const r = ringkas([
      R('A', { ren: 100, real: 93.53, status: 'dikerjakan', garis: true, km: 4.18, realPada: '2026-12-01T02:00:00Z', renPada: '2026-11-01T00:00:00Z' }),
      R('B', { ren: 100, real: 33.88, status: 'dikerjakan', lat: -5.3, km: 2.32, realPada: '2026-12-05T02:00:00Z' }),
      R('C', { ren: 0, real: 0, status: 'belum_mulai', km: 3 }),
    ]);
    expect(r.jumlah).toBe(3);
    expect(r.km).toBeCloseTo(9.5);
    expect(r.gabungan).toEqual({ ren: 100, real: 63.71, deviasi: -36.29, status: 'dikerjakan', jumlah: 2 });
    expect(r.perStatus).toEqual({ dikerjakan: 2, belum_mulai: 1 });
    expect(r.tertinggal).toBe(2);
    expect(r.realTerakhir).toBe('2026-12-05T02:00:00Z');
    expect(r.renTerakhir).toBe('2026-11-01T00:00:00Z');
    expect([r.garis, r.titik, r.tanpaLokasi]).toEqual([1, 1, 1]);
  });
});

describe('judulPeta & formatBulan', () => {
  it('formatBulan', () => {
    expect(formatBulan('2026-11')).toBe('Nov 2026');
    expect(formatBulan(null)).toBe('–');
  });
  it('dengan paket, tanpa filter lain', () => {
    expect(judulPeta({ bulanLabel: 'Nov 2026', paketNama: 'Paket 2', ringkas: { jumlah: 10, garis: 8, titik: 2, tanpaLokasi: 0 } }))
      .toEqual({ utama: 'Ruas MYC · Paket 2 · Semua kab/kota · Nov 2026', sub: 'Semua status · 10 ruas (8 garis, 2 titik perkiraan)' });
  });
  it('tanpa paket, dengan kab, status, dan kata cari; ruas tanpa lokasi disebut', () => {
    expect(judulPeta({ bulanLabel: 'Nov 2026', kabNama: 'Kabupaten Gowa', status: 'tertinggal', q: ' malino ', ringkas: { jumlah: 3, garis: 1, titik: 1, tanpaLokasi: 1 } }))
      .toEqual({ utama: 'Ruas MYC · Semua paket · Kabupaten Gowa · Nov 2026', sub: 'Status: Tertinggal dari rencana · Cari: "malino" · 3 ruas (1 garis, 1 titik perkiraan, 1 tanpa lokasi)' });
  });
});
