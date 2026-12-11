-- =========================================================
-- Database: cgy_db
-- Sistem Informasi Data Siswa - [Nama Sekolah/Tempat Magang Anda]
-- Cara pakai: Import file ini lewat phpMyAdmin (tab "Import")
-- atau lewat terminal: mysql -u root -p < cgy_db.sql
-- =========================================================

CREATE DATABASE IF NOT EXISTS cgy_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE cgy_db;

-- ---------------------------------------------------------
-- Tabel: users (akun login Admin & User)
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nama VARCHAR(100) NOT NULL,
  identifier VARCHAR(100) NOT NULL UNIQUE COMMENT 'Email atau NIS untuk login',
  password VARCHAR(255) NOT NULL COMMENT 'Password ter-hash (bcrypt)',
  role ENUM('admin','user') NOT NULL DEFAULT 'user',
  siswa_id INT NULL COMMENT 'Relasi ke tabel siswa jika role=user',
  foto VARCHAR(255) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ---------------------------------------------------------
-- Tabel: jurusan (dulu: divisi)
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS jurusan (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nama_jurusan VARCHAR(100) NOT NULL,
  keterangan VARCHAR(255) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ---------------------------------------------------------
-- Tabel: kelas (dulu: jabatan)
-- Setiap jurusan memiliki 3 kelas paralel (1,2,3) untuk tiap
-- tingkat (X, XI, XII). Contoh: "RPL 1" tingkat "XI".
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS kelas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nama_kelas VARCHAR(50) NOT NULL COMMENT 'Contoh: RPL 1, TO 2, dst',
  jurusan_id INT NULL,
  tingkat ENUM('X','XI','XII') NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (jurusan_id) REFERENCES jurusan(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------
-- Tabel: siswa (dulu: karyawan; nip -> nis)
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS siswa (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nis VARCHAR(30) NOT NULL UNIQUE,
  nama VARCHAR(100) NOT NULL,
  email VARCHAR(100) DEFAULT NULL,
  telepon VARCHAR(20) DEFAULT NULL,
  foto VARCHAR(255) DEFAULT NULL,
  kelas_id INT NULL,
  status ENUM('Aktif','Lulus','Pindah') NOT NULL DEFAULT 'Aktif',
  tanggal_masuk DATE NOT NULL COMMENT 'Tanggal masuk sekolah/mulai magang',
  alamat VARCHAR(255) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (kelas_id) REFERENCES kelas(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------
-- Tabel: absensi (dulu mengacu ke karyawan_id, kini siswa_id)
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS absensi (
  id INT AUTO_INCREMENT PRIMARY KEY,
  siswa_id INT NOT NULL,
  tanggal DATE NOT NULL,
  jam_masuk TIME DEFAULT NULL,
  jam_keluar TIME DEFAULT NULL,
  status ENUM('Hadir','Terlambat','Izin','Sakit','Alpha') NOT NULL DEFAULT 'Hadir',
  keterangan VARCHAR(255) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (siswa_id) REFERENCES siswa(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------
-- Tabel: aktivitas_log (untuk panel "Aktivitas Terbaru")
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS aktivitas_log (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tipe VARCHAR(50) NOT NULL COMMENT 'tambah_siswa, update_data, absensi, export, dll',
  deskripsi VARCHAR(255) NOT NULL,
  user_id INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- =========================================================
-- SEED DATA
-- =========================================================

-- 4 Jurusan SMKN 1 Cisarua (Kolonel Masturi, Kab. Bandung Barat)
INSERT INTO jurusan (nama_jurusan, keterangan) VALUES
('Rekayasa Perangkat Lunak (RPL)', 'Program keahlian pengembangan perangkat lunak'),
('Teknik Otomotif (TO)', 'Program keahlian teknik dan perawatan kendaraan otomotif'),
('Perhotelan (PH)', 'Program keahlian perhotelan dan pariwisata'),
('Manajemen Perkantoran dan Layanan Bisnis (MPLB)', 'Program keahlian administrasi perkantoran dan layanan bisnis');

-- 36 Kelas: 4 jurusan x 3 tingkat (X, XI, XII) x 3 kelas paralel
INSERT INTO kelas (nama_kelas, jurusan_id, tingkat) VALUES
('RPL 1', 1, 'X'), ('RPL 2', 1, 'X'), ('RPL 3', 1, 'X'),
('RPL 1', 1, 'XI'), ('RPL 2', 1, 'XI'), ('RPL 3', 1, 'XI'),
('RPL 1', 1, 'XII'), ('RPL 2', 1, 'XII'), ('RPL 3', 1, 'XII'),
('TO 1', 2, 'X'), ('TO 2', 2, 'X'), ('TO 3', 2, 'X'),
('TO 1', 2, 'XI'), ('TO 2', 2, 'XI'), ('TO 3', 2, 'XI'),
('TO 1', 2, 'XII'), ('TO 2', 2, 'XII'), ('TO 3', 2, 'XII'),
('PH 1', 3, 'X'), ('PH 2', 3, 'X'), ('PH 3', 3, 'X'),
('PH 1', 3, 'XI'), ('PH 2', 3, 'XI'), ('PH 3', 3, 'XI'),
('PH 1', 3, 'XII'), ('PH 2', 3, 'XII'), ('PH 3', 3, 'XII'),
('MPLB 1', 4, 'X'), ('MPLB 2', 4, 'X'), ('MPLB 3', 4, 'X'),
('MPLB 1', 4, 'XI'), ('MPLB 2', 4, 'XI'), ('MPLB 3', 4, 'XI'),
('MPLB 1', 4, 'XII'), ('MPLB 2', 4, 'XII'), ('MPLB 3', 4, 'XII');

-- Data siswa contoh (silakan ganti dengan data asli lewat menu Data Siswa).
-- Setiap siswa di tabel ini otomatis bisa login: ID = nama siswa, kata sandi awal = NIS.
INSERT INTO siswa (nis, nama, email, telepon, foto, kelas_id, status, tanggal_masuk, alamat) VALUES
('208136862', 'hasan777', 'hasan777@sekolah.sch.id', '081234560006', 'https://i.pravatar.cc/80?img=60', 6, 'Aktif', '2023-07-15', 'Cisarua, Kab. Bandung Barat');

-- Akun login
-- Admin 1 -> ID: PTCGY    | Kata sandi: AdminCGY
-- Admin 2 -> ID: SMKN1CSR | Kata sandi: AdminSMKN1CSR
-- Siswa   -> ID: nama siswa (mis. hasan777) | Kata sandi: NIS (mis. 208136862)
--            (baris users siswa dibuat otomatis saat login pertama)
INSERT INTO users (nama, identifier, password, role, siswa_id) VALUES
('Admin PT CGY', 'PTCGY', '$2a$10$icSalYR9QImLRfzQAHUKBuHnKTqRUg/s9SuQuLEjRdI1k1RIPgx1y', 'admin', NULL),
('Admin SMKN 1 Cisarua', 'SMKN1CSR', '$2a$10$XpnETYavVpiH46dTJ6WgZeLlMIbXaALogx89S9i0ujJyUxMpmSrea', 'admin', NULL);
