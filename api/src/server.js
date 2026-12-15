import { loadConfig } from './config.js';
import { createApp } from './app.js';
import { createPool } from './db.js';

let config;
try {
  config = loadConfig();
} catch (e) {
  console.error(e.message);
  console.error('Salin api/.env.example menjadi api/.env lalu isi nilainya.');
  process.exit(1);
}

// Tepat setelah laptop menyala, layanan PostgreSQL sering belum siap.
// Daripada langsung keluar, tunggu dulu (maks ±60 detik) sambil memberi kabar di terminal.
const DB_COBA_MAKS = 30;
const DB_JEDA_MS = 2000;
const pool = createPool(config.databaseUrl);
for (let coba = 1; ; coba++) {
  try {
    await pool.query('SELECT 1');
    if (coba > 1) console.log('PostgreSQL sudah siap.');
    break;
  } catch (e) {
    if (coba >= DB_COBA_MAKS) {
      console.error(`Tidak bisa terhubung ke PostgreSQL (DATABASE_URL): ${e.message}`);
      console.error('Pastikan layanan PostgreSQL berjalan (services.msc), lalu jalankan ulang API.');
      process.exit(1);
    }
    console.log(`Menunggu PostgreSQL siap... (${coba}/${DB_COBA_MAKS}: ${e.message})`);
    await new Promise((r) => setTimeout(r, DB_JEDA_MS));
  }
}

const app = createApp({ config, pool });
app.listen(config.port, () => {
  console.log(`SIMPRES API berjalan di http://localhost:${config.port} (${config.nodeEnv})`);
});
