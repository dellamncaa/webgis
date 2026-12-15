import express, { Router } from 'express';
import { requireLogin } from '../auth/middleware.js';
import { ApiError } from '../util/errors.js';
import { isAllowed } from './whitelist.js';

const PASS_REQ_HEADERS = ['accept', 'content-type', 'accept-language'];
const PASS_RES_HEADERS = ['content-type', 'cache-control', 'last-modified', 'etag', 'expires'];
const TEXTUAL = /json|xml|text|javascript/i;

/**
 * Router /iserver: hanya untuk sesi login, hanya path whitelist, token ditempel di server.
 * @param {{iserverUrl: string, tokenManager: {getToken(): Promise<string>, invalidate(): void}, logger: object}} deps
 */
export function iserverProxy({ iserverUrl, tokenManager, logger }) {
  const r = Router();
  const base = new URL(iserverUrl);
  const prefix = base.pathname.replace(/\/+$/, ''); // biasanya "/iserver"

  r.use(requireLogin);
  r.use((req, res, next) => {
    const path = req.originalUrl.split('?')[0];
    if (!isAllowed(req.method, path)) return next(new ApiError(403, 'IS_FORBIDDEN_PATH', 'Layanan iServer ini tidak diizinkan'));
    next();
  });
  r.use(express.raw({ type: () => true, limit: '2mb' }));

  r.use(async (req, res, next) => {
    const [pathPart, query = ''] = req.originalUrl.split('?');
    const params = new URLSearchParams(query);
    params.delete('token');
    const target = (token) => {
      const p = new URLSearchParams(params);
      p.set('token', token);
      return `${base.origin}${prefix}${pathPart.slice('/iserver'.length)}?${p}`;
    };
    const headers = {};
    for (const h of PASS_REQ_HEADERS) if (req.headers[h]) headers[h] = req.headers[h];
    const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : (Buffer.isBuffer(req.body) ? req.body : undefined);

    let token;
    try {
      token = await tokenManager.getToken();
      let upstream = await fetch(target(token), { method: req.method, headers, body, signal: AbortSignal.timeout(30_000) });
      if (upstream.status === 401) {
        tokenManager.invalidate();
        token = await tokenManager.getToken();
        upstream = await fetch(target(token), { method: req.method, headers, body, signal: AbortSignal.timeout(30_000) });
      }
      res.status(upstream.status);
      for (const h of PASS_RES_HEADERS) {
        const v = upstream.headers.get(h);
        if (v) res.setHeader(h, v);
      }
      const type = upstream.headers.get('content-type') || '';
      if (TEXTUAL.test(type)) {
        const text = (await upstream.text()).split(token).join('');
        return res.send(text);
      }
      return res.send(Buffer.from(await upstream.arrayBuffer()));
    } catch (e) {
      logger?.error?.(`iServer tidak tersedia: ${e.message}`);
      return next(new ApiError(502, 'ISERVER_UNAVAILABLE', 'Layanan peta sedang tidak tersedia'));
    }
  });
  return r;
}
