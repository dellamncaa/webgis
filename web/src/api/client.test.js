import { describe, it, expect, vi, beforeEach } from 'vitest';
import { apiFetch, UnauthenticatedError, setUnauthenticatedHandler, ApiRequestError } from './client.js';

describe('apiFetch', () => {
  beforeEach(() => { vi.restoreAllMocks(); });

  it('mengirim cookie (credentials same-origin) dan mengembalikan JSON', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } }));
    expect(await apiFetch('/api/health')).toEqual({ ok: true });
    expect(f.mock.calls[0][1].credentials).toBe('same-origin');
  });

  it('401 → UnauthenticatedError dan handler sesi-habis dipanggil', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"error":{"code":"UNAUTHENTICATED","message":"x"}}', { status: 401, headers: { 'content-type': 'application/json' } }));
    const handler = vi.fn();
    setUnauthenticatedHandler(handler);
    await expect(apiFetch('/api/auth/me')).rejects.toBeInstanceOf(UnauthenticatedError);
    expect(handler).toHaveBeenCalledOnce();
  });

  it('401 saat login (skipAuthRedirect) tidak memanggil handler, pesan server diteruskan', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"error":{"code":"LOGIN_FAILED","message":"Nama pengguna atau kata sandi salah"}}', { status: 401, headers: { 'content-type': 'application/json' } }));
    const handler = vi.fn();
    setUnauthenticatedHandler(handler);
    await expect(apiFetch('/api/auth/login', { method: 'POST', body: {}, skipAuthRedirect: true }))
      .rejects.toMatchObject({ message: 'Nama pengguna atau kata sandi salah', code: 'LOGIN_FAILED' });
    expect(handler).not.toHaveBeenCalled();
  });

  it('error lain → ApiRequestError dengan status & kode', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"error":{"code":"FORBIDDEN","message":"Anda tidak memiliki akses"}}', { status: 403, headers: { 'content-type': 'application/json' } }));
    const p = apiFetch('/api/x');
    await expect(p).rejects.toBeInstanceOf(ApiRequestError);
    await expect(p).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
  });
});

describe('apiFetch dengan teks (CSV)', () => {
  it('mengirim teks apa adanya dengan content-type yang diberikan; galat membawa data respons', async () => {
    const { apiFetch, ApiRequestError } = await import('./client.js');
    const f = vi.fn(async () => new Response(JSON.stringify({ error: { code: 'IMPOR_GALAT', message: 'Ada 1 baris bermasalah' }, galat: [{ no: 2, pesan: 'x' }] }),
      { status: 400, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', f);
    const e = await apiFetch('/api/x', { method: 'POST', teks: 'a;b\n1;2', contentType: 'text/csv' }).catch((x) => x);
    expect(f.mock.calls[0][1].body).toBe('a;b\n1;2');
    expect(f.mock.calls[0][1].headers).toEqual({ 'content-type': 'text/csv', 'x-simpres-tab': expect.any(String) });
    expect(e).toBeInstanceOf(ApiRequestError);
    expect(e.data.galat).toEqual([{ no: 2, pesan: 'x' }]);
    vi.unstubAllGlobals();
  });
});

describe('apiFetch saat server mati', () => {
  it('5xx tanpa JSON (proxy Vite ECONNRESET) → pesan "Server tidak bisa dihubungi"', async () => {
    const { apiFetch } = await import('./client.js');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500 })));
    await expect(apiFetch('/api/auth/login', { method: 'POST', body: {}, skipAuthRedirect: true }))
      .rejects.toMatchObject({ status: 500, message: expect.stringContaining('Server tidak bisa dihubungi') });
    vi.unstubAllGlobals();
  });
  it('fetch gagal (tanpa jaringan) → ApiRequestError NETWORK', async () => {
    const { apiFetch } = await import('./client.js');
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    await expect(apiFetch('/api/x')).rejects.toMatchObject({ code: 'NETWORK', message: expect.stringContaining('Tidak ada koneksi') });
    vi.unstubAllGlobals();
  });
});
