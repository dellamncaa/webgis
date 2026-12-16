import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../auth/AuthProvider.jsx';
import { DataContoh } from '../components/ui.jsx';
import { useLayarKecil } from '../lib/useLayarKecil.js';
import NavBawah from './NavBawah.jsx';
import { KonfirmasiKeluar } from '../components/Konfirmasi.jsx';
import { PenandaLangsung, PerubahanProvider } from '../realtime/Perubahan.jsx';

export const ROLE_LABEL = { admin: 'Admin', pengawas: 'Pengawas', pemantau: 'Pemantau' };

const IKON = {
  peta: <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14" />,
  dashboard: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  tabel: <path d="M3 5h18v14H3zM3 10h18M3 15h18M9 5v14" />,
  air: <path d="M12 3c3 4 6 7.5 6 11a6 6 0 0 1-12 0c0-3.5 3-7 6-11z" />,
  atur: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" /></>,
  riwayat: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  isi: <path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" />,
  keluar: <path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l5-5-5-5M15 12H3" />,
  garis: <><path d="M4 18 9 10l5 4 6-9" /><circle cx="4" cy="18" r="1.6" /><circle cx="9" cy="10" r="1.6" /><circle cx="14" cy="14" r="1.6" /><circle cx="20" cy="5" r="1.6" /></>,
};
const Ikon = ({ n }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{IKON[n]}</svg>
);

const AKTIF = {
  jalan: 'aria-[current=page]:bg-pemprov-muda aria-[current=page]:text-pemprov aria-[current=page]:font-semibold',
  irigasi: 'aria-[current=page]:bg-irigasi-muda aria-[current=page]:text-irigasi-gelap aria-[current=page]:font-semibold',
  umum: 'aria-[current=page]:bg-slate-100 aria-[current=page]:text-aspal aria-[current=page]:font-semibold',
};

function Item({ to, ikon, modul = 'umum', children }) {
  return (
    <NavLink to={to} className={`flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2.5 text-sm text-slate-700 transition-colors hover:bg-slate-50 ${AKTIF[modul]}`}>
      <Ikon n={ikon} />{children}
    </NavLink>
  );
}

function Grup({ judul, warna, children }) {
  return (
    <div className="flex shrink-0 items-center gap-1 lg:flex-col lg:items-stretch">
      <p className={`hidden px-2 pb-1.5 text-[11px] font-bold tracking-[.08em] lg:block ${warna}`}>{judul}</p>
      {children}
    </div>
  );
}

/** Kerangka aplikasi gaya B: menu samping (≥1024 px), bar atas (768–1023 px), atau navigasi bawah (HP < 768 px). */
export default function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const meta = useQuery({ queryKey: ['meta'], queryFn: () => apiFetch('/api/meta'), staleTime: 60_000 });
  const inisial = (user.nama || user.username).split(/\s+/).map((s) => s[0]).join('').slice(0, 2).toUpperCase();
  const kecil = useLayarKecil();
  const [tanyaKeluar, setTanyaKeluar] = useState(false);
  const [keluarPending, setKeluarPending] = useState(false);
  const keluar = async () => {
    setKeluarPending(true);
    try { await logout(); } finally { setKeluarPending(false); }
    navigate('/login', { replace: true });
  };
  // 2026-12-16: pembaruan seketika (SSE) untuk semua halaman setelah login — lihat realtime/Perubahan.jsx.
  if (kecil) {
    return (
      <PerubahanProvider user={user}>
      <div className="flex h-dvh flex-col">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col pb-16"><Outlet /></div>
        <NavBawah role={user.role} />
      </div>
      </PerubahanProvider>
    );
  }
  return (
    <PerubahanProvider user={user}>
    <div className="flex h-dvh flex-col lg:flex-row">
      <nav aria-label="Menu utama"
        className="flex shrink-0 items-center gap-3 overflow-x-auto border-b border-garis bg-white px-4 py-2.5 lg:w-[248px] lg:flex-col lg:items-stretch lg:gap-6 lg:overflow-y-auto lg:border-r lg:border-b-0 lg:px-4 lg:py-[22px]">
        <div className="flex shrink-0 items-center gap-2.5 lg:px-2">
          <img src="/logo-simpres-ikon.svg" alt="" className="h-[38px] w-[38px]" />
          <div className="leading-tight">
            <p className="text-base font-extrabold tracking-tight">SIMPRES</p>
            <p className="hidden text-[11px] text-redup lg:block">Bappelitbangda Sulsel</p>
            <PenandaLangsung className="hidden lg:inline-flex" />
          </div>
          {meta.data?.contoh && <span className="ml-1 lg:hidden"><DataContoh /></span>}
        </div>
        {/* 2026-12-14 (revisi UI): menu umum untuk jalan & irigasi; jenis dipilih di dalam halaman (filter). */}
        <Grup judul="MENU" warna="text-redup">
          {user.role === 'pengawas' && <Item to="/ruas-saya" ikon="isi" modul="jalan">Ruas saya</Item>}
          {user.role === 'admin' && <Item to="/riwayat-isian" ikon="riwayat" modul="jalan">Riwayat isian</Item>}
          <Item to="/peta" ikon="peta" modul="jalan">Peta Preservasi</Item>
          <Item to="/tabel" ikon="tabel" modul="jalan">Tabel Ruas dan Saluran</Item>
          <Item to="/dashboard" ikon="dashboard" modul="jalan">Dashboard</Item>
          {user.role === 'admin' && <Item to="/geometri" ikon="garis" modul="jalan">Geometri garis</Item>}
        </Grup>
        <div className="flex shrink-0 items-center gap-1 lg:mt-auto lg:flex-col lg:items-stretch">
          {user.role === 'admin' && <Item to="/pengaturan" ikon="atur">Pengaturan</Item>}
          <div className="flex items-center gap-2.5 rounded-xl border-garis lg:border lg:bg-slate-50 lg:p-3">
            <span className="hidden h-[34px] w-[34px] shrink-0 place-items-center rounded-full bg-pemprov-muda text-xs font-bold text-pemprov lg:grid" aria-hidden="true">{inisial}</span>
            <div className="hidden min-w-0 flex-1 lg:block">
              <p className="truncate text-[13px] font-semibold">{user.nama}</p>
              <p className="truncate text-[11px] text-redup">{ROLE_LABEL[user.role] ?? user.role}{user.opd ? ` · ${user.opd.kode}` : ''}</p>
            </div>
            <button type="button" aria-label="Keluar" title="Keluar"
              onClick={() => setTanyaKeluar(true)}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-redup hover:bg-white hover:text-aspal">
              <Ikon n="keluar" />
            </button>
          </div>
        </div>
      </nav>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Outlet />
      </div>
      {tanyaKeluar && <KonfirmasiKeluar pending={keluarPending} onYa={keluar} onBatal={() => setTanyaKeluar(false)} />}
    </div>
    </PerubahanProvider>
  );
}
