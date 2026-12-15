/** Impor rencana per ruas dari CSV (spec 2026-12-06 §7–8.4). Fungsi parse murni; penyimpanan di routes/progres.js. */

const WAJIB = ['kode_ruas', 'periode', 'rencana_fisik'];

/** Pecah CSV dengan pemisah tertentu; mendukung tanda kutip ganda. Baris kosong dibuang, nomor baris dipertahankan. */
function pecah(text, sep) {
  const out = [];
  let row = [], cell = '', q = false, no = 1, mulai = 1;
  const t = text.replace(/^﻿/, '');
  const dorong = () => {
    row.push(cell);
    if (row.some((x) => x.trim() !== '')) out.push({ no: mulai, sel: row.map((x) => x.trim()) });
    row = []; cell = '';
  };
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else { if (c === '\n') no++; cell += c; }
    } else if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      dorong(); no++; mulai = no;
    } else cell += c;
  }
  dorong();
  return out;
}

const angka = (s) => {
  const v = String(s).trim().replace(/\s/g, '');
  if (!/^-?\d+([.,]\d+)?$/.test(v)) return NaN;
  return Number(v.replace(',', '.'));
};

const periodeDari = (s) => {
  let m = /^(\d{4})-(\d{2})$/.exec(s);
  if (m) return Number(m[2]) >= 1 && Number(m[2]) <= 12 ? s : null;
  m = /^(\d{1,2})\/(\d{4})$/.exec(s);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12) return `${m[2]}-${m[1].padStart(2, '0')}`;
  return null;
};

/**
 * @returns {{ baris: Array<{no:number, kode_ruas:string, periode:string, rencana_fisik:number, alasan:string|null}>,
 *            galat: Array<{no:number, pesan:string}> }}
 */
export function parseRencanaCsv(text) {
  const barisPertama = text.replace(/^﻿/, '').split(/\r?\n/)[0] ?? '';
  const sep = (barisPertama.match(/;/g) || []).length > (barisPertama.match(/,/g) || []).length ? ';' : ',';
  const [head, ...isi] = pecah(text, sep);
  const galat = [];
  const baris = [];
  const kolom = (head?.sel ?? []).map((h) => h.toLowerCase());
  if (!WAJIB.every((k) => kolom.includes(k))) {
    return { baris, galat: [{ no: 1, pesan: 'Baris judul harus memuat kolom kode_ruas, periode, rencana_fisik (alasan opsional)' }] };
  }
  const idx = Object.fromEntries(['kode_ruas', 'periode', 'rencana_fisik', 'alasan'].map((k) => [k, kolom.indexOf(k)]));
  for (const { no, sel } of isi) {
    const ambil = (k) => (idx[k] >= 0 ? sel[idx[k]] ?? '' : '');
    const kode = ambil('kode_ruas');
    const periode = periodeDari(ambil('periode'));
    const nilai = angka(ambil('rencana_fisik'));
    if (!kode) galat.push({ no, pesan: 'Kode ruas kosong' });
    else if (!periode) galat.push({ no, pesan: `Periode tidak dikenali: "${ambil('periode')}" (pakai YYYY-MM atau MM/YYYY)` });
    else if (!Number.isFinite(nilai) || nilai < 0 || nilai > 100) galat.push({ no, pesan: `Rencana harus angka 0–100 (tertulis "${ambil('rencana_fisik')}")` });
    else baris.push({ no, kode_ruas: kode, periode, rencana_fisik: nilai, alasan: ambil('alasan') || null });
  }
  return { baris, galat };
}
