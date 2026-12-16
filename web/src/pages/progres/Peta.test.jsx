import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router';
import { AuthContext } from '../../auth/AuthProvider.jsx';
import { R as RData } from '../../uji/dataRuas.js';
import { ModulProvider } from '../../lib/modul.jsx';

vi.mock('../../map/MapView.jsx', () => ({ default: () => null }));
vi.mock('../../map/sources.js', () => {
  const geo = async () => ({ type: 'FeatureCollection', features: [
    { type: 'Feature', properties: { KODE_RUAS: 'A' }, geometry: { type: 'LineString', coordinates: [[119, -5], [119.1, -5.1]] } },
  ] });
  return { loadRuasGeometry: geo, loadGeometry: geo };
});

const R = (kode, nama, paket, status, o = {}) => RData(kode, nama, paket, status, { ...o, garis: kode === 'A' });
const DATA = { bulan: '2026-11', bulanTersedia: ['2026-11', '2026-10'], ruas: [
  R('B', 'Ruas Bontoramba', 1, 'dikerjakan', { urutan: 1, ren: 40, real: 45 }),
  R('A', 'Ruas Aroepala', 1, 'dikerjakan', { urutan: 2, ren: 60, real: 40, realPada: '2026-12-05T06:15:00.000Z' }),
  R('C', 'Ruas Cikoro', 2, 'dikerjakan', { kab: '7371', kabNama: 'Kota Makassar' }),
  R('D', 'Ruas Doping', 2, 'belum_mulai', { ren: 0, real: null }),
] };
// Mode Semua (2026-12-14): ruas jalan + saluran irigasi (Paket Daerah Irigasi) dalam satu daftar.
const SALURAN = { ...RData('DI-7302-001-S03', 'Saluran Sekunder Bayang-bayang 3', 1, 'dikerjakan', { ren: 30, real: 25 }),
  jenis: 'irigasi', kelas: 'sekunder', paket: { id: 101, kode: 'PDI-1', nama: 'Paket Daerah Irigasi 1' } };
const DATA_SEMUA = { ...DATA, ruas: [...DATA.ruas.map((r) => ({ ...r, jenis: 'jalan' })), SALURAN] };
let dataSemua = DATA;
const RIWAYAT = {
  rencana: [{ paket_id: 1, periode: '2026-11', nilai: 60, oleh: 'Administrator', pada: '2026-11-20T03:00:00.000Z', alasan: null }],
  realisasi: [
    { paket_id: 1, periode: '2026-11', nilai: 40, oleh: 'Pengawas Satu', pada: '2026-12-05T06:15:00.000Z', catatan: 'lapis AC-WC', alasan_koreksi: null },
    { paket_id: 1, periode: '2026-10', nilai: 30, oleh: '(impor data situs lama)', pada: '2026-11-02T01:00:00.000Z', catatan: null, alasan_koreksi: null },
  ],
};

