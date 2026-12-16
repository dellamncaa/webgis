import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { apiFetch, TAB_ID } from '../api/client.js';

/**
 * Pembaruan seketika (2026-12-16). Satu koneksi Server-Sent Events ke GET /api/perubahan per tab.
 * Kabar dari server = ringkasan (tipe, kode ruas/saluran, nama, paket, pengisi), bukan data; tab ini lalu memuat ulang datanya
 * sendiri lewat API biasa. Kabar yang datang berdekatan digabung (JEDA_MS) supaya layar dimuat ulang sekali saja.
 *
 *  - Halaman lihat (Peta, Tabel, Dashboard, Riwayat isian, Ruas saya): data dimuat ulang langsung.
 *  - Halaman isi (form realisasi, Geometri garis, Pengaturan): data hanya ditandai usang (dimuat saat halaman dibuka lagi),
 *    supaya isian yang sedang diketik tidak berubah.
 *  - KHUSUS ADMIN (permintaan Della 2026-12-16): ruas/saluran yang baru berubah disorot sebentar (SOROT_MS) di peta & tabel,
 *    plus notifikasi kecil (kecuali perubahan dari tab ini sendiri). Pengawas & pemantau hanya mendapat data terbaru, tanpa tanda
 *    apa yang berubah (pemantau sekadar memantau keseluruhan). "Lihat di peta" hanya memilih & zoom ke ruasnya;
 *    filter yang sedang dipakai tidak diganti (jenis hanya dikosongkan bila ruasnya beda jenis dengan filter).
 *  - Koneksi putus (HP tidur, jaringan) → browser menyambung ulang sendiri; saat tersambung lagi semua data dimuat ulang
 *    karena kabar selama putus tidak bisa diulang.
 */
export const JEDA_MS = 700;
export const SOROT_MS = 8000;
export const TAMPIL_KABAR_MS = 7000;
const MAKS_KABAR = 3;

/** Data yang dimuat ulang saat ada kabar (queryKey awalan). */
const KUNCI_DATA = ['jalan-ruas', 'jalan-paket-meta', 'jalan-kurva', 'jalan-aktivitas', 'jalan-ruas-saya', 'jalan-riwayat', 'rencana-riwayat'];
const KUNCI_GARIS = ['geo-ruas', 'geometri-admin'];
/** Halaman tempat pengguna sedang mengisi sesuatu: jangan ganti data di bawah tangannya. */
export const halamanIsi = (path) => /^\/(isi|geometri|pengaturan)(\/|$)/.test(path);

const PerubahanContext = createContext({ baru: new Set(), status: 'mati' });
/** Kode ruas/saluran yang baru saja berubah (untuk disorot). */
export const useBaruBerubah = () => useContext(PerubahanContext).baru;
/** 'menyambung' | 'langsung' | 'mati' (browser tidak mendukung). */
export const useStatusLangsung = () => useContext(PerubahanContext).status;

/** 42.5 → "42,5%" (sama dengan form isi realisasi). */
const persenRingkas = (n) => (n == null ? '–' : `${String(n).replace('.', ',')}%`);
const SATUAN = (jenis) => (jenis === 'irigasi' ? 'saluran' : 'ruas');

/** Kalimat notifikasi untuk satu kabar; null = tanpa notifikasi. */
export function teksKabar(p) {
  const oleh = p.oleh ? ` oleh ${p.oleh}` : '';
  switch (p.tipe) {
    case 'realisasi': return { judul: `Realisasi ${p.nama} jadi ${persenRingkas(p.nilai)}`, sub: `${p.paket_nama ? `${p.paket_nama} · ` : ''}diisi${oleh}` };
    case 'rencana': return { judul: `Rencana ${p.nama} jadi ${persenRingkas(p.nilai)}`, sub: `${p.paket_nama ? `${p.paket_nama} · ` : ''}diubah${oleh}` };
    case 'rencana_batch': return { judul: `${p.jumlah} nilai rencana diperbarui`, sub: `Disimpan${oleh}` };
    case 'geometri': return { judul: `Garis ${p.jumlah > 1 ? `${p.jumlah} ${SATUAN(p.jenis)}` : SATUAN(p.jenis)} diperbarui`, sub: `Diubah${oleh}` };
    default: return null;
  }
}

