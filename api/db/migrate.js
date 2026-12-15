import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

/**
 * Menjalankan file .sql di db/migrations yang belum tercatat, berurutan, masing-masing dalam transaksi.
 * `sampai` (mis. '002'): hanya file bernomor ≤ itu (dipakai test konversi data).
 */
export async function migrate(pool, { sampai } = {}) {
  await pool.query('CREATE TABLE IF NOT EXISTS schema_migrations (nama text PRIMARY KEY, dijalankan timestamptz NOT NULL DEFAULT now())');
  const done = new Set((await pool.query('SELECT nama FROM schema_migrations')).rows.map((r) => r.nama));
  const files = (await readdir(DIR)).filter((f) => f.endsWith('.sql')).sort();
  const ran = [];
  for (const f of files) {
    if (done.has(f)) continue;
    if (sampai && f.slice(0, 3) > sampai) break;
    const sql = await readFile(path.join(DIR, f), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (nama) VALUES ($1)', [f]);
      await client.query('COMMIT');
      ran.push(f);
    } catch (e) {
      await client.query('ROLLBACK');
      throw new Error(`Migrasi ${f} gagal: ${e.message}`);
    } finally {
      client.release();
    }
  }
  return ran;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { loadConfig } = await import('../src/config.js');
  const { createPool } = await import('../src/db.js');
  const pool = createPool(loadConfig().databaseUrl);
  try {
    const ran = await migrate(pool);
    console.log(ran.length ? `Migrasi dijalankan: ${ran.join(', ')}` : 'Database sudah terbaru.');
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
