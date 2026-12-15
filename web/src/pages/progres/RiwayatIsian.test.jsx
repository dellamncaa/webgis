import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { R } from '../../uji/dataRuas.js';

const AKTIVITAS = { bulan: '2026-12', entri: [
  { jenis: 'rencana', id: 7, aksi: 'edit', paket: { id: 1, nama: 'Paket 1' }, ruas: { kode: 'A', nama: 'Ruas Aroepala' }, nilai: 65, pada: '2026-12-09T05:10:00.000Z', oleh: 'Administrator', peran: 'admin', alasan: 'Adendum 1', catatan: null, foto: 0 },
  { jenis: 'realisasi', id: 12, aksi: 'edit', paket: { id: 1, nama: 'Paket 1' }, ruas: { kode: 'A', nama: 'Ruas Aroepala' }, nilai: 42, pada: '2026-12-09T03:00:00.000Z', oleh: 'Pengawas Satu', peran: 'pengawas', alasan: 'salah ketik', catatan: null, foto: 2 },
  { jenis: 'realisasi', id: 11, aksi: 'kirim', paket: { id: 1, nama: 'Paket 1' }, ruas: { kode: 'A', nama: 'Ruas Aroepala' }, nilai: 40, pada: '2026-12-09T02:00:00.000Z', oleh: 'Pengawas Satu', peran: 'pengawas', alasan: null, catatan: 'lapis AC', foto: 1 },
  { jenis: 'realisasi', id: 10, aksi: 'kirim', paket: { id: 2, nama: 'Paket 2' }, ruas: { kode: 'C', nama: 'Ruas Cikoro' }, nilai: 45.5, pada: '2026-12-02T01:00:00.000Z', oleh: 'Pengawas Dua', peran: 'pengawas', alasan: null, catatan: null, foto: 0 },
] };
const STATUS = { bulan: '2026-12', paket: [{ id: 1, nama: 'Paket 1', ruas: [
  { ...R('A', 'Ruas Aroepala', 1, 'dikerjakan'), sudah_diisi: true, isian_bulan: { jumlah: 2, status: 'diedit', pertama: '2026-12-09T02:00:00.000Z', terakhir: '2026-12-09T03:00:00.000Z', oleh: 'Pengawas Satu', nilai: 42, alasan: 'salah ketik', foto: 2 } },
  { ...R('B', 'Ruas Bontoramba', 1, 'dikerjakan'), sudah_diisi: false, isian_bulan: null },
] }] };
vi.mock('../../api/client.js', async () => ({
  ...(await vi.importActual('../../api/client.js')),
  apiFetch: vi.fn(async (url) => (/^\/api\/(jalan|semua|irigasi)\/aktivitas/.test(url) ? AKTIVITAS : STATUS)),
}));
const { default: RiwayatIsian } = await import('./RiwayatIsian.jsx');

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-15T10:00:00+08:00')); });
afterEach(() => vi.useRealTimers());
const tampil = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter><RiwayatIsian /></MemoryRouter>
  </QueryClientProvider>,
);

