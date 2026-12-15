import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'node:url';

export const BCRYPT_COST = 12;

/** Membuat akun `admin` (role admin) bila belum ada. Password tidak pernah ditulis di kode. */
export async function seedAdmin(pool, password) {
  if (!password) throw new Error('SEED_ADMIN_PASSWORD kosong: isi di api/.env (minimal 10 karakter).');
  if (password.length < 10) throw new Error('SEED_ADMIN_PASSWORD minimal 10 karakter.');
  const hash = await bcrypt.hash(password, BCRYPT_COST);
  const r = await pool.query(
    `INSERT INTO users (username, nama, password_hash, role)
     VALUES ('admin', 'Administrator', $1, 'admin')
     ON CONFLICT (username) DO NOTHING RETURNING id`,
    [hash],
  );
  return { created: r.rowCount === 1 };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { loadConfig } = await import('../../src/config.js');
  const { createPool } = await import('../../src/db.js');
  const config = loadConfig();
  const pool = createPool(config.databaseUrl);
  try {
    const { created } = await seedAdmin(pool, config.seedAdminPassword);
    console.log(created ? 'Akun admin dibuat. Login dengan username "admin".' : 'Akun admin sudah ada, tidak diubah.');
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
