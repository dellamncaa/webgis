import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { requireRole } from '../auth/middleware.js';
import { ApiError } from '../util/errors.js';
import { audit } from '../util/audit.js';
import { normalizeUsername } from '../auth/users.js';
import { BCRYPT_COST } from '../../db/seed/admin.js';

export const ROLES = ['admin', 'pengawas', 'pemantau'];

const username = z.string().transform(normalizeUsername)
  .pipe(z.string().regex(/^[a-z0-9._-]{3,32}$/, 'Username 3–32 karakter: huruf kecil, angka, titik, garis bawah, atau strip'));
const nama = z.string().trim().min(2, 'Nama lengkap minimal 2 karakter').max(100);
const role = z.enum(ROLES, { error: 'Peran tidak dikenal' });
const opdKode = z.string().trim().min(1).nullable().optional();
const password = z.string().min(10, 'Kata sandi minimal 10 karakter').max(200);
const paketIds = z.array(z.number().int(), { error: 'Daftar paket tidak valid' }).max(100).optional();

const buatBody = z.object({ username, nama, role, opd_kode: opdKode, password, paket_ids: paketIds });
const ubahBody = z.object({ username: username.optional(), nama: nama.optional(), role: role.optional(), opd_kode: opdKode, aktif: z.boolean().optional(), paket_ids: paketIds })
  .refine((v) => Object.keys(v).length > 0, 'Tidak ada yang diubah');
const sandiBody = z.object({ password });

function parse(schema, body) {
  const r = schema.safeParse(body ?? {});
  if (!r.success) throw new ApiError(400, 'INVALID_INPUT', r.error.issues[0]?.message || 'Data tidak valid');
  return r.data;
}

const SELECT = `SELECT u.id, u.username, u.nama, u.role, u.aktif, u.created_at, u.last_login,
  CASE WHEN o.id IS NULL THEN NULL ELSE json_build_object('kode', o.kode, 'nama', o.nama) END AS opd,
  COALESCE((SELECT array_agg(g.paket_id ORDER BY g.paket_id) FROM penugasan g WHERE g.user_id = u.id), '{}') AS paket_ids
  FROM users u LEFT JOIN opd o ON o.id = u.opd_id`;

/** OPD opsional untuk semua peran. Mengembalikan opd_id atau null. */
async function opdUntuk(db, kode) {
  if (!kode) return null;
  const o = (await db.query('SELECT id FROM opd WHERE kode = $1', [kode])).rows[0];
  if (!o) throw new ApiError(400, 'INVALID_INPUT', 'OPD tidak dikenal');
  return o.id;
}

/** Penugasan paket (jalan & Paket Daerah Irigasi) hanya untuk pengawas; peran lain → dikosongkan. `ids` undefined = tidak diubah. */
async function aturPenugasan(db, userId, role, ids) {
  if (role !== 'pengawas') { await db.query('DELETE FROM penugasan WHERE user_id = $1', [userId]); return; }
  if (ids === undefined) return;
  await db.query('DELETE FROM penugasan WHERE user_id = $1', [userId]);
  const ok = (await db.query('SELECT id FROM paket WHERE id = ANY($1)', [ids])).rows.map((r) => r.id);
  if (ok.length !== new Set(ids).size) throw new ApiError(400, 'INVALID_INPUT', 'Ada paket yang tidak dikenal');
  await db.query('INSERT INTO penugasan (user_id, paket_id) SELECT $1, unnest($2::int[])', [userId, ok]);
}

/** Hapus semua sesi login milik user (dipakai saat reset sandi / nonaktif). */
const putusSesi = (db, userId) => db.query("DELETE FROM session WHERE (sess->>'userId')::int = $1", [userId]);

/**
 * /api/admin/pengguna: kelola akun (khusus admin). Hapus akun tersedia sejak 2026-12-07 (migrasi 004):
 * riwayat yang dibuat akun itu tetap ada, pencatatnya menjadi NULL; username-nya tercatat di log audit.
 * Pengaman: admin tidak bisa menghapus/menonaktifkan/menurunkan peran dirinya sendiri, dan selalu tersisa ≥ 1 admin aktif.
 */
