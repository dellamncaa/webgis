import { useState } from 'react';
import Lembar from '../components/Lembar.jsx';
import { Cari, Pilih } from '../components/ui.jsx';
import { STATUS_KEYS, STATUS_META } from '../lib/status.jsx';
import { formatBulanPanjang } from './filter.js';
import { istilah, useModul } from '../lib/modul.jsx';

/**
 * Baris filter modul Jalan. Semua nilai tersimpan di URL (lihat filter.js).
 * Lebar pilihan dibuat tetap: tanpa itu <select> selebar opsi terpanjang (nama paket, "Tertinggal dari rencana…")
 * sehingga baris filter turun ke bawah judul dan "Semua status" pindah ke baris kedua. Teks yang kepanjangan
 * dipotong dengan "…" dan berjalan saat kursor di atasnya (lihat Pilih di components/ui.jsx).
 * Di desktop PageHeader memilih 'baris' (di kanan judul) atau 'penuh' (kisi selebar konten) dengan mengukur ruang.
 */
export default function FilterProgres({ tata, filter, bulan, bulanTersedia = [], paketList = [], kabList = [], onChange }) {
  const set = (k) => (v) => onChange({ [k]: v });
  const { modul } = useModul();
  const I = istilah(modul);
  // Mode Semua: paket jalan & Paket Daerah Irigasi dipisah dengan judul kelompok.
  const jalan = paketList.filter((p) => p.jenis !== 'irigasi');
  const irigasi = paketList.filter((p) => p.jenis === 'irigasi');
  const opsi = (xs) => xs.map((p) => <option key={p.id} value={String(p.id)}>{p.nama}</option>);
  // tata: tanpa nilai = deretan bebas (lembar filter HP); 'baris' = kisi lebar tetap di kanan judul; 'penuh' = kisi selebar konten
  const lebar = (w) => (tata ? 'w-full' : w);
  const isi = (
    <>
      <Cari label={`Cari ${I.satuan}`} placeholder={`Cari nama atau kode ${I.satuan}`} value={filter.q} onChange={set('q')}
        className={tata === 'penuh' ? 'col-span-2 w-full @3xl:col-span-1' : tata ? 'w-full' : undefined} />
      <Pilih label="Jenis" className={lebar('w-44')} value={filter.jenis ?? ''} onChange={set('jenis')}>
        <option value="">Jalan &amp; irigasi</option>
        <option value="jalan">Preservasi jalan</option>
        <option value="irigasi">Rehabilitasi irigasi</option>
      </Pilih>
      <Pilih label="Bulan" className={lebar('w-44')} value={bulan ?? ''} onChange={set('bulan')}>
        {bulanTersedia.map((b) => <option key={b} value={b}>{formatBulanPanjang(b)}</option>)}
      </Pilih>
      <Pilih label="Paket" className={lebar('w-48')} value={filter.paket} onChange={set('paket')}>
        <option value="">{I.semuaPaket}</option>
        {jalan.length && irigasi.length
          ? <><optgroup label="Preservasi jalan">{opsi(jalan)}</optgroup><optgroup label="Rehabilitasi irigasi">{opsi(irigasi)}</optgroup></>
          : opsi(paketList)}
      </Pilih>
      <Pilih label="Kabupaten/kota" className={lebar('w-44')} value={filter.kab} onChange={set('kab')}>
        <option value="">Semua kab/kota</option>
        {kabList.map((k) => <option key={k.kode} value={k.kode}>{k.nama}</option>)}
      </Pilih>
      <Pilih label="Status" className={lebar('w-44')} value={filter.status} onChange={set('status')}>
        <option value="">Semua status</option>
        {STATUS_KEYS.map((s) => <option key={s} value={s}>{STATUS_META[s].label}</option>)}
        <option value="tertinggal">Tertinggal dari rencana (deviasi minus)</option>
      </Pilih>
    </>
  );
  if (!tata) return isi;
  return (
    <div className={tata === 'baris'
      ? 'grid grid-cols-[15rem_11rem_11rem_12rem_11rem_11rem] gap-2.5'
      : 'grid grid-cols-2 gap-2.5 @3xl:grid-cols-[minmax(0,1.5fr)_repeat(5,minmax(0,1fr))]'}>
      {isi}
    </div>
  );
}

/** Jumlah filter aktif (untuk tombol "Filter (n)" di HP). Bulan tidak dihitung. */
export const jumlahFilterAktif = (f) => ['jenis', 'paket', 'kab', 'status', 'q'].filter((k) => f[k]).length;

/**
 * Filter yang menyesuaikan layar: desktop = baris pilihan; HP = tombol "Filter (n)" yang membuka lembar bawah.
 * `jumlahCocok` ditampilkan di lembar supaya pengguna tahu hasil filternya sebelum menutup.
 */
export function FilterResponsif({ kecil, jumlahCocok, tata, ...props }) {
  const [buka, setBuka] = useState(false);
  const { modul } = useModul();
  if (!kecil) return <FilterProgres tata={tata} {...props} />;
  const n = jumlahFilterAktif(props.filter);
  return (
    <>
      <button type="button" onClick={() => setBuka(true)}
        className={`h-11 shrink-0 rounded-xl border px-4 text-sm font-semibold ${n ? 'border-pemprov bg-pemprov-muda text-pemprov' : 'border-slate-200 bg-white'}`}>
        {n ? `Filter (${n})` : 'Filter'}
      </button>
      {buka && (
        <Lembar judul="Filter" onTutup={() => setBuka(false)}>
          <div className="flex flex-col gap-3 [&_select]:h-12 [&_select]:w-full [&_label]:w-full"><FilterProgres {...props} /></div>
          {jumlahCocok != null && <p className="mt-4 text-sm text-redup">{jumlahCocok} {istilah(modul).satuan} cocok dengan filter.</p>}
        </Lembar>
      )}
    </>
  );
}
