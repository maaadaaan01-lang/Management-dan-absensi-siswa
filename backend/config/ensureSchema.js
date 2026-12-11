// config/ensureSchema.js
// Menyiapkan tabel/kolom tambahan secara otomatis saat server start,
// sehingga database lama tidak perlu di-import ulang.
const { pool } = require('./db');

async function tambahKolomJikaBelum(tabel, kolom, definisi) {
  const [r] = await pool.query(
    `SELECT COUNT(*) AS n FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`, [tabel, kolom]);
  if (!r[0].n) await pool.query(`ALTER TABLE ${tabel} ADD COLUMN ${kolom} ${definisi}`);
}

async function ensureSchema() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS pengaturan_absensi (
        id TINYINT PRIMARY KEY,
        absensi_aktif TINYINT(1) NOT NULL DEFAULT 1,
        jam_masuk TIME NOT NULL DEFAULT '09:00:00',
        jam_pulang TIME NOT NULL DEFAULT '15:00:00',
        toleransi_terlambat_menit INT NOT NULL DEFAULT 0,
        batas_terlambat_menit INT NOT NULL DEFAULT 180,
        batas_pengajuan_hari INT NOT NULL DEFAULT 3,
        radius_meter INT NOT NULL DEFAULT 100,
        lokasi_lat DOUBLE NOT NULL,
        lokasi_lng DOUBLE NOT NULL,
        istirahat_aktif TINYINT(1) NOT NULL DEFAULT 1,
        istirahat_durasi_menit INT NOT NULL DEFAULT 60,
        selfie_aktif TINYINT(1) NOT NULL DEFAULT 1,
        selfie_masuk TINYINT(1) NOT NULL DEFAULT 1,
        selfie_mulai_istirahat TINYINT(1) NOT NULL DEFAULT 1,
        selfie_selesai_istirahat TINYINT(1) NOT NULL DEFAULT 1,
        selfie_pulang TINYINT(1) NOT NULL DEFAULT 1,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB`);
    await pool.query(
      `INSERT IGNORE INTO pengaturan_absensi (id, jam_masuk, jam_pulang, radius_meter, lokasi_lat, lokasi_lng)
       VALUES (1, ?, ?, ?, ?, ?)`,
      [process.env.JAM_BATAS_MASUK || '09:00:00', process.env.JAM_PULANG || '15:00:00',
       parseInt(process.env.PKL_RADIUS_METER || '100', 10),
       parseFloat(process.env.PKL_LAT || '-6.798309314079262'),
       parseFloat(process.env.PKL_LNG || '107.5708428434073')]);

    await tambahKolomJikaBelum('pengaturan_absensi', 'batas_terlambat_jam', 'TIME DEFAULT NULL');
    await tambahKolomJikaBelum('absensi', 'jam_mulai_istirahat', 'TIME DEFAULT NULL');
    await tambahKolomJikaBelum('absensi', 'jam_selesai_istirahat', 'TIME DEFAULT NULL');
    for (const j of ['masuk', 'mulai_istirahat', 'selesai_istirahat', 'pulang']) {
      await tambahKolomJikaBelum('absensi', 'foto_' + j, 'VARCHAR(255) DEFAULT NULL');
    }
    await tambahKolomJikaBelum('users', 'password_diubah', 'TINYINT(1) NOT NULL DEFAULT 0');

    await pool.query(`
      CREATE TABLE IF NOT EXISTS pengajuan_izin (
        id INT AUTO_INCREMENT PRIMARY KEY,
        siswa_id INT NOT NULL,
        tanggal DATE NOT NULL,
        kategori ENUM('Izin','Sakit') NOT NULL,
        keterangan VARCHAR(500) NOT NULL,
        status ENUM('Menunggu','Disetujui','Ditolak') NOT NULL DEFAULT 'Menunggu',
        catatan_admin VARCHAR(255) DEFAULT NULL,
        diproses_pada DATETIME DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (siswa_id) REFERENCES siswa(id) ON DELETE CASCADE
      ) ENGINE=InnoDB`);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS koreksi_absen (
        id INT AUTO_INCREMENT PRIMARY KEY,
        siswa_id INT NOT NULL,
        tanggal DATE NOT NULL,
        jam_masuk TIME NOT NULL,
        jam_pulang TIME NOT NULL,
        kategori VARCHAR(60) NOT NULL,
        detail VARCHAR(500) NOT NULL,
        status ENUM('Menunggu','Disetujui','Ditolak') NOT NULL DEFAULT 'Menunggu',
        catatan_admin VARCHAR(255) DEFAULT NULL,
        diproses_pada DATETIME DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (siswa_id) REFERENCES siswa(id) ON DELETE CASCADE
      ) ENGINE=InnoDB`);
    await tambahKolomJikaBelum('koreksi_absen', 'foto_bukti', 'VARCHAR(255) DEFAULT NULL');
    console.log('✅ Skema database absensi siap.');
  } catch (err) {
    console.error('❌ Gagal menyiapkan skema database:', err.message);
  }
}

module.exports = { ensureSchema };
