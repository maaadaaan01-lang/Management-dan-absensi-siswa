// routes/pengajuanRoutes.js
// Pengajuan Izin/Sakit dan Koreksi Absen (lupa tap) oleh siswa, disetujui/ditolak admin.
const express = require('express');
const fs = require('fs');
const path = require('path');
const router = express.Router();
const { pool } = require('../config/db');
const { verifyToken, requireRole } = require('../middleware/authMiddleware');
const { sekarang, selisihHari, tanggalValid, tambahMenit } = require('../config/absensiRules');
const { getPengaturan } = require('../config/pengaturan');

const KATEGORI_KOREKSI = [
  'Lupa absen masuk',
  'Lupa absen pulang',
  'Lupa absen masuk & pulang',
  'Gangguan GPS / lokasi',
  'Gangguan kamera / selfie',
  'Gangguan jaringan / perangkat',
  'Lainnya'
];
const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');

// Foto bukti koreksi (JPEG dari kamera, data URL). Mengembalikan { buf } atau { error }.
function parseFoto(dataUrl) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
  if (!m) return { error: 'Foto bukti koreksi wajib diambil dengan kamera.' };
  const buf = Buffer.from(m[1], 'base64');
  if (buf.length < 1000 || buf.length > 800 * 1024 || buf[0] !== 0xFF || buf[1] !== 0xD8) {
    return { error: 'Foto bukti tidak valid atau terlalu besar. Ambil ulang foto.' };
  }
  return { buf };
}
const reJam = /^([01]\d|2[0-3]):[0-5]\d$/;

async function log(userId, deskripsi) {
  await pool.query('INSERT INTO aktivitas_log (tipe, deskripsi, user_id) VALUES (?, ?, ?)', ['pengajuan', deskripsi, userId]);
}
async function namaSiswa(id) {
  const [r] = await pool.query('SELECT nama FROM siswa WHERE id = ?', [id]);
  return r[0]?.nama || 'Siswa';
}
const gagal = (res, kode, msg) => res.status(kode).json({ success: false, message: msg });

// GET /api/pengajuan/kategori-koreksi
router.get('/kategori-koreksi', verifyToken, (req, res) => res.json({ success: true, data: KATEGORI_KOREKSI }));

// ======================================================== IZIN / SAKIT
router.get('/izin', verifyToken, async (req, res) => {
  try {
    const where = [], params = [];
    if (req.user.role === 'user') { where.push('p.siswa_id = ?'); params.push(req.user.siswa_id); }
    if (req.query.status) { where.push('p.status = ?'); params.push(req.query.status); }
    const [rows] = await pool.query(
      `SELECT p.*, s.nama, s.nis FROM pengajuan_izin p JOIN siswa s ON s.id = p.siswa_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY p.created_at DESC, p.id DESC LIMIT 300`, params);
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error(err);
    gagal(res, 500, 'Gagal mengambil data pengajuan izin/sakit.');
  }
});

