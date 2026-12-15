-- 001: tabel inti (pengguna, sesi, referensi, audit). Paket & progres menyusul di Fase 1.
CREATE TABLE opd (
  id serial PRIMARY KEY,
  kode text NOT NULL UNIQUE,
  nama text NOT NULL
);
INSERT INTO opd (kode, nama) VALUES
  ('BAPPELITBANGDA', 'Badan Perencanaan Pembangunan, Penelitian dan Pengembangan Daerah'),
  ('BMBK', 'Dinas Bina Marga dan Bina Konstruksi'),
  ('SDACKTR', 'Dinas Sumber Daya Air, Cipta Karya dan Tata Ruang');

CREATE TABLE kab_kota (
  id serial PRIMARY KEY,
  kode text NOT NULL UNIQUE,
  nama text NOT NULL
);
INSERT INTO kab_kota (kode, nama) VALUES
  ('7301','Kepulauan Selayar'),('7302','Bulukumba'),('7303','Bantaeng'),('7304','Jeneponto'),
  ('7305','Takalar'),('7306','Gowa'),('7307','Sinjai'),('7308','Maros'),
  ('7309','Pangkajene dan Kepulauan'),('7310','Barru'),('7311','Bone'),('7312','Soppeng'),
  ('7313','Wajo'),('7314','Sidenreng Rappang'),('7315','Pinrang'),('7316','Enrekang'),
  ('7317','Luwu'),('7318','Tana Toraja'),('7322','Luwu Utara'),('7325','Luwu Timur'),
  ('7326','Toraja Utara'),('7371','Kota Makassar'),('7372','Kota Parepare'),('7373','Kota Palopo');

CREATE TABLE users (
  id serial PRIMARY KEY,
  username text NOT NULL UNIQUE CHECK (username = lower(btrim(username)) AND username <> ''),
  nama text NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin','pimpinan','opd_jalan','opd_irigasi','viewer')),
  opd_id int REFERENCES opd(id),
  aktif boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login timestamptz
);

-- format tabel connect-pg-simple
CREATE TABLE session (
  sid varchar NOT NULL PRIMARY KEY,
  sess json NOT NULL,
  expire timestamp(6) NOT NULL
);
CREATE INDEX session_expire_idx ON session (expire);

CREATE TABLE audit_log (
  id bigserial PRIMARY KEY,
  user_id int REFERENCES users(id),
  aksi text NOT NULL,
  objek text,
  objek_id text,
  data jsonb,
  ip text,
  waktu timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_waktu_idx ON audit_log (waktu DESC);
