// routes/absensiRoutes.js
// Absensi harian siswa: masuk -> mulai istirahat -> selesai istirahat -> pulang.
// Semua aturan (jam, toleransi, radius, selfie, istirahat) dibaca dari pengaturan admin.
const express = require('express');
const fs = require('fs');
const path = require('path');
const router = express.Router();
const { pool } = require('../config/db');
const { verifyToken, requireRole } = require('../middleware/authMiddleware');
const { sekarang, hitungJarakMeter, tambahMenit, tanggalValid } = require('../config/absensiRules');
const { getPengaturan, selfieDibutuhkan, JENIS_SELFIE } = require('../config/pengaturan');

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');

// ---------------------------------------------------------------- helper
function cekLokasi(body, p) {
  const lat = parseFloat(body.latitude);
  const lng = parseFloat(body.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return 'Lokasi Anda tidak terdeteksi. Aktifkan GPS/izin lokasi pada browser lalu coba lagi.';
  }
  const jarak = Math.round(hitungJarakMeter(lat, lng, p.lokasi_lat, p.lokasi_lng));
  if (jarak > p.radius_meter) {
    return `Anda berada ${jarak} m dari tempat PKL. Absen hanya bisa dilakukan dalam radius ${p.radius_meter} m dari lokasi PKL.`;
  }
  return null;
}

// Validasi selfie (data URL JPEG). Mengembalikan { buf } atau { error }. File BARU ditulis
// lewat tulisFoto() setelah semua pemeriksaan lolos, supaya permintaan ganda tidak menimpa foto sah.
function parseFoto(dataUrl) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
  if (!m) return { error: 'Foto selfie tidak valid. Ambil foto selfie terlebih dahulu.' };
  const buf = Buffer.from(m[1], 'base64');
  if (buf.length < 1000 || buf.length > 800 * 1024 || buf[0] !== 0xFF || buf[1] !== 0xD8) {
    return { error: 'Foto selfie tidak valid atau terlalu besar. Ambil ulang foto.' };
  }
  return { buf };
}

function tulisFoto(c, jenis) {
  if (!c.fotoBuf) return null;
  const dir = path.join(UPLOAD_DIR, 'selfie');
  fs.mkdirSync(dir, { recursive: true });
  const rel = `selfie/${c.siswaId}_${c.tanggal}_${jenis}.jpg`;
  fs.writeFileSync(path.join(UPLOAD_DIR, rel), c.fotoBuf);
  return rel;
}

function tolak(res, status, code, message) {
  res.status(status).json({ success: false, code, message });
  return null;
}

// Pemeriksaan umum untuk 4 aksi absen: fitur aktif, lokasi, selfie.
async function siapAksi(req, res, jenis) {
  const p = await getPengaturan();
  if (!p.absensi_aktif) return tolak(res, 403, 'ABSENSI_NONAKTIF', 'Absensi sedang dinonaktifkan oleh admin.');
  if ((jenis === 'mulai_istirahat' || jenis === 'selesai_istirahat') && !p.istirahat_aktif) {
    return tolak(res, 403, 'ISTIRAHAT_NONAKTIF', 'Fitur istirahat sedang dinonaktifkan oleh admin.');
  }
  const [sw] = await pool.query('SELECT status FROM siswa WHERE id = ?', [req.user.siswa_id]);
  if (!sw.length || sw[0].status !== 'Aktif') {
    return tolak(res, 403, 'SISWA_NONAKTIF', `Absensi hanya untuk siswa berstatus Aktif (status Anda: ${sw[0]?.status || 'tidak ditemukan'}).`);
  }
  const body = req.body || {};
  const errLok = cekLokasi(body, p);
  if (errLok) return tolak(res, 403, 'LUAR_LOKASI', errLok);

  const { tanggal, jam } = sekarang();
  const siswaId = req.user.siswa_id;
  let fotoBuf = null;
  if (selfieDibutuhkan(p, jenis)) {
    const f = parseFoto(body.foto);
    if (f.error) return tolak(res, 400, 'SELFIE_WAJIB', f.error);
    fotoBuf = f.buf;
  }
  const [rows] = await pool.query('SELECT * FROM absensi WHERE siswa_id = ? AND tanggal = ? LIMIT 1', [siswaId, tanggal]);
  return { p, siswaId, tanggal, jam, fotoBuf, row: rows[0] || null };
}

async function catatLog(userId, deskripsi) {
  await pool.query('INSERT INTO aktivitas_log (tipe, deskripsi, user_id) VALUES (?, ?, ?)', ['absensi', deskripsi, userId]);
}
async function namaSiswa(id) {
  const [r] = await pool.query('SELECT nama FROM siswa WHERE id = ?', [id]);
  return r[0]?.nama || 'Siswa';
}

