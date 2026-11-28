-- Sehat Kuy Reserve · skema MySQL/MariaDB (XAMPP)
-- Sesuai ERD paket Gate 2 (5 entitas) + perubahan P10: ADMIN.role, RESERVASI.request_id,
-- status 'Dibatalkan', dibatalkan_pada, dan soft delete (dihapus_pada, dihapus_oleh).
-- Impor lewat phpMyAdmin atau jalankan: php database/setup.php

CREATE DATABASE IF NOT EXISTS sehat_kuy_reserve CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE sehat_kuy_reserve;

DROP TABLE IF EXISTS reservasi_slot;
DROP TABLE IF EXISTS reservasi;
DROP TABLE IF EXISTS slot;
DROP TABLE IF EXISTS admin;
DROP TABLE IF EXISTS lapangan;

CREATE TABLE lapangan (
  id_lapangan     INT UNSIGNED NOT NULL AUTO_INCREMENT,
  nama_lapangan   VARCHAR(60)  NOT NULL,
  jenis_olahraga  VARCHAR(30)  NOT NULL,
  tipe            ENUM('Indoor','Outdoor') NOT NULL,
  harga_per_jam   INT UNSIGNED NOT NULL,
  jam_buka        TIME NOT NULL,
  jam_tutup       TIME NOT NULL,
  fasilitas       VARCHAR(150) NULL,
  status_aktif    TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (id_lapangan),
  CONSTRAINT ck_lapangan_harga CHECK (harga_per_jam > 0),
  CONSTRAINT ck_lapangan_jam   CHECK (jam_tutup > jam_buka)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE slot (
  id_slot      INT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_lapangan  INT UNSIGNED NOT NULL,
  tanggal      DATE NOT NULL,
  jam_mulai    TIME NOT NULL,
  jam_selesai  TIME NOT NULL,
  status_slot  ENUM('Tersedia','Dikunci','Reserved','Terisi','Ditutup') NOT NULL DEFAULT 'Tersedia',
  lock_token   CHAR(32) NULL,
  lock_sampai  DATETIME NULL,
  PRIMARY KEY (id_slot),
  UNIQUE KEY uq_slot (id_lapangan, tanggal, jam_mulai),          -- BR-01
  KEY idx_slot_lock (lock_token),
  KEY idx_slot_status (status_slot, lock_sampai),
  CONSTRAINT fk_slot_lapangan FOREIGN KEY (id_lapangan) REFERENCES lapangan (id_lapangan)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE admin (
  id_admin       INT UNSIGNED NOT NULL AUTO_INCREMENT,
  nama           VARCHAR(60)  NOT NULL,
  username       VARCHAR(30)  NOT NULL,
  password_hash  VARCHAR(255) NOT NULL,
  role           ENUM('pengelola','petugas') NOT NULL DEFAULT 'petugas',
  PRIMARY KEY (id_admin),
  UNIQUE KEY uq_admin_username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE pengguna (
  id_pengguna    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  nama           VARCHAR(100) NOT NULL,
  username       VARCHAR(50)  NOT NULL,
  email          VARCHAR(100) NOT NULL,
  no_telp        VARCHAR(20)  NOT NULL,
  password_hash  VARCHAR(255) NOT NULL,
  dibuat_pada    DATETIME     NOT NULL,
  PRIMARY KEY (id_pengguna),
  UNIQUE KEY uq_pengguna_username (username),
  UNIQUE KEY uq_pengguna_email (email),
  UNIQUE KEY uq_pengguna_telp (no_telp)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE reservasi (
  id_reservasi      INT UNSIGNED NOT NULL AUTO_INCREMENT,
  kode_reservasi    VARCHAR(16)  NOT NULL,
  request_id        VARCHAR(64)  NULL,
  nama_pemesan      VARCHAR(60)  NOT NULL,
  no_whatsapp       VARCHAR(13)  NOT NULL,
  durasi_jam        TINYINT UNSIGNED NOT NULL,
  catatan           VARCHAR(200) NULL,
  status_reservasi  ENUM('Pending Approval','Disetujui','Ditolak','Dibatalkan') NOT NULL DEFAULT 'Pending Approval',
  alasan_tolak      VARCHAR(200) NULL,
  dibuat_pada       DATETIME NOT NULL,
  diverifikasi_pada DATETIME NULL,
  dibatalkan_pada   DATETIME NULL,
  id_admin          INT UNSIGNED NULL,
  dihapus_pada      DATETIME NULL,
  dihapus_oleh      INT UNSIGNED NULL,
  PRIMARY KEY (id_reservasi),
  UNIQUE KEY uq_reservasi_kode (kode_reservasi),                  -- BR-07
  UNIQUE KEY uq_reservasi_request (request_id),                   -- BR-15 (anti double submit)
  KEY idx_reservasi_status (status_reservasi),
  KEY idx_reservasi_wa (no_whatsapp),
  CONSTRAINT ck_reservasi_durasi CHECK (durasi_jam BETWEEN 1 AND 3),
  CONSTRAINT fk_reservasi_admin  FOREIGN KEY (id_admin) REFERENCES admin (id_admin),
  CONSTRAINT fk_reservasi_hapus  FOREIGN KEY (dihapus_oleh) REFERENCES admin (id_admin)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE reservasi_slot (
  id_reservasi INT UNSIGNED NOT NULL,
  id_slot      INT UNSIGNED NOT NULL,
  PRIMARY KEY (id_reservasi, id_slot),
  KEY idx_rs_slot (id_slot),
  CONSTRAINT fk_rs_reservasi FOREIGN KEY (id_reservasi) REFERENCES reservasi (id_reservasi),
  CONSTRAINT fk_rs_slot      FOREIGN KEY (id_slot)      REFERENCES slot (id_slot)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
