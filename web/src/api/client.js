// Semua panggilan ke server melalui fungsi ini: cookie sesi ikut terkirim, 401 → kembali ke login.
export class ApiRequestError extends Error {
  constructor(status, code, message, data = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data; // isi respons lengkap (mis. galat per baris impor CSV)
  }
}
export class UnauthenticatedError extends ApiRequestError {}

/**
 * Id acak per tab browser (2026-12-16). Dikirim pada permintaan yang mengubah data (header `x-simpres-tab`) dan dikembalikan
 * server di kabar perubahan seketika, supaya tab yang menyimpan tidak memberi notifikasi untuk perubahannya sendiri.
 */
export const TAB_ID = (() => {
  try { return globalThis.crypto?.randomUUID?.() ?? `tab-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`; } catch {
    return `tab-${Math.random().toString(36).slice(2)}`;
  }
})();

let onUnauthenticated = () => {};
export function setUnauthenticatedHandler(fn) {
  onUnauthenticated = fn;
}

/**
 * @param {string} path  mis. '/api/auth/me'
 * @param {{method?: string, body?: any, teks?: string, contentType?: string, skipAuthRedirect?: boolean}} [opts]
 *   `teks` = isi mentah (mis. CSV) yang dikirim apa adanya dengan `contentType`.
 */
export async function apiFetch(path, { method = 'GET', body, teks, contentType = 'text/plain', skipAuthRedirect = false } = {}) {
  let headers;
  let isi;
  if (teks !== undefined) { headers = { 'content-type': contentType }; isi = teks; }
  else if (body !== undefined) { headers = { 'content-type': 'application/json' }; isi = JSON.stringify(body); }
  if (method !== 'GET') headers = { ...headers, 'x-simpres-tab': TAB_ID };
  let res;
  try {
    res = await fetch(path, { method, credentials: 'same-origin', headers, body: isi });
  } catch {
    throw new ApiRequestError(0, 'NETWORK', 'Tidak ada koneksi ke server. Periksa jaringan/internet, lalu coba lagi.');
  }
  if (res.status === 204) return null;
  const isJson = (res.headers.get('content-type') || '').includes('application/json');
  const data = isJson ? await res.json() : null;
  if (res.ok) return data;
  const code = data?.error?.code || 'HTTP_' + res.status;
  // Tanpa JSON + 5xx biasanya berarti server API mati / tidak terjangkau (mis. proxy Vite: ECONNRESET/ECONNREFUSED).
  const message = data?.error?.message
    || (res.status >= 500 ? 'Server tidak bisa dihubungi. Pastikan server API berjalan, lalu coba lagi.' : 'Permintaan gagal, coba lagi');
  if (res.status === 401) {
    if (!skipAuthRedirect) onUnauthenticated();
    throw new UnauthenticatedError(401, code, message);
  }
  throw new ApiRequestError(res.status, code, message, data);
}
