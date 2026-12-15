import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { AuthContext } from '../auth/AuthProvider.jsx';
import AppShell from './AppShell.jsx';
import { ModulProvider } from '../lib/modul.jsx';
// App.jsx memuat semua halaman (termasuk peta); MapLibre tidak perlu dimuat di test ini.
vi.mock('../map/MapView.jsx', () => ({ default: () => null }));
import { Alihkan } from '../App.jsx';

function Lokasi() { const l = useLocation(); return <p data-testid="lokasi">{l.pathname + l.search}</p>; }

function renderShell(role, path = '/peta', logout = async () => {}, { modul } = {}) {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{"contoh":false}', { headers: { 'content-type': 'application/json' } }))));
  render(
    <AuthContext.Provider value={{ user: { id: 1, username: 'u', nama: 'Uji Coba', role }, logout }}>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={[path]}>
          <ModulProvider awal={modul ?? 'jalan'}>
            <Routes>
              <Route element={<AppShell />}>
                <Route path="/peta" element={<Lokasi />} />
                <Route path="/dashboard" element={<Lokasi />} />
                <Route path="/login" element={<Lokasi />} />
              </Route>
              <Route path="/jalan/peta" element={<Alihkan to="/peta" />} />
              <Route path="/irigasi/dashboard" element={<Alihkan to="/dashboard" jenis="irigasi" />} />
            </Routes>
          </ModulProvider>
        </MemoryRouter>
      </QueryClientProvider>
    </AuthContext.Provider>,
  );
}

afterEach(() => { vi.unstubAllGlobals(); delete window.matchMedia; });

/** Simulasi layar HP 375 px (useLayarKecil memakai matchMedia). */
function layarHP() {
  window.matchMedia = vi.fn((q) => ({ matches: q.includes('max-width: 767px'), media: q, addEventListener() {}, removeEventListener() {} }));
}

describe('AppShell', () => {
  it('menu umum (jalan & irigasi), tanpa pemilih jenis; Pengaturan hanya admin; halaman aktif ditandai', () => {
    renderShell('pemantau', '/dashboard');
    for (const n of ['Peta Preservasi', 'Tabel Ruas dan Saluran', 'Dashboard']) expect(screen.getByRole('link', { name: n })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Tampilkan data' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Peta irigasi' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Pengaturan' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('Pemantau')).toBeInTheDocument();
  });
  it('menu "Ruas saya" di menu samping untuk pengawas & admin, tidak untuk pemantau', () => {
    renderShell('pengawas');
    expect(screen.getByRole('link', { name: 'Ruas saya' })).toHaveAttribute('href', '/ruas-saya');
  });
  it('admin: menu "Riwayat isian" menggantikan "Ruas saya"', () => {
    renderShell('admin');
    expect(screen.getByRole('link', { name: 'Riwayat isian' })).toHaveAttribute('href', '/riwayat-isian');
    expect(screen.queryByRole('link', { name: 'Ruas saya' })).toBeNull();
  });
  it('pemantau tidak punya menu "Ruas saya"', () => {
    renderShell('pemantau');
    expect(screen.queryByRole('link', { name: 'Ruas saya' })).toBeNull();
  });
  it('Keluar minta konfirmasi: Batal tetap di halaman; Ya → logout & ke /login', async () => {
    const logout = vi.fn(async () => {});
    renderShell('admin', '/peta', logout);
    fireEvent.click(screen.getByRole('button', { name: 'Keluar' }));
    const dlg = screen.getByRole('alertdialog', { name: 'Yakin ingin keluar?' });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Batal' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(logout).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Keluar' }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Ya, keluar' }));
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    // navigate('/login') terjadi sesudah logout() selesai: tunggu sampai lokasinya benar-benar berubah
    await waitFor(() => expect(screen.getByTestId('lokasi')).toHaveTextContent('/login'));
  });
  it('admin melihat Pengaturan & tombol Keluar', () => {
    renderShell('admin');
    expect(screen.getByRole('link', { name: 'Pengaturan' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Keluar' })).toBeInTheDocument();
  });
  it('alamat lama /jalan/* dialihkan, query ikut', () => {
    renderShell('pemantau', '/jalan/peta?pilih=ruas:MYC-P1-01');
    expect(screen.getByTestId('lokasi')).toHaveTextContent('/peta?pilih=ruas%3AMYC-P1-01');
  });
  it('alamat lama /irigasi/* → halaman yang sama dengan filter ?jenis=irigasi', () => {
    renderShell('pemantau', '/irigasi/dashboard');
    expect(screen.getByTestId('lokasi')).toHaveTextContent('/dashboard?jenis=irigasi');
  });
  it('admin: menu Geometri garis', () => {
    renderShell('admin');
    expect(screen.getByRole('link', { name: 'Geometri garis' })).toHaveAttribute('href', '/geometri');
  });
  it('HP: pengawas mendapat 4 item termasuk "Ruas saya"', () => {
    layarHP();
    renderShell('pengawas');
    const nav = screen.getByRole('navigation', { name: 'Navigasi bawah' });
    expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual(['Peta', 'Tabel', 'Ruas saya', 'Akun']);
    expect(within(nav).getByRole('link', { name: 'Ruas saya' })).toHaveAttribute('href', '/ruas-saya');
  });
  it('desktop: tidak ada navigasi bawah', () => {
    renderShell('pengawas');
    expect(screen.queryByRole('navigation', { name: 'Navigasi bawah' })).toBeNull();
  });
});
