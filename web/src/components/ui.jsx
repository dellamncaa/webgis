import { Children, useLayoutEffect, useRef, useState } from 'react';

/** Komponen tampilan dasar gaya B, dipakai modul Jalan & Irigasi. */
export const MODUL = {
  jalan: { nama: 'Preservasi Jalan', accent: '#525B65', soft: '#EDEFF1', text: 'text-jalan', bg: 'bg-jalan' },
  irigasi: { nama: 'Rehabilitasi Irigasi', accent: '#168AAD', soft: '#E6F4F8', text: 'text-irigasi-gelap', bg: 'bg-irigasi' },
  semua: { nama: 'Jalan & Irigasi', accent: '#0B2D5B', soft: '#E8EEF7', text: 'text-pemprov', bg: 'bg-pemprov' },
};

export function Card({ className = '', children, as: Tag = 'div', ...rest }) {
  return <Tag className={`kartu ${className}`} {...rest}>{children}</Tag>;
}

export function DataContoh() {
  return <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold tracking-wide text-amber-900">DATA CONTOH</span>;
}

const JARAK_JUDUL = 16; // px antara judul dan baris filter

/**
 * Judul halaman: breadcrumb modul, judul, dan aksi (filter/cari).
 * Tata letak dipilih dengan mengukur, bukan menunggu flex-wrap: kalau judul + aksi muat dalam satu baris, aksi di kanan judul;
 * kalau tidak (layar sempit, zoom browser 100%+, judul panjang), aksi pindah ke baris sendiri selebar konten.
 * `children` boleh fungsi `(penuh) => …` supaya aksi bisa menyesuaikan diri (FilterProgres: kisi selebar konten).
 */
export function PageHeader({ modul, crumb, title, contoh = false, children }) {
  const kotak = useRef(null);
  const judul = useRef(null);
  const aksi = useRef(null);
  const lebarAksi = useRef(0); // lebar aksi saat satu baris, diukur selagi mode baris
  const penuhRef = useRef(false);
  const [penuh, setPenuh] = useState(false);

  useLayoutEffect(() => {
    const k = kotak.current;
    if (!k || !aksi.current) return undefined;
    const cek = () => {
      if (!penuhRef.current) lebarAksi.current = aksi.current.offsetWidth;
      const muat = judul.current.offsetWidth + JARAK_JUDUL + lebarAksi.current <= k.clientWidth;
      if (penuhRef.current !== !muat) {
        penuhRef.current = !muat;
        setPenuh(!muat);
      }
    };
    cek();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(cek);
    ro.observe(k);
    return () => ro.disconnect();
  });

  const isiAksi = typeof children === 'function' ? children(penuh) : children;
  return (
    <div ref={kotak} className={`@container flex gap-x-4 gap-y-4 ${penuh ? 'flex-col' : 'items-end'}`}>
      <div ref={judul} className={`w-max max-w-full min-w-0 ${penuh ? "" : "shrink-0"}`}>
        <p className="flex flex-wrap items-center gap-2 text-sm text-redup">
          {modul && <span className={`font-semibold ${MODUL[modul].text}`}>{MODUL[modul].nama}</span>}
          {crumb && <span>/ {crumb}</span>}
          {contoh && <DataContoh />}
        </p>
        <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight md:text-[26px]">{title}</h1>
      </div>
      {isiAksi && (
        <div ref={aksi} className={penuh ? 'w-full' : 'ml-auto flex shrink-0 items-center gap-2.5'}>{isiAksi}</div>
      )}
    </div>
  );
}

/** Kartu angka. `bar` = 0–100 (bilah progres), `tone` = warna angka (hex), `accent` = warna bilah. */
export function KpiCard({ label, value, sub, tone, bar, accent = '#0B2D5B' }) {
  return (
    <Card className="px-[18px] py-4">
      <p className="text-[13px] text-redup">{label}</p>
      <p className="mt-1.5 text-[28px] leading-tight font-extrabold tabular-nums" style={tone ? { color: tone } : undefined}>{value}</p>
      {bar != null && (
        <div className="mt-2 h-1.5 rounded-full bg-slate-100" aria-hidden="true">
          <div className="h-1.5 rounded-full" style={{ width: `${Math.max(0, Math.min(100, bar))}%`, background: accent }} />
        </div>
      )}
      {sub && <p className="mt-1 text-xs text-redup">{sub}</p>}
    </Card>
  );
}

/** Teks opsi yang sedang dipilih (children boleh berupa array hasil map, fragment, atau <optgroup>). */
function teksTerpilih(children, value) {
  for (const c of Children.toArray(children)) {
    if (c?.type === 'option' && String(c.props.value) === String(value ?? '')) return [].concat(c.props.children).join('');
    if (c?.props?.children && c.type !== 'option') {
      const t = teksTerpilih(c.props.children, value);
      if (t) return t;
    }
  }
  return '';
}

/**
 * Pilihan kecil bergaya tombol (untuk baris filter di header). `className` = lebar tetap opsional.
 * <select> asli tetap dipakai (keyboard, pembaca layar, pemilih bawaan HP), tetapi teksnya disembunyikan dan
 * diganti lapisan teks sendiri: kalau kepanjangan dipotong rapi dengan "…", dan saat kursor di atasnya teks berjalan
 * pelan supaya terbaca utuh (tidak berjalan bila pengguna memilih "kurangi gerakan").
 */
export function Pilih({ label, value, onChange, className = '', children }) {
  const kotak = useRef(null);
  const isi = useRef(null);
  const [geser, setGeser] = useState(0);
  const teks = teksTerpilih(children, value);

  const mulai = () => {
    if (!kotak.current || !isi.current) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    setGeser(Math.max(0, isi.current.scrollWidth - kotak.current.clientWidth));
  };

  return (
    <label className="relative inline-block align-middle" onMouseEnter={mulai} onMouseLeave={() => setGeser(0)}>
      <span className="sr-only">{label}</span>
      <select aria-label={label} title={teks || undefined} value={value} onChange={(e) => { setGeser(0); onChange(e.target.value); }}
        className={`block h-[42px] cursor-pointer appearance-none rounded-xl border border-slate-200 bg-white pr-9 pl-3.5 text-sm text-transparent outline-none focus-visible:ring-4 focus-visible:ring-pemprov/15 [&_option]:text-slate-700 ${className}`}>
        {children}
      </select>
      <span ref={kotak} aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-9 left-3.5 flex items-center overflow-hidden text-sm text-slate-700">
        <span ref={isi} className={geser ? 'shrink-0 whitespace-nowrap animate-geser' : 'min-w-0 truncate'}
          style={geser ? { '--geser': `-${geser}px`, animationDuration: `${Math.max(3, geser / 30 + 2)}s` } : undefined}>
          {teks}
        </span>
      </span>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
        className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-slate-500"><path d="m6 9 6 6 6-6" /></svg>
    </label>
  );
}

export function Cari({ label, placeholder, value, onChange, className = 'w-full sm:w-64' }) {
  return (
    <label className={`flex h-[42px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-400 ${className}`}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      <input type="search" aria-label={label} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)}
        className="w-full bg-transparent text-aspal outline-none placeholder:text-slate-400" />
    </label>
  );
}
