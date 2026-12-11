// routes/authRoutes.js
const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
require('dotenv').config();

// POST /api/auth/login
// body: { identifier, password, role }
//  - Admin : hanya 2 akun resmi (lihat config/ensureAccounts.js) -> ID + kata sandi
//  - Siswa : login memakai NAMA siswa sebagai ID dan NIS sebagai kata sandi
router.post('/login', async (req, res) => {
  try {
    const role = req.body.role === 'admin' ? 'admin' : 'user';
    const identifier = String(req.body.identifier || '').trim();
    const password = String(req.body.password || '').trim();

    if (!identifier || !password) {
      return res.status(400).json({
        success: false,
        message: role === 'admin' ? 'ID dan kata sandi wajib diisi.' : 'Nama dan NIS wajib diisi.'
      });
    }

    let user = null;

    if (role === 'admin') {
      const [rows] = await pool.query(
        "SELECT * FROM users WHERE role = 'admin' AND LOWER(identifier) = LOWER(?) LIMIT 1",
        [identifier]
      );
      if (rows.length && await bcrypt.compare(password, rows[0].password)) user = rows[0];
      if (!user) {
        return res.status(401).json({ success: false, message: 'ID atau kata sandi admin salah.' });
      }
    } else {
      // Siswa: ID = NAMA (tidak peka huruf besar/kecil). Kata sandi awal = NIS;
      // setelah siswa mengganti kata sandi di Profil, kata sandi barunya yang berlaku.
      // Pencocokan nama dibuat toleran: huruf besar/kecil, spasi ganda/di ujung, dan karakter
      // tak terlihat diabaikan, sehingga SEMUA siswa di Data Siswa bisa login.
      const norm = v => String(v ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
      const [semua] = await pool.query(
        `SELECT s.*, u.id AS uid, u.password AS upass, u.password_diubah AS udiubah, u.foto AS ufoto
         FROM siswa s LEFT JOIN users u ON u.siswa_id = s.id AND u.role = 'user'`);
      const cands = semua.filter(c => norm(c.nama) === norm(identifier));
      let s = null;
      for (const c of cands) {
        const nis = String(c.nis ?? '').trim();
        const ok = c.udiubah ? await bcrypt.compare(password, c.upass) : password === nis;
        if (ok) { s = c; break; }
      }
      if (!s) {
        return res.status(401).json({ success: false, message: 'Nama atau kata sandi tidak sesuai. (Kata sandi awal adalah NIS.)' });
      }

      // Pastikan siswa punya baris di tabel users (dibutuhkan untuk token & log aktivitas)
      if (s.uid) {
        await pool.query('UPDATE users SET nama = ?, foto = ? WHERE id = ?', [s.nama, s.foto || s.ufoto, s.uid]);
        const [again] = await pool.query('SELECT * FROM users WHERE id = ?', [s.uid]);
        user = again[0];
      } else {
        const hash = await bcrypt.hash(String(s.nis).trim(), 10);
        const nis = String(s.nis).trim();
        const [ins] = await pool.query(
          "INSERT INTO users (nama, identifier, password, role, siswa_id, foto) VALUES (?, ?, ?, 'user', ?, ?) " +
          "ON DUPLICATE KEY UPDATE nama = VALUES(nama), siswa_id = VALUES(siswa_id), foto = VALUES(foto), " +
          "password = VALUES(password), password_diubah = 0, id = LAST_INSERT_ID(id)",
          [s.nama, nis, hash, s.id, s.foto || null]
        );
        const [again] = await pool.query('SELECT * FROM users WHERE id = ?', [ins.insertId]);
        user = again[0];
      }
    }

    const token = jwt.sign(
      { id: user.id, nama: user.nama, role: user.role, siswa_id: user.siswa_id },
      process.env.JWT_SECRET || 'cgy_secret_key_default_2026',
      { expiresIn: process.env.JWT_EXPIRES_IN || '8h' }
    );

    res.json({
      success: true,
      message: 'Login berhasil.',
      token,
      user: {
        id: user.id,
        nama: user.nama,
        role: user.role,
        foto: user.foto,
        siswa_id: user.siswa_id
      }
    });
  } catch (err) {
    console.error('Error saat login:', err);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan pada server saat login.' });
  }
});

// GET /api/auth/me  (ambil data profil TERBARU langsung dari database,
// bukan dari token, supaya selalu akurat termasuk email/identifier)
const { verifyToken } = require('../middleware/authMiddleware');
router.get('/me', verifyToken, async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, nama, identifier, role, foto, siswa_id FROM users WHERE id = ?',
      [req.user.id]
    );
    if (rows.length === 0) return res.status(404).json({ success: false, message: 'Akun tidak ditemukan.' });
    res.json({ success: true, user: rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Gagal mengambil data profil.' });
  }
});

