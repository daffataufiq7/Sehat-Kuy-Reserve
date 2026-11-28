-- Sehat Kuy Reserve · skema SQLite (untuk uji otomatis tanpa server MySQL).
-- Struktur dan aturan sama dengan schema.mysql.sql; ENUM diganti CHECK.
PRAGMA foreign_keys = ON;

DROP TABLE IF EXISTS reservasi_slot;
DROP TABLE IF EXISTS reservasi;
DROP TABLE IF EXISTS slot;
DROP TABLE IF EXISTS admin;
DROP TABLE IF EXISTS pengguna;
DROP TABLE IF EXISTS lapangan;

CREATE TABLE lapangan (
  id_lapangan     INTEGER PRIMARY KEY AUTOINCREMENT,
  nama_lapangan   TEXT NOT NULL,
  jenis_olahraga  TEXT NOT NULL,
  tipe            TEXT NOT NULL CHECK (tipe IN ('Indoor','Outdoor')),
  harga_per_jam   INTEGER NOT NULL CHECK (harga_per_jam > 0),
  jam_buka        TEXT NOT NULL,
  jam_tutup       TEXT NOT NULL,
  fasilitas       TEXT NULL,
  status_aktif    INTEGER NOT NULL DEFAULT 1,
  CHECK (jam_tutup > jam_buka)
);

CREATE TABLE slot (
  id_slot      INTEGER PRIMARY KEY AUTOINCREMENT,
  id_lapangan  INTEGER NOT NULL REFERENCES lapangan (id_lapangan),
  tanggal      TEXT NOT NULL,
  jam_mulai    TEXT NOT NULL,
  jam_selesai  TEXT NOT NULL,
  status_slot  TEXT NOT NULL DEFAULT 'Tersedia' CHECK (status_slot IN ('Tersedia','Dikunci','Reserved','Terisi','Ditutup')),
  lock_token   TEXT NULL,
  lock_sampai  TEXT NULL,
  UNIQUE (id_lapangan, tanggal, jam_mulai)
);
CREATE INDEX idx_slot_lock ON slot (lock_token);
CREATE INDEX idx_slot_status ON slot (status_slot, lock_sampai);

CREATE TABLE admin (
  id_admin       INTEGER PRIMARY KEY AUTOINCREMENT,
  nama           TEXT NOT NULL,
  username       TEXT NOT NULL UNIQUE,
  password_hash  TEXT NOT NULL,
  role           TEXT NOT NULL DEFAULT 'petugas' CHECK (role IN ('pengelola','petugas'))
);

CREATE TABLE pengguna (
  id_pengguna    INTEGER PRIMARY KEY AUTOINCREMENT,
  nama           TEXT NOT NULL,
  username       TEXT NOT NULL UNIQUE,
  email          TEXT NOT NULL UNIQUE,
  no_telp        TEXT NOT NULL UNIQUE,
  password_hash  TEXT NOT NULL,
  dibuat_pada    TEXT NOT NULL
);
CREATE INDEX idx_pengguna_login ON pengguna (username, email, no_telp);

CREATE TABLE reservasi (
  id_reservasi      INTEGER PRIMARY KEY AUTOINCREMENT,
  kode_reservasi    TEXT NOT NULL UNIQUE,
  request_id        TEXT NULL UNIQUE,
  nama_pemesan      TEXT NOT NULL,
  no_whatsapp       TEXT NOT NULL,
  durasi_jam        INTEGER NOT NULL CHECK (durasi_jam BETWEEN 1 AND 3),
  catatan           TEXT NULL,
  status_reservasi  TEXT NOT NULL DEFAULT 'Pending Approval' CHECK (status_reservasi IN ('Pending Approval','Disetujui','Ditolak','Dibatalkan')),
  alasan_tolak      TEXT NULL,
  dibuat_pada       TEXT NOT NULL,
  diverifikasi_pada TEXT NULL,
  dibatalkan_pada   TEXT NULL,
  id_admin          INTEGER NULL REFERENCES admin (id_admin),
  dihapus_pada      TEXT NULL,
  dihapus_oleh      INTEGER NULL REFERENCES admin (id_admin)
);
CREATE INDEX idx_reservasi_status ON reservasi (status_reservasi);
CREATE INDEX idx_reservasi_wa ON reservasi (no_whatsapp);

CREATE TABLE reservasi_slot (
  id_reservasi INTEGER NOT NULL REFERENCES reservasi (id_reservasi),
  id_slot      INTEGER NOT NULL REFERENCES slot (id_slot),
  PRIMARY KEY (id_reservasi, id_slot)
);
CREATE INDEX idx_rs_slot ON reservasi_slot (id_slot);
