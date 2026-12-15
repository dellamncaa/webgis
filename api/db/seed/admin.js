import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'node:url';

export const BCRYPT_COST = 12;

/** Akun admin bawaan. Keduanya berperan admin; password tidak pernah ditulis di kode. */
export const AKUN_ADMIN = {
  admin: { nama: 'Administrator', variabel: 'SEED_ADMIN_PASSWORD' },              // dipegang Bappelitbangda
  admin_sm: { nama: 'Administrator Sistem (SuperMap)', variabel: 'SEED_ADMIN_SM_PASSWORD' }, // dipegang SuperMap Indonesia
};

/** Membuat akun admin `username` bila belum ada. Akun yang sudah ada tidak diubah. */
export async function seedAdmin(pool, password, username = 'admin') {
  const akun = AKUN_ADMIN[username];
  if (!akun) throw new Error(`Akun admin tidak dikenal: ${username}`);
  if (!password) throw new Error(`${akun.variabel} kosong: isi di api/.env (minimal 10 karakter).`);
  if (password.length < 10) throw new Error(`${akun.variabel} minimal 10 karakter.`);
  const hash = await bcrypt.hash(password, BCRYPT_COST);
  const r = await pool.query(
    `INSERT INTO users (username, nama, password_hash, role)
     VALUES ($1, $2, $3, 'admin')
     ON CONFLICT (username) DO NOTHING RETURNING id`,
    [username, akun.nama, hash],
  );
  return { created: r.rowCount === 1 };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { loadConfig } = await import('../../src/config.js');
  const { createPool } = await import('../../src/db.js');
  const config = loadConfig();
  const pool = createPool(config.databaseUrl);
  const daftar = [['admin', config.seedAdminPassword], ['admin_sm', config.seedAdminSmPassword]];
  try {
    for (const [username, password] of daftar) {
      // admin_sm opsional: dilewati bila SEED_ADMIN_SM_PASSWORD belum diisi
      if (username === 'admin_sm' && !password) { console.log('SEED_ADMIN_SM_PASSWORD kosong: akun admin_sm dilewati.'); continue; }
      const { created } = await seedAdmin(pool, password, username);
      console.log(created ? `Akun ${username} dibuat. Login dengan username "${username}".` : `Akun ${username} sudah ada, tidak diubah.`);
    }
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
