import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { AuthContext } from '../auth/AuthProvider.jsx';
import Pengaturan from './Pengaturan.jsx';

const USERS = [
  { id: 1, username: 'admin', nama: 'Administrator', role: 'admin', aktif: true, opd: null, paket_ids: [], last_login: '2026-12-06T09:00:00Z' },
  { id: 2, username: 'bmbk', nama: 'Operator Bina Marga', role: 'pengawas', aktif: true, opd: { kode: 'BMBK', nama: 'Dinas Bina Marga' }, paket_ids: [1, 2], last_login: null },
];
const PAKET = [{ id: 1, kode: 'MYC-P1', nama: 'Paket 1 - Preservasi Jalan' }, { id: 2, kode: 'MYC-P2', nama: 'Paket 2 - Preservasi Jalan' }, { id: 3, kode: 'MYC-P3', nama: 'Paket 3 - Preservasi Jalan' }];
const OPD = [{ kode: 'BMBK', nama: 'Dinas Bina Marga' }, { kode: 'SDACKTR', nama: 'Dinas SDA' }];
const res = (body, status = 200) => new Response(body == null ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function renderPage(role = 'admin', handler) {
  const fetchMock = vi.fn((url, init = {}) => {
    const h = handler?.(String(url), init);
    if (h) return Promise.resolve(h);
    if (String(url) === '/api/admin/pengguna/opd') return Promise.resolve(res(OPD));
    if (String(url) === '/api/admin/pengguna/paket') return Promise.resolve(res(PAKET));
    return Promise.resolve(res(USERS));
  });
  vi.stubGlobal('fetch', fetchMock);
  render(
    <AuthContext.Provider value={{ user: { id: 1, role } }}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={['/pengaturan']}>
          <Routes>
            <Route path="/pengaturan" element={<Pengaturan />} />
            <Route path="/peta" element={<p>Halaman peta</p>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </AuthContext.Provider>,
  );
  return fetchMock;
}
const body = (m, url) => JSON.parse(m.mock.calls.find(([u, i]) => u === url && i?.method && i.method !== 'GET')[1].body);

afterEach(() => vi.unstubAllGlobals());

describe('Pengaturan', () => {
  it('bukan admin → dialihkan ke peta, tanpa memanggil API admin', async () => {
    const f = renderPage('pemantau');
    expect(await screen.findByText('Halaman peta')).toBeInTheDocument();
    expect(f).not.toHaveBeenCalled();
  });

  it('daftar akun dengan peran, OPD, paket ditugaskan, penanda akun sendiri', async () => {
    renderPage();
    const baris = (await screen.findByText('bmbk')).closest('tr');
    expect(within(baris).getByText('Pengawas')).toBeInTheDocument();
    expect(await within(baris).findByText('MYC-P1, MYC-P2')).toBeInTheDocument();
    expect(within(baris).getByText('BMBK')).toBeInTheDocument();
    expect(within(baris).getByText('Belum pernah')).toBeInTheDocument();
    expect(screen.getByText('(Anda)')).toBeInTheDocument();
  });

  it('tambah pengawas: pilih paket (centang), OPD opsional, konfirmasi sandi dicek, POST benar', async () => {
    const f = renderPage('admin', (url, init) => (url === '/api/admin/pengguna' && init.method === 'POST' ? res({ id: 3, username: 'pengawas3' }, 201) : null));
    fireEvent.click(await screen.findByRole('button', { name: '+ Tambah akun' }));
    const dlg = screen.getByRole('dialog');
    expect(within(dlg).getByLabelText('Peran')).toHaveValue('pemantau');
    expect(within(dlg).queryByRole('group', { name: 'Paket yang diawasi' })).toBeNull();
    fireEvent.change(within(dlg).getByLabelText('Username'), { target: { value: 'pengawas3' } });
    fireEvent.change(within(dlg).getByLabelText('Nama lengkap'), { target: { value: 'Pengawas Tiga' } });
    fireEvent.change(within(dlg).getByLabelText('Peran'), { target: { value: 'pengawas' } });
    const grup = await within(dlg).findByRole('group', { name: 'Paket yang diawasi' });
    fireEvent.click(within(grup).getByLabelText(/MYC-P3/));
    expect(within(dlg).getByLabelText('OPD (opsional)')).toHaveValue('');
    fireEvent.change(within(dlg).getByLabelText('Kata sandi awal'), { target: { value: 'SandiAwal12345' } });
    fireEvent.change(within(dlg).getByLabelText('Ulangi kata sandi'), { target: { value: 'beda' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Buat akun' }));
    expect(within(dlg).getByRole('alert')).toHaveTextContent('Konfirmasi kata sandi tidak sama');
    fireEvent.change(within(dlg).getByLabelText('Ulangi kata sandi'), { target: { value: 'SandiAwal12345' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Buat akun' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Akun pengawas3 dibuat');
    expect(body(f, '/api/admin/pengguna')).toEqual({ username: 'pengawas3', nama: 'Pengawas Tiga', role: 'pengawas', opd_kode: null, paket_ids: [3], password: 'SandiAwal12345' });
  });

  it('pengawas tanpa paket dicentang → diingatkan, tidak terkirim', async () => {
    const f = renderPage();
    fireEvent.click(await screen.findByRole('button', { name: '+ Tambah akun' }));
    const dlg = screen.getByRole('dialog');
    fireEvent.change(within(dlg).getByLabelText('Username'), { target: { value: 'p4' } });
    fireEvent.change(within(dlg).getByLabelText('Nama lengkap'), { target: { value: 'Pengawas Empat' } });
    fireEvent.change(within(dlg).getByLabelText('Peran'), { target: { value: 'pengawas' } });
    await within(dlg).findByRole('group', { name: 'Paket yang diawasi' });
    fireEvent.change(within(dlg).getByLabelText('Kata sandi awal'), { target: { value: 'SandiAwal12345' } });
    fireEvent.change(within(dlg).getByLabelText('Ulangi kata sandi'), { target: { value: 'SandiAwal12345' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Buat akun' }));
    expect(within(dlg).getByRole('alert')).toHaveTextContent('Centang minimal satu paket untuk pengawas');
    expect(f.mock.calls.some(([u, i]) => u === '/api/admin/pengguna' && i?.method === 'POST')).toBe(false);
  });

  it('akun sendiri: peran terkunci; tidak ada centang "Akun aktif"; tombol Hapus akun sendiri nonaktif', async () => {
    renderPage();
    expect(await screen.findByRole('button', { name: 'Hapus admin' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Ubah admin' }));
    const dlg = screen.getByRole('dialog');
    expect(within(dlg).getByLabelText('Peran')).toBeDisabled();
    expect(within(dlg).queryByLabelText(/Akun aktif/)).toBeNull();
  });

  it('ubah akun lain → PATCH tanpa field aktif; error server ditampilkan', async () => {
    const f = renderPage('admin', (url, init) => (url === '/api/admin/pengguna/2' && init.method === 'PATCH'
      ? res({ error: { code: 'LAST_ADMIN', message: 'Harus tersisa minimal satu admin aktif' } }, 400) : null));
    fireEvent.click(await screen.findByRole('button', { name: 'Ubah bmbk' }));
    const dlg = screen.getByRole('dialog');
    const grup = await within(dlg).findByRole('group', { name: 'Paket yang diawasi' });
    expect(within(grup).getByLabelText(/MYC-P1/)).toBeChecked();
    fireEvent.click(within(grup).getByLabelText(/MYC-P2/));
    fireEvent.click(within(dlg).getByRole('button', { name: 'Simpan' }));
    expect(await within(dlg).findByRole('alert')).toHaveTextContent('Harus tersisa minimal satu admin aktif');
    const b = body(f, '/api/admin/pengguna/2');
    expect(b).toMatchObject({ role: 'pengawas', opd_kode: 'BMBK', paket_ids: [1] });
    expect(b).not.toHaveProperty('aktif');
  });

  it('ubah akun: username bisa diganti → PATCH membawa username baru, toast memakai username baru', async () => {
    const f = renderPage('admin', (url, init) => (url === '/api/admin/pengguna/2' && init.method === 'PATCH' ? res({ ...USERS[1], username: 'bina.marga' }) : null));
    fireEvent.click(await screen.findByRole('button', { name: 'Ubah bmbk' }));
    const dlg = screen.getByRole('dialog');
    const isian = within(dlg).getByLabelText('Username');
    expect(isian).toHaveValue('bmbk');
    fireEvent.change(isian, { target: { value: 'bina.marga' } });
    expect(dlg).toHaveTextContent('masuk dengan username baru');
    fireEvent.click(within(dlg).getByRole('button', { name: 'Simpan' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Akun bina.marga diperbarui');
    expect(body(f, '/api/admin/pengguna/2')).toMatchObject({ username: 'bina.marga' });
  });

  it('hapus akun: konfirmasi dulu; Batal tidak memanggil API; Ya → DELETE lalu toast', async () => {
    const f = renderPage('admin', (url, init) => (url === '/api/admin/pengguna/2' && init.method === 'DELETE' ? res(null, 204) : null));
    fireEvent.click(await screen.findByRole('button', { name: 'Hapus bmbk' }));
    let dlg = screen.getByRole('alertdialog', { name: 'Hapus akun bmbk?' });
    expect(dlg).toHaveTextContent('tetap tersimpan');
    fireEvent.click(within(dlg).getByRole('button', { name: 'Batal' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(f.mock.calls.some(([, i]) => i?.method === 'DELETE')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Hapus bmbk' }));
    dlg = screen.getByRole('alertdialog');
    fireEvent.click(within(dlg).getByRole('button', { name: 'Ya, hapus akun' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Akun bmbk dihapus');
    expect(f.mock.calls.some(([u, i]) => u === '/api/admin/pengguna/2' && i?.method === 'DELETE')).toBe(true);
  });

  it('reset sandi: minimal 10 karakter, lalu POST', async () => {
    const f = renderPage('admin', (url, init) => (url === '/api/admin/pengguna/2/password' && init.method === 'POST' ? res(null, 204) : null));
    fireEvent.click(await screen.findByRole('button', { name: 'Reset kata sandi bmbk' }));
    const dlg = screen.getByRole('dialog');
    fireEvent.change(within(dlg).getByLabelText('Kata sandi baru'), { target: { value: 'pendek' } });
    fireEvent.change(within(dlg).getByLabelText('Ulangi kata sandi'), { target: { value: 'pendek' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Reset kata sandi' }));
    expect(within(dlg).getByRole('alert')).toHaveTextContent('minimal 10');
    fireEvent.change(within(dlg).getByLabelText('Kata sandi baru'), { target: { value: 'SandiBaru67890' } });
    fireEvent.change(within(dlg).getByLabelText('Ulangi kata sandi'), { target: { value: 'SandiBaru67890' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Reset kata sandi' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Kata sandi bmbk direset');
    expect(body(f, '/api/admin/pengguna/2/password')).toEqual({ password: 'SandiBaru67890' });
  });

  it('tab Akun | Rencana | Tentang aplikasi (Cek data dihapus; ?tab=cek lama → Kelola akun)', async () => {
    renderPage();
    const tab = await screen.findByRole('tablist', { name: 'Pengaturan' });
    expect(within(tab).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Kelola akun', 'Rencana', 'Tentang aplikasi']);
    fireEvent.click(within(tab).getByRole('tab', { name: 'Rencana' }));
    expect(await screen.findByRole('region', { name: 'Pilih paket' })).toBeInTheDocument();
    expect(within(tab).getByRole('tab', { name: 'Rencana' })).toHaveAttribute('aria-selected', 'true');
  });

  it('tab Tentang aplikasi: pengembang SuperMap Indonesia & teknologi yang dipakai', async () => {
    renderPage('admin');
    fireEvent.click(await screen.findByRole('tab', { name: 'Tentang aplikasi' }));
    expect(screen.getByRole('region', { name: 'Pengembang' })).toHaveTextContent('SuperMap Indonesia');
    const stack = screen.getByRole('region', { name: 'Teknologi yang digunakan' });
    expect(stack).toHaveTextContent('SuperMap iServer');
    expect(stack).toHaveTextContent('SuperMap iClient for MapLibre12.1.5');
    expect(stack).toHaveTextContent('PostgreSQL + PostGIS');
  });
});
