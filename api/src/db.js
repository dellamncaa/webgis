import pg from 'pg';

export function createPool(databaseUrl) {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 10 });
  // Koneksi yang sedang menganggur bisa putus (laptop tidur/bangun, PostgreSQL restart, jaringan berganti).
  // Tanpa pendengar 'error', pg melemparnya sebagai error tak tertangani → proses API mati → Vite: ECONNRESET.
  // Cukup dicatat; pool membuka koneksi baru otomatis saat dibutuhkan.
  pool.on('error', (e) => {
    console.warn(`[db] Koneksi PostgreSQL menganggur terputus (akan dibuka ulang otomatis): ${e.message}`);
  });
  return pool;
}
