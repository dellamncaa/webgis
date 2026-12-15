import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { DATA_RUAS } from '../../uji/dataRuas.js';
import { AuthContext } from '../../auth/AuthProvider.jsx';

const RIWAYAT = {
  A: { rencana: [{ paket_id: 1, periode: '2026-12', nilai: 97 }, { paket_id: 1, periode: '2026-11', nilai: 94.4 }],
    realisasi: [{ paket_id: 1, periode: '2026-11', nilai: 93.5 }] },
  C: { rencana: [], realisasi: [] },
  E: { rencana: [], realisasi: [
    { id: 9, paket_id: 1, periode: '2026-12', nilai: 97.5, catatan: 'lapis AC-WC', foto: [31, 32] },
    { id: 8, paket_id: 1, periode: '2026-11', nilai: 90, foto: [] },
  ] },
};
const kirim = vi.fn();
vi.mock('../../api/client.js', async () => {
  const asli = await vi.importActual('../../api/client.js');
  return {
    ...asli,
    apiFetch: vi.fn(async (url, opts = {}) => {
      if (opts.method === 'POST') return kirim(url, opts.body);
      const m = /\/api\/jalan\/ruas\/(\w+)\/riwayat/.exec(url);
      if (m) return RIWAYAT[m[1]];
      return DATA_RUAS;
    }),
  };
});
// Kanvas tidak ada di jsdom: pengecil foto diganti tiruan (berkas "rusak.jpg" dianggap gagal dibaca).
vi.mock('../../progres/kompresFoto.js', () => ({
  kompresFoto: vi.fn(async (f) => { if (f.name === 'rusak.jpg') throw new Error('rusak'); return `data:image/jpeg;base64,${btoa(f.name)}`; }),
}));
const { ApiRequestError } = await import('../../api/client.js');
const { default: IsiRealisasi } = await import('./IsiRealisasi.jsx');