router.post('/izin', verifyToken, requireRole('user'), async (req, res) => {
  try {
    const { tanggal, kategori } = req.body;
    const keterangan = String(req.body.keterangan || '').trim();
    if (!tanggalValid(tanggal)) return gagal(res, 400, 'Tanggal tidak valid.');
    if (!['Izin', 'Sakit'].includes(kategori)) return gagal(res, 400, 'Kategori harus Izin atau Sakit.');
    if (keterangan.length < 5) return gagal(res, 400, 'Keterangan wajib diisi (minimal 5 karakter).');

    const p = await getPengaturan();
    const now = sekarang();
    const beda = selisihHari(now.tanggal, tanggal);
    if (Math.abs(beda) > p.batas_pengajuan_hari) {
      return gagal(res, 400, `Tanggal pengajuan harus dalam rentang ${p.batas_pengajuan_hari} hari sebelum/sesudah hari ini (batas pengajuan dari admin).`);
    }
    const siswaId = req.user.siswa_id;
    const [abs] = await pool.query('SELECT * FROM absensi WHERE siswa_id = ? AND tanggal = ?', [siswaId, tanggal]);
    if (abs.length && abs[0].jam_masuk) return gagal(res, 409, 'Anda sudah hadir pada tanggal tersebut, pengajuan tidak diperlukan.');
    if (abs.length && (abs[0].status === 'Izin' || abs[0].status === 'Sakit')) return gagal(res, 409, `Tanggal tersebut sudah tercatat ${abs[0].status}.`);
    const [dup] = await pool.query("SELECT id FROM pengajuan_izin WHERE siswa_id = ? AND tanggal = ? AND status IN ('Menunggu','Disetujui')", [siswaId, tanggal]);
    if (dup.length) return gagal(res, 409, 'Anda sudah mengajukan izin/sakit untuk tanggal tersebut.');

    await pool.query('INSERT INTO pengajuan_izin (siswa_id, tanggal, kategori, keterangan) VALUES (?, ?, ?, ?)',
      [siswaId, tanggal, kategori, keterangan.slice(0, 500)]);
    await log(req.user.id, `${await namaSiswa(siswaId)} mengajukan ${kategori.toLowerCase()} untuk tanggal ${tanggal}.`);
    res.status(201).json({ success: true, message: `Pengajuan ${kategori.toLowerCase()} terkirim dan menunggu persetujuan admin.` });
  } catch (err) {
    console.error(err);
    gagal(res, 500, 'Gagal mengirim pengajuan.');
  }
});

// ======================================================== KOREKSI ABSEN
router.get('/koreksi', verifyToken, async (req, res) => {
  try {
    const where = [], params = [];
    if (req.user.role === 'user') { where.push('k.siswa_id = ?'); params.push(req.user.siswa_id); }
    if (req.query.status) { where.push('k.status = ?'); params.push(req.query.status); }
    const [rows] = await pool.query(
      `SELECT k.*, s.nama, s.nis FROM koreksi_absen k JOIN siswa s ON s.id = k.siswa_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY k.created_at DESC, k.id DESC LIMIT 300`, params);
    res.json({ success: true, data: rows.map(r => { const o = { ...r, ada_foto: !!r.foto_bukti }; delete o.foto_bukti; return o; }) });
  } catch (err) {
    console.error(err);
    gagal(res, 500, 'Gagal mengambil data koreksi absen.');
  }
});

