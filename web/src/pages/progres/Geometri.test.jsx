import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { AuthContext } from '../../auth/AuthProvider.jsx';

vi.mock('../../map/MapView.jsx', () => ({ default: () => null }));

const DATA = {
  sumber: 'wfs:simpres:line_jalan', bisa_edit: true, wfs_url: 'https://gis.contoh/iserver/services/simpres_pg/wfs100', type_name: 'simpres:line_jalan', titik_type_name: 'simpres:titik_perkiraan_jalan',
  ruas: [
    { kode: 'MYC-P1-01', nama: 'Jl. Hertasning', kab: 'Kota Makassar', panjang_km: 1.8, lat: -5.16, lon: 119.43, paket: { id: 1, kode: 'MYC-P1', nama: 'Paket 1' }, jumlah_garis: 1, panjang_garis_km: 1.93 },
    { kode: 'MYC-P3-02', nama: 'Jl. Poros Maros', kab: 'Maros', panjang_km: 2, lat: -5.0, lon: 119.6, paket: { id: 3, kode: 'MYC-P3', nama: 'Paket 3' }, jumlah_garis: 0, panjang_garis_km: null },
    { kode: 'MYC-P3-03', nama: 'Jl. Bantimurung', kab: 'Maros', panjang_km: 3, lat: -5.01, lon: 119.68, paket: { id: 3, kode: 'MYC-P3', nama: 'Paket 3' }, jumlah_garis: 0, panjang_garis_km: null },
  ],
  garis: { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { KODE_RUAS: 'MYC-P1-01' }, geometry: { type: 'LineString', coordinates: [[119.43, -5.16], [119.44, -5.17]] } }] },
  lainnya: [],
};
const PRATINJAU = {
  berkas: 'ruas.zip', format: 'shp', lapisan: [{ nama: 'ruas', crs: 'WGS_1984_UTM_Zone_50S', jumlah: 2 }], peringatan: [],
  fitur: [
    { no: 1, lapisan: 'ruas', atribut: { KODE_RUAS: 'MYC-P3-02' }, panjang_km: 2.1, titik: 2, geometry: { type: 'LineString', coordinates: [[119.6, -5], [119.61, -5.01]] },
      saran: { kode: 'MYC-P3-02', dasar: 'kode', sudah_ada_garis: false } },
    { no: 2, lapisan: 'ruas', atribut: { NAMA: 'tak dikenal' }, panjang_km: 1, titik: 2, geometry: { type: 'LineString', coordinates: [[119.7, -5], [119.71, -5.01]] }, saran: null },
  ],
};

const apiFetch = vi.fn();
vi.mock('../../api/client.js', () => ({ apiFetch: (...a) => apiFetch(...a) }));
const { default: Geometri } = await import('./Geometri.jsx');

function tampil(role = 'admin') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AuthContext.Provider value={{ user: { id: 1, nama: 'Admin', role }, loading: false }}>
        <MemoryRouter initialEntries={['/geometri']}><Geometri /></MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  apiFetch.mockReset();
  apiFetch.mockImplementation(async (url, o = {}) => {
    if (url === '/api/admin/geometri?segar=1') return DATA;
    if (url.startsWith('/api/admin/geometri/pratinjau')) return PRATINJAU;
    if (url === '/api/admin/geometri/simpan') return { berhasil: o.body.items.length, gagal: 0, hasil: o.body.items.map((i) => ({ kode: i.kode, ok: true, aksi: i.ganti ? 'ganti' : 'tambah' })) };
    if (url === '/api/admin/geometri/segarkan') return { garis: 1 };
    if (url === '/api/admin/geometri/sinkron-titik') return { ok: true, tambah: 63, hapus: 0, tetap: 0, total: 63 };
    return null;
  });
});

