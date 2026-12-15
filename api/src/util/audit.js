/** Catat aktivitas penting. Jangan pernah memasukkan password/token ke `data`. */
export async function audit(pool, { userId = null, aksi, objek = null, objekId = null, data = null, ip = null }) {
  await pool.query(
    'INSERT INTO audit_log (user_id, aksi, objek, objek_id, data, ip) VALUES ($1,$2,$3,$4,$5,$6)',
    [userId, aksi, objek, objekId == null ? null : String(objekId), data, ip],
  );
}
