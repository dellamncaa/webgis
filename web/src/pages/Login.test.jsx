import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { AuthContext } from '../auth/AuthProvider.jsx';
import Login from './Login.jsx';
// App.jsx memuat semua halaman (termasuk peta); MapLibre tidak perlu dimuat di test ini.
vi.mock('../map/MapView.jsx', () => ({ default: () => null }));
import { berandaUntuk } from '../App.jsx';
import { ApiRequestError } from '../api/client.js';

function Lokasi() { const l = useLocation(); return <p data-testid="lokasi">{l.pathname}</p>; }
function tampil(role, url = '/login', gagal = null) {
  const login = vi.fn(async () => { if (gagal) throw gagal; return { id: 1, role }; });
  render(
    <AuthContext.Provider value={{ user: null, login }}>
      <MemoryRouter initialEntries={[url]}>
        <Routes><Route path="/login" element={<Login />} /><Route path="*" element={<Lokasi />} /></Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
  const isi = (ingat) => {
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'budi' } });
    fireEvent.change(screen.getByLabelText('Kata sandi'), { target: { value: 'Rahasia12345' } });
    if (ingat) fireEvent.click(screen.getByLabelText('Ingat saya di perangkat ini (7 hari)'));
    fireEvent.click(screen.getByRole('button', { name: 'Masuk' }));
  };
  return { login, isi };
}

describe('Login', () => {
  it('berandaUntuk: pengawas → Ruas saya, lainnya → Peta', () => {
    expect(berandaUntuk('pengawas')).toBe('/ruas-saya');
    expect(berandaUntuk('pemantau')).toBe('/peta');
    expect(berandaUntuk('admin')).toBe('/peta');
  });
  it('"Ingat saya" tidak dicentang secara bawaan; dicentang → login(u, p, true); pengawas mendarat di Ruas saya', async () => {
    const { login, isi } = tampil('pengawas');
    expect(screen.getByLabelText('Ingat saya di perangkat ini (7 hari)')).not.toBeChecked();
    isi(true);
    await waitFor(() => expect(login).toHaveBeenCalledWith('budi', 'Rahasia12345', true));
    expect(await screen.findByTestId('lokasi')).toHaveTextContent('/ruas-saya');
  });
  it('?next= diutamakan (kembali ke halaman sebelum sesi habis) dan pesan sesi menenangkan', async () => {
    const { login, isi } = tampil('pengawas', '/login?alasan=sesi&next=%2Fjalan%2Fisi%2F1%2FA');
    expect(screen.getByRole('status')).toHaveTextContent('Sesi berakhir, silakan masuk lagi. Isian yang belum tersimpan tetap ada.');
    isi(false);
    await waitFor(() => expect(login).toHaveBeenCalledWith('budi', 'Rahasia12345', false));
    expect(await screen.findByTestId('lokasi')).toHaveTextContent('/isi/1/A');
  });
  it('ikon mata menampilkan & menyembunyikan kata sandi', () => {
    tampil('admin');
    const sandi = screen.getByLabelText('Kata sandi');
    expect(sandi).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: 'Tampilkan kata sandi' }));
    expect(sandi).toHaveAttribute('type', 'text');
    fireEvent.click(screen.getByRole('button', { name: 'Sembunyikan kata sandi' }));
    expect(sandi).toHaveAttribute('type', 'password');
  });
  it('kata sandi salah → pesan spesifik & kolom kata sandi ditandai', async () => {
    const { isi } = tampil('admin', '/login', new ApiRequestError(401, 'WRONG_PASSWORD', 'Kata sandi salah. Periksa huruf besar/kecil, atau hubungi admin untuk reset.'));
    isi(false);
    expect(await screen.findByRole('alert')).toHaveTextContent('Kata sandi salah');
    expect(screen.getByLabelText('Kata sandi')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Username')).not.toHaveAttribute('aria-invalid');
  });
  it('username tidak terdaftar → kolom username ditandai', async () => {
    const { isi } = tampil('admin', '/login', new ApiRequestError(401, 'USERNAME_NOT_FOUND', 'Username tidak terdaftar. Periksa ejaannya atau hubungi admin.'));
    isi(false);
    expect(await screen.findByRole('alert')).toHaveTextContent('Username tidak terdaftar');
    expect(screen.getByLabelText('Username')).toHaveAttribute('aria-invalid', 'true');
  });
});
