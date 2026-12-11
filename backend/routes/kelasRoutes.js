// routes/kelasRoutes.js
const express = require('express');
const router = express.Router();
const { pool } = require('../config/db');
const { verifyToken, requireRole } = require('../middleware/authMiddleware');

router.get('/', verifyToken, async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT k.*, j.nama_jurusan,
        (SELECT COUNT(*) FROM siswa s WHERE s.kelas_id = k.id) AS jumlah_siswa
      FROM kelas k
      LEFT JOIN jurusan j ON k.jurusan_id = j.id
      ORDER BY j.nama_jurusan ASC, k.tingkat ASC, k.nama_kelas ASC
    `);
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Gagal mengambil data kelas.' });
  }
});

router.post('/', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const { nama_kelas, jurusan_id, tingkat } = req.body;
    if (!nama_kelas || !tingkat) return res.status(400).json({ success: false, message: 'Nama kelas dan tingkat wajib diisi.' });
    const [result] = await pool.query(
      'INSERT INTO kelas (nama_kelas, jurusan_id, tingkat) VALUES (?, ?, ?)',
      [nama_kelas, jurusan_id, tingkat]
    );
    res.status(201).json({ success: true, message: 'Kelas berhasil ditambahkan.', insertId: result.insertId });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Gagal menambahkan kelas.' });
  }
});

router.put('/:id', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const { nama_kelas, jurusan_id, tingkat } = req.body;
    await pool.query(
      'UPDATE kelas SET nama_kelas=?, jurusan_id=?, tingkat=? WHERE id=?',
      [nama_kelas, jurusan_id, tingkat, req.params.id]
    );
    res.json({ success: true, message: 'Kelas berhasil diperbarui.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Gagal memperbarui kelas.' });
  }
});

router.delete('/:id', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    await pool.query('DELETE FROM kelas WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: 'Kelas berhasil dihapus.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Gagal menghapus kelas.' });
  }
});

module.exports = router;
