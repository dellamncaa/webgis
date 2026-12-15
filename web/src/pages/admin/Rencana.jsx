import { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getCoreRowModel, getPaginationRowModel, useReactTable } from '@tanstack/react-table';
import { apiFetch, ApiRequestError } from '../../api/client.js';
import { Card } from '../../components/ui.jsx';
import Halaman from '../../components/Halaman.jsx';
import { formatBulan } from '../../progres/filter.js';
import { parseAngka } from '../../progres/angka.js';
import { TandaJenis } from '../../lib/modul.jsx';

/*
 * Pengaturan › Rencana (2026-12-15): kelola rencana fisik banyak paket sekaligus.
 *   1 Pilih paket (semua / pilihan) → 2 Pilih cara (edit langsung / Excel-CSV) → 3 Ubah nilai → 4 Periksa & yakin simpan.
 * Tidak ada yang tersimpan sebelum admin menekan "Yakin, simpan". Riwayat semua simpanan tampil di bawah.
 * Jalur /api/semua: paket jalan & Paket Daerah Irigasi sekaligus.
 */
const API = '/api/semua/rencana';
const BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const persen = (v) => (v == null ? '–' : `${String(v).replace('.', ',')}%`);
const tampilAngka = (v) => (v == null ? '' : String(v).replace('.', ','));
const waktu = (s) => new Date(s).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
const tombol = 'inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50';
const tombolUtama = `${tombol} bg-pemprov text-white hover:bg-pemprov-gelap`;
const tombolGaris = `${tombol} border border-slate-300 bg-white text-aspal hover:bg-slate-50`;
const tombolYakin = `${tombol} bg-hijau text-white hover:bg-green-700`;

const PATH = {
  kalender: <><rect x="3" y="4.5" width="18" height="16" rx="2.5" /><path d="M3 9.5h18M8 2.5v4M16 2.5v4" /><path d="m8.5 15 2.2 2.2 4.8-4.7" /></>,
  tumpuk: <><path d="m12 3 9 4.5-9 4.5-9-4.5z" /><path d="m3 12 9 4.5 9-4.5" /><path d="m3 16.5 9 4.5 9-4.5" /></>,
  centang: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  daftar: <><path d="M9 6h11M9 12h11M9 18h11" /><path d="m3.5 6 1 1 2-2M3.5 12l1 1 2-2M3.5 18l1 1 2-2" /></>,
  pensil: <><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" /><path d="m13.5 6.5 4 4" /></>,
  tabel: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9.5h18M3 15h18M9 4v16" /></>,
  unduh: <><path d="M12 3.5v12M7 11l5 5 5-5" /><path d="M4 20.5h16" /></>,
  unggah: <><path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 20.5h16" /></>,
  periksa: <><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.4-4.4" /><path d="m8.5 11 1.8 1.8 3.4-3.4" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  panah: <path d="M5 12h14m-5-5 5 5-5 5" />,
  sama: <path d="M6 9.5h12M6 14.5h12" />,
  awas: <><path d="M12 3.5 2.5 20h19z" /><path d="M12 10v4.5M12 17.3v.2" /></>,
  riwayat: <><path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" /><path d="M3 4v4h4" /><path d="M12 7.5V12l3 2" /></>,
  excel: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="m9.5 12 4 5m0-5-4 5" /></>,
  arsip: <><rect x="3" y="4" width="18" height="5" rx="1.5" /><path d="M5 9v10a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19V9M10 13h4" /></>,
  kembali: <path d="M19 12H5m5-5-5 5 5 5" />,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.6v.2" /></>,
};
function Ikon({ n, className = 'h-4 w-4' }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={`${className} shrink-0`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {PATH[n]}
    </svg>
  );
}

const LANGKAH = [['paket', 'Pilih paket', 'tumpuk'], ['cara', 'Pilih cara', 'daftar'], ['ubah', 'Ubah nilai', 'pensil'], ['periksa', 'Periksa & simpan', 'periksa']];

