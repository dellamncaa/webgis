import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { DATA_RUAS } from '../../uji/dataRuas.js';
import { AuthContext } from '../../auth/AuthProvider.jsx';

vi.mock('../../api/client.js', () => ({ apiFetch: vi.fn(async () => DATA_RUAS) }));
const { default: Tabel } = await import('./Tabel.jsx');

function Lokasi() { const l = useLocation(); return <p data-testid="lokasi">{l.pathname + l.search}</p>; }
function tampil(url = '/tabel') {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[url]}>
        <Routes><Route path="/tabel" element={<Tabel />} /><Route path="/peta" element={<Lokasi />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const barisTabel = () => within(screen.getByRole('table')).getAllByRole('row').slice(1);

describe('Tabel', () => {
  it('filter URL yang sama dengan peta: ?paket=1 → 2 baris', async () => {
    tampil('/tabel?paket=1');
    await screen.findByRole('table');
    expect(barisTabel()).toHaveLength(2);
    expect(screen.getByText('2 ruas/saluran')).toBeInTheDocument();
  });
  it('bawaan: urut Deviasi naik (paling tertinggal di atas); klik header membalik; aria-sort', async () => {
    tampil();
    await screen.findByRole('table');
    expect(barisTabel()[0]).toHaveTextContent('Ruas Aroepala');
    expect(screen.getByRole('columnheader', { name: 'Deviasi' })).toHaveAttribute('aria-sort', 'ascending');
    fireEvent.click(screen.getByRole('button', { name: 'Deviasi' }));
    expect(screen.getByRole('columnheader', { name: 'Deviasi' })).toHaveAttribute('aria-sort', 'descending');
    expect(barisTabel()[0]).toHaveTextContent('Ruas Bontoramba');
  });
  it('rencana & realisasi menampilkan tanggal diperbarui; kolom Update terakhir', async () => {
    tampil('/tabel?paket=1');
    await screen.findByRole('table');
    const aroepala = barisTabel().find((b) => b.textContent.includes('Ruas Aroepala'));
    expect(aroepala).toHaveTextContent('60,0%20 Nov 2026');
    expect(aroepala).toHaveTextContent('40,0%5 Des 2026');
    expect(aroepala).toHaveTextContent('−20,0%');
    expect(aroepala).toHaveTextContent('Dalam pengerjaan');
    expect(screen.getByRole('columnheader', { name: 'Update terakhir' })).toBeInTheDocument();
  });
  it('klik baris → peta dengan ruas terpilih, filter ikut', async () => {
    tampil('/tabel?paket=2');
    await screen.findByRole('table');
    fireEvent.click(within(screen.getByRole('table')).getByText('Ruas Cikoro'));
    expect(screen.getByTestId('lokasi')).toHaveTextContent('/peta?paket=2&pilih=ruas%3AC');
  });
  it('kolom Jenis preservasi berisi tag "Preservasi Jalan"; navigasi halaman menampilkan jumlah baris', async () => {
    tampil('/tabel?paket=1');
    await screen.findByRole('table');
    expect(screen.getByRole('columnheader', { name: 'Jenis preservasi' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Foto' })).toBeInTheDocument();
    expect(within(barisTabel()[0]).getByText('Preservasi Jalan')).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Halaman tabel' });
    expect(nav).toHaveTextContent('1–2 dari 2');
    expect(within(nav).getByLabelText('Baris per halaman')).toHaveValue('25');
  });
  it('filter tanpa hasil → pesan kosong', async () => {
    tampil('/tabel?status=selesai');
    expect(await screen.findByText('Tidak ada ruas/saluran yang cocok dengan filter.')).toBeInTheDocument();
  });
  it('pengawas hanya melihat ruas paket tugasnya + keterangan', async () => {
    render(
      <AuthContext.Provider value={{ user: { id: 5, role: 'pengawas', paket_ids: [1] } }}>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <MemoryRouter initialEntries={['/tabel']}><Routes><Route path="/tabel" element={<Tabel />} /></Routes></MemoryRouter>
        </QueryClientProvider>
      </AuthContext.Provider>,
    );
    await screen.findByRole('table');
    expect(barisTabel().map((b) => b.textContent)).toEqual([expect.stringMatching(/Aroepala/), expect.stringMatching(/Bontoramba/)]);
    expect(screen.getByRole('note')).toHaveTextContent('Menampilkan 2 ruas/saluran dari 1 paket yang ditugaskan kepada Anda.');
  });
});
