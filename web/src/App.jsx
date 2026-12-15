import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import { useCallback } from 'react';
import AuthProvider, { useAuth } from './auth/AuthProvider.jsx';
import RequireAuth from './auth/RequireAuth.jsx';
import AppShell from './layout/AppShell.jsx';
import Login from './pages/Login.jsx';
import Peta from './pages/progres/Peta.jsx';
import Dashboard from './pages/progres/Dashboard.jsx';
import Tabel from './pages/progres/Tabel.jsx';
import RuasSaya from './pages/progres/RuasSaya.jsx';
import RiwayatIsian from './pages/progres/RiwayatIsian.jsx';
import IsiRealisasi from './pages/progres/IsiRealisasi.jsx';
import Geometri from './pages/progres/Geometri.jsx';
import Pengaturan from './pages/Pengaturan.jsx';
import Akun from './pages/Akun.jsx';

import { berandaUntuk } from './lib/beranda.js';
import { ModulProvider } from './lib/modul.jsx';

export { BERANDA, berandaUntuk } from './lib/beranda.js';

function LoginRoute() {
  const { user } = useAuth();
  return user ? <Navigate to={berandaUntuk(user.role)} replace /> : <Login />;
}

function KeBeranda() {
  const { user } = useAuth();
  return <Navigate to={user ? berandaUntuk(user.role) : '/login'} replace />;
}

/**
 * Alamat lama → alamat baru, query string ikut (mis. ?pilih=). `jenis` (opsional) dibawa sebagai filter ?jenis= supaya
 * tautan lama /irigasi/* langsung menyaring irigasi.
 */
export function Alihkan({ to, jenis }) {
  const { search } = useLocation();
  const sp = new URLSearchParams(search);
  if (jenis) sp.set('jenis', jenis);
  const q = sp.toString();
  return <Navigate to={`${to}${q ? `?${q}` : ''}`} replace />;
}

/** /jalan/isi/:paketId/:kode (alamat lama) → /isi/:paketId/:kode. */
function AlihkanIsi() {
  const { pathname, search } = useLocation();
  return <Navigate to={`${pathname.replace(/^\/jalan/, '')}${search}`} replace />;
}

// Spec 2026-12-14: satu set halaman untuk jalan & irigasi (pemilih Semua | Jalan | Irigasi). Alamat lama dialihkan.
const ALAMAT_LAMA = ['peta', 'tabel', 'dashboard', 'ruas-saya', 'riwayat-isian', 'geometri'];

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginRoute />} />
      <Route element={<RequireAuth><AppShell /></RequireAuth>}>
        <Route path="/peta" element={<Peta />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/tabel" element={<Tabel />} />
        <Route path="/ruas-saya" element={<RuasSaya />} />
        <Route path="/riwayat-isian" element={<RiwayatIsian />} />
        <Route path="/isi/:paketId/:kode" element={<IsiRealisasi />} />
        <Route path="/geometri" element={<Geometri />} />
        <Route path="/pengaturan" element={<Pengaturan />} />
        <Route path="/akun" element={<Akun />} />
      </Route>
      {ALAMAT_LAMA.map((a) => <Route key={a} path={`/jalan/${a}`} element={<Alihkan to={`/${a}`} />} />)}
      <Route path="/jalan/isi/:paketId/:kode" element={<AlihkanIsi />} />
      <Route path="/irigasi/peta" element={<Alihkan to="/peta" jenis="irigasi" />} />
      <Route path="/irigasi/dashboard" element={<Alihkan to="/dashboard" jenis="irigasi" />} />
      <Route path="*" element={<KeBeranda />} />
    </Routes>
  );
}

export default function App() {
  const navigate = useNavigate();
  const onSessionExpired = useCallback(() => {
    navigate(`/login?alasan=sesi&next=${encodeURIComponent(window.location.pathname + window.location.search)}`, { replace: true });
  }, [navigate]);
  return (
    <ModulProvider>
      <AuthProvider onSessionExpired={onSessionExpired}>
        <AppRoutes />
      </AuthProvider>
    </ModulProvider>
  );
}
