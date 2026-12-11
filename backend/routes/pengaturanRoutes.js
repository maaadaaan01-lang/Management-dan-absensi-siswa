// routes/pengaturanRoutes.js
const express = require('express');
const router = express.Router();
const { verifyToken, requireRole } = require('../middleware/authMiddleware');
const { getPengaturan, validasi, simpanPengaturan } = require('../config/pengaturan');
const { pool } = require('../config/db');

// GET /api/pengaturan -> admin & siswa (siswa memakainya untuk menyesuaikan tampilan)
router.get('/', verifyToken, async (req, res) => {
  try {
    res.json({ success: true, data: await getPengaturan() });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Gagal mengambil pengaturan absensi.' });
  }
});

// PUT /api/pengaturan -> hanya admin
router.put('/', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const v = validasi(req.body || {});
    if (v.error) return res.status(400).json({ success: false, message: v.error });
    await simpanPengaturan(v.data);
    await pool.query(
      'INSERT INTO aktivitas_log (tipe, deskripsi, user_id) VALUES (?, ?, ?)',
      ['pengaturan', 'Pengaturan absensi diperbarui oleh admin.', req.user.id]
    );
    res.json({ success: true, message: 'Pengaturan absensi berhasil disimpan.', data: await getPengaturan() });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Gagal menyimpan pengaturan absensi.' });
  }
});

module.exports = router;