// Aksi apa yang boleh dilakukan siswa saat ini (di luar cek lokasi)
function hitungAksi(p, row, jam) {
  const a = { masuk: false, mulai_istirahat: false, selesai_istirahat: false, pulang: false };
  if (!p.absensi_aktif) return { aksi: a, catatan: 'Absensi sedang dinonaktifkan oleh admin.' };
  if (!row) {
    const batasAkhir = tambahMenit(p.jam_masuk, p.batas_terlambat_menit);
    if (jam >= p.jam_pulang || jam > batasAkhir) {
      return { aksi: a, catatan: `Batas absen masuk (${batasAkhir.slice(0, 5)}) sudah lewat. Ajukan koreksi absen atau pengajuan izin/sakit.` };
    }
    a.masuk = true; return { aksi: a, catatan: null };
  }
  if (!row.jam_masuk) return { aksi: a, catatan: `Status hari ini sudah tercatat: ${row.status}.` };
  if (row.jam_keluar) return { aksi: a, catatan: 'Absensi hari ini sudah lengkap. Terima kasih!' };
  let catatan = null;
  if (p.istirahat_aktif) {
    if (!row.jam_mulai_istirahat) a.mulai_istirahat = true;
    else if (!row.jam_selesai_istirahat) a.selesai_istirahat = true;
  }
  if (!(row.jam_mulai_istirahat && !row.jam_selesai_istirahat)) {
    if (jam >= p.jam_pulang) a.pulang = true;
    else catatan = `Absen pulang baru bisa dilakukan mulai pukul ${p.jam_pulang.slice(0, 5)}.`;
  } else catatan = 'Selesaikan istirahat terlebih dahulu sebelum absen pulang.';
  return { aksi: a, catatan };
}

// ---------------------------------------------------------------- GET
// GET /api/absensi?tanggal=...   (admin: semua, siswa: miliknya)
router.get('/', verifyToken, async (req, res) => {
  try {
    const { tanggal } = req.query;
    let sql = `SELECT a.*, s.nama, s.nis, s.foto FROM absensi a JOIN siswa s ON a.siswa_id = s.id`;
    const conditions = [], params = [];
    if (req.user.role === 'user') { conditions.push('a.siswa_id = ?'); params.push(req.user.siswa_id); }
    if (tanggal) { conditions.push('a.tanggal = ?'); params.push(tanggal); }
    if (conditions.length) sql += ' WHERE ' + conditions.join(' AND ');
    sql += ' ORDER BY a.tanggal DESC, a.jam_masuk DESC';
    const [rows] = await pool.query(sql, params);
    // jangan bocorkan path file; cukup penanda ada/tidaknya foto
    const data = rows.map(r => {
      const o = { ...r };
      JENIS_SELFIE.forEach(j => { o['ada_foto_' + j] = !!r['foto_' + j]; delete o['foto_' + j]; });
      return o;
    });
    res.json({ success: true, data });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Gagal mengambil data absensi.' });
  }
});

// GET /api/absensi/config -> pengaturan + status absen hari ini + aksi yang tersedia (untuk portal siswa)
router.get('/config', verifyToken, async (req, res) => {
  try {
    const p = await getPengaturan();
    const { tanggal, jam } = sekarang();
    let hariIni = null, aksi = null, catatan = null;
    if (req.user.role === 'user') {
      const [rows] = await pool.query('SELECT * FROM absensi WHERE siswa_id = ? AND tanggal = ? LIMIT 1', [req.user.siswa_id, tanggal]);
      hariIni = rows[0] || null;
      if (hariIni) JENIS_SELFIE.forEach(j => { hariIni['ada_foto_' + j] = !!hariIni['foto_' + j]; delete hariIni['foto_' + j]; });
      ({ aksi, catatan } = hitungAksi(p, rows[0] || null, jam));
    }
    res.json({
      success: true,
      data: {
        pengaturan: p,
        selfie_wajib: Object.fromEntries(JENIS_SELFIE.map(j => [j, selfieDibutuhkan(p, j)])),
        batas_hadir: tambahMenit(p.jam_masuk, p.toleransi_terlambat_menit),
        batas_akhir_masuk: tambahMenit(p.jam_masuk, p.batas_terlambat_menit),
        sekarang: { tanggal, jam },
        hari_ini: hariIni, aksi, catatan
      }
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Gagal mengambil konfigurasi absensi.' });
  }
});

// GET /api/absensi/today -> status hari ini (kompatibilitas)
router.get('/today', verifyToken, requireRole('user'), async (req, res) => {
  try {
    const { tanggal } = sekarang();
    const [rows] = await pool.query('SELECT * FROM absensi WHERE siswa_id = ? AND tanggal = ? LIMIT 1', [req.user.siswa_id, tanggal]);
    res.json({ success: true, data: rows[0] || null });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Gagal memeriksa data absensi hari ini.' });
  }
});

// GET /api/absensi/foto/:id/:jenis -> admin melihat selfie
router.get('/foto/:id/:jenis', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    if (!JENIS_SELFIE.includes(req.params.jenis)) return res.status(400).json({ success: false, message: 'Jenis foto tidak valid.' });
    const [rows] = await pool.query(`SELECT foto_${req.params.jenis} AS f FROM absensi WHERE id = ?`, [req.params.id]);
    if (!rows.length || !rows[0].f) return res.status(404).json({ success: false, message: 'Foto tidak ditemukan.' });
    const abs = path.resolve(UPLOAD_DIR, rows[0].f);
    if (!abs.startsWith(path.resolve(UPLOAD_DIR) + path.sep) || !fs.existsSync(abs)) {
      return res.status(404).json({ success: false, message: 'File foto tidak ditemukan.' });
    }
    res.sendFile(abs);
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Gagal mengambil foto.' });
  }
});