/** Kode ruas/saluran yang disebut kabar (geometri bisa berisi beberapa, dipisah koma). */
const kodeDari = (p) => String(p.kode ?? '').split(',').filter(Boolean);

/**
 * @param {{children: any, user: {id: number}|null, buatSumber?: (url: string) => EventSource}} props
 *   `buatSumber` bisa diganti di test (jsdom tidak punya EventSource).
 */
export function PerubahanProvider({ children, user, buatSumber }) {
  const qc = useQueryClient();
  const { pathname } = useLocation();
  const pathRef = useRef(pathname);
  pathRef.current = pathname;
  const [status, setStatus] = useState('menyambung');
  const [baru, setBaru] = useState(() => new Set());
  const [kabar, setKabar] = useState([]); // [{id, judul, sub, kode, jenis}]
  const idKabar = useRef(0);

  const muatUlang = useCallback(({ garis = false } = {}) => {
    const refetchType = halamanIsi(pathRef.current) ? 'none' : 'active';
    for (const k of [...KUNCI_DATA, ...(garis ? KUNCI_GARIS : [])]) qc.invalidateQueries({ queryKey: [k], refetchType });
  }, [qc]);

  const sorot = useCallback((kode) => {
    if (!kode.length) return;
    setBaru((s) => new Set([...s, ...kode]));
    setTimeout(() => setBaru((s) => { const n = new Set(s); kode.forEach((k) => n.delete(k)); return n; }), SOROT_MS);
  }, []);

  const tampilkan = useCallback((p) => {
    const t = teksKabar(p);
    if (!t) return;
    const id = ++idKabar.current;
    const kode = kodeDari(p);
    setKabar((k) => [...k, { id, ...t, kode: kode.length === 1 ? kode[0] : null, jenis: p.jenis }].slice(-MAKS_KABAR));
    setTimeout(() => setKabar((k) => k.filter((x) => x.id !== id)), TAMPIL_KABAR_MS);
  }, []);

  const userId = user?.id;
  const admin = user?.role === 'admin';
  useEffect(() => {
    const buat = buatSumber ?? (typeof EventSource === 'undefined' ? null : (url) => new EventSource(url));
    if (!userId || !buat) { setStatus('mati'); return undefined; }
    let es = null;
    let pernahSiap = false;
    let antre = [];
    let timerJeda = null;
    let timerUlang = null;
    let berhenti = false;

    const proses = () => {
      timerJeda = null;
      const isi = antre;
      antre = [];
      muatUlang({ garis: isi.some((p) => p.tipe === 'geometri') });
    };
    const terima = (p) => {
      antre.push(p);
      if (!timerJeda) timerJeda = setTimeout(proses, JEDA_MS);
      if (!admin) return;
      sorot(kodeDari(p));
      if (p.asal !== TAB_ID) tampilkan(p);
    };
    const sambung = () => {
      if (berhenti) return;
      setStatus('menyambung');
      es = buat('/api/perubahan');
      es.addEventListener('siap', () => {
        setStatus('langsung');
        if (pernahSiap) muatUlang({ garis: true }); // menyambung ulang: kabar selama putus tidak diulang server
        pernahSiap = true;
      });
      es.addEventListener('sambung-ulang', () => muatUlang({ garis: true }));
      es.addEventListener('perubahan', (e) => {
        try { terima(JSON.parse(e.data)); } catch { /* kabar rusak diabaikan */ }
      });
      es.onerror = () => {
        setStatus('menyambung');
        if (es.readyState !== 2) return; // 0 = CONNECTING: browser menyambung ulang sendiri
        // 2 = CLOSED (mis. 401 sesi habis): cek sesi lewat API biasa (401 → kembali ke login), lalu coba lagi.
        es.close();
        apiFetch('/api/auth/me').catch(() => {});
        timerUlang = setTimeout(sambung, 5000);
      };
    };
    sambung();
    return () => {
      berhenti = true;
      clearTimeout(timerJeda);
      clearTimeout(timerUlang);
      es?.close();
    };
  }, [userId, admin, buatSumber, muatUlang, sorot, tampilkan]);

  const nilai = useMemo(() => ({ baru, status }), [baru, status]);
  const tutup = useCallback((id) => setKabar((k) => k.filter((x) => x.id !== id)), []);
  return (
    <PerubahanContext.Provider value={nilai}>
      {children}
      <DaftarKabar kabar={kabar} onTutup={tutup} />
    </PerubahanContext.Provider>
  );
}

