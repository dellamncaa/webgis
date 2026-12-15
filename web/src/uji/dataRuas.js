// Data uji bersama untuk halaman modul Jalan (hanya dipakai test).
export const R = (kode, nama, paket, status, o = {}) => {
  const ren = 'ren' in o ? o.ren : 50;
  const real = 'real' in o ? o.real : 40;
  return {
    kode, nama, paket: { id: paket, kode: `MYC-P${paket}`, nama: `Paket ${paket}` },
    kab: { kode: o.kab ?? '7306', nama: o.kabNama ?? 'Gowa' }, panjang_km: o.km ?? 2, kontraktor: 'PT X',
    ren, real, deviasi: ren != null && real != null ? Math.round((real - ren) * 100) / 100 : null,
    periode_laporan: real == null ? null : '2026-11', periode_rencana: '2026-11',
    real_diperbarui: real == null ? null : (o.realPada ?? '2026-12-02T01:30:00.000Z'), real_oleh: real == null ? null : 'Pengawas Satu',
    ren_diperbarui: o.renPada ?? '2026-11-20T03:00:00.000Z', ren_oleh: 'Administrator',
    status, ada_garis: !!o.garis, lat: o.garis ? null : -5.2, lon: o.garis ? null : 119.2, urutan: o.urutan ?? 1,
  };
};

export const DATA_RUAS = { bulan: '2026-11', bulanTersedia: ['2026-11', '2026-10'], ruas: [
  R('B', 'Ruas Bontoramba', 1, 'dikerjakan', { urutan: 1, ren: 40, real: 45 }),
  R('A', 'Ruas Aroepala', 1, 'dikerjakan', { urutan: 2, ren: 60, real: 40, garis: true, realPada: '2026-12-05T06:15:00.000Z' }),
  R('C', 'Ruas Cikoro', 2, 'dikerjakan', { kab: '7371', kabNama: 'Kota Makassar', ren: 50, real: 45.5 }),
  R('D', 'Ruas Doping', 2, 'belum_mulai', { ren: 0, real: null }),
] };
