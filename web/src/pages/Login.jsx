import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useAuth } from '../auth/AuthProvider.jsx';
import { berandaUntuk } from '../lib/beranda.js';

// Kode galat dari API login → kolom yang ditandai (lihat api/src/auth/routes.js PESAN_LOGIN)
const KOLOM_GALAT = { USERNAME_NOT_FOUND: 'username', WRONG_PASSWORD: 'password' };
const MERAH = 'border-rambu ring-2 ring-red-200';

/** Ikon mata: terbuka = "tampilkan", dicoret = "sembunyikan". */
function IkonMata({ terbuka }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {!terbuka && <path d="M3 3l18 18" />}
    </svg>
  );
}

export default function Login({ next }) {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [ingat, setIngat] = useState(false);
  const [error, setError] = useState('');
  const [salah, setSalah] = useState(''); // 'username' | 'password' | '' → kolom yang diberi tanda merah
  const [lihat, setLihat] = useState(false);
  const [busy, setBusy] = useState(false);
  const sesiHabis = params.get('alasan') === 'sesi';

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    setSalah('');
    setBusy(true);
    try {
      const u = await login(username, password, ingat);
      navigate(next && next !== '/login' ? next : params.get('next') || berandaUntuk(u?.role), { replace: true });
    } catch (err) {
      setError(err.message || 'Tidak bisa masuk, coba lagi');
      const kolom = KOLOM_GALAT[err.code] || '';
      setSalah(kolom);
      if (kolom) document.getElementById(kolom)?.focus();
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh bg-kapur lg:grid-cols-[1.15fr_1fr]">
      <section className="relative hidden overflow-hidden bg-[#0B2D5B] text-white lg:flex lg:flex-col lg:justify-between lg:p-14" aria-hidden="true">
        {/* 2026-12-15: latar foto (sisi kanan dipotong) + lapisan navy agar teks tetap terbaca */}
        <img src="/latar-login.jpg" alt="" className="absolute inset-0 h-full w-full object-cover object-[40%_center]" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B2D5B]/90 via-[#0B2D5B]/40 to-[#0B2D5B]/95" />
        <div className="relative">
          <img src="/logo-simpres-datar-putih.svg" alt="" className="h-12 w-auto" />
          <p className="mt-2 text-sm text-white/70">Bappelitbangda Provinsi Sulawesi Selatan</p>
        </div>
        <div className="relative max-w-lg">
          <p className="text-[34px] leading-tight font-extrabold tracking-tight">Progres preservasi jalan dan rehabilitasi irigasi, dalam satu sistem.</p>
          <p className="mt-4 max-w-md text-base leading-relaxed text-white/75">
            Pantau rencana, realisasi, dan dokumentasi lapangan setiap ruas dan saluran dari satu tempat.
          </p>
        </div>
      </section>

      <section className="flex items-center justify-center px-6 py-12">
        <form onSubmit={onSubmit} className="kartu w-full max-w-md p-8 shadow-sm md:p-10" noValidate>
          <img src="/logo-simpres-datar.svg" alt="" className="mb-6 h-10 w-auto lg:hidden" />
          <h1 className="text-[28px] font-extrabold tracking-tight">Masuk ke SIMPRES</h1>
          <p className="mt-1.5 text-redup">Sistem Monitoring Preservasi Jalan &amp; Irigasi Sulawesi Selatan</p>

          {sesiHabis && !error && (
            <p role="status" className="mt-7 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
              Sesi berakhir, silakan masuk lagi. Isian yang belum tersimpan tetap ada.
            </p>
          )}
          {error && (
            <p id="galat-login" role="alert" className="mt-7 rounded-xl bg-red-50 px-4 py-3 text-sm text-rambu ring-1 ring-red-200">
              {error}
            </p>
          )}

          <label className="mt-7 block text-sm font-semibold" htmlFor="username">Username</label>
          <input id="username" autoComplete="username" autoFocus autoCapitalize="none" spellCheck={false} value={username}
            onChange={(e) => { setUsername(e.target.value); if (salah === 'username') setSalah(''); }}
            aria-invalid={salah === 'username' || undefined} aria-describedby={salah === 'username' ? 'galat-login' : undefined}
            className={`field mt-1.5 ${salah === 'username' ? MERAH : ''}`} required />

          <label className="mt-5 block text-sm font-semibold" htmlFor="password">Kata sandi</label>
          <div className="relative mt-1.5">
            <input id="password" type={lihat ? 'text' : 'password'} autoComplete="current-password" value={password}
              onChange={(e) => { setPassword(e.target.value); if (salah === 'password') setSalah(''); }}
              aria-invalid={salah === 'password' || undefined} aria-describedby={salah === 'password' ? 'galat-login' : undefined}
              className={`field pr-12 ${salah === 'password' ? MERAH : ''}`} required />
            <button type="button" onClick={() => setLihat((v) => !v)} aria-pressed={lihat}
              aria-label={lihat ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'} title={lihat ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
              className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-r-xl text-redup hover:text-aspal focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-pemprov/15">
              <IkonMata terbuka={!lihat} />
            </button>
          </div>

          <label className="mt-5 flex min-h-[2.75rem] items-center gap-3 text-sm">
            <input type="checkbox" checked={ingat} onChange={(e) => setIngat(e.target.checked)} className="h-5 w-5" />
            <span>Ingat saya di perangkat ini (7 hari)</span>
          </label>
          <p className="-mt-1 pl-8 text-xs text-redup">Jangan dicentang di HP/komputer bersama. Tanpa centang, Anda keluar otomatis setelah 2 jam tidak dipakai.</p>

          <button type="submit" disabled={busy || !username || !password}
            className="mt-6 h-12 w-full rounded-xl bg-pemprov font-bold text-white transition-colors hover:bg-pemprov-gelap disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? 'Memeriksa…' : 'Masuk'}
          </button>
          <p className="mt-6 text-center text-xs text-redup">Akun dibuat oleh admin Bappelitbangda. Lupa kata sandi? Hubungi admin.</p>
        </form>
      </section>
    </main>
  );
}
