/**
 * assets/api.js
 * Helper bersama untuk semua halaman frontend:
 * - Menyimpan & membaca token login
 * - Melakukan fetch ke backend Express dengan header Authorization otomatis
 * - Auth guard: redirect ke login.html jika belum login / role tidak sesuai
 * - Popup konfirmasi Ya/Tidak terpusat (dipakai untuk Logout, dan bisa
 *   dipakai untuk aksi lain seperti hapus data) — vanilla JS, tidak butuh
 *   Bootstrap JS sama sekali, jadi otomatis tersedia di SEMUA halaman yang
 *   memuat file ini, tanpa perlu tambahan HTML/CSS di masing-masing halaman.
 */

const API_BASE_URL = ''; // kosongkan karena backend menyajikan frontend di origin yang sama

const CGY = {
  getToken() {
    return localStorage.getItem('cgy_token');
  },
  getUser() {
    try {
      return JSON.parse(localStorage.getItem('cgy_user'));
    } catch {
      return null;
    }
  },

  /**
   * Logout LANGSUNG tanpa konfirmasi. Dipakai secara internal, misalnya
   * saat token kedaluwarsa (401/403) — di situasi itu tidak boleh nunggu
   * konfirmasi user, harus langsung keluar.
   * Untuk logout yang dipicu klik user, pakai confirmLogout() di bawah.
   */
  logout() {
    this.toast('Anda berhasil logout.', 'info');
    localStorage.removeItem('cgy_token');
    localStorage.removeItem('cgy_user');
    setTimeout(() => { window.location.href = 'login.html'; }, 600);
  },

  /**
   * Logout dengan popup konfirmasi Ya/Tidak terlebih dahulu.
   * Ini yang dipanggil dari tombol/menu logout manapun yang diklik user.
   */
  confirmLogout() {
    this.confirmDialog({
      title: 'Konfirmasi Keluar',
      message: 'Apakah Anda yakin ingin logout dari sistem?',
      type: 'danger',
      icon: 'fa-solid fa-right-from-bracket',
      onConfirm: () => this.logout()
    });
  },

  /**
   * Menampilkan notifikasi toast di tengah layar.
   * type: 'success' (hijau, default), 'error' (merah), atau 'info' (biru).
   */
  toast(message, type = 'success') {
    if (!document.getElementById('cgy-toast-style')) {
      const style = document.createElement('style');
      style.id = 'cgy-toast-style';
      style.textContent = `
        #cgy-toast-container{
          position:fixed; top:50%; left:50%; transform:translate(-50%,-50%); z-index:99998;
          display:flex; flex-direction:column; align-items:center; gap:10px; pointer-events:none;
          font-family:'Poppins',sans-serif;
        }
        .cgy-toast{
          min-width:260px; max-width:360px;
          padding:13px 16px; border-radius:12px;
          color:#fff; font-size:13px; font-weight:500;
          box-shadow:0 10px 28px rgba(0,0,0,0.18);
          display:flex; align-items:center; gap:10px;
          opacity:0; transform:translateY(12px);
          transition:opacity .25s ease, transform .25s ease;
        }
        .cgy-toast.show{ opacity:1; transform:translateY(0); }
        .cgy-toast.success{ background:#16A34A; }
        .cgy-toast.error{ background:#EF4444; }
        .cgy-toast.info{ background:#2563EB; }
        .cgy-toast i{ font-size:15px; }
      `;
      document.head.appendChild(style);
    }
    let container = document.getElementById('cgy-toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'cgy-toast-container';
      document.body.appendChild(container);
    }
    const iconMap = { success: 'fa-circle-check', error: 'fa-circle-exclamation', info: 'fa-circle-info' };
    const el = document.createElement('div');
    el.className = `cgy-toast ${type}`;
    el.innerHTML = `<i class="fa-solid ${iconMap[type] || iconMap.success}"></i><span>${message}</span>`;
    container.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => el.remove(), 300);
    }, 3200);
  },

  /**
   * Menyuntikkan HTML + CSS popup konfirmasi ke halaman (sekali saja,
   * dibuat otomatis saat pertama kali dibutuhkan). Murni vanilla JS,
   * tidak bergantung pada komponen Modal Bootstrap.
   */
  _ensureConfirmModal() {
    if (document.getElementById('cgyConfirmOverlay')) return;

    const style = document.createElement('style');
    style.id = 'cgy-confirm-style';
    style.textContent = `
      #cgyConfirmOverlay{
        display:none; position:fixed; inset:0; z-index:99999;
        background:rgba(11,30,61,0.45);
        align-items:center; justify-content:center; padding:20px;
        font-family:'Poppins',sans-serif;
      }
      #cgyConfirmOverlay.show{ display:flex; }
      .cgy-confirm-box{
        background:#fff; border-radius:18px; padding:32px 28px 24px;
        max-width:340px; width:100%; text-align:center;
        box-shadow:0 20px 50px rgba(15,42,84,0.25);
        animation: cgyConfirmPop .18s ease;
      }
      @keyframes cgyConfirmPop{ from{ transform:scale(.92); opacity:0; } to{ transform:scale(1); opacity:1; } }
      .cgy-confirm-icon-wrap{
        width:56px; height:56px; border-radius:50%;
        display:flex; align-items:center; justify-content:center;
        margin:0 auto 16px; font-size:22px;
      }
      .cgy-confirm-icon-wrap.is-warning{ background:#FFF4E5; color:#D97706; }
      .cgy-confirm-icon-wrap.is-danger{ background:#FDEDED; color:#DC2626; }
      #cgyConfirmTitle{ font-weight:700; font-size:16px; color:var(--cgy-gray-900,#1C2536); margin:0 0 8px; }
      #cgyConfirmMessage{ font-size:13px; color:var(--cgy-gray-600,#5B6B82); margin:0 0 22px; }
      .cgy-confirm-actions{ display:flex; justify-content:center; gap:10px; }
      .cgy-confirm-btn{
        border:none; border-radius:9px; padding:9px 20px;
        font-size:13px; font-weight:600; cursor:pointer;
        display:inline-flex; align-items:center; gap:8px;
        font-family:'Poppins',sans-serif;
      }
      .cgy-confirm-btn-outline{ background:#fff; color:var(--cgy-gray-600,#5B6B82); border:1px solid var(--cgy-gray-200,#E3E8F0); }
      .cgy-confirm-btn-outline:hover{ background:var(--cgy-gray-100,#EDF0F5); }
      .cgy-confirm-btn-primary{ background:linear-gradient(135deg, var(--cgy-blue-600,#2563EB), var(--cgy-blue-700,#1D4ED8)); color:#fff; }
      .cgy-confirm-btn-primary:hover{ filter:brightness(1.05); }
    `;
    document.head.appendChild(style);

    const overlay = document.createElement('div');
    overlay.id = 'cgyConfirmOverlay';
    overlay.innerHTML = `
      <div class="cgy-confirm-box">
        <div class="cgy-confirm-icon-wrap is-warning" id="cgyConfirmIconWrap">
          <i class="fa-solid fa-circle-question" id="cgyConfirmIcon"></i>
        </div>
        <h5 id="cgyConfirmTitle">Konfirmasi</h5>
        <p id="cgyConfirmMessage">Apakah Anda yakin?</p>
        <div class="cgy-confirm-actions">
          <button type="button" class="cgy-confirm-btn cgy-confirm-btn-outline" id="cgyConfirmBtnNo"><i class="fa-solid fa-xmark"></i> Tidak</button>
          <button type="button" class="cgy-confirm-btn cgy-confirm-btn-primary" id="cgyConfirmBtnYes"><i class="fa-solid fa-check"></i> Ya</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this._hideConfirm();
    });
    document.getElementById('cgyConfirmBtnNo').addEventListener('click', () => this._hideConfirm());
    document.getElementById('cgyConfirmBtnYes').addEventListener('click', () => {
      const cb = this._confirmCallback;
      this._hideConfirm();
      if (typeof cb === 'function') cb();
    });
  },

  _hideConfirm() {
    const overlay = document.getElementById('cgyConfirmOverlay');
    if (overlay) overlay.classList.remove('show');
    this._confirmCallback = null;
  },

  /**
   * Popup konfirmasi Ya/Tidak generik — bisa dipakai untuk aksi apa pun
   * yang butuh konfirmasi, tidak cuma logout. Contoh pemakaian:
   *
   *   CGY.confirmDialog({
   *     title: 'Hapus Data',
   *     message: 'Yakin ingin menghapus siswa ini?',
   *     type: 'danger',
   *     icon: 'fa-solid fa-trash',
   *     onConfirm: () => { ...lakukan penghapusan... }
   *   });
   */
  confirmDialog({ title = 'Konfirmasi', message = 'Apakah Anda yakin?', type = 'warning', icon = 'fa-solid fa-circle-question', onConfirm }) {
    this._ensureConfirmModal();
    document.getElementById('cgyConfirmTitle').textContent = title;
    document.getElementById('cgyConfirmMessage').textContent = message;
    document.getElementById('cgyConfirmIcon').className = icon;
    document.getElementById('cgyConfirmIconWrap').className = 'cgy-confirm-icon-wrap is-' + type;
    this._confirmCallback = onConfirm;
    document.getElementById('cgyConfirmOverlay').classList.add('show');
  },

  /**
   * Pastikan user sudah login. Jika requiredRole diisi ('admin'/'user'),
   * halaman hanya bisa diakses oleh role tersebut.
   */
  requireAuth(requiredRole) {
    const token = this.getToken();
    const user = this.getUser();
    if (!token || !user) {
      window.location.href = 'login.html';
      return null;
    }
    if (requiredRole && user.role !== requiredRole) {
      // Redirect ke halaman sesuai role asli miliknya
      window.location.href = user.role === 'admin' ? 'dashboard.html' : 'user-dashboard.html';
      return null;
    }
    return user;
  },

  /**
   * Wrapper fetch yang otomatis menambahkan header Authorization
   * dan menangani response 401/403 (token invalid/kedaluwarsa).
   */
  async request(endpoint, options = {}) {
    const token = this.getToken();
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const res = await fetch(`${API_BASE_URL}${endpoint}`, { ...options, headers });

    if (res.status === 401 || res.status === 403) {
      // Sesi kedaluwarsa/invalid -> keluar langsung, TANPA konfirmasi
      this.logout();
      return null;
    }
    return res.json();
  },

  get(endpoint) {
    return this.request(endpoint, { method: 'GET' });
  },
  post(endpoint, body) {
    return this.request(endpoint, { method: 'POST', body: JSON.stringify(body) });
  },
  put(endpoint, body) {
    return this.request(endpoint, { method: 'PUT', body: JSON.stringify(body) });
  },
  delete(endpoint) {
    return this.request(endpoint, { method: 'DELETE' });
  },

  /**
   * Menandai menu sidebar yang aktif berdasarkan nama file halaman saat ini.
   * Dipanggil otomatis oleh setupSidebar().
   */
  highlightActiveNav() {
    const current = window.location.pathname.split('/').pop() || 'dashboard.html';
    document.querySelectorAll('.sidebar-nav .nav-link').forEach(link => {
      const href = link.getAttribute('href');
      if (href === current) {
        link.classList.add('active');
      } else {
        link.classList.remove('active');
      }
    });
  },

  /**
   * Menyiapkan perilaku umum sidebar: toggle mobile, highlight menu aktif,
   * dan tombol logout (lewat konfirmasi). Dipanggil sekali di setiap
   * halaman ber-sidebar.
   */
  setupSidebar() {
    this.highlightActiveNav();

    const sidebar = document.getElementById('sidebar');
    const burgerBtn = document.getElementById('burgerBtn');
    const overlay = document.getElementById('overlayBackdrop');
    const logoutBtn = document.getElementById('logoutBtn');

    if (burgerBtn && sidebar && overlay) {
      burgerBtn.addEventListener('click', () => {
        sidebar.classList.toggle('show');
        overlay.classList.toggle('show');
      });
      overlay.addEventListener('click', () => {
        sidebar.classList.remove('show');
        overlay.classList.remove('show');
      });
    }

    if (logoutBtn) {
      logoutBtn.addEventListener('click', (e) => {
        e.preventDefault();
        this.confirmLogout();
      });
    }

    // Tampilkan nama & foto user yang sedang login di navbar (jika elemen ada)
    const user = this.getUser();
    if (user) {
      const namaEl = document.getElementById('profileNama');
      const fotoEl = document.getElementById('profileFoto');
      if (namaEl) namaEl.textContent = user.nama;
      if (fotoEl && user.foto) fotoEl.src = user.foto;
    }

    // Aktifkan dropdown navbar (notifikasi, pesan, profile)
    this.setupNavbarDropdowns();
  },

  /**
   * Membuat & mengatur dropdown untuk ikon Notifikasi, Pesan, dan Profile
   * di navbar. Dropdown dibuat secara dinamis lewat JS supaya tidak perlu
   * mengubah markup HTML di setiap halaman.
   */
  setupNavbarDropdowns() {
    const bellBtn = document.getElementById('btnNotifBell');
    const msgBtn = document.getElementById('btnNotifMessage');
    const profileBtn = document.getElementById('profileChipBtn');
    if (!bellBtn && !msgBtn && !profileBtn) return; // halaman tidak punya navbar ini

    // Suntik CSS dropdown sekali saja
    if (!document.getElementById('cgy-dropdown-style')) {
      const style = document.createElement('style');
      style.id = 'cgy-dropdown-style';
      style.textContent = `
        .cgy-dropdown-panel{
          position:absolute; background:#fff; border-radius:12px;
          box-shadow:0 12px 32px rgba(15,42,84,0.16); border:1px solid #EDF0F5;
          width:300px; max-height:360px; overflow-y:auto; z-index:2000;
          font-family:'Poppins',sans-serif; display:none;
        }
        .cgy-dropdown-panel.show{ display:block; }
        .cgy-dropdown-header{ padding:14px 16px; font-weight:700; font-size:13px; color:#1C2536; border-bottom:1px solid #EDF0F5; }
        .cgy-dropdown-item{ padding:12px 16px; font-size:12.5px; color:#1C2536; border-bottom:1px solid #F4F6FA; display:flex; gap:10px; align-items:flex-start; cursor:default; }
        .cgy-dropdown-item:last-child{ border-bottom:none; }
        .cgy-dropdown-item i{ color:#2563EB; margin-top:2px; }
        .cgy-dropdown-empty{ padding:24px 16px; text-align:center; font-size:12px; color:#9AA5B5; }
        .cgy-dropdown-link{ padding:12px 16px; font-size:12.8px; color:#1C2536; display:flex; gap:10px; align-items:center; cursor:pointer; text-decoration:none; }
        .cgy-dropdown-link:hover{ background:#F4F6FA; color:#1C2536; }
        .cgy-dropdown-link.danger{ color:#EF4444; }
        .cgy-dropdown-link i{ width:16px; text-align:center; }
        .cgy-dropdown-divider{ height:1px; background:#EDF0F5; margin:4px 0; }
      `;
      document.head.appendChild(style);
    }

    const closeAllDropdowns = () => {
      document.querySelectorAll('.cgy-dropdown-panel').forEach(p => p.classList.remove('show'));
    };

    const positionPanel = (panel, anchor) => {
      const rect = anchor.getBoundingClientRect();
      panel.style.top = (rect.bottom + window.scrollY + 8) + 'px';
      const rightEdge = window.innerWidth - rect.right - window.scrollX;
      panel.style.right = Math.max(rightEdge, 12) + 'px';
    };

    // ---------- NOTIFIKASI (Aktivitas Terbaru) ----------
    if (bellBtn) {
      const panel = document.createElement('div');
      panel.className = 'cgy-dropdown-panel';
      panel.innerHTML = '<div class="cgy-dropdown-header">Notifikasi</div><div class="cgy-dropdown-empty">Memuat...</div>';
      document.body.appendChild(panel);

      bellBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const isOpen = panel.classList.contains('show');
        closeAllDropdowns();
        if (isOpen) return;
        positionPanel(panel, bellBtn);
        panel.classList.add('show');

        const res = await this.get('/api/statistik/aktivitas');
        if (res && res.success && res.data.length) {
          panel.innerHTML = '<div class="cgy-dropdown-header">Notifikasi</div>' +
            res.data.slice(0, 6).map(a => `
              <div class="cgy-dropdown-item">
                <i class="fa-solid fa-circle-info"></i>
                <div>${a.deskripsi}</div>
              </div>
            `).join('');
        } else {
          panel.innerHTML = '<div class="cgy-dropdown-header">Notifikasi</div><div class="cgy-dropdown-empty">Belum ada notifikasi.</div>';
        }
      });
    }

    // ---------- PESAN (placeholder, fitur belum tersedia) ----------
    if (msgBtn) {
      const panel = document.createElement('div');
      panel.className = 'cgy-dropdown-panel';
      panel.innerHTML = `
        <div class="cgy-dropdown-header">Pesan</div>
        <div class="cgy-dropdown-empty"><i class="fa-regular fa-comment-dots" style="font-size:22px;display:block;margin-bottom:8px;color:#CBD5E1;"></i>Fitur pesan internal belum tersedia di versi ini.</div>
      `;
      document.body.appendChild(panel);

      msgBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = panel.classList.contains('show');
        closeAllDropdowns();
        if (isOpen) return;
        positionPanel(panel, msgBtn);
        panel.classList.add('show');
      });
    }

    // ---------- PROFILE (menu: Pengaturan, Logout) ----------
    if (profileBtn) {
      const panel = document.createElement('div');
      panel.className = 'cgy-dropdown-panel';
      panel.style.width = '220px';
      const isUserPage = window.location.pathname.split('/').pop() === 'user-dashboard.html';
      panel.innerHTML = `
        <a class="cgy-dropdown-link" href="${isUserPage ? '#' : 'pengaturan.html'}"><i class="fa-solid fa-gear"></i> Pengaturan Akun</a>
        <div class="cgy-dropdown-divider"></div>
        <a class="cgy-dropdown-link danger" id="cgyDropdownLogout"><i class="fa-solid fa-right-from-bracket"></i> Logout</a>
      `;
      document.body.appendChild(panel);

      profileBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = panel.classList.contains('show');
        closeAllDropdowns();
        if (isOpen) return;
        positionPanel(panel, profileBtn);
        panel.classList.add('show');
      });

      panel.querySelector('#cgyDropdownLogout').addEventListener('click', () => {
        closeAllDropdowns();
        this.confirmLogout();
      });
    }

    // Klik di luar dropdown -> tutup semua
    document.addEventListener('click', closeAllDropdowns);
    window.addEventListener('resize', closeAllDropdowns);
  }
};

// ===== Semua pop up berada di TENGAH layar =====
// 1) Modal Bootstrap di semua halaman dipaksa rata tengah (vertikal & horizontal).
(function () {
  const st = document.createElement('style');
  st.id = 'cgy-center-style';
  st.textContent = `
    .modal-dialog{ display:flex; align-items:center; min-height:calc(100% - 2rem); margin-left:auto; margin-right:auto; }
    .modal-dialog .modal-content{ width:100%; }
    .modal-dialog-scrollable{ height:calc(100% - 2rem); }
    .cgy-alert-icon-wrap{ background:#EAF1FF; color:#2563EB; }
  `;
  document.head.appendChild(st);
})();

// 2) alert() bawaan browser (tampil di atas & tidak bisa diatur) diganti popup kustom di tengah.
CGY.alertDialog = function (pesan) {
  this._ensureConfirmModal();
  const overlay = document.getElementById('cgyConfirmOverlay');
  const yes = document.getElementById('cgyConfirmBtnYes');
  const no = document.getElementById('cgyConfirmBtnNo');
  document.getElementById('cgyConfirmTitle').textContent = 'Pemberitahuan';
  document.getElementById('cgyConfirmMessage').textContent = String(pesan ?? '');
  document.getElementById('cgyConfirmIcon').className = 'fa-solid fa-circle-info';
  document.getElementById('cgyConfirmIconWrap').className = 'cgy-confirm-icon-wrap cgy-alert-icon-wrap';
  this._confirmCallback = null;
  no.style.display = 'none';
  yes.innerHTML = '<i class="fa-solid fa-check"></i> OK';
  const pulih = () => { no.style.display = ''; yes.innerHTML = '<i class="fa-solid fa-check"></i> Ya'; overlay.removeEventListener('transitionend', pulih); };
  overlay.classList.add('show');
  // kembalikan tombol "Tidak/Ya" setelah popup ditutup
  const pantau = new MutationObserver(() => { if (!overlay.classList.contains('show')) { pulih(); pantau.disconnect(); } });
  pantau.observe(overlay, { attributes: true, attributeFilter: ['class'] });
};
window.alert = function (pesan) { CGY.alertDialog(pesan); };
