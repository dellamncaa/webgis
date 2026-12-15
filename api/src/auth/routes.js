import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { ApiError } from '../util/errors.js';
import { audit } from '../util/audit.js';
import { findByUsername, findActiveById, publicUser, normalizeUsername } from './users.js';
import { requireLogin } from './middleware.js';
import { BCRYPT_COST } from '../../db/seed/admin.js';

// Pesan login dibuat spesifik atas permintaan Della (2026-12-07): username tidak terdaftar ≠ kata sandi salah.
// Konsekuensi: orang bisa menebak username mana yang ada; diredam oleh batas 10 percobaan gagal / 15 menit.
export const PESAN_LOGIN = {
  USERNAME_NOT_FOUND: 'Username tidak terdaftar. Periksa ejaannya atau hubungi admin.',
  WRONG_PASSWORD: 'Kata sandi salah. Periksa huruf besar/kecil, atau hubungi admin untuk reset.',
  ACCOUNT_INACTIVE: 'Akun ini sudah dinonaktifkan. Hubungi admin.',
};
// hash palsu agar waktu respons sama saat username tidak ada
const DUMMY_HASH = bcrypt.hashSync('tidak-dipakai', 10);

const loginBody = z.object({ username: z.string().min(1), password: z.string().min(1), ingat: z.boolean().optional() });
export const INGAT_MS = 7 * 24 * 60 * 60 * 1000;
const passwordBody = z.object({ lama: z.string().min(1), baru: z.string().min(10, 'Kata sandi baru minimal 10 karakter') });

function parse(schema, body) {
  const r = schema.safeParse(body ?? {});
  if (!r.success) throw new ApiError(400, 'INVALID_INPUT', r.error.issues[0]?.message || 'Data tidak lengkap');
  return r.data;
}

export function authRouter(pool) {
  const r = Router();

  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({
      error: { code: 'TOO_MANY_ATTEMPTS', message: 'Terlalu banyak percobaan masuk. Coba lagi 15 menit lagi.' },
    }),
  });

  r.post('/login', loginLimiter, async (req, res) => {
    const { username, password, ingat } = parse(loginBody, req.body);
    const u = await findByUsername(pool, username);
    const ok = await bcrypt.compare(password, u?.password_hash || DUMMY_HASH);
    const kode = !u ? 'USERNAME_NOT_FOUND' : !ok ? 'WRONG_PASSWORD' : !u.aktif ? 'ACCOUNT_INACTIVE' : null;
    if (kode) {
      await audit(pool, { userId: u?.id ?? null, aksi: 'login_gagal', data: { username: normalizeUsername(username), alasan: kode }, ip: req.ip });
      throw new ApiError(401, kode, PESAN_LOGIN[kode]);
    }
    await new Promise((resolve, reject) => req.session.regenerate((e) => (e ? reject(e) : resolve())));
    req.session.userId = u.id;
    if (ingat) {
      req.session.cookie.maxAge = INGAT_MS;
      req.session.ingatSampai = Date.now() + INGAT_MS;
    }
    await pool.query('UPDATE users SET last_login = now() WHERE id = $1', [u.id]);
    await audit(pool, { userId: u.id, aksi: 'login', ip: req.ip, data: { ingat: !!ingat } });
    res.json({ user: publicUser(u) });
  });

  r.post('/logout', async (req, res) => {
    const userId = req.user?.id;
    await new Promise((resolve) => req.session.destroy(() => resolve()));
    res.clearCookie('sid');
    if (userId) await audit(pool, { userId, aksi: 'logout', ip: req.ip });
    res.status(204).end();
  });

  r.get('/me', requireLogin, (req, res) => {
    const { id, username, nama, role, opd, paket_ids } = req.user;
    res.json({ user: { id, username, nama, role, opd, paket_ids } });
  });

  r.post('/password', requireLogin, async (req, res) => {
    const { lama, baru } = parse(passwordBody, req.body);
    const u = await findActiveById(pool, req.user.id);
    if (!(await bcrypt.compare(lama, u.password_hash))) throw new ApiError(400, 'WRONG_PASSWORD', 'Kata sandi lama salah');
    await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [await bcrypt.hash(baru, BCRYPT_COST), u.id]);
    await audit(pool, { userId: u.id, aksi: 'ganti_password', ip: req.ip });
    res.status(204).end();
  });

  return r;
}
