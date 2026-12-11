// routes/siswaRoutes.js
const express = require('express');
const router = express.Router();
const { pool } = require('../config/db');
const { verifyToken, requireRole } = require('../middleware/authMiddleware');

const baseQuery = `
  SELECT s.*, k.nama_kelas, k.tingkat, j.nama_jurusan, j.id AS jurusan_id
  FROM siswa s
  LEFT JOIN kelas k ON s.kelas_id = k.id
  LEFT JOIN jurusan j ON k.jurusan_id = j.id
`;

// GET /api/siswa  -> daftar siswa hanya untuk admin
router.get('/', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const { search } = req.query;
    let sql = baseQuery;
    const params = [];
    if (search) {
      sql += ' WHERE s.nama LIKE ? OR s.nis LIKE ? ';
      params.push(`%${search}%`, `%${search}%`);
    }
    sql += ' ORDER BY s.created_at DESC';
    const [rows] = await pool.query(sql, params);
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Gagal mengambil data siswa.' });
  }
});

// GET /api/siswa/:id
router.get('/:id', verifyToken, async (req, res) => {
  try {
    // Siswa hanya boleh melihat datanya sendiri
    if (req.user.role === 'user' && String(req.user.siswa_id) !== String(req.params.id)) {
      return res.status(403).json({ success: false, message: 'Anda hanya dapat melihat data Anda sendiri.' });
    }
    const [rows] = await pool.query(`${baseQuery} WHERE s.id = ?`, [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ success: false, message: 'Siswa tidak ditemukan.' });
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Gagal mengambil detail siswa.' });
  }
});

// POST /api/siswa  -> hanya admin yang boleh menambah
router.post('/', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const { nis, nama, email, telepon, foto, kelas_id, status, tanggal_masuk, alamat } = req.body;
    if (!nis || !nama || !tanggal_masuk) {
      return res.status(400).json({ success: false, message: 'NIS, nama, dan tanggal masuk wajib diisi.' });
    }
    const [result] = await pool.query(
      `INSERT INTO siswa (nis, nama, email, telepon, foto, kelas_id, status, tanggal_masuk, alamat)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [nis, nama, email, telepon, foto, kelas_id, status || 'Aktif', tanggal_masuk, alamat]
    );

    await pool.query(
      'INSERT INTO aktivitas_log (tipe, deskripsi, user_id) VALUES (?, ?, ?)',
      ['tambah_siswa', `Siswa baru ${nama} ditambahkan.`, req.user.id]
    );

    res.status(201).json({ success: true, message: 'Siswa berhasil ditambahkan.', insertId: result.insertId });
  } catch (err) {
    console.error(err);
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ success: false, message: 'NIS sudah terdaftar.' });
    }
    res.status(500).json({ success: false, message: 'Gagal menambahkan siswa.' });
  }
});

// PUT /api/siswa/:id  -> hanya admin
router.put('/:id', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const { nama, email, telepon, foto, kelas_id, status, tanggal_masuk, alamat } = req.body;
    await pool.query(
      `UPDATE siswa SET nama=?, email=?, telepon=?, foto=?, kelas_id=?, status=?, tanggal_masuk=?, alamat=?
       WHERE id=?`,
      [nama, email, telepon, foto, kelas_id, status, tanggal_masuk, alamat, req.params.id]
    );

    await pool.query(
      'INSERT INTO aktivitas_log (tipe, deskripsi, user_id) VALUES (?, ?, ?)',
      ['update_data', `Data siswa ${nama} diperbarui.`, req.user.id]
    );

    res.json({ success: true, message: 'Data siswa berhasil diperbarui.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Gagal memperbarui data siswa.' });
  }
});

// DELETE /api/siswa/:id -> hanya admin
router.delete('/:id', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    await pool.query('DELETE FROM siswa WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: 'Siswa berhasil dihapus.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Gagal menghapus siswa.' });
  }
});

// PUT /api/siswa/:id/reset-password -> admin mengembalikan kata sandi siswa ke NIS
router.put('/:id/reset-password', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT id, nis, nama FROM siswa WHERE id = ?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ success: false, message: 'Siswa tidak ditemukan.' });
    await pool.query("UPDATE users SET password = ?, password_diubah = 0 WHERE role = 'user' AND siswa_id = ?",
      [require('bcryptjs').hashSync(rows[0].nis, 10), rows[0].id]);
    res.json({ success: true, message: `Kata sandi ${rows[0].nama} dikembalikan ke NIS.` });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Gagal mereset kata sandi.' });
  }
});

module.exports = router;