router.post('/koreksi', verifyToken, requireRole('user'), async (req, res) => {
  try {
    const { tanggal, jam_masuk, jam_pulang, kategori } = req.body;
    const detail = String(req.body.detail || '').trim();
    if (!tanggalValid(tanggal)) return gagal(res, 400, 'Tanggal tidak valid.');
    if (!reJam.test(jam_masuk || '') || !reJam.test(jam_pulang || '')) return gagal(res, 400, 'Jam masuk dan jam pulang seharusnya wajib diisi (format HH:MM).');
    if (jam_pulang <= jam_masuk) return gagal(res, 400, 'Jam pulang harus lebih besar dari jam masuk.');
    if (!KATEGORI_KOREKSI.includes(kategori)) return gagal(res, 400, 'Kategori alasan tidak valid.');
    if (detail.length < 5) return gagal(res, 400, 'Detail alasan wajib diisi (minimal 5 karakter).');
    const f = parseFoto(req.body.foto);
    if (f.error) return gagal(res, 400, f.error);

    const p = await getPengaturan();
    const now = sekarang();
    const lalu = selisihHari(tanggal, now.tanggal); // berapa hari lalu
    if (lalu < 0) return gagal(res, 400, 'Koreksi tidak dapat diajukan untuk tanggal yang belum terjadi.');
    if (lalu > p.batas_pengajuan_hari) return gagal(res, 400, `Koreksi hanya dapat diajukan maksimal ${p.batas_pengajuan_hari} hari ke belakang (batas pengajuan dari admin).`);
    if (lalu === 0 && jam_pulang + ':00' > now.jam) return gagal(res, 400, 'Jam pulang seharusnya tidak boleh melebihi waktu saat ini.');

    const siswaId = req.user.siswa_id;
    const [abs] = await pool.query('SELECT * FROM absensi WHERE siswa_id = ? AND tanggal = ?', [siswaId, tanggal]);
    if (abs.length && (abs[0].status === 'Izin' || abs[0].status === 'Sakit')) return gagal(res, 409, `Tanggal tersebut tercatat ${abs[0].status}, koreksi tidak diperlukan.`);
    const [dup] = await pool.query("SELECT id FROM koreksi_absen WHERE siswa_id = ? AND tanggal = ? AND status = 'Menunggu'", [siswaId, tanggal]);
    if (dup.length) return gagal(res, 409, 'Masih ada pengajuan koreksi untuk tanggal tersebut yang menunggu persetujuan.');

    fs.mkdirSync(path.join(UPLOAD_DIR, 'koreksi'), { recursive: true });
    const rel = `koreksi/${siswaId}_${tanggal}_${Date.now()}.jpg`;
    fs.writeFileSync(path.join(UPLOAD_DIR, rel), f.buf);
    await pool.query('INSERT INTO koreksi_absen (siswa_id, tanggal, jam_masuk, jam_pulang, kategori, detail, foto_bukti) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [siswaId, tanggal, jam_masuk + ':00', jam_pulang + ':00', kategori, detail.slice(0, 500), rel]);
    await log(req.user.id, `${await namaSiswa(siswaId)} mengajukan koreksi absen tanggal ${tanggal} (${kategori}).`);
    res.status(201).json({ success: true, message: 'Pengajuan koreksi absen terkirim dan menunggu persetujuan admin.' });
  } catch (err) {
    console.error(err);
    gagal(res, 500, 'Gagal mengirim pengajuan koreksi.');
  }
});

// GET /api/pengajuan/koreksi/:id/foto -> admin melihat foto bukti
router.get('/koreksi/:id/foto', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT foto_bukti AS f FROM koreksi_absen WHERE id = ?', [req.params.id]);
    if (!rows.length || !rows[0].f) return gagal(res, 404, 'Foto bukti tidak ditemukan.');
    const abs = path.resolve(UPLOAD_DIR, rows[0].f);
    if (!abs.startsWith(path.resolve(UPLOAD_DIR) + path.sep) || !fs.existsSync(abs)) return gagal(res, 404, 'File foto tidak ditemukan.');
    res.sendFile(abs);
  } catch (err) {
    console.error(err);
    gagal(res, 500, 'Gagal mengambil foto bukti.');
  }
});

// ======================================================== KEPUTUSAN ADMIN
async function ambilMenunggu(tabel, id, res) {
  const [rows] = await pool.query(`SELECT * FROM ${tabel} WHERE id = ?`, [id]);
  if (!rows.length) { gagal(res, 404, 'Pengajuan tidak ditemukan.'); return null; }
  if (rows[0].status !== 'Menunggu') { gagal(res, 409, `Pengajuan ini sudah ${rows[0].status.toLowerCase()}.`); return null; }
  return rows[0];
}

