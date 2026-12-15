import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { AuthContext } from '../auth/AuthProvider.jsx';
import Akun from './Akun.jsx';

afterEach(() => vi.unstubAllGlobals());

function tampil(logout) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{"contoh":false}', { headers: { 'content-type': 'application/json' } })));
  render(
    <AuthContext.Provider value={{ user: { id: 2, username: 'pengawas1', nama: 'Pengawas Satu', role: 'pengawas' }, logout }}>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={['/akun']}>
          <Routes><Route path="/akun" element={<Akun />} /><Route path="/login" element={<p>Halaman login</p>} /></Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </AuthContext.Provider>,
  );
}

describe('Akun (HP)', () => {
  it('satu tautan Dashboard (jalan & irigasi dipilih lewat pemilih modul)', () => {
    tampil(vi.fn());
    expect(screen.getByRole('link', { name: /^Dashboard/ })).toHaveAttribute('href', '/dashboard');
    expect(screen.queryByRole('link', { name: /irigasi/i })).toBeNull();
  });
  it('Keluar → konfirmasi dulu, baru logout', async () => {
    const logout = vi.fn(async () => {});
    tampil(logout);
    fireEvent.click(screen.getByRole('button', { name: 'Keluar' }));
    expect(logout).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole('alertdialog', { name: 'Yakin ingin keluar?' })).getByRole('button', { name: 'Ya, keluar' }));
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Halaman login')).toBeInTheDocument();
  });
});
