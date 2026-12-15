import { describe, it, expect, vi, afterEach } from 'vitest';
import { StrictMode } from 'react';
import { render, screen, waitFor, act } from '@testing-library/react';
import AuthProvider, { useAuth } from './AuthProvider.jsx';
import { apiFetch } from '../api/client.js';

function Who() {
  const { user, loading } = useAuth();
  return <p>{loading ? 'memuat' : user ? user.username : 'kosong'}</p>;
}

describe('AuthProvider', () => {
  afterEach(() => vi.restoreAllMocks());

  it('sesi habis (401) → user dikosongkan dan onSessionExpired dipanggil tepat sekali', async () => {
    const json = { 'content-type': 'application/json' };
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => (url === '/api/auth/me'
      ? new Response('{"user":{"id":1,"username":"budi"}}', { status: 200, headers: json })
      : new Response('{"error":{"code":"UNAUTHENTICATED","message":"x"}}', { status: 401, headers: json })));
    const expired = vi.fn();
    render(<StrictMode><AuthProvider onSessionExpired={expired}><Who /></AuthProvider></StrictMode>);
    await waitFor(() => expect(screen.getByText('budi')).toBeInTheDocument());
    await act(async () => { await apiFetch('/api/x').catch(() => {}); });
    expect(screen.getByText('kosong')).toBeInTheDocument();
    expect(expired).toHaveBeenCalledTimes(1);
  });
});

describe('AuthProvider.login', () => {
  afterEach(() => vi.restoreAllMocks());
  it('mengirim flag ingat ke server', async () => {
    const json = { 'content-type': 'application/json' };
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => (url === '/api/auth/me'
      ? new Response('{"error":{"code":"UNAUTHENTICATED","message":"x"}}', { status: 401, headers: json })
      : new Response('{"user":{"id":1,"username":"budi","role":"pengawas"}}', { status: 200, headers: json })));
    let ctx;
    function Ambil() { ctx = useAuth(); return null; }
    render(<AuthProvider><Ambil /></AuthProvider>);
    await waitFor(() => expect(ctx.loading).toBe(false));
    await act(async () => { await ctx.login('budi', 'Rahasia12345', true); });
    const [, init] = f.mock.calls.find(([u]) => u === '/api/auth/login');
    expect(JSON.parse(init.body)).toEqual({ username: 'budi', password: 'Rahasia12345', ingat: true });
  });
});
