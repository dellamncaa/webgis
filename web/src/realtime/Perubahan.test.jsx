import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { PerubahanProvider, PenandaLangsung, useBaruBerubah, teksKabar, halamanIsi, JEDA_MS, SOROT_MS } from './Perubahan.jsx';
import { TAB_ID } from '../api/client.js';

/** EventSource palsu: test memicu event sendiri. */
class SumberPalsu {
  constructor(url) { this.url = url; this.readyState = 0; this.dengar = {}; this.ditutup = false; SumberPalsu.semua.push(this); }
  addEventListener(n, fn) { (this.dengar[n] ??= []).push(fn); }
  kirim(n, data = {}) { act(() => { for (const fn of this.dengar[n] ?? []) fn({ data: JSON.stringify(data) }); }); }
  close() { this.ditutup = true; this.readyState = 2; }
}
SumberPalsu.semua = [];
const buatSumber = (url) => new SumberPalsu(url);

function Baru() { const b = useBaruBerubah(); return <p data-testid="baru">{[...b].join(',')}</p>; }
function Lokasi() { const l = useLocation(); return <p data-testid="lokasi">{l.pathname + l.search}</p>; }

function pasang(path = '/peta') {
  SumberPalsu.semua = [];
  const qc = new QueryClient();
  const inval = vi.spyOn(qc, 'invalidateQueries');
  const hasil = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <PerubahanProvider user={{ id: 1 }} buatSumber={buatSumber}>
          <PenandaLangsung />
          <Baru />
          <Routes><Route path="*" element={<Lokasi />} /></Routes>
        </PerubahanProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { inval, sumber: () => SumberPalsu.semua.at(-1), ...hasil };
}

const KABAR = { tipe: 'realisasi', jenis: 'jalan', kode: 'MYC-P1-03', nama: 'Jl. Poros Maros', paket_id: 1, paket_nama: 'Paket 1',
  periode: '2026-12', nilai: 42.5, status: 'dikerjakan', oleh: 'Pengawas Satu', oleh_id: 7, asal: 'tab-hp' };

afterEach(() => { vi.useRealTimers(); });

