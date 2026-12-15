import { ApiError } from '../util/errors.js';
import { findActiveById } from './users.js';

/** Mengisi req.user dari sesi (user nonaktif → sesi dianggap habis). */
export function loadUser(pool) {
  return async (req, res, next) => {
    try {
      if (req.session?.ingatSampai && Date.now() > req.session.ingatSampai) {
        // "ingat saya" lewat 7 hari: ganti dengan sesi kosong (sesi lama terhapus). Bukan destroy(),
        // supaya req.session tetap ada untuk rute berikutnya (mis. login ulang memanggil regenerate()).
        await new Promise((resolve, reject) => req.session.regenerate((e) => (e ? reject(e) : resolve())));
      }
      const id = req.session?.userId;
      if (id) {
        const u = await findActiveById(pool, id);
        if (u) req.user = { id: u.id, username: u.username, nama: u.nama, role: u.role, opdId: u.opd?.id ?? null, opd: u.opd, paket_ids: u.paket_ids ?? [] };
      }
      next();
    } catch (e) {
      next(e);
    }
  };
}

export function requireLogin(req, res, next) {
  if (!req.user) return next(new ApiError(401, 'UNAUTHENTICATED', 'Silakan masuk terlebih dahulu'));
  next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(new ApiError(401, 'UNAUTHENTICATED', 'Silakan masuk terlebih dahulu'));
    if (!roles.includes(req.user.role)) return next(new ApiError(403, 'FORBIDDEN', 'Anda tidak memiliki akses'));
    next();
  };
}
