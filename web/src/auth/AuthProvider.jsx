import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch, setUnauthenticatedHandler } from '../api/client.js';

export const AuthContext = createContext(null);

/** Pengguna yang login, atau null bila di luar <AuthProvider> (dipakai halaman yang tetap jalan tanpa login di test). */
export const usePengguna = () => useContext(AuthContext)?.user ?? null;

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus dipakai di dalam <AuthProvider>');
  return ctx;
}

/** Menyimpan pengguna yang sedang login. `onSessionExpired` dipanggil saat API membalas 401. */
export default function AuthProvider({ children, onSessionExpired }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const userRef = useRef(null);
  userRef.current = user;

  useEffect(() => {
    // Efek samping (navigasi) di luar fungsi pembaru state: pembaru bisa dipanggil dua kali oleh React.
    setUnauthenticatedHandler(() => {
      if (!userRef.current) return;
      userRef.current = null;
      setUser(null);
      onSessionExpired?.();
    });
    apiFetch('/api/auth/me', { skipAuthRedirect: true })
      .then((d) => setUser(d.user))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, [onSessionExpired]);

  const login = useCallback(async (username, password, ingat = false) => {
    const d = await apiFetch('/api/auth/login', { method: 'POST', body: { username, password, ingat: !!ingat }, skipAuthRedirect: true });
    setUser(d.user);
    return d.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST', skipAuthRedirect: true });
    } finally {
      setUser(null);
    }
  }, []);

  const value = useMemo(() => ({ user, loading, login, logout }), [user, loading, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