// ---------------------------------------------------------------- AKSI SISWA
// POST /api/absensi/checkin
router.post('/checkin', verifyToken, requireRole('user'), async (req, res) => {
  try {
    const c = await siapAksi(req, res, 'masuk'); if (!c) return;
    const { p, siswaId, tanggal, jam, row } = c;

    if (row) {
      return tolak(res, 409, 'SUDAH_ADA', row.jam_masuk
        ? 'Anda sudah melakukan absen masuk hari ini.'
        : `Status absensi Anda hari ini sudah tercatat sebagai ${row.status}.`);
    }
    const batasHadir = tambahMenit(p.jam_masuk, p.toleransi_terlambat_menit);
    const batasAkhir = tambahMenit(p.jam_masuk, p.batas_terlambat_menit);
    if (jam >= p.jam_pulang || jam > batasAkhir) {
      return tolak(res, 403, 'LEWAT_BATAS',
        `Batas absen masuk (${batasAkhir.slice(0, 5)}) sudah lewat. Silakan ajukan koreksi absen atau pengajuan izin/sakit.`);
    }
    const status = jam > batasHadir ? 'Terlambat' : 'Hadir';
    const keterangan = String((req.body && req.body.keterangan) || '').trim().slice(0, 255);
    if (status === 'Terlambat' && !keterangan) {
      return tolak(res, 400, 'KETERANGAN_WAJIB',
        `Anda terlambat (lewat pukul ${batasHadir.slice(0, 5)}). Mohon isi keterangan keterlambatan.`);
    }
    const fotoPath = tulisFoto(c, 'masuk');
    await pool.query(
      'INSERT INTO absensi (siswa_id, tanggal, jam_masuk, status, keterangan, foto_masuk) VALUES (?, ?, ?, ?, ?, ?)',
      [siswaId, tanggal, jam, status, keterangan || null, fotoPath]
    );
    const label = status === 'Terlambat' ? 'terlambat' : 'tepat waktu';
    await catatLog(req.user.id, `${await namaSiswa(siswaId)} melakukan absen masuk pukul ${jam.slice(0, 5)} (${label}).`);
    res.status(201).json({ success: true, status, message: `Absen masuk berhasil dicatat pukul ${jam.slice(0, 5)} (${label}).` });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Gagal mencatat absen masuk.' });
  }
});

// POST /api/absensi/istirahat/mulai
router.post('/istirahat/mulai', verifyToken, requireRole('user'), async (req, res) => {
  try {
    const c = await siapAksi(req, res, 'mulai_istirahat'); if (!c) return;
    const { siswaId, jam, row } = c;
    if (!row || !row.jam_masuk) return tolak(res, 400, 'BELUM_MASUK', 'Anda belum melakukan absen masuk hari ini.');
    if (row.jam_keluar) return tolak(res, 409, 'SUDAH_PULANG', 'Anda sudah absen pulang hari ini.');
    if (row.jam_mulai_istirahat) return tolak(res, 409, 'SUDAH_ADA', `Istirahat sudah dimulai pukul ${row.jam_mulai_istirahat.slice(0, 5)}.`);
    const fotoPath = tulisFoto(c, 'mulai_istirahat');
    await pool.query('UPDATE absensi SET jam_mulai_istirahat = ?, foto_mulai_istirahat = ? WHERE id = ?', [jam, fotoPath, row.id]);
    await catatLog(req.user.id, `${await namaSiswa(siswaId)} mulai istirahat pukul ${jam.slice(0, 5)}.`);
    res.json({ success: true, message: `Mulai istirahat dicatat pukul ${jam.slice(0, 5)}.` });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Gagal mencatat mulai istirahat.' });
  }
});