describe('Geometri ruas (admin)', () => {
  it('daftar default = ruas belum bergaris (titik perkiraan), bisa pindah tab', async () => {
    tampil();
    const daftar = await screen.findByRole('list', { name: 'Daftar ruas' });
    expect(within(daftar).getByText('Jl. Poros Maros')).toBeInTheDocument();
    expect(within(daftar).queryByText('Jl. Hertasning')).toBeNull();
    expect(screen.getByRole('tab', { name: 'Tanpa garis (2)' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: 'Bergaris (1)' }));
    expect(within(daftar).getByText('Jl. Hertasning')).toBeInTheDocument();
  });

  it('pilih ruas tanpa garis → tombol Gambar garis; pilih ruas bergaris → Edit & Hapus (dengan konfirmasi)', async () => {
    tampil();
    fireEvent.click(await screen.findByText('Jl. Poros Maros'));
    expect(screen.getByRole('button', { name: 'Gambar garis' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hapus garis' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Semua (3)' }));
    fireEvent.click(screen.getByText('Jl. Hertasning'));
    fireEvent.click(screen.getByRole('button', { name: 'Hapus garis' }));
    const dialog = screen.getByRole('alertdialog');
    expect(within(dialog).getByText(/titik perkiraan/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ya, hapus garis' }));
    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/api/admin/geometri/ruas/MYC-P1-01', { method: 'DELETE' }));
  });

  it('pemilih "Garis yang diedit" ada di panel daftar, di atas tab; disembunyikan saat menggambar', async () => {
    tampil();
    await screen.findByRole('list', { name: 'Daftar ruas' });
    const pilih = screen.getByRole('group', { name: 'Jenis garis yang diedit' });
    expect(within(pilih).getByRole('button', { name: 'Ruas jalan' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(pilih).getByRole('button', { name: 'Saluran irigasi' })).toHaveAttribute('aria-pressed', 'false');
    // urutan: pemilih jenis → tab Tanpa garis/Bergaris/Semua
    expect(pilih.compareDocumentPosition(screen.getByRole('tablist')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(screen.getByText('Jl. Poros Maros'));
    fireEvent.click(screen.getByRole('button', { name: 'Gambar garis' }));
    expect(screen.queryByRole('group', { name: 'Jenis garis yang diedit' })).toBeNull();
  });

  it('mode gambar menampilkan alat gambar; Simpan nonaktif sampai ada garis; Batal kembali ke daftar', async () => {
    tampil();
    fireEvent.click(await screen.findByText('Jl. Poros Maros'));
    fireEvent.click(screen.getByRole('button', { name: 'Gambar garis' }));
    const alat = screen.getByRole('region', { name: 'Alat gambar garis' });
    expect(within(alat).getByRole('button', { name: 'Simpan garis' })).toBeDisabled();
    fireEvent.click(within(alat).getByRole('button', { name: 'Batal' }));
    expect(await screen.findByRole('list', { name: 'Daftar ruas' })).toBeInTheDocument();
  });

  it('unggah: dialog panduan → pilih berkas → diperiksa → tombol Unggah aktif → pasangan otomatis → simpan', async () => {
    tampil();
    await screen.findByRole('list', { name: 'Daftar ruas' });
    fireEvent.click(screen.getByRole('button', { name: 'Unggah SHP / GPKG' }));
    const dlg = screen.getByRole('dialog', { name: 'Unggah garis ruas' });
    expect(within(dlg).getByText(/Boleh tanpa atribut/)).toBeInTheDocument();
    expect(within(dlg).getByRole('button', { name: 'Unggah' })).toBeDisabled();
    fireEvent.change(within(dlg).getByLabelText('Pilih berkas SHP (zip) atau GeoPackage'), { target: { files: [new File(['x'], 'ruas.zip', { type: 'application/zip' })] } });
    const hasil = await within(dlg).findByRole('region', { name: 'Hasil pemeriksaan' });
    expect(hasil).toHaveTextContent('2 garis terbaca');
    expect(hasil).toHaveTextContent('1 garis cocok dari kode_ruas / nama');
    expect(hasil).toHaveTextContent('1 garis tidak dekat titik perkiraan mana pun');
    expect(hasil).toHaveTextContent('diubah otomatis ke EPSG:4326');
    expect(within(dlg).getByText(/WGS 84 · EPSG:4326/)).toBeInTheDocument();
    expect(apiFetch.mock.calls.find(([u]) => u.startsWith('/api/admin/geometri/pratinjau'))[0]).toBe('/api/admin/geometri/pratinjau?nama=ruas.zip');
    fireEvent.click(within(dlg).getByRole('button', { name: 'Unggah' }));

    const daftar = await screen.findByRole('list', { name: 'Garis unggahan' });
    expect(within(daftar).getByLabelText('Pasangkan garis #1 ke ruas')).toHaveValue('MYC-P3-02');
    expect(within(daftar).getByLabelText('Pasangkan garis #2 ke ruas')).toHaveValue('');
    expect(within(within(daftar).getByLabelText('Pasangkan garis #2 ke ruas')).getByRole('option', { name: /MYC-P3-02/ })).toBeDisabled();
    fireEvent.change(within(daftar).getByLabelText('Pasangkan garis #2 ke ruas'), { target: { value: 'MYC-P1-01' } });
    expect(screen.getByRole('button', { name: 'Simpan 2 garis' })).toBeDisabled();
    fireEvent.click(within(daftar).getByLabelText(/Ganti garis lama/));
    // garis #1 tepat di titik perkiraan MYC-P3-02; garis #2 ± 30 km dari titik MYC-P1-01 → wajib "Saya yakin"
    expect(within(daftar).getByText('0 km dari titik perkiraan')).toBeInTheDocument();
    expect(within(daftar).getByText(/Jauh: .* km dari titik perkiraan \(batas 10 km\)/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Simpan 2 garis' })).toBeDisabled();
    fireEvent.click(within(daftar).getByLabelText('Saya yakin garis ini benar'));
    fireEvent.click(screen.getByRole('button', { name: 'Simpan 2 garis' }));
    const konfirmasi = screen.getByRole('alertdialog');
    expect(konfirmasi).toHaveTextContent('1 garis baru, 1 mengganti garis lama');
    expect(konfirmasi).toHaveTextContent('Jauh dari titik perkiraan: MYC-P1-01');
    fireEvent.click(within(konfirmasi).getByRole('button', { name: 'Ya, simpan' }));
    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/api/admin/geometri/simpan', expect.anything()));
    const body = apiFetch.mock.calls.find(([u]) => u === '/api/admin/geometri/simpan')[1].body;
    expect(body).toMatchObject({ sumber: 'unggah', berkas: 'ruas.zip' });
    expect(body.items.map((i) => [i.kode, i.ganti, i.yakin])).toEqual([['MYC-P3-02', false, false], ['MYC-P1-01', true, true]]);
    expect(await screen.findByText('Hasil penyimpanan garis')).toBeInTheDocument();
  });

  it('unggah: berkas tanpa atribut diberi tahu; berkas ditolak → tombol Unggah tetap mati', async () => {
    const asli = apiFetch.getMockImplementation();
    let tolak = false;
    apiFetch.mockImplementation(async (url, o) => {
      if (url.startsWith('/api/admin/geometri/pratinjau')) {
        if (tolak) throw Object.assign(new Error('Lapisan berisi poligon, bukan garis.'), { status: 400 });
        return { ...PRATINJAU, fitur: PRATINJAU.fitur.map((f) => ({ ...f, atribut: {}, saran: null })) };
      }
      return asli(url, o);
    });
    tampil();
    await screen.findByRole('list', { name: 'Daftar ruas' });
    fireEvent.click(screen.getByRole('button', { name: 'Unggah SHP / GPKG' }));
    const dlg = screen.getByRole('dialog', { name: 'Unggah garis ruas' });
    const pilih = (nama) => fireEvent.change(within(dlg).getByLabelText('Pilih berkas SHP (zip) atau GeoPackage'), { target: { files: [new File(['x'], nama)] } });
    pilih('garis.gpkg');
    expect(await within(dlg).findByText(/Tanpa atribut: dipasangkan lewat titik perkiraan terdekat/)).toBeInTheDocument();
    expect(within(dlg).getByRole('button', { name: 'Unggah' })).toBeEnabled();
    tolak = true;
    pilih('poligon.zip');
    expect(await within(dlg).findByText(/Berkas ditolak/)).toBeInTheDocument();
    expect(within(dlg).getByText(/poligon, bukan garis/)).toBeInTheDocument();
    expect(within(dlg).getByRole('button', { name: 'Unggah' })).toBeDisabled();
  });

  it('tutorial QGIS / iDesktopX: alamat WFS, alur titik → garis, langkah per aplikasi; tanpa tombol sinkron & muat ulang', async () => {
    tampil();
    expect(screen.queryByRole('button', { name: /Muat ulang/ })).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Cara edit di QGIS / iDesktopX' }));
    const d = screen.getByRole('dialog');
    expect(within(d).getByText(DATA.wfs_url)).toBeInTheDocument();
    expect(within(d).getByText(/tidak perlu dihapus/)).toBeInTheDocument();
    expect(within(d).getByText('Add WFS Layer')).toBeInTheDocument();
    fireEvent.click(within(d).getByRole('tab', { name: 'iDesktopX' }));
    expect(within(d).getByText('PostgreSQL / PostGIS')).toBeInTheDocument();
    expect(within(d).queryByText(DATA.wfs_url)).toBeNull();
    expect(within(d).queryByRole('button', { name: /Sinkronkan/ })).toBeNull();
  });

  it('garis iServer dengan kode_ruas tak dikenal diberi peringatan', async () => {
    const asli = apiFetch.getMockImplementation();
    apiFetch.mockImplementation(async (url, o) => (url === '/api/admin/geometri?segar=1' ? { ...DATA, lainnya: [{ kode: 'MYC-P9-99', jumlah_garis: 1 }] } : asli(url, o)));
    tampil();
    expect(await screen.findByText('MYC-P9-99')).toBeInTheDocument();
  });

  it('bukan admin dialihkan', () => {
    tampil('pengawas');
    expect(screen.queryByText('Geometri ruas jalan')).toBeNull();
    expect(apiFetch).not.toHaveBeenCalled();
  });
});

describe('lengkapi atribut garis tanpa kode_ruas', () => {
  it('kartu muncul, konfirmasi menampilkan pasangan, lalu kirim fid → kode', async () => {
    const asli = apiFetch.getMockImplementation();
    apiFetch.mockImplementation(async (url, o) => {
      if (url === '/api/admin/geometri?segar=1') return { ...DATA, tanpa_kode: [
        { fid: 'simpres.line_jalan.50', panjang_km: 2, saran: { kode: 'MYC-P3-02', nama: 'Jl. Poros Maros', jarak_km: 0.2 } },
        { fid: 'simpres.line_jalan.51', panjang_km: 1, saran: null }] };
      if (url === '/api/admin/geometri/lengkapi') return { berhasil: 1, gagal: 0, hasil: [{ kode: 'MYC-P3-02', ok: true, aksi: 'lengkapi' }] };
      return asli(url, o);
    });
    tampil();
    expect(await screen.findByText(/belum punya kode_ruas/)).toHaveTextContent('1 tidak dekat titik perkiraan mana pun');
    fireEvent.click(screen.getByRole('button', { name: 'Lengkapi atribut' }));
    const k = screen.getByRole('alertdialog');
    expect(k).toHaveTextContent('MYC-P3-02 · Jl. Poros Maros (0,2 km)');
    fireEvent.click(within(k).getByRole('button', { name: 'Ya, lengkapi' }));
    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/api/admin/geometri/lengkapi', { method: 'POST', body: { items: [{ fid: 'simpres.line_jalan.50', kode: 'MYC-P3-02' }] } }));
    expect(await screen.findByText('atribut dilengkapi')).toBeInTheDocument();
  });
});

describe('atribut harus sama dengan titik perkiraan', () => {
  it('detail ruas menampilkan atribut untuk disalin; garis beda atribut ditandai & disamakan', async () => {
    const asli = apiFetch.getMockImplementation();
    apiFetch.mockImplementation(async (url, o) => {
      if (url === '/api/admin/geometri?segar=1') return { ...DATA, beda_atribut: [
        { fid: 'simpres.line_jalan.1', kode: 'MYC-P1-01', beda: ['nama_ruas'], sekarang: { nama_ruas: 'Jl Hertasning' }, seharusnya: { nama_ruas: 'Jl. Hertasning', paket: 1, kab_kota: 'Kota Makassar' } }] };
      if (url === '/api/admin/geometri/samakan') return { berhasil: 1, gagal: 0, hasil: [{ kode: 'MYC-P1-01', ok: true, aksi: 'samakan' }] };
      return asli(url, o);
    });
    tampil();
    fireEvent.click(await screen.findByText('Jl. Poros Maros'));
    const atr = screen.getByText('Atribut untuk QGIS / iDesktopX').closest('details');
    expect(within(atr).getByText('MYC-P3-02')).toBeInTheDocument();
    expect(within(atr).getByText('3')).toBeInTheDocument();
    expect(within(atr).getByRole('button', { name: 'Salin kode_ruas' })).toBeInTheDocument();
    expect(screen.getByText(/atributnya beda dari titik perkiraan/)).toHaveTextContent('MYC-P1-01');
    fireEvent.click(screen.getByRole('button', { name: 'Samakan atribut' }));
    const k = screen.getByRole('alertdialog');
    expect(k).toHaveTextContent('nama_ruas: Jl Hertasning → Jl. Hertasning');
    fireEvent.click(within(k).getByRole('button', { name: 'Ya, samakan' }));
    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/api/admin/geometri/samakan', { method: 'POST', body: { fids: ['simpres.line_jalan.1'] } }));
    expect(await screen.findByText('atribut disamakan')).toBeInTheDocument();
  });
});

describe('jarakGaris (salinan web = api)', () => {
  it('tingkat lokasi garis terhadap titik perkiraan', async () => {
    const { cekLokasiGaris } = await import('../../progres/jarakGaris.js');
    const G = { type: 'LineString', coordinates: [[119.5, -5.1], [119.52, -5.115]] };
    expect(cekLokasiGaris({ lat: -5.1, lon: 119.5 }, G).tingkat).toBe('ok');
    expect(cekLokasiGaris({ lat: -5.1, lon: 119.44 }, G).tingkat).toBe('perhatian');
    expect(cekLokasiGaris({ lat: -4.5, lon: 119.9 }, G).tingkat).toBe('jauh');
    expect(cekLokasiGaris({ lat: -5.1, lon: 119.5 }, { type: 'LineString', coordinates: [[106.8, -6.2], [106.81, -6.21]] }).tingkat).toBe('luar');
  });
});
