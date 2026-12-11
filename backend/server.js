// server.js
// Entry point utama backend Sistem Informasi Data Siswa

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const { testConnection } = require('./config/db');
const { ensureAdminAccounts, hapusSiswaContoh } = require('./config/ensureAccounts');
const { ensureSchema } = require('./config/ensureSchema');

const authRoutes = require('./routes/authRoutes');
const siswaRoutes = require('./routes/siswaRoutes');
const jurusanRoutes = require('./routes/jurusanRoutes');
const kelasRoutes = require('./routes/kelasRoutes');
const absensiRoutes = require('./routes/absensiRoutes');
const statistikRoutes = require('./routes/statistikRoutes');
const pengaturanRoutes = require('./routes/pengaturanRoutes');
const pengajuanRoutes = require('./routes/pengajuanRoutes');

const app = express();
const PORT = process.env.PORT || 5000;

// ------------------- MIDDLEWARE -------------------
app.use(cors());
app.use(express.json({ limit: '2mb' })); // 2 MB: foto selfie dikirim sebagai base64
app.use(express.urlencoded({ extended: true }));

// Menyajikan file frontend statis (login.html, dashboard.html, dll)
app.use(express.static(path.join(__dirname, '..', 'frontend')));

// ------------------- API ROUTES -------------------
app.use('/api/auth', authRoutes);
app.use('/api/siswa', siswaRoutes);
app.use('/api/jurusan', jurusanRoutes);
app.use('/api/kelas', kelasRoutes);
app.use('/api/absensi', absensiRoutes);
app.use('/api/statistik', statistikRoutes);
app.use('/api/pengaturan', pengaturanRoutes);
app.use('/api/pengajuan', pengajuanRoutes);

// Health check sederhana
app.get('/api/health', (req, res) => {
  res.json({ success: true, message: 'API berjalan dengan baik.' });
});

// Fallback: arahkan root ke halaman login
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'frontend', 'login.html'));
});

// ------------------- ERROR HANDLER -------------------
app.use((req, res) => {
  res.status(404).json({ success: false, message: 'Endpoint tidak ditemukan.' });
});

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ success: false, message: 'Terjadi kesalahan internal pada server.' });
});

// ------------------- START SERVER -------------------
app.listen(PORT, async () => {
  console.log(`🚀 Server berjalan di http://localhost:${PORT}`);
  await testConnection();
  await ensureSchema();
  await ensureAdminAccounts();
  await hapusSiswaContoh();
});