// PUT /api/auth/profile  -> update nama, email/ID login, & foto akun yang sedang login
router.put('/profile', verifyToken, async (req, res) => {
  try {
    const { nama, identifier, foto } = req.body;
    if (!nama) return res.status(400).json({ success: false, message: 'Nama wajib diisi.' });
    if (!identifier) return res.status(400).json({ success: false, message: 'Email/ID Login wajib diisi.' });

    // ID login Admin & Siswa bersifat tetap (admin = 2 akun resmi, siswa = NIS), tidak bisa diganti.
    const [cur] = await pool.query('SELECT identifier FROM users WHERE id = ?', [req.user.id]);
    const idTetap = cur.length ? cur[0].identifier : identifier;
    await pool.query(
      'UPDATE users SET nama = ?, foto = ? WHERE id = ?',
      [nama, foto || null, req.user.id]
    );

    res.json({ success: true, message: 'Profil berhasil diperbarui.', user: { ...req.user, nama, identifier: idTetap, foto } });
  } catch (err) {
    console.error(err);
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ success: false, message: 'Email/ID Login tersebut sudah dipakai akun lain.' });
    }
    res.status(500).json({ success: false, message: 'Gagal memperbarui profil.' });
  }
});

// PUT /api/auth/password -> ganti password akun yang sedang login
router.put('/password', verifyToken, async (req, res) => {
  try {
    const { password_lama, password_baru } = req.body;
    if (!password_lama || !password_baru) {
      return res.status(400).json({ success: false, message: 'Password lama dan baru wajib diisi.' });
    }
    if (password_baru.length < 6) {
      return res.status(400).json({ success: false, message: 'Password baru minimal 6 karakter.' });
    }

    const [rows] = await pool.query('SELECT * FROM users WHERE id = ?', [req.user.id]);
    if (rows.length === 0) return res.status(404).json({ success: false, message: 'Akun tidak ditemukan.' });

    // Siswa yang belum pernah mengganti kata sandi: kata sandi lama = NIS
    let isMatch;
    if (rows[0].role === 'user' && !rows[0].password_diubah) {
      const [sw] = await pool.query('SELECT nis FROM siswa WHERE id = ?', [rows[0].siswa_id]);
      isMatch = !!sw.length && password_lama === sw[0].nis;
    } else {
      isMatch = await bcrypt.compare(password_lama, rows[0].password);
    }
    if (!isMatch) return res.status(401).json({ success: false, message: 'Password lama tidak sesuai.' });

    const hashed = await bcrypt.hash(password_baru, 10);
    await pool.query('UPDATE users SET password = ?, password_diubah = 1 WHERE id = ?', [hashed, req.user.id]);

    res.json({ success: true, message: 'Password berhasil diperbarui.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Gagal memperbarui password.' });
  }
});

// POST /api/auth/forgot-password
// Karena sistem ini belum terhubung ke server email, permintaan lupa password
// dicatat sebagai notifikasi untuk Admin (muncul di "Aktivitas Terbaru" pada
// Dashboard), supaya Admin bisa mereset-kan password akun tersebut secara manual.
router.post('/forgot-password', async (req, res) => {
  try {
    const { identifier, role } = req.body;
    if (!identifier || !role) {
      return res.status(400).json({ success: false, message: 'Email/NIS dan role wajib diisi.' });
    }

    const [rows] = await pool.query(
      'SELECT id, nama FROM users WHERE identifier = ? AND role = ? LIMIT 1',
      [identifier, role]
    );

    // Selalu balas sukses meskipun akun tidak ditemukan (praktik keamanan umum,
    // supaya orang lain tidak bisa menebak-nebak akun mana yang terdaftar).
    if (rows.length > 0) {
      const namaLabel = role === 'admin' ? 'Admin' : 'Siswa';
      await pool.query(
        'INSERT INTO aktivitas_log (tipe, deskripsi, user_id) VALUES (?, ?, ?)',
        ['reset_password_request', `Permintaan reset password dari ${namaLabel} "${rows[0].nama}" (${identifier}). Segera hubungi yang bersangkutan untuk verifikasi lalu reset password lewat halaman Pengaturan/database.`, null]
      );
    }

    res.json({
      success: true,
      message: 'Jika akun ditemukan, permintaan reset password telah dikirim ke Admin. Silakan hubungi Admin/Tim IT untuk proses selanjutnya.'
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Gagal mengirim permintaan reset password.' });
  }
});

module.exports = router;