router.put('/izin/:id/:aksi', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const { aksi } = req.params;
    if (!['setuju', 'tolak'].includes(aksi)) return gagal(res, 400, 'Aksi tidak valid.');
    const pg = await ambilMenunggu('pengajuan_izin', req.params.id, res); if (!pg) return;
    const catatan = String(req.body.catatan || '').trim().slice(0, 255) || null;

    if (aksi === 'setuju') {
      const [abs] = await pool.query('SELECT * FROM absensi WHERE siswa_id = ? AND tanggal = ?', [pg.siswa_id, pg.tanggal]);
      if (abs.length && abs[0].jam_masuk) return gagal(res, 409, 'Siswa sudah hadir pada tanggal tersebut, pengajuan tidak dapat disetujui.');
      const ket = `${pg.kategori}: ${pg.keterangan}`.slice(0, 255);
      if (abs.length) await pool.query('UPDATE absensi SET status = ?, keterangan = ? WHERE id = ?', [pg.kategori, ket, abs[0].id]);
      else await pool.query('INSERT INTO absensi (siswa_id, tanggal, status, keterangan) VALUES (?, ?, ?, ?)', [pg.siswa_id, pg.tanggal, pg.kategori, ket]);
    }
    await pool.query('UPDATE pengajuan_izin SET status = ?, catatan_admin = ?, diproses_pada = NOW() WHERE id = ?',
      [aksi === 'setuju' ? 'Disetujui' : 'Ditolak', catatan, pg.id]);
    await log(req.user.id, `Pengajuan ${pg.kategori.toLowerCase()} ${await namaSiswa(pg.siswa_id)} (${pg.tanggal}) ${aksi === 'setuju' ? 'disetujui' : 'ditolak'}.`);
    res.json({ success: true, message: `Pengajuan ${aksi === 'setuju' ? 'disetujui' : 'ditolak'}.` });
  } catch (err) {
    console.error(err);
    gagal(res, 500, 'Gagal memproses pengajuan.');
  }
});

router.put('/koreksi/:id/:aksi', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const { aksi } = req.params;
    if (!['setuju', 'tolak'].includes(aksi)) return gagal(res, 400, 'Aksi tidak valid.');
    const pg = await ambilMenunggu('koreksi_absen', req.params.id, res); if (!pg) return;
    const catatan = String(req.body.catatan || '').trim().slice(0, 255) || null;

    if (aksi === 'setuju') {
      const p = await getPengaturan();
      const status = pg.jam_masuk > tambahMenit(p.jam_masuk, p.toleransi_terlambat_menit) ? 'Terlambat' : 'Hadir';
      const ket = `Koreksi absen (${pg.kategori}): ${pg.detail}`.slice(0, 255);
      const [abs] = await pool.query('SELECT * FROM absensi WHERE siswa_id = ? AND tanggal = ?', [pg.siswa_id, pg.tanggal]);
      if (abs.length) {
        if (abs[0].status === 'Izin' || abs[0].status === 'Sakit') return gagal(res, 409, `Tanggal tersebut tercatat ${abs[0].status}, koreksi tidak dapat diterapkan.`);
        await pool.query('UPDATE absensi SET jam_masuk = ?, jam_keluar = ?, status = ?, keterangan = ? WHERE id = ?',
          [pg.jam_masuk, pg.jam_pulang, status, ket, abs[0].id]);
      } else {
        await pool.query('INSERT INTO absensi (siswa_id, tanggal, jam_masuk, jam_keluar, status, keterangan) VALUES (?, ?, ?, ?, ?, ?)',
          [pg.siswa_id, pg.tanggal, pg.jam_masuk, pg.jam_pulang, status, ket]);
      }
    }
    await pool.query('UPDATE koreksi_absen SET status = ?, catatan_admin = ?, diproses_pada = NOW() WHERE id = ?',
      [aksi === 'setuju' ? 'Disetujui' : 'Ditolak', catatan, pg.id]);
    await log(req.user.id, `Koreksi absen ${await namaSiswa(pg.siswa_id)} (${pg.tanggal}) ${aksi === 'setuju' ? 'disetujui' : 'ditolak'}.`);
    res.json({ success: true, message: `Koreksi absen ${aksi === 'setuju' ? 'disetujui' : 'ditolak'}.` });
  } catch (err) {
    console.error(err);
    gagal(res, 500, 'Gagal memproses koreksi absen.');
  }
});

module.exports = router;