let lokasi;
function Lokasi() { lokasi = useLocation(); return <p>halaman ruas saya</p>; }
function tampil(path = '/isi/1/A', paket_ids = [1, 2], role = 'pengawas') {
  return render(
    <AuthContext.Provider value={{ user: { id: 5, nama: 'Pengawas', role, paket_ids } }}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/isi/:paketId/:kode" element={<IsiRealisasi />} />
            <Route path="/ruas-saya" element={<Lokasi />} />
            <Route path="/riwayat-isian" element={<Lokasi />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </AuthContext.Provider>,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-15T10:00:00+08:00'));
  kirim.mockReset();
  kirim.mockResolvedValue({ ruas: {} });
  sessionStorage.clear();
});
afterEach(() => vi.useRealTimers());

const isi = () => screen.findByLabelText('Realisasi s.d. bulan ini (%)');

describe('IsiRealisasi', () => {
  it('menampilkan rencana bulan ini & realisasi bulan lalu; "95,5" terkirim sebagai 95.5 lalu kembali ke Ruas saya', async () => {
    tampil();
    expect(await screen.findByRole('heading', { name: 'Ruas Aroepala' })).toBeInTheDocument();
    expect(await screen.findByText('97,0%')).toBeInTheDocument();
    expect(screen.getByText('93,5%')).toBeInTheDocument();
    const input = await isi();
    expect(input).toHaveAttribute('inputmode', 'decimal');
    fireEvent.change(input, { target: { value: '95,5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));
    await waitFor(() => expect(kirim).toHaveBeenCalled());
    expect(kirim.mock.calls[0][1]).toEqual({ paket_id: 1, ruas_kode: 'A', periode: '2026-12', realisasi_fisik: 95.5, catatan: null, alasan_koreksi: null });
    await screen.findByText('halaman ruas saya');
    expect(lokasi.state.toast).toBe('Tersimpan · Ruas Aroepala 95,5%');
  });

  it('nilai turun dari bulan lalu → tanpa kolom alasan, muncul konfirmasi; Batal tidak mengirim, "Ya" mengirim', async () => {
    tampil();
    fireEvent.change(await isi(), { target: { value: '90' } });
    expect(screen.queryByLabelText('Alasan koreksi')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));
    const dlg = await screen.findByRole('alertdialog', { name: 'Nilai lebih kecil dari bulan sebelumnya' });
    expect(dlg).toHaveTextContent('Anda memasukkan 90%, kurang dari nilai realisasi bulan sebelumnya (93,5%, Nov 2026). Apakah nilai yang Anda masukkan sudah benar?');
    fireEvent.click(within(dlg).getByRole('button', { name: 'Batal' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(kirim).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Ya, nilai sudah benar' }));
    await waitFor(() => expect(kirim).toHaveBeenCalledTimes(1));
    expect(kirim.mock.calls[0][1]).toMatchObject({ realisasi_fisik: 90, konfirmasi_turun: true, alasan_koreksi: null });
  });

  it('edit isian bulan ini: nilai, catatan & foto lama dimuat; foto lama bisa dihapus & ditambah; wajib alasan', async () => {
    tampil('/isi/1/E');
    await waitFor(async () => expect(await isi()).toHaveValue('97,5'));
    expect(screen.getByLabelText('Catatan (opsional)')).toHaveValue('lapis AC-WC');
    expect(screen.getByAltText('Foto 1')).toHaveAttribute('src', '/api/jalan/foto/31');
    expect(screen.getByAltText('Foto 2')).toHaveAttribute('src', '/api/jalan/foto/32');
    fireEvent.click(screen.getByRole('button', { name: 'Hapus foto 1' }));
    fireEvent.change(screen.getByTestId('input-galeri'), { target: { files: [new File(['x'], 'baru.jpg', { type: 'image/jpeg' })] } });
    await screen.findByAltText('Foto 2');
    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));
    expect(await screen.findByText('Isi alasan koreksi: bulan ini sudah pernah diisi.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Alasan koreksi'), { target: { value: 'ganti foto' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));
    await waitFor(() => expect(kirim).toHaveBeenCalledTimes(1));
    expect(kirim.mock.calls[0][1]).toMatchObject({ realisasi_fisik: 97.5, alasan_koreksi: 'ganti foto', foto_lama: [32], foto: [`data:image/jpeg;base64,${btoa('baru.jpg')}`] });
    await screen.findByText('halaman ruas saya');
    expect(lokasi.state.toast).toContain('· 2 foto');
  });

  it('validasi angka: kosong, bukan angka, di atas 100', async () => {
    tampil();
    const input = await isi();
    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));
    expect(await screen.findByText('Isi angka realisasi.')).toBeInTheDocument();
    fireEvent.change(input, { target: { value: 'sembilan' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));
    expect(await screen.findByText('Realisasi harus angka, mis. 95,5.')).toBeInTheDocument();
    fireEvent.change(input, { target: { value: '120' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));
    expect(await screen.findByText('Realisasi harus antara 0 dan 100.')).toBeInTheDocument();
    expect(kirim).not.toHaveBeenCalled();
  });

  it('gagal jaringan → pesan + "Coba lagi", isian tetap; coba lagi berhasil', async () => {
    kirim.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    tampil();
    const input = await isi();
    fireEvent.change(input, { target: { value: '96' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));
    expect(await screen.findByText('Gagal menyimpan. Periksa sinyal lalu coba lagi.')).toBeInTheDocument();
    expect(input).toHaveValue('96');
    fireEvent.click(screen.getByRole('button', { name: 'Coba lagi' }));
    await screen.findByText('halaman ruas saya');
    expect(kirim).toHaveBeenCalledTimes(2);
  });

  it('pesan penolakan server ditampilkan apa adanya', async () => {
    kirim.mockRejectedValueOnce(new ApiRequestError(403, 'FORBIDDEN', 'Ruas ini bukan bagian paket yang ditugaskan kepada Anda'));
    tampil();
    fireEvent.change(await isi(), { target: { value: '96' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));
    expect(await screen.findByText('Ruas ini bukan bagian paket yang ditugaskan kepada Anda')).toBeInTheDocument();
  });

  it('draf dipulihkan setelah halaman dibuka lagi (mis. setelah login ulang karena sesi habis)', async () => {
    const a = tampil();
    fireEvent.change(await isi(), { target: { value: '96,2' } });
    fireEvent.change(screen.getByLabelText('Catatan (opsional)'), { target: { value: 'Lapis AC-WC' } });
    a.unmount();
    tampil();
    expect(await isi()).toHaveValue('96,2');
    expect(screen.getByLabelText('Catatan (opsional)')).toHaveValue('Lapis AC-WC');
  });

  it('rencana bulan ini belum ada → keterangan, realisasi tetap bisa diisi', async () => {
    tampil('/isi/2/C');
    expect(await screen.findByText('Rencana belum ditetapkan admin')).toBeInTheDocument();
    fireEvent.change(await isi(), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));
    await waitFor(() => expect(kirim).toHaveBeenCalled());
  });

  it('ruas di paket yang tidak ditugaskan → pesan jelas, form tidak ditampilkan', async () => {
    tampil('/isi/2/C', [1]);
    expect(await screen.findByText('Ruas ini bukan bagian paket yang ditugaskan kepada Anda.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Realisasi s.d. bulan ini (%)')).toBeNull();
    expect(screen.getByRole('link', { name: 'Kembali ke Ruas saya' })).toHaveAttribute('href', '/ruas-saya');
  });

  describe('foto dokumentasi', () => {
    const berkas = (nama) => new File(['x'], nama, { type: 'image/jpeg' });
    const pilih = (testId, files) => fireEvent.change(screen.getByTestId(testId), { target: { files } });

    it('tombol kamera membuka kamera belakang, tombol galeri boleh pilih banyak', async () => {
      tampil();
      await isi();
      expect(screen.getByTestId('input-kamera')).toHaveAttribute('capture', 'environment');
      expect(screen.getByTestId('input-galeri')).not.toHaveAttribute('capture');
      expect(screen.getByTestId('input-galeri')).toHaveAttribute('multiple');
      expect(screen.getByRole('button', { name: /Ambil foto/ })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Pilih dari galeri/ })).toBeInTheDocument();
    });

    it('foto dari kamera + galeri ikut terkirim; satu bisa dihapus sebelum simpan', async () => {
      tampil();
      fireEvent.change(await isi(), { target: { value: '96' } });
      pilih('input-kamera', [berkas('a.jpg')]);
      expect(await screen.findByAltText('Foto 1')).toBeInTheDocument();
      pilih('input-galeri', [berkas('b.jpg'), berkas('c.jpg')]);
      expect(await screen.findByAltText('Foto 3')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Hapus foto 2' }));
      expect(screen.queryByAltText('Foto 3')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));
      await waitFor(() => expect(kirim).toHaveBeenCalled());
      expect(kirim.mock.calls[0][1].foto).toEqual([`data:image/jpeg;base64,${btoa('a.jpg')}`, `data:image/jpeg;base64,${btoa('c.jpg')}`]);
      await screen.findByText('halaman ruas saya');
      expect(lokasi.state.toast).toBe('Tersimpan · Ruas Aroepala 96% · 2 foto');
    });

    it('maksimal 5 foto; berkas yang tidak terbaca diberi tahu', async () => {
      tampil();
      await isi();
      pilih('input-galeri', ['1', '2', '3', '4', '5', '6', '7'].map((n) => berkas(`${n}.jpg`)));
      expect(await screen.findByText('Maksimal 5 foto; 2 foto tidak ditambahkan.')).toBeInTheDocument();
      expect(screen.getAllByRole('img', { name: /^Foto \d$/ })).toHaveLength(5);
      expect(screen.getByRole('button', { name: /Ambil foto/ })).toBeDisabled();
      fireEvent.click(screen.getByRole('button', { name: 'Hapus foto 1' }));
      pilih('input-kamera', [berkas('rusak.jpg')]);
      expect(await screen.findByText('1 berkas tidak bisa dibaca sebagai foto.')).toBeInTheDocument();
      expect(screen.getAllByRole('img', { name: /^Foto \d$/ })).toHaveLength(4);
    });

    it('gagal jaringan → foto tetap ada dan ikut terkirim saat "Coba lagi"', async () => {
      kirim.mockRejectedValueOnce(new TypeError('Failed to fetch'));
      tampil();
      fireEvent.change(await isi(), { target: { value: '96' } });
      pilih('input-kamera', [berkas('a.jpg')]);
      await screen.findByAltText('Foto 1');
      fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Coba lagi' }));
      await screen.findByText('halaman ruas saya');
      expect(kirim.mock.calls[1][1].foto).toHaveLength(1);
    });
  });

  describe('admin', () => {
    it('dua bagian: Rencana (diubah langsung, wajib alasan bila sudah ada) & Realisasi; kembali ke Riwayat isian', async () => {
      tampil('/isi/1/A?bulan=2026-11', [], 'admin');
      expect(await screen.findByRole('heading', { name: '1. Rencana November 2026' })).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: '2. Realisasi November 2026' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: '‹ Riwayat isian' })).toHaveAttribute('href', '/riwayat-isian');
      const renInput = await screen.findByLabelText('Rencana s.d. bulan ini (%)');
      await waitFor(() => expect(renInput).toHaveValue('94,4'));
      expect(screen.getByRole('button', { name: 'Rencana belum diubah' })).toBeDisabled();
      fireEvent.change(renInput, { target: { value: '95' } });
      fireEvent.click(screen.getByRole('button', { name: 'Simpan rencana' }));
      expect(await screen.findByText('Isi alasan perubahan rencana (mis. Adendum 1).')).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText('Alasan perubahan rencana'), { target: { value: 'Adendum 1' } });
      fireEvent.click(screen.getByRole('button', { name: 'Simpan rencana' }));
      await waitFor(() => expect(kirim).toHaveBeenCalledWith('/api/jalan/rencana', { paket_id: 1, ruas_kode: 'A', periode: '2026-11', rencana_fisik: 95, alasan: 'Adendum 1' }));
      expect(await screen.findByText('Rencana November 2026 tersimpan: 95%.')).toBeInTheDocument();
      expect(screen.queryByText('halaman ruas saya')).toBeNull(); // tetap di halaman
    });
    it('simpan realisasi → kembali ke Riwayat isian', async () => {
      tampil('/isi/1/A', [], 'admin');
      fireEvent.change(await isi(), { target: { value: '96' } });
      fireEvent.click(screen.getByRole('button', { name: 'Simpan realisasi' }));
      await screen.findByText('halaman ruas saya');
      expect(lokasi.pathname).toBe('/riwayat-isian');
    });
  });
});