describe('PerubahanProvider (kabar seketika)', () => {
  it('membuka /api/perubahan; penanda berubah dari "Menyambung…" ke "Langsung"', () => {
    const { sumber } = pasang();
    expect(sumber().url).toBe('/api/perubahan');
    expect(screen.getByText('Menyambung…')).toBeInTheDocument();
    sumber().kirim('siap');
    expect(screen.getByText('Langsung')).toBeInTheDocument();
  });

  it('kabar realisasi → notifikasi berisi ruas, nilai & pengisi; ruas disorot; data dimuat ulang sekali setelah jeda', () => {
    vi.useFakeTimers();
    const { sumber, inval } = pasang();
    sumber().kirim('siap');
    sumber().kirim('perubahan', KABAR);
    sumber().kirim('perubahan', { ...KABAR, kode: 'MYC-P1-04', nama: 'Jl. Lain', nilai: 10 });
    expect(screen.getByText('Realisasi Jl. Poros Maros jadi 42,5%')).toBeInTheDocument();
    expect(screen.getAllByText('Paket 1 · diisi oleh Pengawas Satu')).toHaveLength(2);
    expect(screen.getByTestId('baru')).toHaveTextContent('MYC-P1-03,MYC-P1-04');
    expect(inval).not.toHaveBeenCalled(); // masih dalam jeda penggabungan
    act(() => { vi.advanceTimersByTime(JEDA_MS); });
    const kunci = inval.mock.calls.map((c) => c[0].queryKey[0]);
    expect(kunci).toEqual(expect.arrayContaining(['jalan-ruas', 'jalan-kurva', 'jalan-riwayat', 'jalan-ruas-saya', 'jalan-aktivitas']));
    expect(new Set(kunci).size).toBe(kunci.length); // dua kabar → satu kali muat ulang
    expect(inval.mock.calls.every((c) => c[0].refetchType === 'active')).toBe(true);
    expect(kunci).not.toContain('geo-ruas'); // garis tidak berubah → tidak dimuat ulang
    act(() => { vi.advanceTimersByTime(SOROT_MS); });
    expect(screen.getByTestId('baru')).toHaveTextContent('');
  });

  it('"Lihat di peta" membuka ruas tersebut di peta', () => {
    const { sumber } = pasang('/tabel');
    sumber().kirim('perubahan', KABAR);
    fireEvent.click(screen.getByRole('button', { name: 'Lihat di peta' }));
    expect(screen.getByTestId('lokasi')).toHaveTextContent('/peta?jenis=jalan&pilih=ruas%3AMYC-P1-03');
    expect(screen.queryByText('Realisasi Jl. Poros Maros jadi 42,5%')).toBeNull();
  });

  it('perubahan dari tab ini sendiri: data tetap dimuat ulang & disorot, tapi tanpa notifikasi', () => {
    vi.useFakeTimers();
    const { sumber, inval } = pasang();
    sumber().kirim('perubahan', { ...KABAR, asal: TAB_ID });
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByTestId('baru')).toHaveTextContent('MYC-P1-03');
    act(() => { vi.advanceTimersByTime(JEDA_MS); });
    expect(inval).toHaveBeenCalled();
  });

  it('di halaman isi (form realisasi) data hanya ditandai usang, tidak dimuat ulang di bawah tangan pengguna', () => {
    vi.useFakeTimers();
    const { sumber, inval } = pasang('/isi/1/MYC-P1-03');
    sumber().kirim('perubahan', KABAR);
    act(() => { vi.advanceTimersByTime(JEDA_MS); });
    expect(inval).toHaveBeenCalled();
    expect(inval.mock.calls.every((c) => c[0].refetchType === 'none')).toBe(true);
  });

  it('kabar garis → garis peta ikut dimuat ulang', () => {
    vi.useFakeTimers();
    const { sumber, inval } = pasang();
    sumber().kirim('perubahan', { tipe: 'geometri', jenis: 'irigasi', aksi: 'simpan', kode: 'S1,S2', jumlah: 2, oleh: 'Admin', oleh_id: 1 });
    expect(screen.getByText('Garis 2 saluran diperbarui')).toBeInTheDocument();
    expect(screen.getByTestId('baru')).toHaveTextContent('S1,S2');
    act(() => { vi.advanceTimersByTime(JEDA_MS); });
    expect(inval.mock.calls.map((c) => c[0].queryKey[0])).toEqual(expect.arrayContaining(['geo-ruas', 'jalan-ruas']));
  });

  it('tersambung ulang setelah putus → semua data dimuat ulang (kabar selama putus tidak diulang server)', () => {
    const { sumber, inval } = pasang();
    sumber().kirim('siap');
    expect(inval).not.toHaveBeenCalled();
    sumber().kirim('siap'); // EventSource menyambung ulang sendiri → 'siap' lagi
    expect(inval.mock.calls.map((c) => c[0].queryKey[0])).toEqual(expect.arrayContaining(['jalan-ruas', 'geo-ruas']));
  });

  it('koneksi ditolak (mis. sesi habis) → cek sesi lewat API lalu coba sambung lagi', () => {
    vi.useFakeTimers();
    const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"user":{"id":1}}', { headers: { 'content-type': 'application/json' } }));
    const { sumber } = pasang();
    const pertama = sumber();
    act(() => { pertama.readyState = 2; pertama.onerror(); });
    expect(pertama.ditutup).toBe(true);
    expect(f.mock.calls[0][0]).toBe('/api/auth/me');
    act(() => { vi.advanceTimersByTime(5000); });
    expect(sumber()).not.toBe(pertama);
    f.mockRestore();
  });

  it('menutup koneksi saat keluar dari aplikasi', () => {
    const { sumber, unmount } = pasang();
    const s = sumber();
    unmount();
    expect(s.ditutup).toBe(true);
  });
});

describe('teksKabar & halamanIsi', () => {
  it('kalimat per jenis kabar', () => {
    expect(teksKabar({ tipe: 'rencana', nama: 'Ruas A', nilai: 60, oleh: 'Admin' })).toEqual({ judul: 'Rencana Ruas A jadi 60%', sub: 'diubah oleh Admin' });
    expect(teksKabar({ tipe: 'rencana_batch', jumlah: 12, oleh: 'Admin' }).judul).toBe('12 nilai rencana diperbarui');
    expect(teksKabar({ tipe: 'geometri', jenis: 'jalan', jumlah: 1 }).judul).toBe('Garis ruas diperbarui');
    expect(teksKabar({ tipe: 'lain' })).toBeNull();
  });
  it('halaman isi', () => {
    expect(halamanIsi('/isi/1/A')).toBe(true);
    expect(halamanIsi('/geometri')).toBe(true);
    expect(halamanIsi('/pengaturan')).toBe(true);
    expect(halamanIsi('/peta')).toBe(false);
    expect(halamanIsi('/isian')).toBe(false);
  });
});
