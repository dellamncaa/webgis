import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const PAKET = [
  { id: 1, kode: 'MYC-P1', nama: 'Paket 1', jenis: 'jalan' },
  { id: 2, kode: 'MYC-P2', nama: 'Paket 2', jenis: 'jalan' },
  { id: 7, kode: 'PDI-1', nama: 'Paket Daerah Irigasi 1', jenis: 'irigasi' },
];
const KISI = { paket: [{ id: 1, kode: 'MYC-P1', nama: 'Paket 1', jenis: 'jalan', bulan: ['2026-11', '2026-12'],
  ruas: [{ kode: 'A', nama: 'Ruas A', nilai: { '2026-11': 94.4 } }] }] };
const PRATINJAU = {
  ringkasan: { baru: 1, ubah: 1, tidakBerubah: 0, galat: 0, paket: 1, ruas: 1 },
  perubahan: [
    { paket_id: 1, paket_kode: 'MYC-P1', jenis: 'jalan', kode: 'A', nama: 'Ruas A', periode: '2026-11', lama: 94.4, baru: 95, status: 'ubah', alasan: null },
    { paket_id: 1, paket_kode: 'MYC-P1', jenis: 'jalan', kode: 'A', nama: 'Ruas A', periode: '2026-12', lama: null, baru: 100, status: 'baru', alasan: null },
  ],
  galat: [],
};
const RIWAYAT = { riwayat: [{ id: 'B1', batch_id: 1, cara: 'csv', waktu: '2026-12-14T03:00:00Z', oleh: 'Admin', alasan: 'Adendum 1', jumlah: 1,
  paket: [{ kode: 'PDI-1', nama: 'PDI 1', jenis: 'irigasi' }], perubahan: [{ paket_kode: 'PDI-1', kode: 'S1', nama: 'Saluran S1', periode: '2026-04', lama: null, baru: 9 }] }] };
const panggil = vi.fn();
vi.mock('../../api/client.js', async () => {
  const asli = await vi.importActual('../../api/client.js');
  return {
    ...asli,
    apiFetch: vi.fn(async (url, opts = {}) => {
      if (opts.method === 'POST') return panggil(url, opts);
      if (url === '/api/admin/pengguna/paket') return PAKET;
      if (url.startsWith('/api/semua/rencana/kisi')) return KISI;
      if (url.startsWith('/api/semua/rencana/riwayat')) return RIWAYAT;
      return null;
    }),
  };
});
const { apiFetch } = await import('../../api/client.js');
const { default: Rencana } = await import('./Rencana.jsx');

function tampil() {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Rencana /></QueryClientProvider>);
}
beforeEach(() => {
  panggil.mockReset();
  panggil.mockImplementation(async (url) => (url.endsWith('/periksa') ? PRATINJAU : { disimpan: 2, ringkasan: PRATINJAU.ringkasan }));
});

