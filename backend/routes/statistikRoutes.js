// routes/statistikRoutes.js
// Endpoint khusus untuk mengisi kartu statistik, grafik, dan aktivitas
// terbaru pada halaman Dashboard.
const express = require('express');
const router = express.Router();
const { pool } = require('../config/db');
const { verifyToken, requireRole } = require('../middleware/authMiddleware');
const { sekarang } = require('../config/absensiRules');

// GET /api/statistik/ringkasan -> untuk 4 stat card
router.get('/ringkasan', verifyToken, async (req, res) => {
  try {
    const [[{ totalSiswa }]] = await pool.query('SELECT COUNT(*) AS totalSiswa FROM siswa');
    const [[{ totalJurusan }]] = await pool.query('SELECT COUNT(*) AS totalJurusan FROM jurusan');
    const [[{ totalKelas }]] = await pool.query('SELECT COUNT(*) AS totalKelas FROM kelas');
    const [[{ totalKelasXII }]] = await pool.query(`
      SELECT COUNT(*) AS totalKelasXII FROM siswa s
      JOIN kelas k ON s.kelas_id = k.id
      WHERE k.tingkat = 'XII'
    `);

    res.json({
      success: true,
      data: { totalSiswa, totalJurusan, totalKelas, totalKelasXII }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Gagal mengambil ringkasan statistik.' });
  }
});

// GET /api/statistik/per-divisi -> untuk Bar Chart (jumlah siswa per jurusan)
router.get('/per-divisi', verifyToken, async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT j.nama_jurusan, COUNT(s.id) AS jumlah
      FROM jurusan j
      LEFT JOIN kelas k ON k.jurusan_id = j.id
      LEFT JOIN siswa s ON s.kelas_id = k.id
      GROUP BY j.id
      ORDER BY j.nama_jurusan ASC
    `);
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Gagal mengambil data per jurusan.' });
  }
});

// GET /api/statistik/per-status -> untuk Pie/Doughnut Chart
router.get('/per-status', verifyToken, async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT status, COUNT(*) AS jumlah
      FROM siswa
      GROUP BY status
    `);
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Gagal mengambil data status siswa.' });
  }
});

// GET /api/statistik/aktivitas -> untuk panel Aktivitas Terbaru
router.get('/aktivitas', verifyToken, async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT a.*, u.nama AS nama_user
      FROM aktivitas_log a
      LEFT JOIN users u ON a.user_id = u.id
      ORDER BY a.created_at DESC
      LIMIT 10
    `);
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Gagal mengambil data aktivitas.' });
  }
});

// GET /api/statistik/dashboard -> semua data Dashboard Admin dalam satu panggilan:
// kehadiran hari ini, siswa yang belum absen, terlambat + alasannya,
// siswa belum pulang, tren 7 hari, dan kehadiran per jurusan.
router.get('/dashboard', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const { tanggal: today } = sekarang();

    const [[{ totalAktif }]] = await pool.query("SELECT COUNT(*) AS totalAktif FROM siswa WHERE status = 'Aktif'");
    const [[{ totalSiswa }]] = await pool.query('SELECT COUNT(*) AS totalSiswa FROM siswa');

    // Rekap status absensi hari ini (hanya siswa Aktif)
    const [rekapRows] = await pool.query(
      `SELECT a.status, COUNT(*) AS jumlah
       FROM absensi a JOIN siswa s ON s.id = a.siswa_id
       WHERE a.tanggal = ? AND s.status = 'Aktif' GROUP BY a.status`, [today]);
    const rekap = { Hadir: 0, Terlambat: 0, Izin: 0, Sakit: 0, Alpha: 0 };
    rekapRows.forEach(r => { rekap[r.status] = r.jumlah; });
    const sudahTercatat = Object.values(rekap).reduce((a, b) => a + b, 0);

    // Siswa aktif yang belum punya catatan absensi hari ini
    const [belumAbsen] = await pool.query(
      `SELECT s.id, s.nama, s.nis, s.foto, k.tingkat, k.nama_kelas, j.nama_jurusan
       FROM siswa s
       LEFT JOIN kelas k ON k.id = s.kelas_id
       LEFT JOIN jurusan j ON j.id = k.jurusan_id
       WHERE s.status = 'Aktif'
         AND NOT EXISTS (SELECT 1 FROM absensi a WHERE a.siswa_id = s.id AND a.tanggal = ?)
       ORDER BY s.nama ASC`, [today]);

    // Terlambat hari ini + keterangan yang diisi siswa
    const [terlambat] = await pool.query(
      `SELECT s.nama, s.nis, s.foto, a.jam_masuk, a.keterangan
       FROM absensi a JOIN siswa s ON s.id = a.siswa_id
       WHERE a.tanggal = ? AND a.status = 'Terlambat'
       ORDER BY a.jam_masuk ASC`, [today]);

    // Sudah masuk tetapi belum absen pulang
    const [[{ belumPulang }]] = await pool.query(
      `SELECT COUNT(*) AS belumPulang FROM absensi
       WHERE tanggal = ? AND jam_masuk IS NOT NULL AND jam_keluar IS NULL`, [today]);

    // Tren 7 hari terakhir (termasuk hari ini)
    const [trenRows] = await pool.query(
      `SELECT DATE_FORMAT(tanggal, '%Y-%m-%d') AS tgl, status, COUNT(*) AS jumlah
       FROM absensi WHERE tanggal >= DATE_SUB(?, INTERVAL 6 DAY) AND tanggal <= ?
       GROUP BY tanggal, status`, [today, today]);
    const tren = [];
    const base = new Date(today + 'T00:00:00Z');
    for (let i = 6; i >= 0; i--) {
      const d = new Date(base.getTime() - i * 86400000).toISOString().slice(0, 10);
      const row = { tanggal: d, Hadir: 0, Terlambat: 0, Izin: 0, Sakit: 0, Alpha: 0 };
      trenRows.filter(t => t.tgl === d).forEach(t => { row[t.status] = t.jumlah; });
      tren.push(row);
    }

    // Kehadiran per jurusan hari ini
    const [perJurusan] = await pool.query(
      `SELECT j.nama_jurusan,
              COUNT(DISTINCT s.id) AS total,
              COUNT(DISTINCT CASE WHEN a.status IN ('Hadir','Terlambat') THEN s.id END) AS hadir
       FROM jurusan j
       LEFT JOIN kelas k ON k.jurusan_id = j.id
       LEFT JOIN siswa s ON s.kelas_id = k.id AND s.status = 'Aktif'
       LEFT JOIN absensi a ON a.siswa_id = s.id AND a.tanggal = ?
       GROUP BY j.id ORDER BY j.nama_jurusan`, [today]);

    res.json({
      success: true,
      data: {
        tanggal: today, totalSiswa, totalAktif, rekap, sudahTercatat,
        hadirTotal: rekap.Hadir + rekap.Terlambat,
        belumAbsenJumlah: belumAbsen.length, belumAbsen: belumAbsen.slice(0, 50),
        terlambat, belumPulang, tren, perJurusan
      }
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Gagal mengambil data dashboard.' });
  }
});

module.exports = router;
