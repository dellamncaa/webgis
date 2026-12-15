-- 004: akun boleh dihapus (permintaan Della 2026-12-07, menggantikan centang "Akun aktif").
-- Riwayat TIDAK ikut terhapus: kolom pencatat di log audit, rencana, realisasi, dan progres lama menjadi NULL
-- (tampil sebagai "akun dihapus"); username akun yang dihapus tetap tercatat di log audit (aksi pengguna_hapus).
-- Penugasan pengawas ↔ paket sudah ON DELETE CASCADE sejak 003.

ALTER TABLE audit_log DROP CONSTRAINT audit_log_user_id_fkey,
  ADD CONSTRAINT audit_log_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE progres DROP CONSTRAINT progres_dibuat_oleh_fkey,
  ADD CONSTRAINT progres_dibuat_oleh_fkey FOREIGN KEY (dibuat_oleh) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE rencana_ruas DROP CONSTRAINT rencana_ruas_dibuat_oleh_fkey,
  ADD CONSTRAINT rencana_ruas_dibuat_oleh_fkey FOREIGN KEY (dibuat_oleh) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE realisasi_ruas DROP CONSTRAINT realisasi_ruas_dibuat_oleh_fkey,
  ADD CONSTRAINT realisasi_ruas_dibuat_oleh_fkey FOREIGN KEY (dibuat_oleh) REFERENCES users(id) ON DELETE SET NULL;
