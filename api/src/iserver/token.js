const REFRESH_MARGIN_MS = 5 * 60 * 1000;

/**
 * Isi respons tokens.json → token. iServer bisa membalas JSON ("abc" atau {"token":"abc"}) atau teks polos (abc).
 * Tidak pernah melempar error yang memuat isi respons, supaya potongan token tidak masuk log.
 */
export function bacaToken(teks) {
  const s = String(teks ?? '').trim();
  if (!s) return null;
  try {
    const body = JSON.parse(s);
    const t = typeof body === 'string' ? body : body?.token;
    return typeof t === 'string' && t ? t : null;
  } catch {
    return /^[^\s<>{}"]+$/.test(s) ? s : null; // teks polos tanpa spasi/HTML = token
  }
}

/**
 * Mengambil & menyimpan token iServer di memori server. Token tidak pernah dikirim ke browser.
 * POST {url}/services/security/tokens.json {userName, password, clientType, expiration}
 */
export function createTokenManager({ url, user, password, clientType, tokenMinutes, fetchFn = fetch, now = Date.now }) {
  let token = null;
  let expiresAt = 0;
  let inflight = null;

  async function fetchToken() {
    let res;
    try {
      res = await fetchFn(`${url}/services/security/tokens.json`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ userName: user, password, clientType, expiration: tokenMinutes }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (e) {
      throw new Error(`Tidak bisa menghubungi iServer untuk token (${e.cause?.code || e.name})`);
    }
    if (!res.ok) throw new Error(`iServer menolak permintaan token (HTTP ${res.status}); cek ISERVER_USER/ISERVER_PASSWORD`);
    const t = bacaToken(await res.text());
    if (!t) throw new Error('Respons token iServer tidak dikenali');
    token = t;
    expiresAt = now() + tokenMinutes * 60 * 1000;
    return token;
  }

  return {
    async getToken() {
      if (token && now() < expiresAt - REFRESH_MARGIN_MS) return token;
      if (!inflight) inflight = fetchToken().finally(() => { inflight = null; });
      return inflight;
    },
    invalidate() {
      token = null;
      expiresAt = 0;
    },
  };
}