describe('Pengaturan › Rencana (batch)', () => {
  it('subjudul menjelaskan fungsi halaman; riwayat tampil dengan nilai lama → baru', async () => {
    tampil();
    expect(screen.getByText(/untuk banyak paket jalan dan irigasi sekaligus/)).toBeInTheDocument();
    const rw = await screen.findByRole('region', { name: 'Riwayat perubahan rencana' });
    expect(await within(rw).findByText('1 nilai rencana')).toBeInTheDocument();
    expect(rw).toHaveTextContent('Impor CSV');
    expect(rw).toHaveTextContent('Adendum 1');
    expect(rw).toHaveTextContent('Saluran S1');
  });

  it('pilih paket tertentu: Lanjut mati sampai ada yang dicentang; "Pilih semua" per jenis', async () => {
    tampil();
    fireEvent.click(await screen.findByLabelText(/Pilih paket tertentu/));
    const lanjut = screen.getByRole('button', { name: 'Lanjut' });
    expect(lanjut).toBeDisabled();
    fireEvent.click(screen.getAllByRole('button', { name: 'Pilih semua' })[0]);
    expect(screen.getByLabelText(/MYC-P1/)).toBeChecked();
    expect(screen.getByLabelText(/MYC-P2/)).toBeChecked();
    expect(screen.getByLabelText(/Paket Daerah Irigasi 1/)).not.toBeChecked();
    expect(lanjut).toBeEnabled();
  });

  it('edit langsung: sel berubah ditandai → Periksa → pratinjau → revisi wajib alasan → Yakin, simpan', async () => {
    tampil();
    fireEvent.click(await screen.findByLabelText(/Pilih paket tertentu/));
    fireEvent.click(screen.getByLabelText(/MYC-P1/));
    fireEvent.click(screen.getByRole('button', { name: 'Lanjut' }));
    fireEvent.click(screen.getByLabelText(/Edit langsung di sini/));
    fireEvent.click(screen.getByRole('button', { name: 'Lanjut' }));
    const nov = await screen.findByLabelText('Rencana Ruas A Nov 2026');
    expect(nov).toHaveValue('94,4');
    fireEvent.change(nov, { target: { value: '95' } });
    fireEvent.change(screen.getByLabelText('Rencana Ruas A Des 2026'), { target: { value: '100' } });
    expect(screen.getByRole('status')).toHaveTextContent('2 nilai diubah');
    fireEvent.change(screen.getByLabelText('Rencana Ruas A Des 2026'), { target: { value: '120' } });
    expect(screen.getByRole('button', { name: 'Periksa perubahan' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Rencana Ruas A Des 2026'), { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: 'Periksa perubahan' }));
    await waitFor(() => expect(panggil).toHaveBeenCalledWith('/api/semua/rencana/periksa', { method: 'POST', body: { cara: 'edit', baris: [
      { paket_id: 1, kode: 'A', periode: '2026-11', nilai: 95 }, { paket_id: 1, kode: 'A', periode: '2026-12', nilai: 100 }] } }));
    const cek = await screen.findByRole('region', { name: 'Periksa perubahan' });
    expect(cek).toHaveTextContent('Yang terbaca dan akan masuk ke database');
    expect(cek).toHaveTextContent('REVISI');
    expect(cek).toHaveTextContent('BARU');
    const yakin = within(cek).getByRole('button', { name: 'Yakin, simpan 2 perubahan' });
    expect(yakin).toBeDisabled(); // ada revisi → alasan wajib
    fireEvent.change(within(cek).getByLabelText(/Alasan perubahan/), { target: { value: 'Adendum 2' } });
    fireEvent.click(yakin);
    await waitFor(() => expect(panggil).toHaveBeenCalledWith('/api/semua/rencana/simpan', expect.objectContaining({ body: expect.objectContaining({ cara: 'edit', alasan: 'Adendum 2' }) })));
    expect(await screen.findByText(/2 nilai rencana tersimpan/)).toBeInTheDocument();
  });

  it('edit langsung banyak paket: hanya satu paket tampil; pindah paket lewat pemilih, perubahan tetap terhitung', async () => {
    const asli = KISI.paket;
    KISI.paket = [...asli, { id: 2, kode: 'MYC-P2', nama: 'Paket 2', jenis: 'jalan', bulan: ['2026-12'], ruas: [{ kode: 'B', nama: 'Ruas B', nilai: {} }] }];
    try {
      tampil();
      fireEvent.click(await screen.findByRole('button', { name: 'Lanjut' }));
      fireEvent.click(screen.getByLabelText(/Edit langsung di sini/));
      fireEvent.click(screen.getByRole('button', { name: 'Lanjut' }));
      fireEvent.change(await screen.findByLabelText('Rencana Ruas A Des 2026'), { target: { value: '100' } });
      expect(screen.queryByLabelText('Rencana Ruas B Des 2026')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Paket berikutnya' }));
      expect(screen.queryByLabelText('Rencana Ruas A Des 2026')).toBeNull();
      fireEvent.change(screen.getByLabelText('Rencana Ruas B Des 2026'), { target: { value: '5' } });
      expect(screen.getByRole('status')).toHaveTextContent('2 nilai diubah di 2 paket');
      expect(screen.getByLabelText('Pilih paket yang diedit')).toHaveTextContent('MYC-P1 · Paket 1 — 1 diubah');
    } finally { KISI.paket = asli; }
  });

  it('lewat CSV: template sesuai paket terpilih; unggah → diperiksa dulu (belum disimpan)', async () => {
    tampil();
    fireEvent.click(await screen.findByRole('button', { name: 'Lanjut' })); // semua paket
    fireEvent.click(screen.getByLabelText(/Lewat Excel/));
    fireEvent.click(screen.getByRole('button', { name: 'Lanjut' }));
    expect(screen.getByRole('link', { name: /Unduh template CSV/ })).toHaveAttribute('href', '/api/semua/rencana/template-batch.csv?paket=semua');
    const berkas = new File(['paket;kode;nama;2026-11 (%);alasan\nMYC-P1;A;Ruas A;95;\n'], 'rencana.csv', { type: 'text/csv' });
    fireEvent.change(screen.getByLabelText('Pilih berkas CSV'), { target: { files: [berkas] } });
    const cek = await screen.findByRole('region', { name: 'Periksa perubahan' });
    expect(cek).toHaveTextContent('Dari berkas rencana.csv');
    expect(panggil.mock.calls[0][0]).toBe('/api/semua/rencana/periksa');
    expect(panggil.mock.calls[0][1].body.cara).toBe('csv');
    expect(panggil.mock.calls.some(([u]) => u.endsWith('/simpan'))).toBe(false);
    expect(apiFetch).toHaveBeenCalled();
  });

  it('pratinjau dengan galat: daftar masalah tampil dan tombol Yakin mati', async () => {
    panggil.mockImplementation(async () => ({ ...PRATINJAU, ringkasan: { ...PRATINJAU.ringkasan, galat: 1 }, galat: [{ no: 3, pesan: 'R9 tidak ada di paket MYC-P2' }] }));
    tampil();
    fireEvent.click(await screen.findByRole('button', { name: 'Lanjut' }));
    fireEvent.click(screen.getByLabelText(/Lewat Excel/));
    fireEvent.click(screen.getByRole('button', { name: 'Lanjut' }));
    fireEvent.change(screen.getByLabelText('Pilih berkas CSV'), { target: { files: [new File(['x'], 'a.csv')] } });
    const cek = await screen.findByRole('region', { name: 'Periksa perubahan' });
    expect(within(cek).getAllByRole('alert')[0]).toHaveTextContent('Baris 3: R9 tidak ada di paket MYC-P2');
    fireEvent.change(within(cek).getByLabelText(/Alasan perubahan/), { target: { value: 'x' } });
    expect(within(cek).getByRole('button', { name: /Yakin, simpan/ })).toBeDisabled();
  });
});
