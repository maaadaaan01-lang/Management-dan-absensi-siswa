// middleware/authMiddleware.js
const jwt = require('jsonwebtoken');
require('dotenv').config();

// Memverifikasi token JWT yang dikirim di header: Authorization: Bearer <token>
function verifyToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ success: false, message: 'Token tidak ditemukan. Silakan login kembali.' });
  }

  jwt.verify(token, process.env.JWT_SECRET, (err, decoded) => {
    if (err) {
      return res.status(403).json({ success: false, message: 'Token tidak valid atau sudah kedaluwarsa.' });
    }
    req.user = decoded; // { id, nama, role, karyawan_id }
    next();
  });
}

// Membatasi akses hanya untuk role tertentu, contoh: requireRole('admin')
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Anda tidak memiliki akses ke resource ini.' });
    }
    next();
  };
}

module.exports = { verifyToken, requireRole };
