// config/pengaturan.js
// Pengaturan absensi yang diatur Admin (tabel pengaturan_absensi, 1 baris).
const { pool } = require('./db');

const JENIS_SELFIE = ['masuk', 'mulai_istirahat', 'selesai_istirahat', 'pulang'];

const keMenit = j => { const [h, m] = String(j).split(':').map(Number); return h * 60 + m; };
const dariMenit = n => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0') + ':00';

async function getPengaturan() {
  const [rows] = await pool.query('SELECT * FROM pengaturan_absensi WHERE id = 1');
  const r = rows[0];
  // Batas terlambat kini berupa JAM (mis. 12:00). Data lama (menit) diubah ke jam.
  const batasJam = r.batas_terlambat_jam
    || dariMenit(Math.min(keMenit(r.jam_masuk) + r.batas_terlambat_menit, 23 * 60 + 59));
  return {
    absensi_aktif: !!r.absensi_aktif,
    jam_masuk: r.jam_masuk,
    jam_pulang: r.jam_pulang,
    toleransi_terlambat_menit: r.toleransi_terlambat_menit,
    batas_terlambat_jam: batasJam,
    batas_terlambat_menit: Math.max(keMenit(batasJam) - keMenit(r.jam_masuk), 1),
    batas_pengajuan_hari: r.batas_pengajuan_hari,
    radius_meter: r.radius_meter,
    lokasi_lat: r.lokasi_lat,
    lokasi_lng: r.lokasi_lng,
    istirahat_aktif: !!r.istirahat_aktif,
    istirahat_durasi_menit: r.istirahat_durasi_menit,
    selfie_aktif: !!r.selfie_aktif,
    selfie_masuk: !!r.selfie_masuk,
    selfie_mulai_istirahat: !!r.selfie_mulai_istirahat,
    selfie_selesai_istirahat: !!r.selfie_selesai_istirahat,
    selfie_pulang: !!r.selfie_pulang
  };
}

// Apakah selfie WAJIB untuk langkah tertentu? (master selfie aktif + switch langkah)
function selfieDibutuhkan(p, jenis) {
  if (!p.selfie_aktif) return false;
  if ((jenis === 'mulai_istirahat' || jenis === 'selesai_istirahat') && !p.istirahat_aktif) return false;
  return !!p['selfie_' + jenis];
}

const reJam = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
const int = (v, min, max) => { const n = Number(v); return Number.isInteger(n) && n >= min && n <= max ? n : null; };
const bool = v => (v === true || v === 1 || v === '1' || v === 'true') ? 1 : 0;

// Validasi & normalisasi input admin. Mengembalikan { error } atau { data }.
function validasi(b) {
  const d = {};
  if (!reJam.test(b.jam_masuk || '')) return { error: 'Jam masuk tidak valid (format HH:MM).' };
  if (!reJam.test(b.jam_pulang || '')) return { error: 'Jam pulang tidak valid (format HH:MM).' };
  d.jam_masuk = b.jam_masuk.length === 5 ? b.jam_masuk + ':00' : b.jam_masuk;
  d.jam_pulang = b.jam_pulang.length === 5 ? b.jam_pulang + ':00' : b.jam_pulang;
  if (d.jam_pulang <= d.jam_masuk) return { error: 'Jam pulang harus lebih besar dari jam masuk.' };

  d.toleransi_terlambat_menit = int(b.toleransi_terlambat_menit, 0, 240);
  // Batas terlambat = jam (HH:MM). Menit selisih dari jam masuk dihitung otomatis.
  if (b.batas_terlambat_jam !== undefined && b.batas_terlambat_jam !== '') {
    if (!reJam.test(b.batas_terlambat_jam)) return { error: 'Batas terlambat tidak valid (format HH:MM).' };
    d.batas_terlambat_jam = b.batas_terlambat_jam.length === 5 ? b.batas_terlambat_jam + ':00' : b.batas_terlambat_jam;
    d.batas_terlambat_menit = keMenit(d.batas_terlambat_jam) - keMenit(d.jam_masuk);
    if (d.batas_terlambat_menit < 1) return { error: 'Batas terlambat harus lebih besar dari jam masuk.' };
  } else {
    d.batas_terlambat_menit = int(b.batas_terlambat_menit, 1, 1439);
    if (d.batas_terlambat_menit !== null) d.batas_terlambat_jam = dariMenit(Math.min(keMenit(d.jam_masuk) + d.batas_terlambat_menit, 23 * 60 + 59));
  }
  d.batas_pengajuan_hari = int(b.batas_pengajuan_hari, 0, 60);
  d.radius_meter = int(b.radius_meter, 10, 5000);
  d.istirahat_durasi_menit = int(b.istirahat_durasi_menit, 5, 240);
  if (d.toleransi_terlambat_menit === null) return { error: 'Toleransi terlambat harus 0-240 menit.' };
  if (d.batas_terlambat_menit === null) return { error: 'Batas terlambat tidak valid.' };
  if (d.batas_pengajuan_hari === null) return { error: 'Batas pengajuan izin harus 0-60 hari.' };
  if (d.radius_meter === null) return { error: 'Radius absensi harus 10-5000 meter.' };
  if (d.istirahat_durasi_menit === null) return { error: 'Durasi istirahat harus 5-240 menit.' };
  if (d.toleransi_terlambat_menit >= d.batas_terlambat_menit) {
    return { error: 'Jam batas terlambat harus lebih lambat dari jam masuk + toleransi.' };
  }

  const lat = Number(b.lokasi_lat), lng = Number(b.lokasi_lng);
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) {
    return { error: 'Koordinat lokasi PKL tidak valid.' };
  }
  d.lokasi_lat = lat; d.lokasi_lng = lng;

  ['absensi_aktif', 'istirahat_aktif', 'selfie_aktif', 'selfie_masuk', 'selfie_mulai_istirahat',
   'selfie_selesai_istirahat', 'selfie_pulang'].forEach(k => { d[k] = bool(b[k]); });
  return { data: d };
}

async function simpanPengaturan(d) {
  const kolom = Object.keys(d);
  await pool.query(
    `UPDATE pengaturan_absensi SET ${kolom.map(k => k + ' = ?').join(', ')} WHERE id = 1`,
    kolom.map(k => d[k])
  );
}

module.exports = { getPengaturan, selfieDibutuhkan, validasi, simpanPengaturan, JENIS_SELFIE };
