// config/absensiRules.js
// Helper waktu & jarak untuk absensi. Aturan (jam, radius, dll) disimpan di
// database dan diatur admin lewat halaman Pengaturan -> lihat config/pengaturan.js

const TZ = process.env.APP_TZ || 'Asia/Jakarta';

// Tanggal (YYYY-MM-DD) & jam (HH:MM:SS) saat ini pada zona waktu PKL,
// tidak tergantung zona waktu server.
function sekarang() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  }).formatToParts(new Date()).reduce((o, p) => (o[p.type] = p.value, o), {});
  const hh = parts.hour === '24' ? '00' : parts.hour;
  return {
    tanggal: `${parts.year}-${parts.month}-${parts.day}`,
    jam: `${hh}:${parts.minute}:${parts.second}`
  };
}

// 'HH:MM[:SS]' + menit -> 'HH:MM:SS' (maksimal 23:59:59)
function tambahMenit(jam, menit) {
  const [h, m, s] = String(jam).split(':').map(Number);
  const total = Math.min(h * 60 + m + Number(menit || 0), 23 * 60 + 59);
  const hh = String(Math.floor(total / 60)).padStart(2, '0');
  const mm = String(total % 60).padStart(2, '0');
  return `${hh}:${mm}:${total === 23 * 60 + 59 && (h * 60 + m + Number(menit || 0)) > total ? '59' : String(s || 0).padStart(2, '0')}`;
}

// Selisih hari (b - a) untuk dua string YYYY-MM-DD
function selisihHari(a, b) {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}

function tanggalValid(str) {
  return /^\d{4}-\d{2}-\d{2}$/.test(str) && !isNaN(Date.parse(str + 'T00:00:00Z'))
    && new Date(str + 'T00:00:00Z').toISOString().slice(0, 10) === str;
}

// Jarak dua koordinat dalam meter (rumus Haversine)
function hitungJarakMeter(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const rad = d => d * Math.PI / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

module.exports = { sekarang, tambahMenit, selisihHari, tanggalValid, hitungJarakMeter };
