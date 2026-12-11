// routes/jurusanRoutes.js
const express = require('express');
const router = express.Router();
const { pool } = require('../config/db');
const { verifyToken, requireRole } = require('../middleware/authMiddleware');

router.get('/', verifyToken, async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT j.*, COUNT(DISTINCT s.id) AS jumlah_siswa, COUNT(DISTINCT k.id) AS jumlah_kelas
      FROM jurusan j
      LEFT JOIN kelas k ON k.jurusan_id = j.id
      LEFT JOIN siswa s ON s.kelas_id = k.id
      GROUP BY j.id
      ORDER BY j.nama_jurusan ASC
    `);
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Gagal mengambil data jurusan.' });
  }
});

router.post('/', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const { nama_jurusan, keterangan } = req.body;
    if (!nama_jurusan) return res.status(400).json({ success: false, message: 'Nama jurusan wajib diisi.' });
    const [result] = await pool.query('INSERT INTO jurusan (nama_jurusan, keterangan) VALUES (?, ?)', [nama_jurusan, keterangan]);
    res.status(201).json({ success: true, message: 'Jurusan berhasil ditambahkan.', insertId: result.insertId });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Gagal menambahkan jurusan.' });
  }
});

router.put('/:id', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const { nama_jurusan, keterangan } = req.body;
    await pool.query('UPDATE jurusan SET nama_jurusan=?, keterangan=? WHERE id=?', [nama_jurusan, keterangan, req.params.id]);
    res.json({ success: true, message: 'Jurusan berhasil diperbarui.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Gagal memperbarui jurusan.' });
  }
});

router.delete('/:id', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    await pool.query('DELETE FROM jurusan WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: 'Jurusan berhasil dihapus.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Gagal menghapus jurusan. Pastikan tidak ada kelas yang masih terhubung.' });
  }
});

module.exports = router;
