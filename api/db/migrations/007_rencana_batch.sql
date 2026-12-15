-- 007: perubahan rencana per batch (2026-12-15). Admin mengubah rencana banyak paket sekaligus (edit langsung atau CSV),
-- memeriksa pratinjau, lalu menyimpan. Satu simpanan = satu baris rencana_batch; setiap nilai baru tetap baris baru di
-- rencana_ruas (riwayat tidak pernah ditimpa) dan menunjuk ke batch-nya.
CREATE TABLE rencana_batch (
  id bigserial PRIMARY KEY,
  cara text NOT NULL CHECK (cara IN ('edit', 'csv')),
  alasan text,
  jumlah int NOT NULL CHECK (jumlah > 0),
  paket_ids int[] NOT NULL DEFAULT '{}',
  dibuat_oleh int REFERENCES users(id) ON DELETE SET NULL,
  dibuat_pada timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX rencana_batch_waktu_idx ON rencana_batch (dibuat_pada DESC);

ALTER TABLE rencana_ruas ADD COLUMN batch_id bigint REFERENCES rencana_batch(id) ON DELETE SET NULL;
CREATE INDEX rencana_ruas_batch_idx ON rencana_ruas (batch_id);
CREATE INDEX rencana_ruas_waktu_idx ON rencana_ruas (dibuat_pada DESC);
