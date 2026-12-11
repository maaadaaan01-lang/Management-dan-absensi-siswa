// config/db.js
// Membuat connection pool ke MySQL menggunakan mysql2/promise
// Pool lebih efisien daripada single connection karena bisa
// menangani banyak request bersamaan tanpa membuka koneksi baru tiap saat.

require('dotenv').config();
const mysql = require('mysql2/promise');

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'cgy_db',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  dateStrings: true
});

// Tes koneksi saat server pertama kali start
async function testConnection() {
  try {
    const conn = await pool.getConnection();
    console.log('✅ Berhasil terhubung ke database MySQL:', process.env.DB_NAME);
    conn.release();
  } catch (err) {
    console.error('❌ Gagal terhubung ke database MySQL:', err.message);
    console.error('   Pastikan MySQL/XAMPP sudah berjalan dan konfigurasi .env sudah benar.');
  }
}

module.exports = { pool, testConnection };