vi.mock('../../api/client.js', () => ({
  apiFetch: vi.fn(async (url) => {
    // 2026-12-14: tanpa ?jenis= halaman memuat /api/semua; `dataSemua` diganti di test mode campuran.
    if (/^\/api\/(jalan|semua)\/ruas\//.test(url) && url.endsWith('/riwayat')) return RIWAYAT;
    if (url.startsWith('/api/jalan/ruas')) return DATA;
    if (url.startsWith('/api/semua/ruas')) return dataSemua;
    if (/^\/api\/(jalan|semua)\/paket\//.test(url)) return { paket: { id: 1, kode: 'MYC-P1', nama: 'Paket 1', kontraktor: 'PT X', nilai_kontrak: 13e9, tahun_mulai: 2025, tahun_selesai: 2026 } };
    return null;
  }),
}));

const { default: Peta } = await import('./Peta.jsx');

let lokasi;
function Lokasi() { lokasi = useLocation(); return null; }

function tampil({ role = 'pemantau', paket_ids = [], url = '/peta', modul = 'jalan' } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const auth = { user: { id: 9, nama: 'Uji', role, paket_ids }, loading: false, login: vi.fn(), logout: vi.fn() };
  return render(
    <QueryClientProvider client={qc}>
      <AuthContext.Provider value={auth}>
        <MemoryRouter initialEntries={[url]}><ModulProvider awal={modul}><Peta /><Lokasi /></ModulProvider></MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
}

describe('Peta', () => {
  beforeEach(() => { lokasi = null; });

  it('mode Semua: ruas jalan & saluran irigasi dalam satu peta; paket dikelompokkan & berlabel jenis', async () => {
    dataSemua = DATA_SEMUA;
    tampil();
    await screen.findByRole('button', { name: /Paket Daerah Irigasi 1/ });
    expect(screen.getByText('PRESERVASI JALAN')).toBeInTheDocument();
    expect(screen.getByText('REHABILITASI IRIGASI')).toBeInTheDocument();
    expect(within(screen.getByTestId('kartu-ruas')).getByText('Ruas/saluran')).toBeInTheDocument();
    expect(within(screen.getByTestId('kartu-ruas')).getByText('5')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Peta progres ruas jalan & saluran irigasi');
    // pilihan paket: dua kelompok
    const pilih = screen.getByLabelText('Paket');
    expect([...pilih.querySelectorAll('optgroup')].map((g) => g.label)).toEqual(['Preservasi jalan', 'Rehabilitasi irigasi']);
    // klik paket daerah irigasi → saluran di panel, satuan "saluran"
    fireEvent.click(screen.getByRole('button', { name: /Paket Daerah Irigasi 1/ }));
    const panel = screen.getByRole('complementary', { name: 'Paket Paket Daerah Irigasi 1' });
    expect(panel).toHaveTextContent('rata-rata 1 saluran berangka');
    fireEvent.click(within(panel).getByRole('button', { name: /Saluran Sekunder Bayang-bayang 3/ }));
    const detail = await screen.findByRole('complementary', { name: 'Detail saluran' });
    expect(detail).toHaveTextContent('Saluran sekunder · DI-7302-001-S03');
    expect(detail).toHaveTextContent('Rehabilitasi Irigasi');
    dataSemua = DATA;
  });

  it('filter Jenis: Irigasi → ?jenis=irigasi, paket dikosongkan; jenis dipilih lewat filter', async () => {
    tampil({ url: '/peta?paket=1&pilih=paket:1' });
    await screen.findByRole('complementary', { name: 'Paket Paket 1' });
    expect(screen.getByRole('complementary', { name: 'Paket Paket 1' })).toHaveTextContent('Preservasi Jalan');
    fireEvent.change(screen.getByLabelText('Jenis'), { target: { value: 'irigasi' } });
    expect(lokasi.search).toBe('?jenis=irigasi');
  });

  it('legenda mode Semua: centang Ruas jalan / Saluran irigasi untuk menampilkan-menyembunyikan lapisan', async () => {
    dataSemua = DATA_SEMUA;
    tampil();
    await screen.findByRole('button', { name: /Paket Daerah Irigasi 1/ });
    expect(screen.getByRole('checkbox', { name: /Ruas jalan/ })).toBeChecked();
    const cek = screen.getByRole('checkbox', { name: /Saluran irigasi/ });
    expect(cek).toBeChecked();
    fireEvent.click(cek);
    expect(cek).not.toBeChecked();
    expect(screen.getByText('Status preservasi')).toBeInTheDocument();
    expect(screen.getByText('Jenis ruas')).toBeInTheDocument();
    expect(screen.queryByText(/bingkai garis|· warna/)).not.toBeInTheDocument();
    dataSemua = DATA;
  });

  it('legenda (2026-12-16): kotak tampil/sembunyi garis tetap ada walau hanya satu jenis; pengawas mengikuti jenis paket tugasnya', async () => {
    dataSemua = DATA_SEMUA;
    // pengawas jalan saja → hanya "Ruas jalan", tetap bisa disembunyikan
    const a = tampil({ role: 'pengawas', paket_ids: [1] });
    await screen.findByRole('button', { name: /Paket 1/ });
    const jalan = screen.getByRole('checkbox', { name: /Ruas jalan/ });
    expect(screen.queryByRole('checkbox', { name: /Saluran irigasi/ })).toBeNull();
    fireEvent.click(jalan);
    expect(jalan).not.toBeChecked();
    a.unmount();
    // pengawas irigasi saja → hanya "Saluran irigasi"
    const b = tampil({ role: 'pengawas', paket_ids: [101] });
    await screen.findByRole('button', { name: /Paket Daerah Irigasi 1/ });
    expect(screen.getByRole('checkbox', { name: /Saluran irigasi/ })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /Ruas jalan/ })).toBeNull();
    b.unmount();
    // pengawas keduanya → keduanya
    tampil({ role: 'pengawas', paket_ids: [1, 101] });
    await screen.findByRole('button', { name: /Paket Daerah Irigasi 1/ });
    expect(screen.getByRole('checkbox', { name: /Saluran irigasi/ })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Ruas jalan/ })).toBeInTheDocument();
    dataSemua = DATA;
  });

  it('legenda: pengawas jalan memilih filter Irigasi (dan sebaliknya) → garis & titik perkiraan jenis itu tetap dijelaskan', async () => {
    const a = tampil({ role: 'pengawas', paket_ids: [1], url: '/peta?jenis=irigasi' });
    expect(await screen.findByRole('checkbox', { name: /Saluran irigasi/ })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Titik perkiraan saluran irigasi' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /Ruas jalan/ })).toBeNull();
    a.unmount();
    tampil({ role: 'pengawas', paket_ids: [101], url: '/peta?jenis=jalan' });
    expect(await screen.findByRole('checkbox', { name: /Ruas jalan/ })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Titik perkiraan ruas jalan' })).toBeInTheDocument();
  });

  it('filter satu jenis (admin): kotak tampil/sembunyi garis tetap ada', async () => {
    tampil({ url: '/peta?jenis=jalan', role: 'admin' });
    expect(await screen.findByRole('checkbox', { name: /Ruas jalan/ })).toBeChecked();
  });

  it('legenda: titik perkiraan ruas jalan & saluran irigasi bisa ditampilkan/disembunyikan terpisah', async () => {
    const titik = (r) => ({ ...r, ada_garis: false, lat: -5.1, lon: 119.4 });
    dataSemua = { ...DATA_SEMUA, ruas: [...DATA_SEMUA.ruas,
      titik({ ...RData('E', 'Ruas Eja', 2, 'belum_mulai', { ren: 0, real: null }), jenis: 'jalan' }),
      titik({ ...SALURAN, kode: 'DI-7302-001-S09', nama: 'Saluran Sekunder Uji 9' })] };
    tampil();
    await screen.findByText('Titik perkiraan');
    const jalan = screen.getByRole('checkbox', { name: 'Titik perkiraan ruas jalan' });
    const irigasi = screen.getByRole('checkbox', { name: 'Titik perkiraan saluran irigasi' });
    fireEvent.click(irigasi);
    expect(irigasi).not.toBeChecked();
    expect(jalan).toBeChecked();
    dataSemua = DATA;
  });

  it('filter paket: kartu "Ruas" = baris panel paket, judul peta memuat nama paket', async () => {
    tampil();
    await screen.findByRole('button', { name: /Paket 1/ });
    fireEvent.change(screen.getByLabelText('Paket'), { target: { value: '1' } });
    expect(within(screen.getByTestId('kartu-ruas')).getByText('2')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /Paket 1/ })).toHaveTextContent('Ruas jalan & saluran irigasi · Paket 1 · Semua kab/kota · Nov 2026');
    expect(lokasi.search).toContain('paket=1');
  });

  it('klik paket di daftar → URL berisi paket & pilih, panel menampilkan ruasnya (paling tertinggal dulu)', async () => {
    tampil();
    fireEvent.click(await screen.findByRole('button', { name: /Paket 1/ }));
    expect(lokasi.search).toContain('paket=1');
    expect(lokasi.search).toContain('pilih=paket%3A1');
    const panel = screen.getByRole('complementary', { name: 'Paket Paket 1' });
    const baris = within(panel).getAllByRole('listitem').map((li) => li.textContent);
    expect(baris[0]).toMatch(/Ruas Aroepala.*−20,0%/);
    expect(baris[1]).toMatch(/Ruas Bontoramba.*\+5,0%/);
  });

  it('klik ruas → panel ruas dengan laporan terkini (tanggal & pengisi) dan riwayat gabungan; kembali ke paket', async () => {
    tampil({ url: '/peta?paket=1&pilih=paket:1' });
    const panel = await screen.findByRole('complementary', { name: 'Paket Paket 1' });
    fireEvent.click(within(panel).getByRole('button', { name: /Ruas Aroepala/ }));
    expect(await screen.findByRole('heading', { name: 'Ruas Aroepala' })).toBeInTheDocument();
    expect(screen.getByText(/laporan: Nov 2026/)).toBeInTheDocument();
    expect(screen.getByText(/Diperbarui 20 Nov 2026, 11\.00 WITA · Administrator/)).toBeInTheDocument();
    expect(screen.getByText(/Diperbarui 5 Des 2026, 14\.15 WITA · Pengawas Satu/)).toBeInTheDocument();
    expect(screen.getByText('(tertinggal dari rencana)')).toBeInTheDocument();
    const riwayat = within(await screen.findByRole('list', { name: 'Riwayat isian' })).getAllByRole('listitem').map((li) => li.textContent);
    expect(riwayat).toHaveLength(3);
    expect(riwayat[0]).toMatch(/5 Des 2026.*Realisasi Nov 2026: 40,0%.*lapis AC-WC/);
    expect(riwayat[1]).toMatch(/20 Nov 2026.*Rencana Nov 2026: 60,0%/);
    expect(riwayat[2]).toMatch(/impor data situs lama.*Realisasi Okt 2026: 30,0%/);
    fireEvent.click(screen.getByRole('button', { name: 'Kembali ke Paket 1' }));
    expect(await screen.findByRole('complementary', { name: 'Paket Paket 1' })).toBeInTheDocument();
  });

  it('ruas tanpa garis: panel ruas menyebut lokasi perkiraan', async () => {
    tampil({ url: '/peta?pilih=ruas:B' });
    expect(await screen.findByText('Lokasi perkiraan, belum ada garis di peta.')).toBeInTheDocument();
  });

  it('ruas belum pernah dilapor: keterangan jelas, bukan tanggal kosong', async () => {
    tampil({ url: '/peta?pilih=ruas:D' });
    expect(await screen.findByText('Pengawas belum pernah mengisi realisasi')).toBeInTheDocument();
  });

  it('filter yang menghasilkan 0 ruas → pesan kosong, kartu 0, tanpa error', async () => {
    tampil({ url: '/peta?status=selesai' });
    expect(await screen.findByText('Tidak ada ruas/saluran yang cocok dengan filter.')).toBeInTheDocument();
    expect(within(screen.getByTestId('kartu-ruas')).getByText('0')).toBeInTheDocument();
  });

  it('tombol "Isi realisasi": tidak untuk pemantau; ada untuk pengawas di paket yang ditugaskan saja', async () => {
    const a = tampil({ url: '/peta?pilih=ruas:A' });
    await screen.findByRole('heading', { name: 'Ruas Aroepala' });
    expect(screen.queryByRole('link', { name: 'Isi realisasi' })).toBeNull();
    a.unmount();
    const b = tampil({ role: 'pengawas', paket_ids: [1], url: '/peta?pilih=ruas:A' });
    await screen.findByRole('heading', { name: 'Ruas Aroepala' });
    expect(screen.getByRole('link', { name: 'Isi realisasi' })).toHaveAttribute('href', '/isi/1/A');
    b.unmount();
    tampil({ role: 'pengawas', paket_ids: [1], url: '/peta?pilih=ruas:C' }); // ruas paket lain → tidak dibuka
    await screen.findByRole('note');
    expect(screen.queryByRole('heading', { name: 'Ruas Cikoro' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Isi realisasi' })).toBeNull();
  });
  it('pengawas: peta & kartu hanya ruas paket tugasnya, dengan keterangan', async () => {
    tampil({ role: 'pengawas', paket_ids: [1] });
    expect(await screen.findByRole('note')).toHaveTextContent('Menampilkan 2 ruas/saluran dari 1 paket yang ditugaskan kepada Anda.');
    expect(within(screen.getByTestId('kartu-ruas')).getByText('2')).toBeInTheDocument();
  });
});

describe('Peta di HP', () => {
  beforeEach(() => {
    window.matchMedia = vi.fn((q) => ({ matches: q.includes('max-width: 767px'), media: q, addEventListener() {}, removeEventListener() {} }));
  });
  afterEach(() => { delete window.matchMedia; });

  it('tombol "Filter (n)" membuka lembar filter; panel ada di bottom sheet berjudul ringkasan', async () => {
    tampil({ url: '/peta?status=tertinggal' });
    const tombol = await screen.findByRole('button', { name: 'Filter (1)' });
    expect(screen.queryByLabelText('Status')).toBeNull();
    fireEvent.click(tombol);
    const lembar = screen.getByRole('dialog', { name: 'Filter' });
    expect(within(lembar).getByLabelText('Status')).toHaveValue('tertinggal');
    fireEvent.click(within(lembar).getByRole('button', { name: 'Tutup' }));
    expect(screen.queryByRole('dialog', { name: 'Filter' })).toBeNull();
    expect(await screen.findByRole('button', { name: /2 ruas\/saluran · 2 tertinggal dari rencana/ })).toBeInTheDocument();
  });
});
