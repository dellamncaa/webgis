import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { R } from '../uji/dataRuas.js';

vi.mock('../api/client.js', async () => ({
  ...(await vi.importActual('../api/client.js')),
  apiFetch: vi.fn(async () => ({
    rencana: [{ id: 1, paket_id: 1, periode: '2026-11', nilai: 60, oleh: 'Administrator', pada: '2026-11-20T03:00:00.000Z' }],
    realisasi: [
      { id: 3, paket_id: 1, periode: '2026-12', nilai: 45, oleh: 'Pengawas Satu', pada: '2026-12-09T02:00:00.000Z', foto: [] },
      { id: 2, paket_id: 1, periode: '2026-11', nilai: 40, oleh: 'Pengawas Satu', pada: '2026-12-05T06:15:00.000Z', foto: [11, 12] },
    ],
  })),
}));
vi.mock('../components/KurvaMini.jsx', () => ({ default: () => null }));
const { default: PanelRuas } = await import('./PanelRuas.jsx');

describe('PanelRuas: foto dokumentasi', () => {
  it('menampilkan foto realisasi terbaru yang berfoto + foto di riwayat, ditautkan ke ukuran penuh', async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><PanelRuas ruas={R('A', 'Ruas Aroepala', 1, 'dikerjakan')} onKembali={() => {}} /></MemoryRouter>
      </QueryClientProvider>,
    );
    const terakhir = await screen.findByRole('list', { name: 'Foto dokumentasi terakhir' });
    const img = within(terakhir).getAllByRole('img');
    expect(img.map((x) => x.getAttribute('src'))).toEqual(['/api/jalan/foto/11', '/api/jalan/foto/12']);
    expect(within(terakhir).getAllByRole('link')[0]).toHaveAttribute('href', '/api/jalan/foto/11');
    expect(screen.getByRole('list', { name: 'Foto realisasi Nov 2026' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Foto realisasi Des 2026' })).toBeNull(); // isian tanpa foto
  });
});