/** Notifikasi kecil: HP di atas (navigasi ada di bawah), desktop di kanan bawah. */
/**
 * Alamat "Lihat di peta": di halaman Peta filter yang sedang dipakai tetap (hanya `pilih` diganti → zoom ke ruasnya);
 * dari halaman lain langsung ke peta semua jenis. Filter jenis dikosongkan hanya bila ruasnya beda jenis (kalau tidak, garisnya
 * tidak dimuat dan tidak bisa di-zoom).
 */
export function alamatLihatPeta({ pathname, search }, { kode, jenis }) {
  const sp = new URLSearchParams(pathname === '/peta' ? search : '');
  const j = sp.get('jenis');
  if (j && j !== jenis) sp.delete('jenis');
  sp.set('pilih', `ruas:${kode}`);
  return `/peta?${sp.toString()}`;
}

function DaftarKabar({ kabar, onTutup }) {
  const navigate = useNavigate();
  const lokasi = useLocation();
  if (!kabar.length) return null;
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-3 top-3 z-[60] flex flex-col items-stretch gap-2 md:inset-x-auto md:top-auto md:right-5 md:bottom-5 md:w-[360px]">
      {kabar.map((k) => (
        <div key={k.id} role="status" className="kabar-masuk pointer-events-auto flex items-start gap-3 rounded-xl border border-garis bg-white px-3.5 py-3 shadow-lg">
          <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-[#7C3AED] ring-4 ring-[#7C3AED]/20" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-sm leading-snug font-semibold">{k.judul}</p>
            <p className="mt-0.5 truncate text-xs text-redup">{k.sub}</p>
            {k.kode && (
              <button type="button" className="mt-1.5 text-xs font-semibold text-pemprov hover:underline"
                onClick={() => { onTutup(k.id); navigate(alamatLihatPeta(lokasi, k)); }}>
                Lihat di peta
              </button>
            )}
          </div>
          <button type="button" aria-label="Tutup notifikasi" onClick={() => onTutup(k.id)}
            className="-mt-0.5 -mr-1 grid h-7 w-7 shrink-0 place-items-center rounded-lg text-redup hover:bg-slate-100 hover:text-aspal">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
      ))}
    </div>
  );
}

/** Penanda kecil "Langsung" (tersambung) / "Menyambung…" di menu samping. */
export function PenandaLangsung({ className = '' }) {
  const status = useStatusLangsung();
  if (status === 'mati') return null;
  const hidup = status === 'langsung';
  return (
    <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${hidup ? 'text-[#237A57]' : 'text-redup'} ${className}`}
      title={hidup ? 'Data diperbarui otomatis saat ada isian baru' : 'Menyambung ulang ke server…'}>
      <span className={`h-2 w-2 rounded-full ${hidup ? 'bg-[#237A57] titik-hidup' : 'bg-slate-400'}`} aria-hidden="true" />
      {hidup ? 'Langsung' : 'Menyambung…'}
    </span>
  );
}
