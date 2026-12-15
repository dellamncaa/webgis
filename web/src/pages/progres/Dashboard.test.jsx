import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { DATA_RUAS } from '../../uji/dataRuas.js';
import { AuthContext } from '../../auth/AuthProvider.jsx';
import { ModulProvider } from '../../lib/modul.jsx';

const KURVA = [{ periode: '2026-10', ren: 40, real: 35, jumlah: 3 }, { periode: '2026-11', ren: 50, real: 43.5, jumlah: 3 }];
const panggilan = [];
vi.mock('../../api/client.js', () => ({
  apiFetch: vi.fn(async (url) => { panggilan.push(url); return /^\/api\/(jalan|irigasi|semua)\/kurva/.test(url) ? KURVA : DATA_RUAS; }),
}));
const { default: Dashboard } = await import('./Dashboard.jsx');

function Lokasi() { const l = useLocation(); return <p data-testid="lokasi">{l.pathname + l.search}</p>; }
function tampil(url = '/dashboard', modul = 'jalan') {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[url]}>
        <ModulProvider awal={modul}>
          <Routes><Route path="/dashboard" element={<Dashboard />} /><Route path="/peta" element={<Lokasi />} /></Routes>
        </ModulProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Dashboard', () => {
  it('filter Jenis = Irigasi (?jenis=irigasi): data & kurva S dari /api/irigasi, istilah saluran', async () => {
    tampil('/dashboard?jenis=irigasi');
    await screen.findByTestId('kartu-ruas');
    expect(panggilan).toContain('/api/irigasi/ruas');
    expect(panggilan).toContain('/api/irigasi/kurva');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Progres saluran irigasi bulan');
    expect(within(screen.getByTestId('kartu-ruas')).getByText('Saluran')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /Saluran tertinggal dari rencana/ })).toBeInTheDocument();
  });
  it('kartu dari daftar ruas yang sama dengan tabel: ?paket=1 → Ruas 2, tertinggal 1, laporan terakhir 5 Des', async () => {
    tampil('/dashboard?paket=1');
    await screen.findByTestId('kartu-ruas');
    expect(within(screen.getByTestId('kartu-ruas')).getByText('2')).toBeInTheDocument();
    expect(within(screen.getByTestId('kartu-tertinggal')).getByText('1')).toBeInTheDocument();
    expect(within(screen.getByTestId('kartu-update')).getByText('5 Des 2026')).toBeInTheDocument();
    expect(screen.queryByTestId('kartu-kritis')).toBeNull();
  });
  it('kurva S memakai /api/semua/kurva (tanpa filter jenis) dengan paket & kab dari filter', async () => {
    tampil('/dashboard?paket=1&kab=7306');
    expect(await screen.findByRole('img', { name: /Kurva S: Nov 2026 rencana 50,0%, realisasi 43,5%/ })).toBeInTheDocument();
    expect(panggilan.some((u) => u === '/api/semua/kurva?paket=1&kab=7306')).toBe(true);
  });
  it('per kab/kota & daftar ruas tertinggal (urut paling minus, deviasi bertanda) → klik membuka peta', async () => {
    tampil();
    expect(await screen.findByRole('list', { name: 'Realisasi per kabupaten/kota' })).toHaveTextContent('Gowa');
    const t = screen.getByRole('region', { name: /Ruas\/saluran tertinggal dari rencana \(2\)/ });
    const baris = within(t).getAllByRole('row').slice(1).map((b) => b.textContent);
    expect(baris[0]).toMatch(/Preservasi Jalan.*Ruas Aroepala.*−20,0%/);
    expect(baris[1]).toMatch(/Ruas Cikoro.*−4,5%/);
    expect(within(t).getByRole('navigation', { name: 'Halaman ruas/saluran tertinggal' })).toHaveTextContent('1–2 dari 2');
    fireEvent.click(within(t).getByText('Ruas Aroepala'));
    expect(screen.getByTestId('lokasi')).toHaveTextContent('/peta?pilih=ruas%3AA');
  });
  it('pengawas: dashboard tetap semua paket, ruas tertinggal miliknya diberi label "Paket Anda" + keterangan', async () => {
    render(
      <AuthContext.Provider value={{ user: { id: 5, role: 'pengawas', paket_ids: [1] } }}>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <MemoryRouter initialEntries={['/dashboard']}><Routes><Route path="/dashboard" element={<Dashboard />} /><Route path="/peta" element={<Lokasi />} /></Routes></MemoryRouter>
        </QueryClientProvider>
      </AuthContext.Provider>,
    );
    const panel = await screen.findByRole('region', { name: /Ruas\/saluran tertinggal dari rencana/ });
    expect(within(panel).getByRole('note')).toHaveTextContent('1 ruas/saluran yang tertinggal adalah milik paket yang ditugaskan kepada Anda.');
    const baris = within(panel).getAllByRole('row').slice(1);
    expect(baris).toHaveLength(2); // Aroepala (paket 1) & Cikoro (paket 2): semua paket tetap tampil
    const aroepala = baris.find((b) => b.textContent.includes('Aroepala'));
    const cikoro = baris.find((b) => b.textContent.includes('Cikoro'));
    expect(aroepala).toHaveTextContent('PAKET ANDA');
    expect(cikoro).not.toHaveTextContent('PAKET ANDA');
    // hanya ruas paket sendiri yang bisa diklik
    expect(within(aroepala).getByRole('button')).toBeInTheDocument();
    expect(within(cikoro).queryByRole('button')).toBeNull();
    fireEvent.click(within(cikoro).getByText('Ruas Cikoro'));
    expect(screen.queryByTestId('lokasi')).toBeNull();
    fireEvent.click(within(aroepala).getByRole('button'));
    expect(screen.getByTestId('lokasi')).toHaveTextContent('/peta');
  });
});
