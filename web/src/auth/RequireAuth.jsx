import { useLocation } from 'react-router';
import { useAuth } from './AuthProvider.jsx';
import Login from '../pages/Login.jsx';

/** Menampilkan halaman login di tempat bila belum masuk; setelah masuk, isi aslinya tampil. */
export default function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="grid h-dvh place-items-center text-aspal/70">Memuat…</div>;
  if (!user) return <Login next={location.pathname} />;
  return children;
}