export function penggunaRouter(pool) {
  const r = Router();
  r.use(requireRole('admin'));

  r.get('/opd', async (req, res) => {
    res.json((await pool.query('SELECT kode, nama FROM opd ORDER BY kode')).rows);
  });

  r.get('/paket', async (req, res) => {
    res.json((await pool.query(`SELECT id, kode, nama, jenis FROM paket p
      ORDER BY (p.jenis <> 'jalan'), regexp_replace(p.kode, '\\d+$', ''), substring(p.kode from '\\d+$')::int NULLS FIRST, p.kode`)).rows);
  });

  r.get('/', async (req, res) => {
    res.json((await pool.query(`${SELECT} ORDER BY u.aktif DESC, u.role, u.username`)).rows);
  });

  r.post('/', async (req, res) => {
    const v = parse(buatBody, req.body);
    const opdId = await opdUntuk(pool, v.opd_kode);
    const hash = await bcrypt.hash(v.password, BCRYPT_COST);
    let id;
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      id = (await c.query(
        'INSERT INTO users (username, nama, password_hash, role, opd_id) VALUES ($1,$2,$3,$4,$5) RETURNING id',
        [v.username, v.nama, hash, v.role, opdId])).rows[0].id;
      await aturPenugasan(c, id, v.role, v.paket_ids ?? []);
      await audit(c, { userId: req.user.id, aksi: 'pengguna_buat', objek: 'users', objekId: id, ip: req.ip,
        data: { username: v.username, role: v.role, opd: v.opd_kode ?? null, paket_ids: v.role === 'pengawas' ? v.paket_ids ?? [] : [] } });
      await c.query('COMMIT');
    } catch (e) {
      await c.query('ROLLBACK');
      if (e.code === '23505') throw new ApiError(409, 'USERNAME_TAKEN', `Username "${v.username}" sudah dipakai`);
      throw e;
    } finally {
      c.release();
    }
    res.status(201).json((await pool.query(`${SELECT} WHERE u.id = $1`, [id])).rows[0]);
  });

  r.patch('/:id', async (req, res) => {
    const id = Number(req.params.id);
    const v = parse(ubahBody, req.body);
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      const lama = Number.isInteger(id)
        ? (await c.query('SELECT u.id, u.username, u.nama, u.role, u.aktif, o.kode AS opd_kode FROM users u LEFT JOIN opd o ON o.id=u.opd_id WHERE u.id=$1 FOR UPDATE OF u', [id])).rows[0]
        : null;
      if (!lama) throw new ApiError(404, 'NOT_FOUND', 'Pengguna tidak ditemukan');
      const baru = { username: v.username ?? lama.username, nama: v.nama ?? lama.nama, role: v.role ?? lama.role, aktif: v.aktif ?? lama.aktif,
        opd_kode: v.opd_kode !== undefined ? v.opd_kode : lama.opd_kode };
      if (id === req.user.id && (!baru.aktif || baru.role !== 'admin')) {
        throw new ApiError(400, 'SELF_LOCKOUT', 'Anda tidak bisa menonaktifkan atau menurunkan peran akun Anda sendiri');
      }
      if (lama.role === 'admin' && lama.aktif && (baru.role !== 'admin' || !baru.aktif)) {
        await c.query("SELECT id FROM users WHERE role='admin' AND aktif FOR UPDATE");
        const n = (await c.query("SELECT count(*)::int n FROM users WHERE role='admin' AND aktif AND id <> $1", [id])).rows[0].n;
        if (n === 0) throw new ApiError(400, 'LAST_ADMIN', 'Harus tersisa minimal satu admin aktif');
      }
      const opdId = await opdUntuk(c, baru.opd_kode);
      // username boleh diganti (2026-12-15); sesi menyimpan id, jadi pengguna tetap masuk dan memakai username baru di login berikutnya.
      await c.query('UPDATE users SET username=$1, nama=$2, role=$3, opd_id=$4, aktif=$5 WHERE id=$6', [baru.username, baru.nama, baru.role, opdId, baru.aktif, id]);
      await aturPenugasan(c, id, baru.role, v.paket_ids);
      if (lama.aktif && !baru.aktif) await putusSesi(c, id);
      await audit(c, { userId: req.user.id, aksi: 'pengguna_ubah', objek: 'users', objekId: id, ip: req.ip,
        data: { username: lama.username,
          lama: { username: lama.username, nama: lama.nama, role: lama.role, opd: lama.opd_kode, aktif: lama.aktif },
          baru: { username: baru.username, nama: baru.nama, role: baru.role, opd: baru.opd_kode ?? null, aktif: baru.aktif, paket_ids: v.paket_ids } } });
      await c.query('COMMIT');
    } catch (e) {
      await c.query('ROLLBACK');
      if (e.code === '23505') throw new ApiError(409, 'USERNAME_TAKEN', `Username "${v.username}" sudah dipakai`);
      throw e;
    } finally {
      c.release();
    }
    res.json((await pool.query(`${SELECT} WHERE u.id = $1`, [id])).rows[0]);
  });

  r.delete('/:id', async (req, res) => {
    const id = Number(req.params.id);
    if (id === req.user.id) throw new ApiError(400, 'SELF_DELETE', 'Anda tidak bisa menghapus akun Anda sendiri');
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      const u = Number.isInteger(id)
        ? (await c.query('SELECT id, username, nama, role, aktif FROM users WHERE id=$1 FOR UPDATE', [id])).rows[0]
        : null;
      if (!u) throw new ApiError(404, 'NOT_FOUND', 'Akun tidak ditemukan (mungkin sudah dihapus)');
      if (u.role === 'admin' && u.aktif) {
        await c.query("SELECT id FROM users WHERE role='admin' AND aktif FOR UPDATE");
        const n = (await c.query("SELECT count(*)::int n FROM users WHERE role='admin' AND aktif AND id <> $1", [id])).rows[0].n;
        if (n === 0) throw new ApiError(400, 'LAST_ADMIN', 'Harus tersisa minimal satu admin aktif');
      }
      await putusSesi(c, id);
      await c.query('DELETE FROM users WHERE id=$1', [id]);
      await audit(c, { userId: req.user.id, aksi: 'pengguna_hapus', objek: 'users', objekId: id, ip: req.ip,
        data: { username: u.username, nama: u.nama, role: u.role } });
      await c.query('COMMIT');
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    } finally {
      c.release();
    }
    res.status(204).end();
  });

  r.post('/:id/password', async (req, res) => {
    const id = Number(req.params.id);
    const v = parse(sandiBody, req.body);
    const u = Number.isInteger(id) ? (await pool.query('SELECT id, username FROM users WHERE id=$1', [id])).rows[0] : null;
    if (!u) throw new ApiError(404, 'NOT_FOUND', 'Pengguna tidak ditemukan');
    await pool.query('UPDATE users SET password_hash=$1 WHERE id=$2', [await bcrypt.hash(v.password, BCRYPT_COST), id]);
    if (id !== req.user.id) await putusSesi(pool, id);
    await audit(pool, { userId: req.user.id, aksi: 'pengguna_reset_sandi', objek: 'users', objekId: id, ip: req.ip, data: { username: u.username } });
    res.status(204).end();
  });

  return r;
}
