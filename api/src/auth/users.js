export const normalizeUsername = (u) => String(u ?? '').trim().toLowerCase();

const SELECT = `SELECT u.id, u.username, u.nama, u.role, u.aktif, u.password_hash,
  CASE WHEN o.id IS NULL THEN NULL ELSE json_build_object('id', o.id, 'kode', o.kode, 'nama', o.nama) END AS opd,
  COALESCE((SELECT array_agg(g.paket_id ORDER BY g.paket_id) FROM penugasan g WHERE g.user_id = u.id), '{}') AS paket_ids
  FROM users u LEFT JOIN opd o ON o.id = u.opd_id`;

export async function findByUsername(pool, username) {
  const r = await pool.query(`${SELECT} WHERE u.username = $1`, [normalizeUsername(username)]);
  return r.rows[0] || null;
}

export async function findActiveById(pool, id) {
  const r = await pool.query(`${SELECT} WHERE u.id = $1 AND u.aktif`, [id]);
  return r.rows[0] || null;
}

/** Bentuk user yang boleh dikirim ke browser (tanpa hash). */
export const publicUser = (u) => ({ id: u.id, username: u.username, nama: u.nama, role: u.role, opd: u.opd, paket_ids: u.paket_ids ?? [] });
