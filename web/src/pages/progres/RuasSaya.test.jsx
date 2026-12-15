import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { R } from '../../uji/dataRuas.js';

const panggilan = [];
vi.mock('../../api/client.js', () => ({
  apiFetch: vi.fn(async (url) => {
    panggilan.push(url);
    return { bulan: '2026-12', paket: [
      { id: 1, kode: 'MYC-P1', nama: 'Paket 1', ruas: [
        { ...R('B', 'Ruas Bontoramba', 1, 'dikerjakan', { urutan: 1 }), sudah_diisi: true,
          isian_bulan: { jumlah: 1, status: 'terkirim', pertama: '2026-12-09T02:20:00.000Z', terakhir: '2026-12-09T02:20:00.000Z', oleh: 'Pengawas Satu', nilai: 55, alasan: null, foto: 2 } },
        { ...R('A', 'Ruas Aroepala', 1, 'dikerjakan', { urutan: 2 }), sudah_diisi: false, isian_bulan: null },
        { ...R('E', 'Ruas Enrekang', 1, 'dikerjakan', { urutan: 3 }), sudah_diisi: false, isian_bulan: null },
        { ...R('F', 'Ruas Fakfak', 1, 'dikerjakan', { urutan: 4 }), sudah_diisi: true,
          isian_bulan: { jumlah: 3, status: 'diedit', pertama: '2026-12-02T01:00:00.000Z', terakhir: '2026-12-09T03:45:00.000Z', oleh: 'Administrator', nilai: 47.5, alasan: 'salah ketik', foto: 0 } },
      ] },
    ] };
  }),
}));
const { default: RuasSaya } = await import('./RuasSaya.jsx');

function tampil(state) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[{ pathname: '/ruas-saya', state }]}>
        <Routes><Route path="/ruas-saya" element={<RuasSaya />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-15T10:00:00+08:00')); });
afterEach(() => vi.useRealTimers());

describe('RuasSaya', () => {
  it('meminta bulan berjalan; penanda jumlah belum diisi; yang belum diisi di atas; tautan ke form', async () => {
    tampil();
    expect(await screen.findByText('2 dari 4 ruas belum diisi bulan Desember')).toBeInTheDocument();
    expect(panggilan.at(-1)).toBe('/api/jalan/ruas-saya?bulan=2026-12');
    const daftar = within(screen.getByRole('list', { name: 'Paket 1' })).getAllByRole('link');
    expect(daftar.map((a) => a.textContent)).toEqual([
      expect.stringMatching(/Ruas Aroepala.*Belum diisi/), expect.stringMatching(/Ruas Enrekang.*Belum diisi/),
      expect.stringMatching(/Ruas Fakfak.*Diedit 2×/), expect.stringMatching(/Ruas Bontoramba.*Terkirim/),
    ]);
    expect(daftar[0]).toHaveAttribute('href', '/isi/1/A');
  });
  it('setelah simpan: toast tampil dan ruas belum-diisi berikutnya disorot', async () => {
    tampil({ toast: 'Tersimpan · Ruas Bontoramba 95%' });
    expect(await screen.findByRole('status')).toHaveTextContent('Tersimpan · Ruas Bontoramba 95%');
    const pertama = within(await screen.findByRole('list', { name: 'Paket 1' })).getAllByRole('link')[0];
    expect(pertama).toHaveAttribute('aria-current', 'true');
  });
  it('ringkasan Belum diisi / Terkirim / Diedit + kapan, oleh siapa, alasan koreksi, foto', async () => {
    tampil();
    const grup = await screen.findByRole('group', { name: 'Saring status isian' });
    expect(within(grup).getByRole('button', { name: /2\s*Belum diisi/ })).toBeInTheDocument();
    expect(within(grup).getByRole('button', { name: /1\s*Terkirim/ })).toBeInTheDocument();
    expect(within(grup).getByRole('button', { name: /1\s*Diedit/ })).toBeInTheDocument();
    const daftar = screen.getByRole('list', { name: 'Paket 1' });
    const fakfak = within(daftar).getByRole('link', { name: /Ruas Fakfak/ });
    expect(fakfak).toHaveTextContent('Dikirim 2 Des 2026');
    expect(fakfak).toHaveTextContent('diedit terakhir 9 Des 2026');
    expect(fakfak).toHaveTextContent('oleh Administrator');
    expect(fakfak).toHaveTextContent('Alasan koreksi: salah ketik');
    const bonto = within(daftar).getByRole('link', { name: /Ruas Bontoramba/ });
    expect(bonto).toHaveTextContent('oleh Pengawas Satu');
    expect(bonto).toHaveTextContent('55,0%');
    expect(bonto).toHaveTextContent('2 foto');
  });
  it('klik kartu ringkasan menyaring daftar; klik lagi kembali ke semua', async () => {
    tampil();
    const tombol = await screen.findByRole('button', { name: /Diedit/ });
    fireEvent.click(tombol);
    expect(tombol).toHaveAttribute('aria-pressed', 'true');
    expect(within(screen.getByRole('list', { name: 'Paket 1' })).getAllByRole('link').map((a) => a.textContent)).toEqual([expect.stringMatching(/Ruas Fakfak/)]);
    fireEvent.click(tombol);
    expect(within(screen.getByRole('list', { name: 'Paket 1' })).getAllByRole('link')).toHaveLength(4);
  });
  it('admin diarahkan ke Riwayat isian', async () => {
    const { AuthContext } = await import('../../auth/AuthProvider.jsx');
    const { Routes, Route } = await import('react-router');
    render(
      <AuthContext.Provider value={{ user: { id: 1, role: 'admin' } }}>
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter initialEntries={['/ruas-saya']}>
            <Routes><Route path="/ruas-saya" element={<RuasSaya />} /><Route path="/riwayat-isian" element={<p>halaman riwayat</p>} /></Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </AuthContext.Provider>,
    );
    expect(await screen.findByText('halaman riwayat')).toBeInTheDocument();
  });
});