// POST /api/absensi/istirahat/selesai
router.post('/istirahat/selesai', verifyToken, requireRole('user'), async (req, res) => {
  try {
    const c = await siapAksi(req, res, 'selesai_istirahat'); if (!c) return;
    const { p, siswaId, jam, row } = c;
    if (!row || !row.jam_mulai_istirahat) return tolak(res, 400, 'BELUM_ISTIRAHAT', 'Anda belum memulai istirahat.');
    if (row.jam_selesai_istirahat) return tolak(res, 409, 'SUDAH_ADA', `Istirahat sudah selesai pukul ${row.jam_selesai_istirahat.slice(0, 5)}.`);
    if (row.jam_keluar) return tolak(res, 409, 'SUDAH_PULANG', 'Anda sudah absen pulang hari ini.');
    const fotoPath = tulisFoto(c, 'selesai_istirahat');
    await pool.query('UPDATE absensi SET jam_selesai_istirahat = ?, foto_selesai_istirahat = ? WHERE id = ?', [jam, fotoPath, row.id]);
    const [h1, m1] = row.jam_mulai_istirahat.split(':').map(Number);
    const [h2, m2] = jam.split(':').map(Number);
    const durasi = (h2 * 60 + m2) - (h1 * 60 + m1);
    const lebih = durasi > p.istirahat_durasi_menit ? ` (melebihi batas ${p.istirahat_durasi_menit} menit)` : '';
    await catatLog(req.user.id, `${await namaSiswa(siswaId)} selesai istirahat pukul ${jam.slice(0, 5)}, durasi ${durasi} menit${lebih}.`);
    res.json({ success: true, message: `Selesai istirahat dicatat pukul ${jam.slice(0, 5)}. Durasi ${durasi} menit${lebih}.` });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Gagal mencatat selesai istirahat.' });
  }
});

// POST /api/absensi/checkout
router.post('/checkout', verifyToken, requireRole('user'), async (req, res) => {
  try {
    const c = await siapAksi(req, res, 'pulang'); if (!c) return;
    const { p, siswaId, jam, row } = c;
    if (!row || !row.jam_masuk) return tolak(res, 400, 'BELUM_MASUK', 'Anda belum melakukan absen masuk hari ini.');
    if (row.jam_keluar) return tolak(res, 409, 'SUDAH_ADA', `Anda sudah melakukan absen pulang hari ini pukul ${row.jam_keluar.slice(0, 5)}.`);
    if (jam < p.jam_pulang) {
      return tolak(res, 400, 'BELUM_WAKTU_PULANG', `Absen pulang baru bisa dilakukan mulai pukul ${p.jam_pulang.slice(0, 5)}.`);
    }
    if (row.jam_mulai_istirahat && !row.jam_selesai_istirahat) {
      return tolak(res, 400, 'BELUM_SELESAI_ISTIRAHAT', 'Selesaikan istirahat terlebih dahulu sebelum absen pulang.');
    }
    const fotoPath = tulisFoto(c, 'pulang');
    await pool.query('UPDATE absensi SET jam_keluar = ?, foto_pulang = ? WHERE id = ?', [jam, fotoPath, row.id]);
    await catatLog(req.user.id, `${await namaSiswa(siswaId)} melakukan absen pulang pukul ${jam.slice(0, 5)}.`);
    res.json({ success: true, message: `Absen pulang berhasil dicatat pukul ${jam.slice(0, 5)}.`, jam_keluar: jam });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Gagal mencatat absen pulang.' });
  }
});

// ---------------------------------------------------------------- ADMIN
// GET /api/absensi/belum?tanggal=YYYY-MM-DD -> siswa aktif yang belum punya catatan pada tanggal itu
router.get('/belum', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const tanggal = req.query.tanggal || sekarang().tanggal;
    if (!tanggalValid(tanggal)) return res.status(400).json({ success: false, message: 'Tanggal tidak valid.' });
    const [rows] = await pool.query(
      `SELECT s.id, s.nama, s.nis, k.tingkat, k.nama_kelas
       FROM siswa s LEFT JOIN kelas k ON k.id = s.kelas_id
       WHERE s.status = 'Aktif'
         AND NOT EXISTS (SELECT 1 FROM absensi a WHERE a.siswa_id = s.id AND a.tanggal = ?)
       ORDER BY s.nama`, [tanggal]);
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Gagal mengambil daftar siswa.' });
  }
});