describe('RiwayatIsian (admin)', () => {
  it('pengisi bulan ini dengan jumlah kirim/edit; aktivitas per tanggal, terbaru dulu, dengan label jelas', async () => {
    tampil();
    const tgl9 = await screen.findByRole('list', { name: 'Aktivitas 9 Des 2026' });
    expect(screen.getByRole('tab', { name: 'Aktivitas (4)' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Pengisi: Semua pengisi' }));
    const pengisi = screen.getByRole('group', { name: 'Pengisi' });
    expect(within(pengisi).getByLabelText(/Pengawas Satu/).closest('label')).toHaveTextContent('Pengawas · 1 kirim · 1 edit');
    expect(within(pengisi).getByLabelText(/Administrator/).closest('label')).toHaveTextContent('Admin · 0 kirim · 1 edit');
    const baris = within(tgl9).getAllByRole('listitem');
    expect(baris.map((b) => b.textContent)).toEqual([
      expect.stringMatching(/13\.10Ubah rencana65,0%Ruas Aroepala.*oleh Administrator \(Admin\).*Alasan: Adendum 1/),
      expect.stringMatching(/11\.00Edit realisasi42,0%.*oleh Pengawas Satu \(Pengawas\) · 2 foto.*Alasan: salah ketik/),
      expect.stringMatching(/10\.00Kirim realisasi40,0%.*1 foto.*Catatan: lapis AC/),
    ]);
    expect(within(baris[0]).getByRole('link', { name: 'Edit ruas ›' })).toHaveAttribute('href', '/isi/1/A?bulan=2026-12');
    expect(screen.getByRole('list', { name: 'Aktivitas 2 Des 2026' })).toHaveTextContent('Pengawas Dua');
  });
  it('saring jenis isian & pengisi (boleh beberapa orang); Hapus filter mengembalikan semua', async () => {
    tampil();
    fireEvent.click(await screen.findByRole('button', { name: 'Rencana' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    fireEvent.click(within(screen.getByRole('group', { name: 'Saring jenis isian' })).getByRole('button', { name: 'Semua' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pengisi: Semua pengisi' }));
    fireEvent.click(screen.getByLabelText(/Pengawas Dua/));
    expect(screen.queryByRole('list', { name: 'Aktivitas 9 Des 2026' })).toBeNull();
    expect(screen.getByRole('tab', { name: 'Aktivitas (1)' })).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(/Administrator/));
    expect(screen.getByRole('button', { name: 'Pengisi: 2 dipilih' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Aktivitas (2)' })).toBeInTheDocument();
    const filter = screen.getByRole('region', { name: 'Filter riwayat' });
    expect(filter).toHaveTextContent('2 dari 4 aktivitas oleh Pengawas Dua, Administrator');
    fireEvent.click(within(filter).getByRole('button', { name: 'Hapus filter' }));
    expect(screen.getByRole('tab', { name: 'Aktivitas (4)' })).toBeInTheDocument();
  });
  it('cari (2026-12-14): menyaring aktivitas & status per ruas/saluran; pilihan jenis Semua/Jalan/Irigasi memanggil API yang sesuai', async () => {
    const { apiFetch } = await import('../../api/client.js');
    tampil();
    await screen.findByRole('list', { name: 'Aktivitas 9 Des 2026' });
    fireEvent.change(screen.getByRole('searchbox', { name: /Cari/ }), { target: { value: 'cikoro' } });
    expect(screen.queryByRole('list', { name: 'Aktivitas 9 Des 2026' })).toBeNull();
    expect(screen.getByRole('list', { name: 'Aktivitas 2 Des 2026' })).toHaveTextContent('Ruas Cikoro');
    fireEvent.change(screen.getByRole('searchbox', { name: /Cari/ }), { target: { value: 'bonto' } });
    fireEvent.click(screen.getByRole('tab', { name: /Status per/ }));
    const status = screen.getByRole('tabpanel');
    expect(status).toHaveTextContent('Ruas Bontoramba');
    expect(status).not.toHaveTextContent('Ruas Aroepala');
    fireEvent.change(screen.getByLabelText('Jenis preservasi'), { target: { value: 'irigasi' } });
    expect(apiFetch.mock.calls.some(([u]) => u.startsWith('/api/irigasi/aktivitas'))).toBe(true);
    expect(apiFetch.mock.calls.some(([u]) => u.startsWith('/api/semua/aktivitas'))).toBe(true);
  });
  it('tab Status per ruas: belum/terkirim/diedit + tombol Edit menuju form bulan itu', async () => {
    tampil();
    fireEvent.click(await screen.findByRole('tab', { name: 'Status per ruas/saluran' }));
    const daftar = await screen.findByRole('list', { name: 'Paket 1' });
    const a = within(daftar).getByRole('link', { name: /Ruas Aroepala/ });
    expect(a).toHaveTextContent('Diedit 1×');
    expect(a).toHaveTextContent('Edit ›');
    expect(a).toHaveAttribute('href', '/isi/1/A?bulan=2026-12');
    expect(within(daftar).getByRole('link', { name: /Ruas Bontoramba/ })).toHaveTextContent('Belum diisi');
  });
});
