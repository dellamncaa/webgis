import { createContext, useContext, useMemo } from 'react';

/**
 * Jenis data Jalan | Irigasi | Semua (spec 2026-12-14: irigasi sama persis dengan jalan): istilah, alamat API, label.
 */

export const DAFTAR_MODUL = ['semua', 'jalan', 'irigasi'];

/** Istilah di layar per modul. Saluran irigasi = ruas, Paket Daerah Irigasi = paket. */
export const ISTILAH = {
  jalan: {
    label: 'Jalan', nama: 'Preservasi Jalan', satuan: 'ruas', Satuan: 'Ruas', paket: 'paket', Paket: 'Paket',
    judul: 'ruas MYC', semuaPaket: 'Semua paket', satuanSaya: 'Ruas saya',
  },
  irigasi: {
    label: 'Irigasi', nama: 'Rehabilitasi Irigasi', satuan: 'saluran', Satuan: 'Saluran', paket: 'paket daerah irigasi',
    Paket: 'Paket Daerah Irigasi', judul: 'saluran irigasi', semuaPaket: 'Semua paket daerah irigasi', satuanSaya: 'Saluran saya',
  },
  semua: {
    label: 'Semua', nama: 'Jalan & Irigasi', satuan: 'ruas/saluran', Satuan: 'Ruas/saluran', paket: 'paket', Paket: 'Paket',
    judul: 'ruas jalan & saluran irigasi', semuaPaket: 'Semua paket', satuanSaya: 'Ruas saya',
  },
};
/** Istilah untuk modul atau untuk satu baris data (`r.jenis`); tidak dikenal → istilah jalan. */
export const istilah = (m) => ISTILAH[m] ?? ISTILAH.jalan;

/** Alamat API progres untuk modul: /api/jalan, /api/irigasi, /api/semua. */
export const urlApi = (m) => `/api/${DAFTAR_MODUL.includes(m) ? m : 'jalan'}`;
/** Alamat garis peta: /api/geo/ruas (jalan), /api/geo/irigasi, /api/geo/semua. */
export const urlGeo = (m) => `/api/geo/${m === 'irigasi' ? 'irigasi' : m === 'semua' ? 'semua' : 'ruas'}`;

// Tanpa ModulProvider (mis. test halaman lama) modul = 'jalan' supaya perilaku lama tetap.
const Ctx = createContext({ modul: 'jalan', setModul: () => {} });

/**
 * Pembungkus aplikasi: tanpa pilihan halaman, data = semua (jalan + irigasi). `awal` hanya untuk test.
 * 2026-12-14 (revisi UI): pemilih global di menu dihapus; setiap halaman memilih jenis lewat filternya sendiri
 * (Peta/Tabel/Dashboard: filter "Jenis" di alamat `?jenis=`, Riwayat isian & Geometri: tombol di halaman) dan
 * membungkus isinya dengan <ModulKonteks> supaya komponen anak memakai istilah & alamat API yang sesuai.
 */
export function ModulProvider({ children, awal = 'semua' }) {
  const nilai = useMemo(() => ({ modul: awal }), [awal]);
  return <Ctx.Provider value={nilai}>{children}</Ctx.Provider>;
}

/** Jenis yang dipilih di halaman untuk komponen di dalamnya. */
export function ModulKonteks({ modul, children }) {
  const nilai = useMemo(() => ({ modul: DAFTAR_MODUL.includes(modul) ? modul : 'semua' }), [modul]);
  return <Ctx.Provider value={nilai}>{children}</Ctx.Provider>;
}

export const useModul = () => useContext(Ctx);

/** Jenis dari filter alamat (`?jenis=jalan|irigasi`); kosong = semua. */
export const modulDariFilter = (jenis) => (jenis === 'jalan' || jenis === 'irigasi' ? jenis : 'semua');

const WARNA = {
  semua: 'aria-pressed:bg-pemprov aria-pressed:text-white',
  jalan: 'aria-pressed:bg-jalan aria-pressed:text-white',
  irigasi: 'aria-pressed:bg-irigasi aria-pressed:text-white',
};
const LABEL_TOMBOL = { semua: 'Semua', jalan: 'Jalan', irigasi: 'Irigasi' };

/** Tombol pilihan jenis di dalam halaman (Riwayat isian, Geometri). Terkendali: `nilai` + `onUbah`. */
export function PemilihModul({ className = '', pilihan = DAFTAR_MODUL, nilai, onUbah, label = 'Jenis data', labelTombol = LABEL_TOMBOL, penuh = false }) {
  return (
    <div role="group" aria-label={label} style={penuh ? { gridTemplateColumns: `repeat(${pilihan.length}, minmax(0, 1fr))` } : undefined}
      className={`${penuh ? 'grid w-full' : 'inline-flex shrink-0'} rounded-xl border border-garis bg-white p-0.5 ${className}`}>
      {pilihan.map((m) => (
        <button key={m} type="button" aria-pressed={nilai === m} onClick={() => onUbah(m)}
          className={`h-9 rounded-[10px] px-3.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 ${WARNA[m]}`}>
          {labelTombol[m] ?? LABEL_TOMBOL[m]}
        </button>
      ))}
    </div>
  );
}

/** Label jenis untuk paket/ruas/saluran: "Preservasi Jalan" (biru) atau "Rehabilitasi Irigasi" (toska). `pendek` = JALAN/IRIGASI. */
export function TandaJenis({ jenis, pendek = false, className = '' }) {
  const irigasi = jenis === 'irigasi';
  const teks = pendek ? (irigasi ? 'IRIGASI' : 'JALAN') : (irigasi ? 'Rehabilitasi Irigasi' : 'Preservasi Jalan');
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 align-middle text-[10px] font-bold tracking-wide ${
      irigasi ? 'bg-irigasi-muda text-irigasi-gelap' : 'bg-jalan-muda text-jalan-gelap'} ${className}`}>
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${irigasi ? 'bg-irigasi' : 'bg-jalan'}`} />{teks}
    </span>
  );
}

/** Penanda kecil "IRIGASI" untuk saluran di daftar campuran (mode Semua). */
export function TandaIrigasi({ className = 'ml-1.5' }) {
  return <span className={`rounded bg-irigasi-muda px-1.5 py-0.5 align-middle text-[10px] font-bold tracking-wide text-irigasi-gelap ${className}`}>IRIGASI</span>;
}
