import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import { AuthContext } from './AuthProvider.jsx';
import RequireAuth from './RequireAuth.jsx';
import Login from '../pages/Login.jsx';

function renderAt(path, user) {
  const value = { user, loading: false, login: async () => {}, logout: async () => {} };
  return render(
    <AuthContext.Provider value={value}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/peta" element={<RequireAuth><p>ISI PETA</p></RequireAuth>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe('RequireAuth & Login', () => {
  it('tanpa user → halaman login, isi terlindungi tidak tampil', () => {
    renderAt('/peta', null);
    expect(screen.getByRole('button', { name: 'Masuk' })).toBeInTheDocument();
    expect(screen.queryByText('ISI PETA')).toBeNull();
  });

  it('dengan user → isi terlindungi tampil', () => {
    renderAt('/peta', { id: 1, username: 'budi', nama: 'Budi', role: 'viewer' });
    expect(screen.getByText('ISI PETA')).toBeInTheDocument();
  });

  it('?alasan=sesi menampilkan pesan sesi berakhir', () => {
    renderAt('/login?alasan=sesi', null);
    expect(screen.getByText('Sesi berakhir, silakan masuk lagi. Isian yang belum tersimpan tetap ada.')).toBeInTheDocument();
  });
});
