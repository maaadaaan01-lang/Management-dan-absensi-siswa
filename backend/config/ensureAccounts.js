// config/ensureAccounts.js
// Memastikan HANYA ada 2 akun admin resmi di database. Dipanggil saat server start,
// jadi database lama tidak perlu di-import ulang.
const bcrypt = require('bcryptjs');
const { pool } = require('./db');

const ADMIN_RESMI = [
  { identifier: 'PTCGY',     nama: 'Admin PT CGY',        password: 'AdminCGY' },
  { identifier: 'SMKN1CSR',  nama: 'Admin SMKN 1 Cisarua', password: 'AdminSMKN1CSR' }
];

async function ensureAdminAccounts() {
  try {
    for (const a of ADMIN_RESMI) {
      const [rows] = await pool.query("SELECT id FROM users WHERE role = 'admin' AND identifier = ?", [a.identifier]);
      if (!rows.length) {
        const hash = await bcrypt.hash(a.password, 10);
        await pool.query(
          "INSERT INTO users (nama, identifier, password, role) VALUES (?, ?, ?, 'admin')",
          [a.nama, a.identifier, hash]
        );
      }
    }
    // Hapus admin lain di luar dua akun resmi
    const ids = ADMIN_RESMI.map(a => a.identifier);
    await pool.query("DELETE FROM users WHERE role = 'admin' AND identifier NOT IN (?, ?)", ids);
    console.log('✅ Akun admin resmi siap: PTCGY & SMKN1CSR');
  } catch (err) {
    console.error('❌ Gagal menyiapkan akun admin:', err.message);
  }
}

module.exports = { ensureAdminAccounts };

// Menghapus 5 siswa contoh bawaan (Andi, Sarah, Budi, Citra, Fajar) beserta absensi & akunnya.
// Dicocokkan lewat NIS + nama persis seperti data contoh, jadi data siswa asli tidak tersentuh.
const SISWA_CONTOH = [
  ['2324001', 'Andi Saputra'], ['2324002', 'Sarah Wijaya'], ['2223003', 'Budi Hartono'],
  ['2324004', 'Citra Dewi'], ['2324005', 'Fajar Nugroho']
];
async function hapusSiswaContoh() {
  try {
    for (const [nis, nama] of SISWA_CONTOH) {
      const [rows] = await pool.query('SELECT id FROM siswa WHERE nis = ? AND LOWER(TRIM(nama)) = LOWER(?)', [nis, nama]);
      for (const r of rows) {
        await pool.query("DELETE FROM users WHERE role = 'user' AND siswa_id = ?", [r.id]);
        await pool.query('DELETE FROM siswa WHERE id = ?', [r.id]); // absensi & pengajuan ikut terhapus (CASCADE)
      }
    }
    await pool.query("DELETE FROM aktivitas_log WHERE deskripsi LIKE '%Andi Saputra%' OR deskripsi LIKE '%Sarah Wijaya%' OR deskripsi LIKE '%Budi Hartono%' OR deskripsi LIKE '%Citra Dewi%' OR deskripsi LIKE '%Fajar Nugroho%'");
  } catch (err) {
    console.error('❌ Gagal membersihkan siswa contoh:', err.message);
  }
}
module.exports.hapusSiswaContoh = hapusSiswaContoh;