function Langkah({ aktif, bisaKe, onKe }) {
  const i = LANGKAH.findIndex(([k]) => k === aktif);
  return (
    <ol aria-label="Langkah" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {LANGKAH.map(([k, label, ikon], n) => {
        const selesai = n < i;
        const kini = n === i;
        return (
          <li key={k}>
            <button type="button" onClick={() => onKe(k)} disabled={!bisaKe(k)} aria-current={kini ? 'step' : undefined}
              className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition disabled:cursor-default ${
                kini ? 'border-pemprov bg-pemprov-muda' : selesai ? 'border-garis bg-white hover:border-pemprov/50' : 'border-garis/70 bg-white/60'}`}>
              <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold ${
                kini ? 'bg-pemprov text-white' : selesai ? 'bg-hijau text-white' : 'bg-slate-100 text-slate-400'}`}>
                {selesai ? <Ikon n="centang" /> : <Ikon n={ikon} />}
              </span>
              <span className="min-w-0">
                <span className={`block text-[11px] font-semibold ${kini ? 'text-pemprov' : 'text-redup'}`}>Langkah {n + 1}</span>
                <span className={`block truncate text-sm font-semibold ${kini || selesai ? 'text-aspal' : 'text-slate-400'}`}>{label}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** Kartu pilihan besar (radio) dengan ikon, judul, dan keterangan. */
function Opsi({ pilih, onPilih, ikon, judul, ket, nama, nilai }) {
  return (
    <label className={`flex cursor-pointer gap-4 rounded-2xl border-2 p-4 transition ${pilih ? 'border-pemprov bg-pemprov-muda/60' : 'border-garis bg-white hover:border-pemprov/40'}`}>
      <input type="radio" name={nama} value={nilai} checked={pilih} onChange={onPilih} className="sr-only" />
      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${pilih ? 'bg-pemprov text-white' : 'bg-slate-100 text-slate-500'}`}><Ikon n={ikon} className="h-5 w-5" /></span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 font-bold">{judul}{pilih && <Ikon n="centang" className="ml-auto h-5 w-5 text-pemprov" />}</span>
        <span className="mt-0.5 block text-sm text-redup">{ket}</span>
      </span>
    </label>
  );
}

// ── Langkah 1: pilih paket ──
function PilihPaket({ daftar, mode, setMode, dipilih, setDipilih, onLanjut }) {
  const [cari, setCari] = useState('');
  const grup = [['jalan', 'Preservasi jalan'], ['irigasi', 'Rehabilitasi irigasi']]
    .map(([j, judul]) => [j, judul, daftar.filter((p) => (p.jenis ?? 'jalan') === j)]).filter(([, , xs]) => xs.length);
  const cocok = (p) => !cari || `${p.kode} ${p.nama}`.toLowerCase().includes(cari.toLowerCase());
  const ubah = (ids, on) => setDipilih((s) => { const n = new Set(s); ids.forEach((id) => (on ? n.add(id) : n.delete(id))); return n; });
  const siap = mode === 'semua' ? daftar.length > 0 : dipilih.size > 0;
  return (
    <Card as="section" aria-label="Pilih paket" className="space-y-4 p-5">
      <div className="grid gap-3 md:grid-cols-2">
        <Opsi nama="mode-paket" nilai="semua" pilih={mode === 'semua'} onPilih={() => setMode('semua')} ikon="tumpuk"
          judul={`Semua paket (${daftar.length})`} ket="Jalan dan irigasi sekaligus. Cocok untuk memasukkan jadwal kontrak awal atau adendum menyeluruh." />
        <Opsi nama="mode-paket" nilai="pilih" pilih={mode === 'pilih'} onPilih={() => setMode('pilih')} ikon="daftar"
          judul="Pilih paket tertentu" ket="Centang hanya paket yang rencananya berubah, mis. paket yang mendapat adendum." />
      </div>
      {mode === 'pilih' && (
        <div className="space-y-3 rounded-2xl border border-garis p-4">
          <div className="flex flex-wrap items-center gap-3">
            <input type="search" value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari kode / nama paket" aria-label="Cari paket" className="field max-w-xs" />
            <span className="text-sm text-redup"><b className="text-aspal">{dipilih.size}</b> paket dipilih</span>
            {dipilih.size > 0 && <button type="button" onClick={() => setDipilih(new Set())} className="text-sm font-semibold text-pemprov hover:underline">Kosongkan</button>}
          </div>
          {grup.map(([j, judul, xs]) => {
            const tampil = xs.filter(cocok);
            if (!tampil.length) return null;
            const semuaDipilih = tampil.every((p) => dipilih.has(p.id));
            return (
              <fieldset key={j}>
                <legend className="mb-2 flex w-full items-center gap-2">
                  <TandaJenis jenis={j} />
                  <span className="text-xs text-redup">{judul} · {xs.length} paket</span>
                  <button type="button" onClick={() => ubah(tampil.map((p) => p.id), !semuaDipilih)} className="ml-auto text-xs font-semibold text-pemprov hover:underline">
                    {semuaDipilih ? 'Batal pilih semua' : 'Pilih semua'}
                  </button>
                </legend>
                <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                  {tampil.map((p) => (
                    <label key={p.id} className={`flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-1.5 text-sm ${dipilih.has(p.id) ? 'border-pemprov/50 bg-pemprov-muda/60' : 'border-garis hover:bg-slate-50'}`}>
                      <input type="checkbox" className="h-4 w-4 accent-pemprov" checked={dipilih.has(p.id)} onChange={(e) => ubah([p.id], e.target.checked)} />
                      <span className="min-w-0 truncate">{j === 'irigasi' ? p.nama : <><b>{p.kode}</b> · {p.nama}</>}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            );
          })}
        </div>
      )}
      <div className="flex justify-end">
        <button type="button" disabled={!siap} onClick={onLanjut} className={tombolUtama}>Lanjut<Ikon n="panah" /></button>
      </div>
    </Card>
  );
}

// ── Langkah 2: pilih cara ──
function PilihCara({ cara, setCara, jumlahPaket, onKembali, onLanjut }) {
  return (
    <Card as="section" aria-label="Pilih cara" className="space-y-4 p-5">
      <p className="text-sm text-redup"><b className="text-aspal">{jumlahPaket} paket</b> dipilih. Bagaimana Anda ingin mengubah rencananya?</p>
      <div className="grid gap-3 md:grid-cols-2">
        <Opsi nama="cara" nilai="edit" pilih={cara === 'edit'} onPilih={() => setCara('edit')} ikon="tabel"
          judul="Edit langsung di sini" ket="Ketik nilai di tabel ruas/saluran × bulan. Cocok untuk mengubah beberapa angka." />
        <Opsi nama="cara" nilai="csv" pilih={cara === 'csv'} onPilih={() => setCara('csv')} ikon="excel"
          judul="Lewat Excel (CSV)" ket="Unduh template berisi nilai saat ini, ubah di Excel, lalu unggah lagi. Cocok untuk banyak angka." />
      </div>
      <div className="flex justify-between">
        <button type="button" onClick={onKembali} className={tombolGaris}><Ikon n="kembali" />Kembali</button>
        <button type="button" disabled={!cara} onClick={onLanjut} className={tombolUtama}>Lanjut<Ikon n="panah" /></button>
      </div>
    </Card>
  );
}

// ── Langkah 3a: edit langsung ──
const kunciSel = (paketId, kode, b) => `${paketId}|${kode}|${b}`;

/** Hitung perubahan dari isian tabel: hanya sel yang angkanya berbeda dari nilai saat ini. */
function hitungUbah(kisi, isian) {
  const ubah = [];
  const salah = [];
  for (const p of kisi) {
    for (const r of p.ruas) {
      for (const b of p.bulan) {
        const k = kunciSel(p.id, r.kode, b);
        if (!isian.has(k)) continue;
        const teks = isian.get(k).trim();
        const lama = r.nilai[b] ?? null;
        if (teks === '') continue; // kosong = tidak diubah (rencana tidak bisa dihapus)
        const v = parseAngka(teks);
        if (v == null || Number.isNaN(v) || v < 0 || v > 100) { salah.push(k); continue; }
        if (lama != null && Math.abs(lama - v) < 0.005) continue;
        ubah.push({ paket_id: p.id, kode: r.kode, periode: b, nilai: v });
      }
    }
  }
  return { ubah, salah };
}

function TabelPaket({ p, isian, setIsian }) {
  const tahun = [...new Set(p.bulan.map((b) => b.slice(0, 4)))];
  return (
    <Card as="section" aria-label={`Rencana ${p.nama}`} className="overflow-hidden">
      <header className="flex flex-wrap items-center gap-2 border-b border-garis bg-slate-50/70 px-4 py-3">
        <TandaJenis jenis={p.jenis} />
        <h3 className="font-bold">{p.jenis === 'irigasi' ? p.nama : `${p.kode} · ${p.nama}`}</h3>
        <span className="text-xs text-redup">{p.ruas.length} {p.jenis === 'irigasi' ? 'saluran' : 'ruas'} · {tahun.join('–')}</span>
      </header>
      {!p.ruas.length ? <p className="p-4 text-sm text-redup">Paket ini belum punya ruas/saluran.</p> : (
        <div className="overflow-x-auto">
          <table className="text-sm">
            <thead>
              <tr className="text-xs text-redup">
                <th rowSpan={2} className="sticky left-0 z-10 min-w-[14rem] border-r border-garis bg-white px-4 text-left font-semibold">{p.jenis === 'irigasi' ? 'Saluran' : 'Ruas'}</th>
                {tahun.map((t) => <th key={t} colSpan={p.bulan.filter((b) => b.startsWith(t)).length} className="border-l border-garis px-2 pt-2 text-left font-bold text-aspal">{t}</th>)}
              </tr>
              <tr className="text-[11px] text-redup">
                {p.bulan.map((b) => <th key={b} className={`px-1 pb-1.5 text-center font-semibold ${b.endsWith('-01') ? 'border-l border-garis' : ''}`}>{BULAN_PENDEK[Number(b.slice(5)) - 1]}</th>)}
              </tr>
            </thead>
            <tbody>
              {p.ruas.map((r) => (
                <tr key={r.kode} className="border-t border-garis">
                  <th scope="row" className="sticky left-0 z-10 max-w-[16rem] border-r border-garis bg-white px-4 py-1.5 text-left font-medium">
                    <span className="block truncate">{r.nama}</span>
                    <span className="block text-[11px] font-normal text-redup">{r.kode}</span>
                  </th>
                  {p.bulan.map((b) => {
                    const k = kunciSel(p.id, r.kode, b);
                    const lama = r.nilai[b] ?? null;
                    const teks = isian.has(k) ? isian.get(k) : tampilAngka(lama);
                    const v = teks.trim() === '' ? null : parseAngka(teks);
                    const salah = teks.trim() !== '' && (v == null || Number.isNaN(v) || v < 0 || v > 100);
                    const berubah = !salah && v != null && (lama == null || Math.abs(lama - v) >= 0.005);
                    return (
                      <td key={b} className={`px-0.5 py-1 ${b.endsWith('-01') ? 'border-l border-garis' : ''}`}>
                        <input aria-label={`Rencana ${r.nama} ${formatBulan(b)}`} inputMode="decimal" value={teks}
                          title={berubah ? `Sebelumnya ${persen(lama)}` : undefined}
                          onChange={(e) => { const t = e.target.value; setIsian((m) => new Map(m).set(k, t)); }}
                          className={`h-8 w-[3.6rem] rounded-md border px-1.5 text-right text-[13px] tabular-nums outline-none focus:border-pemprov focus:ring-2 focus:ring-pemprov/20 ${
                            salah ? 'border-rambu bg-red-50 text-rambu' : berubah ? 'border-amber-400 bg-amber-50 font-semibold' : 'border-transparent bg-slate-50 hover:border-slate-300'}`} />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/** Jumlah sel yang diubah per paket (untuk penanda di pemilih paket). */
function ubahPerPaket(ubah) {
  const m = new Map();
  for (const x of ubah) m.set(x.paket_id, (m.get(x.paket_id) ?? 0) + 1);
  return m;
}

/**
 * Edit langsung: SATU paket ditampilkan sekaligus (2026-12-15). Menampilkan semua paket bersamaan membuat ribuan kotak isian
 * sehingga browser tersendat dan tampilan "pecah" saat di-scroll. Perubahan di paket lain tetap disimpan sementara di `isian`.
 */
function EditLangsung({ kisi, isian, setIsian, onKembali, onPeriksa, sibuk }) {
  const [i, setI] = useState(0);
  const { ubah, salah } = useMemo(() => hitungUbah(kisi, isian), [kisi, isian]);
  const perPaket = useMemo(() => ubahPerPaket(ubah), [ubah]);
  const n = kisi.length;
  const p = kisi[Math.min(i, n - 1)];
  const nama = (x) => (x.jenis === 'irigasi' ? x.nama : `${x.kode} · ${x.nama}`);
  return (
    <section aria-label="Edit langsung" className="space-y-4">
      <p className="flex items-start gap-2 rounded-xl bg-pemprov-muda px-4 py-3 text-sm text-pemprov-gelap">
        <Ikon n="info" className="mt-0.5 h-4 w-4" />
        <span>Rencana = target kumulatif (%) s.d. akhir bulan. Ketik angkanya (koma desimal boleh); sel yang berubah ditandai <b className="rounded bg-amber-100 px-1">kuning</b>.
          Kotak abu kosong = belum ada rencana. Belum ada yang tersimpan sampai Anda memeriksa dan menekan <b>Yakin, simpan</b>.</span>
      </p>
      {n > 1 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-garis bg-white p-3">
          <button type="button" aria-label="Paket sebelumnya" disabled={i === 0} onClick={() => setI((x) => x - 1)} className={`${tombolGaris} w-10 px-0`}>‹</button>
          <label className="flex min-w-0 flex-1 items-center gap-2 text-sm">
            <span className="shrink-0 font-semibold text-redup">Paket {i + 1} dari {n}</span>
            <select value={p.id} onChange={(e) => setI(kisi.findIndex((x) => String(x.id) === e.target.value))} aria-label="Pilih paket yang diedit"
              className="field h-10 min-w-0 flex-1 py-0">
              {kisi.map((x) => <option key={x.id} value={x.id}>{nama(x)}{perPaket.get(x.id) ? ` — ${perPaket.get(x.id)} diubah` : ''}</option>)}
            </select>
          </label>
          <button type="button" aria-label="Paket berikutnya" disabled={i >= n - 1} onClick={() => setI((x) => x + 1)} className={`${tombolGaris} w-10 px-0`}>›</button>
          {perPaket.size > 0 && <span className="w-full text-xs text-redup sm:w-auto">Diubah di {perPaket.size} paket</span>}
        </div>
      )}
      <TabelPaket key={p.id} p={p} isian={isian} setIsian={setIsian} />
      <div className="sticky bottom-0 z-20 flex flex-wrap items-center gap-3 rounded-2xl border border-garis bg-white px-4 py-3 shadow-[0_-8px_24px_rgba(23,43,77,.08)]">
        <button type="button" onClick={onKembali} className={tombolGaris}><Ikon n="kembali" />Kembali</button>
        <span className="text-sm" role="status"><b>{ubah.length}</b> nilai diubah{perPaket.size > 1 ? ` di ${perPaket.size} paket` : ''}{salah.length ? <span className="text-rambu"> · {salah.length} sel tidak valid (0–100)</span> : ''}</span>
        {isian.size > 0 && <button type="button" onClick={() => setIsian(new Map())} className="text-sm font-semibold text-redup hover:text-rambu">Batalkan semua</button>}
        <button type="button" disabled={!ubah.length || salah.length > 0 || sibuk} onClick={() => onPeriksa(ubah)} className={`${tombolUtama} ml-auto`}>
          <Ikon n="periksa" />{sibuk ? 'Memeriksa…' : 'Periksa perubahan'}
        </button>
      </div>
    </section>
  );
}

// ── Langkah 3b: CSV ──
function Butir({ n, ikon, judul, children }) {
  return (
    <li className="flex gap-4 rounded-2xl border border-garis bg-white p-4">
      <span className="relative grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-pemprov-muda text-pemprov">
        <Ikon n={ikon} className="h-5 w-5" />
        <span className="absolute -top-1.5 -left-1.5 grid h-5 w-5 place-items-center rounded-full bg-pemprov text-[11px] font-bold text-white">{n}</span>
      </span>
      <div className="min-w-0 flex-1 space-y-2"><p className="font-bold">{judul}</p>{children}</div>
    </li>
  );
}

function LewatCsv({ urlTemplate, jumlahPaket, onKembali, onBerkas, sibuk, galat }) {
  const masukan = useRef(null);
  const [seret, setSeret] = useState(false);
  const ambil = async (f) => { if (f) onBerkas(f.name, await f.text()); };
  return (
    <Card as="section" aria-label="Lewat Excel (CSV)" className="space-y-4 p-5">
      <ol className="grid gap-3 lg:grid-cols-3">
        <Butir n={1} ikon="unduh" judul="Unduh template">
          <p className="text-sm text-redup">Berisi {jumlahPaket} paket terpilih dan nilai rencana saat ini. Satu baris per ruas/saluran, satu kolom per bulan.</p>
          <a href={urlTemplate} download className={tombolGaris}><Ikon n="unduh" />Unduh template CSV</a>
        </Butir>
        <Butir n={2} ikon="excel" judul="Ubah di Excel">
          <ul className="list-disc space-y-1 pl-4 text-sm text-redup">
            <li>Jangan ubah kolom <b>paket</b>, <b>kode</b>, dan judul bulan.</li>
            <li>Sel kosong = tidak diubah. Angka 0–100, koma desimal boleh.</li>
            <li>Kolom <b>alasan</b> boleh diisi per baris (mis. Adendum 1).</li>
            <li>Simpan sebagai <b>CSV</b>.</li>
          </ul>
        </Butir>
        <Butir n={3} ikon="unggah" judul="Unggah lagi">
          <label onDragOver={(e) => { e.preventDefault(); setSeret(true); }} onDragLeave={() => setSeret(false)}
            onDrop={(e) => { e.preventDefault(); setSeret(false); ambil(e.dataTransfer.files?.[0]); }}
            className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border-2 border-dashed px-3 py-5 text-center text-sm transition ${seret ? 'border-pemprov bg-pemprov-muda' : 'border-slate-300 hover:border-pemprov/60 hover:bg-slate-50'}`}>
            <Ikon n="unggah" className="h-6 w-6 text-pemprov" />
            <span className="font-semibold">{sibuk ? 'Membaca berkas…' : 'Pilih atau seret berkas CSV'}</span>
            <span className="text-xs text-redup">Isinya diperiksa dulu, belum disimpan</span>
            <input ref={masukan} type="file" accept=".csv,text/csv" aria-label="Pilih berkas CSV" className="sr-only"
              onChange={(e) => { ambil(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
        </Butir>
      </ol>
      {galat && <p role="alert" className="flex items-center gap-2 rounded-xl bg-red-50 px-4 py-2.5 text-sm text-rambu"><Ikon n="awas" />{galat}</p>}
      <div><button type="button" onClick={onKembali} className={tombolGaris}><Ikon n="kembali" />Kembali</button></div>
    </Card>
  );
}

// ── Langkah 4: periksa & yakin simpan ──
function Angka({ ikon, warna, label, nilai, ket }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-garis bg-white p-4">
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${warna}`}><Ikon n={ikon} className="h-5 w-5" /></span>
      <span>
        <span className="block text-2xl font-bold tabular-nums leading-none">{nilai}</span>
        <span className="mt-1 block text-xs text-redup">{label}{ket ? ` · ${ket}` : ''}</span>
      </span>
    </div>
  );
}

const KOLOM_PRATINJAU = [{ id: 'i', accessorFn: (_, i) => i }];

function Periksa({ hasil, sumber, onKembali, onSimpan, sibuk, galatSimpan }) {
  const [alasan, setAlasan] = useState('');
  const [hal, setHal] = useState({ pageIndex: 0, pageSize: 10 });
  const tabel = useReactTable({ data: hasil.perubahan, columns: KOLOM_PRATINJAU, state: { pagination: hal }, onPaginationChange: setHal,
    getCoreRowModel: getCoreRowModel(), getPaginationRowModel: getPaginationRowModel(), autoResetPageIndex: false });
  const r = hasil.ringkasan;
  const perluAlasan = hasil.perubahan.some((x) => x.status === 'ubah' && !x.alasan);
  const bisa = !r.galat && hasil.perubahan.length > 0 && (!perluAlasan || alasan.trim()) && !sibuk;
  return (
    <Card as="section" aria-label="Periksa perubahan" className="space-y-5 p-5">
      <div className="flex flex-wrap items-start gap-3">
        <span className="grid h-11 w-11 place-items-center rounded-xl bg-pemprov text-white"><Ikon n="periksa" className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <h3 className="font-bold">Yang terbaca dan akan masuk ke database</h3>
          <p className="text-sm text-redup">{sumber}. <b className="text-aspal">{hasil.perubahan.length} nilai</b> di {r.paket} paket / {r.ruas} ruas-saluran akan disimpan. Belum ada yang tersimpan.</p>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Angka ikon="plus" warna="bg-green-50 text-green-700" label="Nilai baru" nilai={r.baru} ket="bulan yang belum ada rencananya" />
        <Angka ikon="pensil" warna="bg-amber-50 text-amber-700" label="Direvisi" nilai={r.ubah} ket="mengganti nilai lama" />
        <Angka ikon="sama" warna="bg-slate-100 text-slate-500" label="Tidak berubah" nilai={r.tidakBerubah} ket="dilewati" />
        <Angka ikon="awas" warna={r.galat ? 'bg-red-50 text-rambu' : 'bg-slate-100 text-slate-400'} label="Bermasalah" nilai={r.galat} ket={r.galat ? 'harus diperbaiki' : 'aman'} />
      </div>
      {hasil.galat.length > 0 && (
        <div role="alert" className="rounded-2xl border border-rambu/30 bg-red-50/60 p-4">
          <p className="flex items-center gap-2 font-semibold text-rambu"><Ikon n="awas" />Perbaiki {hasil.galat.length} isian ini dulu. Tidak ada yang disimpan selama masih ada yang bermasalah.</p>
          <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto text-sm text-rambu">
            {hasil.galat.map((g, i) => <li key={`${g.no}-${i}`}>{g.no ? `Baris ${g.no}: ` : ''}{g.pesan}</li>)}
          </ul>
        </div>
      )}
      {hasil.perubahan.length > 0 && (
        <div className="space-y-3">
          <div className="overflow-x-auto rounded-xl border border-garis">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-garis bg-slate-50/70 text-left text-xs text-redup">
                  {['Paket', 'Ruas/saluran', 'Bulan', 'Sebelumnya', '', 'Baru', 'Keterangan'].map((h, i) => <th key={i} className="h-10 px-3 font-semibold whitespace-nowrap first:pl-4">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {tabel.getRowModel().rows.map(({ original: x }) => (
                  <tr key={`${x.paket_id}-${x.kode}-${x.periode}`} className="border-b border-garis last:border-0">
                    <td className="whitespace-nowrap px-3 py-2 pl-4"><TandaJenis jenis={x.jenis} pendek className="mr-1.5" /><span className="text-xs text-redup">{x.paket_kode}</span></td>
                    <td className="px-3 py-2"><span className="font-medium">{x.nama}</span> <span className="text-xs text-redup">{x.kode}</span></td>
                    <td className="whitespace-nowrap px-3 py-2">{formatBulan(x.periode)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-redup">{persen(x.lama)}</td>
                    <td className="px-1 text-slate-400"><Ikon n="panah" /></td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-bold tabular-nums">{persen(x.baru)}</td>
                    <td className="px-3 py-2">
                      {x.status === 'baru'
                        ? <span className="rounded-md bg-green-50 px-1.5 py-0.5 text-[11px] font-bold text-green-700">BARU</span>
                        : <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] font-bold text-amber-700">REVISI</span>}
                      {x.alasan && <span className="ml-2 text-xs text-redup">{x.alasan}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Halaman tabel={tabel} total={hasil.perubahan.length} label="Halaman pratinjau rencana" />
        </div>
      )}
      <div className="space-y-3 rounded-2xl bg-slate-50 p-4">
        <label className="block text-sm font-semibold">Alasan perubahan {perluAlasan ? <span className="text-rambu">(wajib: ada nilai lama yang direvisi)</span> : <span className="font-normal text-redup">(opsional)</span>}
          <input value={alasan} onChange={(e) => setAlasan(e.target.value)} placeholder="mis. Adendum 1 / jadwal kontrak awal" className="field mt-1 bg-white" maxLength={300} />
        </label>
        {galatSimpan && <p role="alert" className="flex items-center gap-2 text-sm text-rambu"><Ikon n="awas" />{galatSimpan}</p>}
        <div className="flex flex-wrap justify-between gap-2">
          <button type="button" onClick={onKembali} className={tombolGaris}><Ikon n="kembali" />Kembali & perbaiki</button>
          <button type="button" disabled={!bisa} onClick={() => onSimpan(alasan.trim())} className={tombolYakin}>
            <Ikon n="centang" />{sibuk ? 'Menyimpan…' : `Yakin, simpan ${hasil.perubahan.length} perubahan`}
          </button>
        </div>
      </div>
    </Card>
  );
}

// ── Riwayat ──
const CARA = {
  edit: { ikon: 'pensil', label: 'Edit langsung', warna: 'bg-pemprov-muda text-pemprov' },
  csv: { ikon: 'excel', label: 'Impor CSV', warna: 'bg-green-50 text-green-700' },
  situs_lama: { ikon: 'arsip', label: 'Data situs lama', warna: 'bg-slate-100 text-slate-500' },
};

function Riwayat({ q }) {
  const [batas, setBatas] = useState(8);
  const daftar = q.data?.riwayat ?? [];
  return (
    <Card as="section" aria-label="Riwayat perubahan rencana" className="p-5">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-slate-100 text-slate-600"><Ikon n="riwayat" className="h-5 w-5" /></span>
        <div>
          <h2 className="font-bold">Riwayat perubahan rencana</h2>
          <p className="text-sm text-redup">Setiap simpanan beserta nilai sebelum dan sesudahnya. Nilai lama tidak pernah dihapus.</p>
        </div>
      </div>
      {q.isLoading && <p className="mt-4 text-sm text-redup">Memuat riwayat…</p>}
      {q.isError && <p role="alert" className="mt-4 text-sm text-rambu">{q.error.message}</p>}
      {q.data && !daftar.length && <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-redup">Belum ada perubahan rencana.</p>}
      {daftar.length > 0 && (
        <ol className="relative mt-5 space-y-3 before:absolute before:top-2 before:bottom-2 before:left-[19px] before:w-px before:bg-garis">
          {daftar.slice(0, batas).map((g) => {
            const c = CARA[g.cara] ?? CARA.edit;
            return (
              <li key={g.id} className="relative flex gap-3">
                <span className={`relative z-10 grid h-10 w-10 shrink-0 place-items-center rounded-full ring-4 ring-white ${c.warna}`}><Ikon n={c.ikon} /></span>
                <details className="group min-w-0 flex-1 rounded-xl border border-garis bg-white">
                  <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
                    <span className="font-semibold">{g.jumlah} nilai rencana</span>
                    <span className="text-xs text-redup">{c.label} · {waktu(g.waktu)} · {g.oleh}</span>
                    {g.alasan && <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-xs">{g.alasan}</span>}
                    <span className="ml-auto flex flex-wrap items-center gap-1">
                      {g.paket.slice(0, 4).map((p) => <span key={p.kode} className="rounded-md border border-garis px-1.5 py-0.5 text-[11px] text-redup">{p.kode}</span>)}
                      {g.paket.length > 4 && <span className="text-[11px] text-redup">+{g.paket.length - 4}</span>}
                      <span className="ml-1 text-xs font-semibold text-pemprov group-open:hidden">Detail</span>
                      <span className="ml-1 hidden text-xs font-semibold text-pemprov group-open:inline">Tutup</span>
                    </span>
                  </summary>
                  <div className="max-h-72 overflow-auto border-t border-garis">
                    <table className="w-full text-xs">
                      <tbody>
                        {g.perubahan.map((x, i) => (
                          <tr key={i} className="border-b border-garis/70 last:border-0">
                            <td className="whitespace-nowrap px-4 py-1.5 text-redup">{x.paket_kode}</td>
                            <td className="px-2 py-1.5">{x.nama}</td>
                            <td className="whitespace-nowrap px-2 py-1.5">{formatBulan(x.periode)}</td>
                            <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-redup">{persen(x.lama)}</td>
                            <td className="px-1 text-slate-400"><Ikon n="panah" className="h-3 w-3" /></td>
                            <td className="whitespace-nowrap px-4 py-1.5 text-right font-semibold tabular-nums">{persen(x.baru)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              </li>
            );
          })}
        </ol>
      )}
      {daftar.length > batas && (
        <button type="button" onClick={() => setBatas((b) => b + 10)} className={`${tombolGaris} mt-4 w-full`}>Tampilkan lebih banyak ({daftar.length - batas} lagi)</button>
      )}
    </Card>
  );
}

/** Pengaturan › Rencana (admin): ubah rencana fisik banyak paket sekaligus, periksa, yakin simpan, lihat riwayat. */
export default function Rencana() {
  const qc = useQueryClient();
  const [langkah, setLangkah] = useState('paket');
  const [mode, setMode] = useState('semua');
  const [dipilih, setDipilih] = useState(() => new Set());
  const [cara, setCara] = useState('');
  const [isian, setIsian] = useState(() => new Map());
  const [hasil, setHasil] = useState(null); // {perubahan, ringkasan, galat}
  const [kiriman, setKiriman] = useState(null); // body yang diperiksa, dikirim ulang saat simpan
  const [sumber, setSumber] = useState('');
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState('');
  const [sukses, setSukses] = useState(null);

  const paket = useQuery({ queryKey: ['paket-admin'], queryFn: () => apiFetch('/api/admin/pengguna/paket'), staleTime: 60_000 });
  const daftar = paket.data ?? [];
  const pilihan = mode === 'semua' ? 'semua' : [...dipilih].sort((a, b) => a - b).join(',');
  const jumlahPaket = mode === 'semua' ? daftar.length : dipilih.size;
  const kisi = useQuery({ queryKey: ['rencana-kisi', pilihan], queryFn: () => apiFetch(`${API}/kisi?paket=${pilihan}`), enabled: langkah === 'ubah' && cara === 'edit' && !!pilihan });
  const riwayat = useQuery({ queryKey: ['rencana-riwayat'], queryFn: () => apiFetch(`${API}/riwayat?batas=100`) });

  const bisaKe = (k) => (k === 'paket' ? true : k === 'cara' ? jumlahPaket > 0 : k === 'ubah' ? jumlahPaket > 0 && !!cara : k === 'periksa' ? !!hasil : false);
  const ke = (k) => { setGalat(''); setSukses(null); setLangkah(k); };

  const periksa = async (body, keterangan) => {
    setSibuk(true); setGalat('');
    try {
      const h = await apiFetch(`${API}/periksa`, { method: 'POST', body });
      setHasil(h); setKiriman(body); setSumber(keterangan); setLangkah('periksa');
    } catch (x) { setGalat(x.message); } finally { setSibuk(false); }
  };
  const simpan = async (alasan) => {
    setSibuk(true); setGalat('');
    try {
      const r = await apiFetch(`${API}/simpan`, { method: 'POST', body: { ...kiriman, alasan: alasan || null } });
      setSukses(r); setHasil(null); setKiriman(null); setIsian(new Map()); setLangkah('paket');
      qc.invalidateQueries({ queryKey: ['rencana-kisi'] });
      qc.invalidateQueries({ queryKey: ['rencana-riwayat'] });
      qc.invalidateQueries({ queryKey: ['jalan-ruas'] });
    } catch (x) {
      if (x instanceof ApiRequestError && x.data?.galat) setHasil((h) => ({ ...h, galat: x.data.galat, ringkasan: { ...h.ringkasan, galat: x.data.galat.length } }));
      setGalat(x.message);
    } finally { setSibuk(false); }
  };

  return (
    <div className="space-y-5">
      <Card className="flex flex-wrap items-start gap-4 p-5">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-pemprov text-white"><Ikon n="kalender" className="h-6 w-6" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold">Rencana fisik per bulan</h2>
          <p className="mt-0.5 max-w-3xl text-sm text-redup">
            Kelola persentase rencana fisik (target kumulatif s.d. akhir bulan sesuai jadwal kontrak) untuk banyak paket jalan dan irigasi sekaligus.
            Pilih paketnya, ubah nilai langsung di sini atau lewat Excel, periksa apa saja yang akan masuk, lalu simpan.
            Rencana inilah pembanding realisasi di peta, tabel, dan dashboard; setiap simpanan tercatat di riwayat.
          </p>
        </div>
      </Card>

      {sukses && (
        <p role="status" className="flex flex-wrap items-center gap-3 rounded-2xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
          <span className="grid h-8 w-8 place-items-center rounded-full bg-hijau text-white"><Ikon n="centang" /></span>
          <span><b>{sukses.disimpan} nilai rencana tersimpan</b> ({sukses.ringkasan.baru} baru, {sukses.ringkasan.ubah} revisi). Lihat di riwayat di bawah.</span>
        </p>
      )}

      <Langkah aktif={langkah} bisaKe={bisaKe} onKe={ke} />

      {langkah === 'paket' && (
        paket.isLoading ? <p className="text-sm text-redup">Memuat paket…</p>
          : <PilihPaket daftar={daftar} mode={mode} setMode={setMode} dipilih={dipilih} setDipilih={setDipilih} onLanjut={() => ke('cara')} />
      )}
      {langkah === 'cara' && <PilihCara cara={cara} setCara={setCara} jumlahPaket={jumlahPaket} onKembali={() => ke('paket')} onLanjut={() => ke('ubah')} />}
      {langkah === 'ubah' && cara === 'edit' && (
        kisi.isLoading ? <p className="text-sm text-redup">Memuat rencana {jumlahPaket} paket…</p>
          : kisi.isError ? <p role="alert" className="kartu px-4 py-3 text-sm text-rambu">Rencana tidak bisa dimuat: {kisi.error.message}</p>
            : kisi.data && (
              <>
                {galat && <p role="alert" className="rounded-xl bg-red-50 px-4 py-2.5 text-sm text-rambu">{galat}</p>}
                <EditLangsung kisi={kisi.data.paket} isian={isian} setIsian={setIsian} sibuk={sibuk} onKembali={() => ke('cara')}
                  onPeriksa={(ubah) => periksa({ cara: 'edit', baris: ubah }, `Dari tabel edit langsung: ${ubah.length} sel diubah`)} />
              </>
            )
      )}
      {langkah === 'ubah' && cara === 'csv' && (
        <LewatCsv urlTemplate={`${API}/template-batch.csv?paket=${pilihan}`} jumlahPaket={jumlahPaket} sibuk={sibuk} galat={galat} onKembali={() => ke('cara')}
          onBerkas={(nama, teks) => periksa({ cara: 'csv', csv: teks }, `Dari berkas ${nama}`)} />
      )}
      {langkah === 'periksa' && hasil && (
        <Periksa hasil={hasil} sumber={sumber} sibuk={sibuk} galatSimpan={galat} onKembali={() => ke('ubah')} onSimpan={simpan} />
      )}

      <Riwayat q={riwayat} />
    </div>
  );
}
