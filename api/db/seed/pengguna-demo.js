import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'node:url';
import { BCRYPT_COST } from './admin.js';

/** Akun demo per peran + penugasan paket MYC & Paket Daerah Irigasi (paket yang belum ada dilewati). Dipakai untuk uji alur & demo ke Bappelitbangda. */
export const PENGGUNA_DEMO = [
  { username: 'pemantau', nama: 'Pemantau Bappelitbangda (demo)', role: 'pemantau', opd: null, paket: [] },
  { username: 'pengawas1', nama: 'Pengawas Paket 1–2 (demo)', role: 'pengawas', opd: 'BMBK', paket: ['MYC-P1', 'MYC-P2'] },
  { username: 'pengawas2', nama: 'Pengawas Paket 3–6 (demo)', role: 'pengawas', opd: 'BMBK', paket: ['MYC-P3', 'MYC-P4', 'MYC-P5', 'MYC-P6'] },
  // 2026-12-14: pengawas irigasi (Paket Daerah Irigasi; jalankan db:seed:irigasi dulu supaya paketnya ada)
  { username: 'pengawas3', nama: 'Pengawas Paket Daerah Irigasi 1–10 (demo)', role: 'pengawas', opd: 'SDACKTR',
    paket: Array.from({ length: 10 }, (_, i) => `PDI-${i + 1}`) },
];

/**
 * Membuat/memperbarui akun demo dengan satu password bersama (SEED_DEMO_PASSWORD di api/.env).
 * Akun `admin` tidak disentuh. Aman diulang: password & peran disetel ulang, akun diaktifkan.
 */
export async function seedPenggunaDemo(pool, { password }) {
  if (!password) throw new Error('SEED_DEMO_PASSWORD kosong: isi di api/.env (minimal 10 karakter).');
  if (password.length < 10) throw new Error('SEED_DEMO_PASSWORD minimal 10 karakter.');
  const hash = await bcrypt.hash(password, BCRYPT_COST);
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const hasil = [];
    for (const u of PENGGUNA_DEMO) {
      const r = await c.query(
        `INSERT INTO users (username, nama, password_hash, role, opd_id)
         VALUES ($1,$2,$3,$4,(SELECT id FROM opd WHERE kode=$5))
         ON CONFLICT (username) DO UPDATE SET nama=EXCLUDED.nama, password_hash=EXCLUDED.password_hash,
           role=EXCLUDED.role, opd_id=EXCLUDED.opd_id, aktif=true
         RETURNING id, (xmax = 0) AS baru`,
        [u.username, u.nama, hash, u.role, u.opd],
      );
      await c.query('DELETE FROM penugasan WHERE user_id = $1', [r.rows[0].id]);
      await c.query('INSERT INTO penugasan (user_id, paket_id) SELECT $1, id FROM paket WHERE kode = ANY($2)', [r.rows[0].id, u.paket]);
      hasil.push({ username: u.username, role: u.role, baru: r.rows[0].baru });
    }
    await c.query("INSERT INTO audit_log (aksi, objek, data) VALUES ('seed_pengguna_demo', 'users', $1)",
      [JSON.stringify(hasil.map((h) => h.username))]);
    await c.query('COMMIT');
    return hasil;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { loadConfig } = await import('../../src/config.js');
  const { createPool } = await import('../../src/db.js');
  const pool = createPool(loadConfig().databaseUrl);
  try {
    const r = await seedPenggunaDemo(pool, { password: process.env.SEED_DEMO_PASSWORD });
    console.log('Akun demo siap (password = SEED_DEMO_PASSWORD):');
    for (const u of r) console.log(`  ${u.username.padEnd(9)} ${u.role.padEnd(9)} ${u.baru ? 'dibuat' : 'diperbarui'}`);
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