// POST /api/absensi -> admin HANYA bisa menambahkan status Alpha untuk siswa yang tidak hadir.
// Hadir / Terlambat / Izin / Sakit tidak bisa ditambahkan admin (Hadir & Terlambat lewat absen siswa,
// Izin & Sakit lewat pengajuan siswa yang disetujui).
router.post('/', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const { tanggal, keterangan } = req.body;
    const status = req.body.status || 'Alpha';
    if (status !== 'Alpha') {
      return res.status(400).json({ success: false, message: 'Admin hanya dapat menambahkan status Alpha. Hadir, Terlambat, Izin, dan Sakit tidak dapat ditambahkan oleh admin.' });
    }
    let ids = Array.isArray(req.body.siswa_ids) ? req.body.siswa_ids : (req.body.siswa_id ? [req.body.siswa_id] : []);
    ids = [...new Set(ids.map(Number).filter(Number.isInteger))];
    if (!ids.length) return res.status(400).json({ success: false, message: 'Pilih minimal satu siswa.' });
    if (!tanggalValid(tanggal)) return res.status(400).json({ success: false, message: 'Tanggal tidak valid.' });

    const p = await getPengaturan();
    const now = sekarang();
    if (tanggal > now.tanggal) return res.status(400).json({ success: false, message: 'Alpha tidak dapat dicatat untuk tanggal yang belum terjadi.' });
    const batasAkhir = tambahMenit(p.jam_masuk, p.batas_terlambat_menit);
    if (tanggal === now.tanggal && now.jam <= batasAkhir) {
      return res.status(400).json({ success: false, message: `Alpha hari ini baru dapat dicatat setelah batas absen masuk lewat (pukul ${batasAkhir.slice(0, 5)}).` });
    }

    let ditambah = 0, dilewati = 0;
    for (const id of ids) {
      const [s] = await pool.query("SELECT id FROM siswa WHERE id = ? AND status = 'Aktif'", [id]);
      const [dup] = await pool.query('SELECT id FROM absensi WHERE siswa_id = ? AND tanggal = ?', [id, tanggal]);
      if (!s.length || dup.length) { dilewati++; continue; }
      await pool.query("INSERT INTO absensi (siswa_id, tanggal, status, keterangan) VALUES (?, ?, 'Alpha', ?)",
        [id, tanggal, String(keterangan || '').trim().slice(0, 255) || null]);
      ditambah++;
    }
    if (!ditambah) return res.status(409).json({ success: false, message: 'Tidak ada data yang ditambahkan (siswa sudah memiliki catatan absensi pada tanggal tersebut).' });
    await pool.query('INSERT INTO aktivitas_log (tipe, deskripsi, user_id) VALUES (?, ?, ?)',
      ['absensi', `Admin mencatat ${ditambah} siswa Alpha pada ${tanggal}.`, req.user.id]);
    res.status(201).json({ success: true, message: `${ditambah} siswa dicatat Alpha.${dilewati ? ` ${dilewati} dilewati (sudah ada catatan).` : ''}` });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Gagal menambahkan data absensi.' });
  }
});

// PUT /api/absensi/:id -> admin hanya dapat mengubah keterangan data Alpha.
// Siswa yang sudah hadir (Hadir/Terlambat) terkunci; Izin/Sakit mengikuti pengajuan siswa.
router.put('/:id', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM absensi WHERE id = ?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ success: false, message: 'Data absensi tidak ditemukan.' });
    const r = rows[0];
    if (r.jam_masuk || r.status !== 'Alpha') {
      return res.status(403).json({
        success: false, code: 'ABSENSI_TERKUNCI',
        message: r.jam_masuk || r.status === 'Hadir' || r.status === 'Terlambat'
          ? 'Siswa sudah hadir, data absensinya terkunci dan tidak dapat diubah oleh admin.'
          : `Data ${r.status} berasal dari pengajuan siswa dan tidak dapat diubah langsung oleh admin.`
      });
    }
    await pool.query('UPDATE absensi SET keterangan = ? WHERE id = ?',
      [String(req.body.keterangan || '').trim().slice(0, 255) || null, req.params.id]);
    res.json({ success: true, message: 'Keterangan absensi berhasil diperbarui.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Gagal memperbarui data absensi.' });
  }
});

module.exports = router;
