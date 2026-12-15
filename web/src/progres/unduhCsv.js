import { STATUS_META } from '../lib/status.jsx';
import { formatWaktu } from '../lib/format.js';
import { formatBulan } from './filter.js';

/** CSV untuk Excel berbahasa Indonesia: BOM, pemisah ;, koma desimal. */
const angka = (v) => (v == null ? '' : String(v).replace('.', ','));
const teks = (v) => {
  const s = String(v ?? '');
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const waktu = (iso) => (iso ? formatWaktu(iso) : '');

export function keCsv(ruas) {
  // 2026-12-14: kolom Jenis (Jalan / Irigasi) ditambahkan hanya bila daftar berisi saluran irigasi.
  const adaIrigasi = ruas.some((r) => r.jenis === 'irigasi');
  const head = `${adaIrigasi ? 'Jenis;' : ''}Paket;Kode;${adaIrigasi ? 'Ruas/saluran' : 'Ruas'};Kab/kota;Panjang (km);Rencana (%);Rencana diperbarui;Realisasi (%);Realisasi diperbarui;Deviasi;Status;Laporan`;
  const rows = ruas.map((r) => [...(adaIrigasi ? [r.jenis === 'irigasi' ? 'Irigasi' : 'Jalan'] : []), teks(r.paket.nama), teks(r.kode), teks(r.nama), teks(r.kab?.nama ?? ''), angka(r.panjang_km),
    angka(r.ren), waktu(r.ren_diperbarui), angka(r.real), waktu(r.real_diperbarui), angka(r.deviasi), STATUS_META[r.status]?.label ?? r.status,
    r.periode_laporan ? formatBulan(r.periode_laporan) : ''].join(';'));
  return `﻿${[head, ...rows].join('\r\n')}\r\n`;
}

/** Unduh sebagai berkas (Blob) di browser. */
export function unduhCsv(ruas, nama = 'ruas-myc.csv') {
  const url = URL.createObjectURL(new Blob([keCsv(ruas)], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nama;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
