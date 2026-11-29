// Aplikasi pengguna: P01 Beranda · P02 Jadwal Slot · P03 Form Reservasi · P04 Konfirmasi · P05 Riwayat Reservasi
import { api, ApiError } from './api.js';
import {
  el, rupiah, tanggalID, isoDate, StatusBadge, StateView, showFieldErrors, clearFieldErrors,
  withBusy, toast, confirmDialog,
} from './components.js';

const app = document.getElementById('app');
const store = {
  get(k) { try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* abaikan */ } },
  del(k) { try { sessionStorage.removeItem(k); } catch { /* abaikan */ } },
};
let cleanup = null; // timer halaman aktif
let currentUser = store.get('skr_user') || null;
let tujuanLogin = '#/'; // halaman yang dibuka setelah login berhasil

const KELOMPOK_MEMBERS = [
  { nama: 'Fajri Rahmanto', username: 'fajri', email: 'fajri@gmail.com', no_whatsapp: '081234567890' },
  { nama: 'Daffa Taufiqurahman', username: 'daffa', email: 'daffa@gmail.com', no_whatsapp: '085712345678' },
  { nama: 'Fachry Ardiakusuma', username: 'fachry', email: 'fachry@gmail.com', no_whatsapp: '087811223344' },
];

function updateUserNav() {
  const slot = document.getElementById('user-nav-slot');
  if (!slot) return;
  // Menu Riwayat hanya tampil bila sudah login
  const menuRiwayat = document.querySelector('[data-nav="riwayat"]');
  if (menuRiwayat) menuRiwayat.style.display = currentUser ? '' : 'none';
  if (!currentUser) {
    slot.replaceChildren(el('a', { class: 'btn-user-login', href: '#/login', text: 'Masuk' }));
  } else {
    const logoutBtn = el('button', { class: 'btn-logout-sm', type: 'button', text: 'Keluar', title: 'Keluar dari akun', onclick: handleLogout });
    slot.replaceChildren(
      el('div', { class: 'user-profile-badge' },
        el('span', { class: 'user-avatar', 'aria-hidden': 'true', text: currentUser.nama.trim().charAt(0).toUpperCase() }),
        el('span', { class: 'user-name', text: currentUser.nama }),
        logoutBtn
      )
    );
  }
}

async function handleLogout() {
  const { confirmed } = await confirmDialog({
    title: 'Keluar dari Akun?',
    message: `Anda akan keluar dari akun ${currentUser.nama}. Sesi pencarian dan jadwal tetap dapat diakses.`,
    confirmText: 'Ya, Keluar'
  });
  if (!confirmed) return;
  try { await api.userLogout(); } catch { /* ignore */ }
  currentUser = null;
  store.del('skr_user');
  updateUserNav();
  toast('info', 'Anda telah keluar dari akun pengguna.');
  if (location.hash === '' || location.hash === '#/') route(); // sudah di beranda: gambar ulang
  else go('#/');
}

function showUserLoginModal(onSuccess) {
  const existing = document.getElementById('user-login-modal-overlay');
  if (existing) existing.remove();

  const overlay = el('div', { id: 'user-login-modal-overlay', class: 'user-modal-overlay' });
  const modal = el('div', { class: 'user-modal-card' });
  const close = () => overlay.remove();

  const idInput = el('input', { type: 'text', placeholder: 'fajri / fajri@gmail.com / 081234567890', class: 'modal-input' });
  const passInput = el('input', { type: 'password', placeholder: '123456789', class: 'modal-input' });
  const submitBtn = el('button', { class: 'btn btn-primary btn-block', type: 'submit', text: 'Masuk & Lanjut Reservasi' });

  const doLogin = async (id, pw) => {
    await withBusy(submitBtn, 'Memverifikasi…', async () => {
      try {
        const res = await api.userLogin(id, pw);
        currentUser = res.data;
        store.set('skr_user', currentUser);
        updateUserNav();
        toast('success', `Login berhasil! Selamat datang, ${currentUser.nama}.`);
        close();
        if (onSuccess) await onSuccess(currentUser);
      } catch (e) {
        toast('error', e.message || 'Login gagal.');
      }
    });
  };

  const form = el('form', { class: 'modal-form' },
    el('div', { class: 'field' },
      el('label', {}, 'Username / Email / No. WhatsApp', el('span', { class: 'req', text: ' *' })),
      idInput
    ),
    el('div', { class: 'field' },
      el('label', {}, 'Password', el('span', { class: 'req', text: ' *' })),
      passInput
    ),
    submitBtn
  );

  form.onsubmit = (ev) => {
    ev.preventDefault();
    const id = idInput.value.trim();
    const pw = passInput.value.trim();
    if (!id || !pw) {
      toast('error', 'Silakan masukkan username/email/no. HP dan password.');
      return;
    }
    doLogin(id, pw);
  };

  modal.replaceChildren(
    el('div', { class: 'modal-head' },
      el('div', { class: 'modal-badge', text: 'LOGIN DIPERLUKAN' }),
      el('button', { class: 'modal-close-btn', type: 'button', text: '✕', onclick: close }),
      el('h2', { text: 'Masuk untuk Reservasi' }),
      el('p', { class: 'muted', text: 'Anda dapat melihat jadwal dan ketersediaan lapangan secara bebas. Untuk melanjutkan reservasi, silakan masuk ke akun Anda.' })
    ),
    form
  );

  overlay.appendChild(modal);
  document.body.appendChild(overlay);
  overlay.onclick = (e) => { if (e.target === overlay) close(); };
}

function createLoginHeroSlider(brandHref = '#/', brandText = 'Sehat Kuy Reserve') {
  const heroSlides = [
    { img: 'assets/img/futsal.jpg', sport: 'Futsal Indoor', venue: 'GOR Champion Futsal · 4 Lapangan Standar Turnamen' },
    { img: 'assets/img/badminton.jpg', sport: 'Badminton PBSI', venue: 'GOR Smash Badminton · 10 Court Karpet & Parquet' },
    { img: 'assets/img/basket.jpg', sport: 'Basketball Arena', venue: 'ProBall Arena · Lantai Kayu Maple Standar FIBA' },
    { img: 'assets/img/voli.jpg', sport: 'Voli Indoor & Pasir', venue: 'Garuda Sport Center · Taraflex Resmi PBVSI' },
  ];
  let activeSlide = 0;
  const slideImgEls = heroSlides.map((s, idx) =>
    el('img', {
      src: s.img,
      alt: s.venue,
      class: `login-hero-img ${idx === 0 ? 'active' : ''}`,
    })
  );
  const heroCaptionSport = el('span', { class: 'login-venue-sport', text: heroSlides[0].sport });
  const heroCaptionText = el('span', { class: 'login-venue-name', text: heroSlides[0].venue });
  const thumbBtns = heroSlides.map((s, idx) =>
    el('button', {
      type: 'button',
      class: `login-thumb-btn ${idx === 0 ? 'active' : ''}`,
      'aria-label': `Lihat foto ${s.sport}`,
      onclick: () => {
        setSlide(idx);
        restartAutoSlide();
      }
    }, el('img', { src: s.img, alt: s.sport, class: 'login-mini-thumb' }))
  );

  function setSlide(idx) {
    activeSlide = idx;
    const s = heroSlides[idx];
    slideImgEls.forEach((imgEl, i) => imgEl.classList.toggle('active', i === idx));
    heroCaptionSport.textContent = s.sport;
    heroCaptionText.textContent = s.venue;
    thumbBtns.forEach((b, i) => b.classList.toggle('active', i === idx));
  }

  let slideTimer = setInterval(() => {
    setSlide((activeSlide + 1) % heroSlides.length);
  }, 4000);

  function restartAutoSlide() {
    clearInterval(slideTimer);
    slideTimer = setInterval(() => {
      setSlide((activeSlide + 1) % heroSlides.length);
    }, 4000);
  }

  cleanup = () => clearInterval(slideTimer);

  return el('div', { class: 'login-hero-side' },
    ...slideImgEls,
    el('div', { class: 'login-hero-overlay' }),
    el('div', { class: 'login-hero-content' },
      el('a', { class: 'login-brand-light', href: brandHref },
        el('span', { class: 'mark-light', 'aria-hidden': 'true' }),
        brandText
      ),
      el('div', { class: 'login-hero-text' },
        el('span', { class: 'login-hero-pill', text: 'PLATFORM BOOKING GOR TERPADU' }),
        el('h1', { text: 'Booking Lapangan Olahraga Lebih Cepat & Praktis' }),
        el('p', { text: 'Pilih venue GOR favoritmu, tentukan nomor lapangan, dan amankan jadwal main bersama tim secara real-time tanpa antre.' }),
        el('div', { class: 'login-hero-features' },
          el('div', { class: 'login-feature-item' },
            el('span', { class: 'login-feature-check', text: '✓' }),
            el('span', { text: 'Pilihan Nomor Lapangan Lengkap & Spesifikasi Resmi' })
          ),
          el('div', { class: 'login-feature-item' },
            el('span', { class: 'login-feature-check', text: '✓' }),
            el('span', { text: 'Ketersediaan Slot Real-Time (Tahan Slot 10 Menit)' })
          ),
          el('div', { class: 'login-feature-item' },
            el('span', { class: 'login-feature-check', text: '✓' }),
            el('span', { text: 'Pembayaran Mudah & Fleksibel di Lokasi GOR' })
          )
        )
      ),
      el('div', { class: 'login-hero-footer' },
        el('div', { class: 'login-venue-badge' }, heroCaptionSport, heroCaptionText),
        el('div', { class: 'login-hero-gallery' }, ...thumbBtns)
      )
    )
  );
}

function pageLogin() {
  if (currentUser) {
    app.replaceChildren(
      el('div', { class: 'login-split-screen' },
        createLoginHeroSlider('#/', 'Sehat Kuy Reserve'),
        el('div', { class: 'login-form-side' },
          el('div', { class: 'login-form-topbar' },
            el('a', { href: '#/', class: 'login-back-link', text: '← Kembali ke Beranda' }),
            el('a', { href: 'admin.html', class: 'login-admin-link', text: 'Portal Admin →' })
          ),
          el('div', { class: 'login-form-box' },
            el('div', { class: 'modal-badge', text: 'AKUN PENGGUNA AKTIF' }),
            el('h2', { text: `Halo, ${currentUser.nama}` }),
            el('p', { class: 'muted', text: `Anda sedang login sebagai ${currentUser.username} (${currentUser.email} · ${currentUser.no_whatsapp}).` }),
            el('div', { class: 'chips', style: 'margin-top:24px;' },
              el('a', { class: 'btn btn-primary', href: '#/jadwal', text: 'Mulai Reservasi' }),
              el('a', { class: 'btn btn-secondary', href: '#/riwayat', text: 'Riwayat Reservasi' }),
              el('button', { class: 'btn btn-danger', type: 'button', text: 'Keluar Akun', onclick: handleLogout })
            )
          )
        )
      )
    );
    return;
  }

  const idInput = el('input', { type: 'text', placeholder: 'fajri / fajri@gmail.com / 081234567890', class: 'modal-input', autocomplete: 'username' });
  const passInput = el('input', { type: 'password', placeholder: 'Masukkan password Anda', class: 'modal-input', autocomplete: 'current-password' });
  const submitBtn = el('button', { class: 'btn btn-primary btn-block login-submit-btn', type: 'submit', text: 'Masuk ke Akun' });

  const doLogin = async (id, pw) => {
    await withBusy(submitBtn, 'Memverifikasi…', async () => {
      try {
        const res = await api.userLogin(id, pw);
        currentUser = res.data;
        store.set('skr_user', currentUser);
        updateUserNav();
        toast('success', `Login berhasil! Selamat datang, ${currentUser.nama}.`);
        go(tujuanLogin);
        tujuanLogin = '#/';
      } catch (e) {
        toast('error', e.message || 'Login gagal.');
      }
    });
  };

  const quickButtons = el('div', { class: 'login-quick-accounts' },
    el('div', { class: 'login-quick-title', text: 'Pilih Cepat Akun Demo:' }),
    el('div', { class: 'login-quick-chips' },
      KELOMPOK_MEMBERS.map((m) =>
        el('button', {
          type: 'button',
          class: 'login-quick-chip',
          onclick: () => {
            idInput.value = m.username;
            passInput.value = '123456789';
            idInput.focus();
          }
        },
          el('span', { class: 'login-quick-avatar', text: m.nama.charAt(0) }),
          el('span', { class: 'login-quick-info' },
            el('b', { text: m.nama.split(' ')[0] }),
            el('small', { text: m.no_whatsapp })
          )
        )
      )
    )
  );

  const form = el('form', { class: 'modal-form login-split-form' },
    el('div', { class: 'field' },
      el('label', {}, 'Username / Email / No. WhatsApp', el('span', { class: 'req', text: ' *' })),
      idInput,
      el('span', { class: 'help', text: 'Gunakan username (fajri), email (fajri@gmail.com), atau nomor WhatsApp.' })
    ),
    el('div', { class: 'field' },
      el('label', {}, 'Password', el('span', { class: 'req', text: ' *' })),
      passInput,
      el('span', { class: 'help', text: 'Password akun demo: 123456789' })
    ),
    submitBtn
  );

  form.onsubmit = (ev) => {
    ev.preventDefault();
    const id = idInput.value.trim();
    const pw = passInput.value.trim();
    if (!id || !pw) {
      toast('error', 'Masukkan username/email/no. HP dan password.');
      return;
    }
    doLogin(id, pw);
  };

  app.replaceChildren(
    el('div', { class: 'login-split-screen' },
      createLoginHeroSlider('#/', 'Sehat Kuy Reserve'),
      el('div', { class: 'login-form-side' },
        el('div', { class: 'login-form-topbar' },
          el('a', { href: '#/', class: 'login-back-link', text: '← Kembali ke Beranda' }),
          el('a', { href: 'admin.html', class: 'login-admin-link', text: 'Login Admin' })
        ),
        el('div', { class: 'login-form-box' },
          el('div', { class: 'modal-head' },
            el('div', { class: 'modal-badge', text: 'LOGIN PENGGUNA' }),
            el('h2', { text: 'Selamat Datang Kembali' }),
            el('p', { class: 'muted', text: 'Silakan masuk ke akun Anda untuk memesan jadwal lapangan atau mengecek riwayat reservasi.' })
          ),
          quickButtons,
          form,
          el('div', { class: 'login-form-bottom-note' },
            el('span', { class: 'muted', text: 'Ingin melihat jadwal terlebih dahulu? ' }),
            el('a', { href: '#/jadwal', text: 'Lihat Jadwal Lapangan →' })
          )
        )
      )
    )
  );
}

function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  return { parts: path.split('/').filter(Boolean), query: Object.fromEntries(new URLSearchParams(qs || '')) };
}
function go(hash) { location.hash = hash; }
function setNav(key) {
  document.querySelectorAll('[data-nav]').forEach((a) => (a.dataset.nav === key ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
}
function field(name, label, { type = 'text', required = false, help = '', attrs = {}, control = null } = {}) {
  const input = control || el('input', { id: `f-${name}`, name, type, ...attrs });
  if (control) input.id = `f-${name}`;
  return el('div', { class: 'field' },
    el('label', { for: `f-${name}` }, label, required ? el('span', { class: 'req', text: ' *' }) : el('span', { class: 'opt', text: ' (opsional)' })),
    input, help ? el('span', { class: 'help', text: help }) : null, el('span', { class: 'err', 'aria-live': 'polite' }));
}

let halamanAktif = null; // nama halaman yang sedang tampil
let urutanRender = 0;
let pilihanJadwal = null; // nomor lapangan & durasi terakhir, agar tidak ter-reset saat ganti tanggal

// Di halaman yang sama (ganti filter/venue/tanggal) konten lama dibiarkan tampil sampai konten baru siap,
// sehingga layar tidak berkedip dan posisi gulir tidak berubah.
async function tampilkan(halaman, render) {
  const urutan = ++urutanRender;
  const samaHalaman = halaman === halamanAktif;
  halamanAktif = halaman;
  if (!samaHalaman) {
    window.scrollTo(0, 0);
    return render(app);
  }
  const root = el('div');
  await render(root);
  if (urutan !== urutanRender) return;
  // Baris yang bisa digeser (tab venue, deretan tanggal di HP) tetap di posisi gesernya
  const geser = ['.venue-switch-bar', '.dates'].map((s) => [s, app.querySelector(s)?.scrollLeft || 0]);
  app.replaceChildren(...root.childNodes);
  geser.forEach(([s, x]) => { const baris = app.querySelector(s); if (baris) baris.scrollLeft = x; });
  tampakkanPilihan();
}

// Pastikan venue dan tanggal terpilih terlihat pada baris yang digeser ke samping (layar HP)
function tampakkanPilihan() {
  [['.venue-switch-bar', '.venue-tab-btn.active'], ['.dates', '.date-btn[aria-pressed="true"]']].forEach(([s, aktif]) => {
    const baris = app.querySelector(s);
    const item = baris?.querySelector(aktif);
    if (!item) return;
    const b = baris.getBoundingClientRect();
    const i = item.getBoundingClientRect();
    if (i.left < b.left) baris.scrollLeft -= b.left - i.left;
    else if (i.right > b.right) baris.scrollLeft += i.right - b.right;
  });
}

async function route() {
  if (cleanup) { cleanup(); cleanup = null; }
  updateUserNav();
  const { parts, query } = parseHash();
  document.body.classList.toggle('is-login-route', parts[0] === 'login');
  if (parts[0] === 'jadwal') {
    setNav('jadwal');
    return tampilkan('jadwal', (root) => pageJadwal(parts[1] ? Number(parts[1]) : null, query.tanggal, root));
  }
  if (parts.length === 0) {
    setNav('beranda');
    return tampilkan('beranda', (root) => pageBeranda(query.jenis || '', root));
  }
  halamanAktif = parts[0];
  urutanRender++;
  window.scrollTo(0, 0);
  if (parts[0] === 'login') { setNav(''); return pageLogin(); }
  if (parts[0] === 'reservasi') { setNav('jadwal'); return pageForm(); }
  if (parts[0] === 'konfirmasi') { setNav(''); return pageKonfirmasi(decodeURIComponent(parts[1] || '')); }
  if (parts[0] === 'riwayat') { setNav('riwayat'); return pageRiwayat(); }
  setNav('beranda');
  return pageBeranda(query.jenis || '');
}

const COURT_IMAGES = {
  Futsal: 'assets/img/futsal.jpg',
  Badminton: 'assets/img/badminton.jpg',
  Basket: 'assets/img/basket.jpg',
  Voli: 'assets/img/voli.jpg',
};

const VENUE_SUB_COURTS = {
  // GOR Smash Badminton (id: 2) -> 10 Lapangan Badminton
  2: [
    { no: 1, name: 'Lapangan 01', type: 'Karpet Li-Ning PBSI (Court Utama)', spec: 'Vinyl Li-Ning 5mm · Lampu LED 1000 Lux · Tribun Mini', tag: 'Court Utama' },
    { no: 2, name: 'Lapangan 02', type: 'Parquet Kayu PBSI Official', spec: 'Lantai Kayu Solid · Peredam Kejut · Standar PBSI', tag: 'Turnamen' },
    { no: 3, name: 'Lapangan 03', type: 'Karpet Vinyl Biru BWF', spec: 'Vinyl Matras Biru · Lampu Anti-Silau 1000 Lux', tag: 'BWF Grade' },
    { no: 4, name: 'Lapangan 04', type: 'Karpet Vinyl Hijau Yonex A', spec: 'Vinyl Yonex Green 4.5mm · Net Tournament', tag: 'Yonex Court' },
    { no: 5, name: 'Lapangan 05', type: 'Karpet Vinyl Hijau Yonex B', spec: 'Vinyl Yonex Green 4.5mm · Net Tournament', tag: 'Yonex Court' },
    { no: 6, name: 'Lapangan 06', type: 'Karpet Vinyl Standar PBSI A', spec: 'Vinyl Hijau Standar · Tiang Net Portable', tag: 'Reguler' },
    { no: 7, name: 'Lapangan 07', type: 'Karpet Vinyl Standar PBSI B', spec: 'Vinyl Hijau Standar · Tiang Net Portable', tag: 'Reguler' },
    { no: 8, name: 'Lapangan 08', type: 'Karpet Vinyl Standar PBSI C', spec: 'Vinyl Hijau Standar · Sirkulasi Exhaust', tag: 'Reguler' },
    { no: 9, name: 'Lapangan 09', type: 'Matras Latihan Sparring A', spec: 'Matras Rubber Cushion · Cocok Drill & Sparring', tag: 'Latihan' },
    { no: 10, name: 'Lapangan 10', type: 'Matras Latihan Sparring B', spec: 'Matras Rubber Cushion · Cocok Drill & Sparring', tag: 'Latihan' },
  ],
  // GOR Champion Futsal (id: 1) -> 4 Lapangan Futsal
  1: [
    { no: 1, name: 'Lapangan 01', type: 'Interlock Vinyl Pro (Court Utama)', spec: 'Interlock Matras Polypropylene · Jaring Pengaman 8m', tag: 'Court Utama' },
    { no: 2, name: 'Lapangan 02', type: 'Rumput Sintetis Monofilament', spec: 'Rumput Sintetis 5cm + Rubber Granule · Sepatu Gerigi', tag: 'Sintetis' },
    { no: 3, name: 'Lapangan 03', type: 'Interlock Vinyl Biru Standar', spec: 'Lantai Interlock Anti-Slip · Lampu LED 800 Lux', tag: 'Reguler' },
    { no: 4, name: 'Lapangan 04', type: 'Parquet Indoor Futsal', spec: 'Kayu Parquet Halus · Pantulan Bola Cepat', tag: 'Indoor Parquet' },
  ],
  // ProBall Arena Basketball (id: 3) -> 3 Lapangan Basket
  3: [
    { no: 1, name: 'Lapangan 01', type: 'Wooden Parquet FIBA Approved', spec: 'Maple Hardwood · Ring Hidrolik Pegas Standar FIBA', tag: 'FIBA Standard' },
    { no: 2, name: 'Lapangan 02', type: 'Cushion Acrylic Outdoor', spec: 'Lapisan Akrilik 7 Lapis · Ring Portable Heavy Duty', tag: 'Outdoor Pro' },
    { no: 3, name: 'Lapangan 03', type: 'Vinyl Sport Flooring Indoor', spec: 'Vinyl Multifungsi · Garis FIBA Lengkap', tag: 'Indoor Vinyl' },
  ],
  // Garuda Sport Center Voli (id: 4) -> 4 Lapangan Voli
  4: [
    { no: 1, name: 'Lapangan 01', type: 'Karpet Taraflex Voli PBVSI A', spec: 'Gerflor Taraflex 7.5mm · Antena Net Resmi PBVSI', tag: 'Court Utama' },
    { no: 2, name: 'Lapangan 02', type: 'Karpet Taraflex Voli PBVSI B', spec: 'Gerflor Taraflex 7.5mm · Lampu LED 1200 Lux', tag: 'PBVSI Grade' },
    { no: 3, name: 'Lapangan 03', type: 'Semen Epoxy Halus Indoor', spec: 'Epoxy Anti-Slip · Jaring Pembatas Keliling', tag: 'Epoxy Indoor' },
    { no: 4, name: 'Lapangan 04', type: 'Outdoor Beach Sand Voli', spec: 'Pasir Pantai Putih Silika · Tiang Galvanis Tahan Cuaca', tag: 'Pasir Pantai' },
  ],
  // Arena Nusantara Futsal Center (id: 6) -> 5 Lapangan Futsal
  6: [
    { no: 1, name: 'Lapangan 01', type: 'Vinyl Taraflex FIFA Quality Pro', spec: 'Lantai Vinyl 8mm · Tribun Penonton · Skor Digital LED', tag: 'FIFA Grade' },
    { no: 2, name: 'Lapangan 02', type: 'Interlock Pro Tournament A', spec: 'Matras Interlock Anti-Slip · Jaring Keliling Penuh', tag: 'Turnamen' },
    { no: 3, name: 'Lapangan 03', type: 'Interlock Pro Tournament B', spec: 'Matras Interlock Anti-Slip · Lampu LED 1000 Lux', tag: 'Turnamen' },
    { no: 4, name: 'Lapangan 04', type: 'Rumput Sintetis Hybrid A', spec: 'Rumput Monofilament + Granule · Gawang Standar', tag: 'Sintetis' },
    { no: 5, name: 'Lapangan 05', type: 'Rumput Sintetis Hybrid B', spec: 'Rumput Monofilament + Granule · Exhaust Sirkulasi', tag: 'Sintetis' },
  ],
  // Mataram Premier Futsal Arena (id: 7) -> 4 Lapangan Futsal
  7: [
    { no: 1, name: 'Lapangan 01', type: 'Rumput Sintetis FIFA Star (Utama)', spec: 'Rumput Sintetis 50mm · Bench Pemain Cadangan', tag: 'Court Utama' },
    { no: 2, name: 'Lapangan 02', type: 'Rumput Sintetis Reguler A', spec: 'Rumput Sintetis 45mm · Lampu Sorot 800 Lux', tag: 'Sintetis' },
    { no: 3, name: 'Lapangan 03', type: 'Interlock Flooring Biru', spec: 'Polypropylene Copolymer · Pantulan Bola Stabil', tag: 'Interlock' },
    { no: 4, name: 'Lapangan 04', type: 'Mini Soccer Indoor 6v6', spec: 'Ukuran Lebar · Cocok Sparring Komunitas', tag: 'Sparring' },
  ],
  // Istora Kaliurang Badminton Hall (id: 8) -> 8 Lapangan Badminton
  8: [
    { no: 1, name: 'Lapangan 01', type: 'Karpet BWF Yonex Pro A', spec: 'Vinyl Yonex 5mm · Lampu Samping Anti-Silau', tag: 'BWF Grade' },
    { no: 2, name: 'Lapangan 02', type: 'Karpet BWF Yonex Pro B', spec: 'Vinyl Yonex 5mm · Kursi Wasit & Skor Manual', tag: 'BWF Grade' },
    { no: 3, name: 'Lapangan 03', type: 'Karpet Victor Tournament A', spec: 'Vinyl Victor 4.5mm · Net Standar Turnamen', tag: 'Turnamen' },
    { no: 4, name: 'Lapangan 04', type: 'Karpet Victor Tournament B', spec: 'Vinyl Victor 4.5mm · Net Standar Turnamen', tag: 'Turnamen' },
    { no: 5, name: 'Lapangan 05', type: 'Parquet Kayu Jati Cushion A', spec: 'Kayu Jati Peredam Kejut · Nyaman untuk Lutut', tag: 'Parquet' },
    { no: 6, name: 'Lapangan 06', type: 'Parquet Kayu Jati Cushion B', spec: 'Kayu Jati Peredam Kejut · Nyaman untuk Lutut', tag: 'Parquet' },
    { no: 7, name: 'Lapangan 07', type: 'Karpet Vinyl Reguler A', spec: 'Matras Vinyl Hijau · Sirkulasi Udara Sejuk', tag: 'Reguler' },
    { no: 8, name: 'Lapangan 08', type: 'Karpet Vinyl Reguler B', spec: 'Matras Vinyl Hijau · Sirkulasi Udara Sejuk', tag: 'Reguler' },
  ],
  // Srikandi Badminton Arena (id: 9) -> 6 Lapangan Badminton
  9: [
    { no: 1, name: 'Lapangan 01', type: 'Karpet Li-Ning Pro Hijau A', spec: 'Vinyl Anti-Slip 4.8mm · Pencahayaan LED Fokus', tag: 'Court Utama' },
    { no: 2, name: 'Lapangan 02', type: 'Karpet Li-Ning Pro Hijau B', spec: 'Vinyl Anti-Slip 4.8mm · Pencahayaan LED Fokus', tag: 'Pro Court' },
    { no: 3, name: 'Lapangan 03', type: 'Karpet Vinyl Standar A', spec: 'Vinyl Sand Texture · Tiang Net Pemberat', tag: 'Reguler' },
    { no: 4, name: 'Lapangan 04', type: 'Karpet Vinyl Standar B', spec: 'Vinyl Sand Texture · Tiang Net Pemberat', tag: 'Reguler' },
    { no: 5, name: 'Lapangan 05', type: 'Karpet Vinyl Standar C', spec: 'Vinyl Sand Texture · Dekat Area Tribun', tag: 'Reguler' },
    { no: 6, name: 'Lapangan 06', type: 'Court Latihan & Coaching', spec: 'Area Belakang Luas · Cocok Latihan Klub/Anak', tag: 'Coaching' },
  ],
  // Hoopers 3x3 & Fullcourt Arena (id: 10) -> 3 Lapangan Basket
  10: [
    { no: 1, name: 'Lapangan 01', type: 'Fullcourt Maple Hardwood FIBA', spec: 'Kayu Maple Import · Ring Akrilik Hidrolik + Shot Clock 24s', tag: 'Fullcourt Pro' },
    { no: 2, name: 'Lapangan 02', type: 'Halfcourt 3x3 Official FIBA A', spec: 'Lantai Sport Tiles 3x3 · Ring Standar Kompetisi 3x3', tag: '3x3 Arena' },
    { no: 3, name: 'Lapangan 03', type: 'Halfcourt 3x3 Official FIBA B', spec: 'Lantai Sport Tiles 3x3 · Cocok Latihan Shooting & 3v3', tag: '3x3 Arena' },
  ],
  // StreetBall Mandala Court (id: 11) -> 2 Lapangan Basket
  11: [
    { no: 1, name: 'Lapangan 01', type: 'Outdoor Cushion Acrylic Blue-Orange', spec: 'Lantai Akrilik Anti-Licin · Lampu Sorot Malam 1000W', tag: 'Streetball Utama' },
    { no: 2, name: 'Lapangan 02', type: 'Outdoor Flexi-Pave Court', spec: 'Permukaan Halus Tahan Cuaca · Tribun Samping', tag: 'Outdoor' },
  ],
  // Jogja Volley Dome (id: 12) -> 3 Lapangan Voli
  12: [
    { no: 1, name: 'Lapangan 01', type: 'Taraflex FIVB Orange-Blue (Center Court)', spec: 'Matras FIVB 8mm · Tribun 200 Kursi · Skor Digital', tag: 'Center Court' },
    { no: 2, name: 'Lapangan 02', type: 'Taraflex Pro Indoor B', spec: 'Matras Taraflex 7mm · Atap Tinggi 12 Meter', tag: 'Turnamen' },
    { no: 3, name: 'Lapangan 03', type: 'Vinyl Cushion Voli Indoor', spec: 'Lantai Vinyl Empuk · Area Servis Luas 6 Meter', tag: 'Latihan Tim' },
  ],
  // Merapi Spike Volley Center (id: 13) -> 3 Lapangan Voli
  13: [
    { no: 1, name: 'Lapangan 01', type: 'Indoor PU Synthetic Court A', spec: 'Polyurethane Seamless · Net Antena Resmi PBVSI', tag: 'Court Utama' },
    { no: 2, name: 'Lapangan 02', type: 'Indoor PU Synthetic Court B', spec: 'Polyurethane Seamless · Lampu LED Anti-Silau', tag: 'Reguler' },
    { no: 3, name: 'Lapangan 03', type: 'Semi-Indoor Epoxy Voli', spec: 'Sirkulasi Udara Pegunungan Sejuk · Parkir Luas', tag: 'Semi-Indoor' },
  ],
};

function getSubCourts(lap) {
  if (VENUE_SUB_COURTS[lap.id_lapangan]) return VENUE_SUB_COURTS[lap.id_lapangan];
  return [
    { no: 1, name: 'Lapangan 01', type: `${lap.tipe} (Court Utama)`, spec: lap.fasilitas || 'Standar kompetisi', tag: 'Utama' },
  ];
}

function getVenueName(nama) {
  return (nama || '').split('·')[0].trim();
}

// ================================================================= P01 Beranda & Daftar Lapangan
const BERANDA_HERO_SLIDES = [
  {
    img: 'assets/img/hero-arena-1.jpg',
    tag: 'FUTSAL PREMIER ARENA',
    title: 'Arena Nusantara & Mataram Futsal',
    sub: 'Lantai Vinyl FIFA Pro & Rumput Sintetis Monofilament · 13 Court Aktif',
    href: '#/?jenis=Futsal',
  },
  {
    img: 'assets/img/hero-arena-3.jpg',
    tag: 'BADMINTON TOURNAMENT HALL',
    title: 'Istora Kaliurang & GOR Smash',
    sub: 'Karpet BWF Li-Ning, Victor & Parquet Kayu Jati · 24 Court Aktif',
    href: '#/?jenis=Badminton',
  },
  {
    img: 'assets/img/hero-arena-2.jpg',
    tag: 'BASKETBALL FULLCOURT & 3X3',
    title: 'Hoopers Arena & ProBall Hub',
    sub: 'Lantai Kayu Maple Standar FIBA + Shot Clock 24 Detik · 8 Court Aktif',
    href: '#/?jenis=Basket',
  },
  {
    img: 'assets/img/hero-arena-4.jpg',
    tag: 'VOLLEYBALL DOME & SPIKE CENTER',
    title: 'Jogja Volley Dome & Garuda Center',
    sub: 'Matras Taraflex Resmi FIVB/PBVSI & Lapangan Pasir · 10 Court Aktif',
    href: '#/?jenis=Voli',
  },
];

function createBerandaHeroShowcase() {
  let idxAktif = 0;
  const imgEls = BERANDA_HERO_SLIDES.map((s, i) =>
    el('img', {
      src: s.img,
      alt: s.title,
      class: `hero-showcase-img ${i === 0 ? 'active' : ''}`,
    })
  );
  const tagEl = el('span', { class: 'hero-showcase-tag', text: BERANDA_HERO_SLIDES[0].tag });
  const titleEl = el('h3', { class: 'hero-showcase-title', text: BERANDA_HERO_SLIDES[0].title });
  const subEl = el('p', { class: 'hero-showcase-sub', text: BERANDA_HERO_SLIDES[0].sub });
  const dots = BERANDA_HERO_SLIDES.map((s, i) =>
    el('button', {
      type: 'button',
      class: `hero-showcase-dot ${i === 0 ? 'active' : ''}`,
      'aria-label': `Slide ${i + 1}: ${s.title}`,
      onclick: () => {
        setSlide(i);
        resetTimer();
      }
    })
  );

  function setSlide(i) {
    idxAktif = i;
    const s = BERANDA_HERO_SLIDES[i];
    imgEls.forEach((im, k) => im.classList.toggle('active', k === i));
    dots.forEach((d, k) => d.classList.toggle('active', k === i));
    tagEl.textContent = s.tag;
    titleEl.textContent = s.title;
    subEl.textContent = s.sub;
  }

  let timer = setInterval(() => {
    setSlide((idxAktif + 1) % BERANDA_HERO_SLIDES.length);
  }, 3800);

  function resetTimer() {
    clearInterval(timer);
    timer = setInterval(() => {
      setSlide((idxAktif + 1) % BERANDA_HERO_SLIDES.length);
    }, 3800);
  }

  cleanup = () => clearInterval(timer);

  return el('div', { class: 'hero-showcase-wrap' },
    el('div', { class: 'hero-showcase-frame' },
      ...imgEls,
      el('div', { class: 'hero-showcase-gradient' }),
      el('div', { class: 'hero-showcase-top-badges' },
        tagEl,
        el('span', { class: 'hero-live-badge' },
          el('span', { class: 'hero-live-dot' }),
          '12 GOR Mitra Aktif'
        )
      ),
      el('div', { class: 'hero-showcase-caption' },
        el('div', { class: 'hero-showcase-text' }, titleEl, subEl),
        el('div', { class: 'hero-showcase-dots' }, ...dots)
      )
    )
  );
}

async function pageBeranda(jenis, root = app) {
  const list = el('div', { class: 'grid grid-3', id: 'daftar-lapangan' });
  const chips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Filter jenis olahraga' });
  root.replaceChildren(
    el('section', { class: 'card hero-card hero-card-split' },
      el('div', { class: 'hero-left-col' },
        el('p', { class: 'meta-line', text: 'PLATFORM BOOKING GOR & VENUE OLAHRAGA TERPADU' }),
        el('h1', { text: 'Sewa Lapangan & GOR Olahraga Favoritmu Jadi Lebih Mudah' }),
        el('p', { class: 'muted', text: 'Platform reservasi gelanggang olahraga terpadu. Pilih venue GOR mitra di sekitarmu, tentukan nomor lapangan, cek ketersediaan slot jam secara langsung, dan amankan reservasi tanpa ribet chat WhatsApp!' }),
        el('div', { style: 'display:flex;gap:12px;align-items:center;flex-wrap:wrap;' },
          el('a', { class: 'btn btn-primary', href: '#/jadwal', text: 'Cek Jadwal' }),
          currentUser ? el('a', { class: 'btn btn-secondary', href: '#/riwayat', text: 'Cek Riwayat Reservasi' }) : null),
        el('div', { class: 'platform-features' },
          el('span', { class: 'platform-pill', text: 'Mitra GOR Terverifikasi' }),
          el('span', { class: 'platform-pill', text: 'Slot Real-Time (Anti Bentrok)' }),
          el('span', { class: 'platform-pill', text: 'Bayar Fleksibel (DP 50% / Lunas)' }))
      ),
      createBerandaHeroShowcase()
    ),
    el('div', { class: 'page-head' },
      el('div', {},
        el('h2', { text: 'Daftar GOR & Gelanggang Olahraga Mitra' }),
        el('p', { class: 'muted', style: 'font-size:13px;margin:2px 0 0', text: 'Pilih venue GOR di bawah untuk melihat pilihan nomor lapangan dan memeriksa slot jam yang tersedia' })),
      chips),
    list);

  const load = async () => {
    list.className = '';
    StateView.loading(list, 'Memuat daftar lapangan…');
    try {
      const res = await api.lapangan(jenis);
      chips.replaceChildren(...['', ...res.meta.jenis_tersedia].map((j) => el('button', {
        class: 'chip', type: 'button', 'aria-pressed': String(j === jenis), text: j || 'Semua Olahraga',
        onclick: () => go(j ? `#/?jenis=${encodeURIComponent(j)}` : '#/'),
      })));
      if (!res.data.length) {
        return StateView.empty(list, { title: 'Belum ada lapangan untuk jenis ini', text: 'Coba pilih jenis olahraga lain.', actionText: 'Lihat semua lapangan', onAction: () => go('#/') });
      }
      list.className = 'grid grid-3';
      list.replaceChildren(...res.data.map((l) => {
        const photo = COURT_IMAGES[l.jenis_olahraga] || 'assets/img/futsal.jpg';
        const venueName = getVenueName(l.nama_lapangan);
        const subCourts = getSubCourts(l);
        return el('article', { class: 'card court-card' },
          el('div', { class: `court c-${l.jenis_olahraga} court-photo-wrap`, 'aria-hidden': 'true' },
            el('img', { src: photo, alt: venueName, class: 'court-photo', loading: 'lazy' }),
            el('div', { class: 'court-badges-overlay' },
              el('span', { class: 'court-pill-sport', text: l.jenis_olahraga }),
              el('span', { class: 'court-pill-type', text: `${subCourts.length} Lapangan` })
            ),
            el('div', { class: 'court-partner-tag', text: 'Mitra Resmi GOR' })
          ),
          el('div', { class: 'court-card-body' },
            el('div', { class: 'court-rating-row' },
              el('span', { class: 'court-rating', text: '★ 4.9' }),
              el('span', { class: 'court-capacity-pill', text: `${subCourts.length} Court Aktif` })),
            el('h3', { text: venueName }),
            el('div', { class: 'court-card-meta' },
              el('span', { class: 'court-hours', text: `Buka ${l.jam_buka.slice(0, 5)}–${l.jam_tutup.slice(0, 5)} WIB` }),
              l.fasilitas ? el('div', { class: 'court-amenities', text: l.fasilitas }) : null
            ),
            el('div', { class: 'court-card-footer' },
              el('div', { class: 'price-wrap' },
                el('span', { class: 'price-label', text: 'Tarif Mulai' }),
                el('div', { class: 'price-val' }, rupiah(l.harga_per_jam), el('span', { text: ' / jam' }))
              ),
              el('a', { class: 'btn btn-secondary', href: `#/jadwal/${l.id_lapangan}`, text: 'Pilih Lapangan →' })
            )
          )
        );
      }));
    } catch (e) {
      if (e instanceof ApiError && e.status === 422) {
        return StateView.empty(list, { title: 'Jenis olahraga tidak dikenal', text: e.fields.jenis || e.message, actionText: 'Lihat semua lapangan', onAction: () => go('#/') });
      }
      StateView.error(list, { message: e.message, onRetry: load });
    }
  };
  await load();
}

// ================================================================= P02 Detail Lapangan & Jadwal Slot
async function pageJadwal(idLapangan, tanggalParam, root = app) {
  const today = new Date();
  const tanggal = tanggalParam || isoDate(today);
  const head = el('div');
  const slotBox = el('div', { id: 'slot-box' });
  const ringkas = el('aside', { class: 'card summary', 'aria-live': 'polite' });
  root.replaceChildren(
    el('div', { class: 'crumb' }, el('a', { href: '#/', text: 'Beranda' }), ' › Jadwal Lapangan'),
    head,
    el('div', { class: 'two-col' }, el('section', { class: 'card' }, slotBox), ringkas));

  let lapanganList = [];
  try {
    StateView.loading(head, 'Memuat lapangan…');
    lapanganList = (await api.lapangan()).data;
  } catch (e) {
    return StateView.error(head, { message: e.message, onRetry: () => pageJadwal(idLapangan, tanggalParam) });
  }
  if (!lapanganList.length) {
    return StateView.empty(head, { title: 'Belum ada lapangan aktif', text: 'Silakan hubungi pengelola.', actionText: 'Kembali ke Beranda', onAction: () => go('#/') });
  }
  const lap = lapanganList.find((l) => l.id_lapangan === idLapangan) || lapanganList[0];
  const venueName = getVenueName(lap.nama_lapangan);
  const photo = COURT_IMAGES[lap.jenis_olahraga] || 'assets/img/futsal.jpg';

  // Daftar nomor lapangan di venue ini (misal 10 Lapangan untuk GOR Badminton)
  const subCourts = getSubCourts(lap);
  const sebelumnya = pilihanJadwal && pilihanJadwal.idLapangan === lap.id_lapangan ? pilihanJadwal : null;
  let selectedCourt = subCourts.find((c) => sebelumnya && c.no === sebelumnya.courtNo) || subCourts[0];
  let durasiPilihan = pilihanJadwal ? pilihanJadwal.durasi : 1; // Pilihan durasi: 1, 2, atau 3 jam langsung
  const ingatPilihan = () => { pilihanJadwal = { idLapangan: lap.id_lapangan, courtNo: selectedCourt.no, durasi: durasiPilihan }; };
  let dipilih = null; // { jam_mulai, jam_selesai, durasi_jam, slots }
  let currentSlots = [];

  // Duration Selector Pills
  const durasiWrap = el('div', { class: 'duration-selector-wrap' },
    el('div', { class: 'duration-selector-info' },
      el('div', { class: 'duration-selector-title', text: 'Pilih Durasi Main Secara Langsung:' }),
      el('div', { class: 'duration-selector-sub', text: 'Tentukan berapa jam ingin bermain langsung (1, 2, atau 3 jam berurutan)' })
    ),
    el('div', { class: 'duration-pills', role: 'group', 'aria-label': 'Pilihan durasi main' },
      [1, 2, 3].map((n) => el('button', {
        class: `duration-btn ${durasiPilihan === n ? 'active' : ''}`,
        type: 'button',
        'aria-pressed': String(durasiPilihan === n),
        'data-durasi': String(n),
        onclick: () => {
          durasiPilihan = n;
          ingatPilihan();
          updateDurasiPills();
          if (dipilih) {
            applySlotRange(dipilih.jam_mulai, n);
          }
        }
      }, `${n} Jam`)))
  );

  const updateDurasiPills = () => {
    durasiWrap.querySelectorAll('.duration-btn').forEach((b) => {
      const active = Number(b.getAttribute('data-durasi')) === durasiPilihan;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
  };

  // Helper untuk memilih rentang slot jam berurutan
  const applySlotRange = (startJam, durasi) => {
    if (!currentSlots.length) return false;
    const startIdx = currentSlots.findIndex((s) => s.jam_mulai === startJam);
    if (startIdx === -1) return false;

    if (startIdx + durasi > currentSlots.length) {
      toast('error', `Jam ${startJam} melewati jam operasional GOR untuk durasi ${durasi} jam.`);
      return false;
    }
    const range = currentSlots.slice(startIdx, startIdx + durasi);
    const cannotPick = range.find((s) => !s.dapat_dipilih);
    if (cannotPick) {
      toast('error', `Slot ${cannotPick.jam_mulai}–${cannotPick.jam_selesai} sudah terisi. Tidak dapat memesan ${durasi} jam berurutan mulai pukul ${startJam}.`);
      return false;
    }

    const jamSelesai = range[range.length - 1].jam_selesai;
    dipilih = {
      jam_mulai: startJam,
      jam_selesai: jamSelesai,
      durasi_jam: durasi,
      slots: range
    };
    durasiPilihan = durasi;
    ingatPilihan();
    updateDurasiPills();

    // Perbarui highlight pada semua tombol slot di DOM
    const slotBtns = slotBox.querySelectorAll('.slot');
    slotBtns.forEach((btn) => {
      const btnJam = btn.getAttribute('data-jam');
      const inRange = range.some((r) => r.jam_mulai === btnJam);
      btn.setAttribute('aria-pressed', String(inRange));
      btn.classList.toggle('slot-in-range', inRange);
    });

    renderRingkas();
    return true;
  };

  // Handler klik slot jam (bisa klik 1 jam atau klik slot berikutnya untuk menambah durasi)
  const onSlotClick = (s) => {
    // 1. Jika sudah ada pilihan dan pengguna mengklik slot berurutan berikutnya (misal 10:00 dipilih lalu klik 11:00)
    if (dipilih && dipilih.durasi_jam < 3 && s.jam_mulai === dipilih.jam_selesai) {
      const newDurasi = dipilih.durasi_jam + 1;
      const ok = applySlotRange(dipilih.jam_mulai, newDurasi);
      if (ok) {
        toast('info', `Durasi bertambah menjadi ${newDurasi} jam (${dipilih.jam_mulai}–${dipilih.jam_selesai})`);
        return;
      }
    }
    // 2. Jika pengguna mengklik slot terakhir pada pilihan multi-jam (ingin mengurangi 1 jam)
    if (dipilih && dipilih.durasi_jam > 1) {
      const lastSlot = dipilih.slots[dipilih.slots.length - 1];
      if (s.jam_mulai === lastSlot.jam_mulai) {
        applySlotRange(dipilih.jam_mulai, dipilih.durasi_jam - 1);
        return;
      }
    }
    // 3. Pemilihan normal dengan durasi yang sedang aktif
    const ok = applySlotRange(s.jam_mulai, durasiPilihan);
    if (!ok && durasiPilihan > 1) {
      // Fallback ke 1 jam bila slot berikutnya tidak muat
      applySlotRange(s.jam_mulai, 1);
    }
  };

  // Venue Switcher Tabs
  const venueTabs = el('div', { class: 'venue-switch-bar', role: 'tablist', 'aria-label': 'Pilihan Venue GOR' },
    lapanganList.map((l) => {
      const vName = getVenueName(l.nama_lapangan);
      const isCurrent = l.id_lapangan === lap.id_lapangan;
      return el('button', {
        class: `venue-tab-btn ${isCurrent ? 'active' : ''}`,
        type: 'button',
        role: 'tab',
        'aria-selected': String(isCurrent),
        onclick: () => go(`#/jadwal/${l.id_lapangan}?tanggal=${tanggal}`)
      }, vName);
    })
  );

  // Subcourt Grid Container
  const subcourtCards = el('div', { class: 'subcourt-grid', role: 'radiogroup', 'aria-label': `Nomor Lapangan di ${venueName}` });

  // Kartu dibuat sekali saja; saat dipilih hanya penandanya yang diperbarui (tidak digambar ulang)
  const kartuLapangan = subCourts.map((court) => el('button', {
    class: 'subcourt-card',
    type: 'button',
    role: 'radio',
    onclick: () => {
      if (selectedCourt.no !== court.no) {
        selectedCourt = court;
        ingatPilihan();
        gantiLapangan();
      }
    }
  },
    el('div', { class: 'subcourt-card-top' },
      el('span', { class: 'subcourt-num', text: court.name }),
      el('span', { class: 'subcourt-tag', text: court.tag || 'Standard' })
    ),
    el('div', { class: 'subcourt-type', text: court.type }),
    el('div', { class: 'subcourt-spec', text: court.spec }),
    el('div', { class: 'subcourt-card-footer' },
      el('span', { class: 'subcourt-status' }),
      el('span', { class: 'muted', text: `${rupiah(lap.harga_per_jam)}/jam` })
    )
  ));
  const renderSubcourts = () => {
    kartuLapangan.forEach((kartu, i) => {
      const isSelected = subCourts[i].no === selectedCourt.no;
      kartu.classList.toggle('active', isSelected);
      kartu.setAttribute('aria-checked', String(isSelected));
      kartu.querySelector('.subcourt-status').textContent = isSelected ? 'Lapangan Terpilih' : 'Tersedia · Cek Jam';
    });
  };
  subcourtCards.append(...kartuLapangan);
  renderSubcourts();
  const subcourtSection = el('div', { class: 'subcourt-section' },
    el('div', { class: 'subcourt-header' },
      el('div', {},
        el('span', { class: 'step-badge', text: 'Langkah 1' }),
        el('h2', { text: `Pilih Nomor Lapangan di ${venueName}` }),
        el('p', { class: 'muted', style: 'font-size:13px;margin:3px 0 0;', text: `Tersedia ${subCourts.length} nomor lapangan dengan spesifikasi standar turnamen. Klik salah satu lapangan untuk mengecek ketersediaan jam:` })
      ),
      el('span', { class: 'court-capacity-pill', text: `Total ${subCourts.length} Lapangan` })
    ),
    subcourtCards
  );

  // Date selection
  const select = el('select', { id: 'f-lapangan', name: 'lapangan', onchange: (e) => go(`#/jadwal/${e.target.value}?tanggal=${tanggal}`) },
    lapanganList.map((l) => el('option', { value: l.id_lapangan, selected: l.id_lapangan === lap.id_lapangan, text: getVenueName(l.nama_lapangan) })));

  const dates = el('div', { class: 'dates', role: 'group', 'aria-label': 'Pilih tanggal' });
  for (let i = 0; i < 7; i++) {
    const d = new Date(today); d.setDate(d.getDate() + i);
    const iso = isoDate(d);
    dates.append(el('button', { class: 'date-btn', type: 'button', 'aria-pressed': String(iso === tanggal), onclick: () => go(`#/jadwal/${lap.id_lapangan}?tanggal=${iso}`) },
      el('small', { text: i === 0 ? 'Hari ini' : tanggalID(iso).split(',')[0] }), el('b', { text: `${d.getDate()} ${tanggalID(iso, false).split(' ')[1]}` })));
  }
  const maxDate = new Date(today); maxDate.setDate(maxDate.getDate() + 30);
  const pickDate = el('input', {
    type: 'date', id: 'f-tanggal', name: 'tanggal', value: tanggal, min: isoDate(today), max: isoDate(maxDate),
    // Saat tanggal diketik manual, nilai sementara (mis. tahun 0002) diabaikan
    onchange: (e) => { const v = e.target.value; if (v && v >= e.target.min && v <= e.target.max) go(`#/jadwal/${lap.id_lapangan}?tanggal=${v}`); }
  });

  const dateSection = el('div', { class: 'date-picker-section', style: 'margin-top:20px;' },
    el('div', { class: 'section-heading' },
      el('span', { class: 'step-badge', text: 'Langkah 2' }),
      el('h2', { text: 'Pilih Tanggal Main' })
    ),
    dates,
    el('div', { class: 'toolbar', style: 'margin-top:14px' },
      field('lapangan', 'Ganti Venue GOR (Sinkron)', { required: true, control: select }),
      field('tanggal', 'Pilih Tanggal Kalender', { required: true, control: pickDate })
    )
  );

  head.replaceChildren(
    el('div', { class: 'court-detail-banner' },
      el('div', { class: 'court-detail-bg' },
        el('img', { src: photo, alt: venueName, class: 'court-detail-img' }),
        el('div', { class: 'court-detail-overlay' })
      ),
      el('div', { class: 'court-detail-info' },
        el('div', { class: 'court-detail-tags' },
          el('span', { class: 'court-tag-sport', text: lap.jenis_olahraga }),
          el('span', { class: 'court-tag-type', text: `${subCourts.length} Lapangan Tersedia` }),
          el('span', { class: 'court-tag-hours', text: `Buka ${lap.jam_buka.slice(0, 5)}–${lap.jam_tutup.slice(0, 5)}` })
        ),
        el('h1', { text: venueName, class: 'court-detail-title' }),
        el('div', { class: 'court-detail-meta' },
          el('span', { class: 'price', style: 'color:#fff;margin:0', text: `${rupiah(lap.harga_per_jam)} / jam` }),
          lap.fasilitas ? el('span', { class: 'court-detail-amenities', text: ` · ${lap.fasilitas}` }) : null
        )
      )
    ),
    venueTabs,
    subcourtSection,
    dateSection
  );
  if (root === app) tampakkanPilihan();

  const lanjut = el('button', { class: 'btn btn-primary btn-block', type: 'button', disabled: true, text: 'Lanjut Reservasi', id: 'btn-lanjut' });
  // Ringkasan dibuat sekali; saat pilihan berubah hanya teksnya yang diganti (foto & tombol tidak dibuat ulang)
  const isiLapangan = el('dd', { class: 'dua-baris' });
  const isiSpek = el('dd', { class: 'dua-baris', style: 'font-size:12px;color:var(--muted);' });
  const isiJam = el('dd');
  const isiTotal = el('dd', { class: 'price', style: 'margin:0;color:var(--pitch-dark)' });
  const catatanTahan = el('p', { class: 'muted', style: 'font-size:13px;margin:10px 0 0;line-height:1.4' });
  ringkas.replaceChildren(
    el('div', { class: 'summary-head' },
      el('div', { class: 'summary-thumb-wrap' },
        el('img', { src: photo, alt: venueName, class: 'summary-thumb-img' })
      ),
      el('div', {},
        el('h3', { text: 'Ringkasan Booking' }),
        el('div', { class: 'muted', style: 'font-size:13px', text: venueName })
      )
    ),
    el('dl', {},
      el('dt', { text: 'Venue / GOR' }), el('dd', { text: venueName }),
      el('dt', { text: 'Nomor Lapangan' }), isiLapangan,
      el('dt', { text: 'Spesifikasi' }), isiSpek,
      el('dt', { text: 'Tanggal' }), el('dd', { text: tanggalID(tanggal) }),
      el('dt', { text: 'Jam Main' }), isiJam,
      el('dt', { text: 'Tarif / Jam' }), el('dd', { text: rupiah(lap.harga_per_jam) }),
      el('dt', { text: 'Estimasi Total' }), isiTotal
    ),
    lanjut,
    catatanTahan
  );
  const renderRingkas = () => {
    const dur = dipilih ? (dipilih.durasi_jam || durasiPilihan) : durasiPilihan;
    isiLapangan.textContent = `${selectedCourt.name} (${selectedCourt.type})`;
    isiSpek.textContent = selectedCourt.spec;
    isiJam.textContent = dipilih ? `${dipilih.jam_mulai}–${dipilih.jam_selesai} (${dur} Jam)` : `Belum dipilih (${durasiPilihan} Jam)`;
    isiTotal.textContent = dipilih ? rupiah(lap.harga_per_jam * dur) : '–';
    catatanTahan.textContent = `Slot ${dur} jam otomatis ditahan 10 menit setelah Anda menekan tombol Lanjut Reservasi.`;
    lanjut.disabled = !dipilih;
  };

  const judulJam = el('h2');
  const ketJam = el('span', { class: 'muted', style: 'font-size:13px;display:block;margin-top:2px;' });
  const tulisJudulJam = () => {
    judulJam.textContent = `Pilih Jam Main · ${selectedCourt.name} · ${tanggalID(tanggal)}`;
    ketJam.textContent = `Ketersediaan slot jam untuk ${selectedCourt.name}. Pilih 1–3 jam langsung di bawah ini:`;
  };

  // Ganti nomor lapangan: jadwal venue + tanggal tetap sama, jadi tidak perlu dimuat ulang dari server
  const gantiLapangan = () => {
    dipilih = null;
    slotBox.querySelectorAll('.slot').forEach((b) => {
      b.setAttribute('aria-pressed', 'false');
      b.classList.remove('slot-in-range');
    });
    renderSubcourts();
    renderRingkas();
    tulisJudulJam();
  };
  const doLockAndProceed = async () => {
    const durasiKirim = dipilih.durasi_jam || durasiPilihan;
    try {
      const res = await api.lock({ id_lapangan: lap.id_lapangan, tanggal, jam_mulai: dipilih.jam_mulai, durasi_jam: durasiKirim });
      store.set('skr_lock', {
        ...res.data,
        venue_nama: venueName,
        court_no: selectedCourt.no,
        court_name: selectedCourt.name,
        court_type: selectedCourt.type,
        sub_lapangan: `${selectedCourt.name} (${selectedCourt.type})`,
        sub_spek: selectedCourt.spec,
        durasi_jam: durasiKirim,
        diterima: Date.now()
      });
      store.del('skr_req');
      go('#/reservasi');
    } catch (e) {
      toast('error', e.message);
      if (e.status === 409 || e.status === 422) { dipilih = null; loadSlots(); }
    }
  };

  lanjut.onclick = () => withBusy(lanjut, 'Menahan slot…', async () => {
    if (!currentUser) {
      showUserLoginModal(async (user) => {
        currentUser = user;
        store.set('skr_user', user);
        updateUserNav();
        await withBusy(lanjut, 'Menahan slot…', doLockAndProceed);
      });
      return;
    }
    await doLockAndProceed();
  });

  const loadSlots = async () => {
    renderRingkas();
    // Jika jadwal sudah tampil, redupkan saja agar tinggi halaman tidak menyusut lalu melompat
    if (slotBox.querySelector('.slots')) slotBox.inert = true;
    else StateView.loading(slotBox, 'Memuat jadwal slot…');
    try {
      const res = await api.jadwal(lap.id_lapangan, tanggal);
      currentSlots = res.data.slot;
      if (!res.data.jumlah_tersedia) {
        return StateView.empty(slotBox, {
          title: 'Semua slot penuh', text: `Tidak ada slot tersedia pada ${tanggalID(tanggal)}. Pilih tanggal lain.`,
          actionText: 'Lihat tanggal berikutnya', onAction: () => { const d = new Date(tanggal); d.setDate(d.getDate() + 1); go(`#/jadwal/${lap.id_lapangan}?tanggal=${isoDate(d)}`); }
        });
      }
      const grid = el('div', { class: 'slots', role: 'group', 'aria-label': 'Slot jam' }, currentSlots.map((s) => el('button', {
        class: 'slot', type: 'button', disabled: !s.dapat_dipilih, 'aria-pressed': 'false', 'data-jam': s.jam_mulai,
        onclick: () => onSlotClick(s)
      }, el('b', { text: `${s.jam_mulai}–${s.jam_selesai}` }), el('span', { text: s.status }))));
      tulisJudulJam();
      slotBox.replaceChildren(
        el('div', { class: 'section-heading', style: 'margin-bottom:8px;' },
          el('span', { class: 'step-badge', text: 'Langkah 3' }),
          judulJam,
          ketJam
        ),
        durasiWrap,
        grid,
        el('div', { class: 'legend' }, el('span', { text: '▢ Tersedia' }), el('span', { text: '▨ Terisi / Lewat (tidak dapat dipilih)' }), el('span', { text: '■ Dipilih (bisa beberapa jam berurutan)' })));
    } catch (e) {
      if (e.status === 422) return StateView.empty(slotBox, { title: 'Tanggal tidak dapat dipilih', text: Object.values(e.fields)[0] || e.message, actionText: 'Kembali ke hari ini', onAction: () => go(`#/jadwal/${lap.id_lapangan}`) });
      StateView.error(slotBox, { message: e.message, onRetry: loadSlots });
    } finally {
      slotBox.inert = false;
    }
  };
  await loadSlots();
}

// ================================================================= P03 Form Reservasi
function createQrisBarcodeSvg() {
  const wrap = el('div', { class: 'qris-svg-frame' });
  wrap.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 220" width="210" height="210" role="img" aria-label="Kode QRIS Sehat Kuy Reserve">
    <rect width="220" height="220" rx="12" fill="#FFFFFF"/>
    <!-- Finder pattern kiri atas -->
    <rect x="14" y="14" width="54" height="54" rx="6" fill="#0F172A"/>
    <rect x="22" y="22" width="38" height="38" rx="3" fill="#FFFFFF"/>
    <rect x="30" y="30" width="22" height="22" rx="2" fill="#0F172A"/>
    <!-- Finder pattern kanan atas -->
    <rect x="152" y="14" width="54" height="54" rx="6" fill="#0F172A"/>
    <rect x="160" y="22" width="38" height="38" rx="3" fill="#FFFFFF"/>
    <rect x="168" y="30" width="22" height="22" rx="2" fill="#0F172A"/>
    <!-- Finder pattern kiri bawah -->
    <rect x="14" y="152" width="54" height="54" rx="6" fill="#0F172A"/>
    <rect x="22" y="160" width="38" height="38" rx="3" fill="#FFFFFF"/>
    <rect x="30" y="168" width="22" height="22" rx="2" fill="#0F172A"/>
    <!-- Timing & Data Modules -->
    <g fill="#0F172A">
      <rect x="76" y="16" width="8" height="8"/><rect x="92" y="16" width="16" height="8"/><rect x="116" y="16" width="8" height="8"/><rect x="132" y="16" width="12" height="8"/>
      <rect x="76" y="32" width="16" height="8"/><rect x="100" y="32" width="8" height="16"/><rect x="116" y="32" width="16" height="8"/><rect x="136" y="32" width="8" height="16"/>
      <rect x="76" y="48" width="8" height="16"/><rect x="92" y="48" width="8" height="8"/><rect x="116" y="48" width="8" height="16"/><rect x="132" y="56" width="12" height="8"/>
      <rect x="16" y="76" width="16" height="8"/><rect x="40" y="76" width="8" height="16"/><rect x="56" y="76" width="16" height="8"/><rect x="80" y="76" width="8" height="8"/>
      <rect x="132" y="76" width="16" height="8"/><rect x="156" y="76" width="8" height="16"/><rect x="172" y="76" width="16" height="8"/><rect x="196" y="76" width="8" height="16"/>
      <rect x="16" y="92" width="8" height="16"/><rect x="32" y="100" width="16" height="8"/><rect x="56" y="92" width="8" height="16"/><rect x="72" y="92" width="8" height="8"/>
      <rect x="140" y="92" width="8" height="16"/><rect x="164" y="96" width="16" height="8"/><rect x="188" y="96" width="16" height="8"/>
      <rect x="16" y="116" width="16" height="8"/><rect x="40" y="116" width="8" height="16"/><rect x="56" y="124" width="16" height="8"/><rect x="76" y="116" width="8" height="16"/>
      <rect x="140" y="116" width="16" height="8"/><rect x="164" y="116" width="8" height="16"/><rect x="180" y="124" width="24" height="8"/>
      <rect x="16" y="136" width="8" height="8"/><rect x="32" y="136" width="16" height="8"/><rect x="56" y="136" width="8" height="8"/><rect x="72" y="136" width="16" height="8"/>
      <rect x="100" y="136" width="16" height="8"/><rect x="124" y="136" width="8" height="16"/><rect x="140" y="136" width="16" height="8"/><rect x="168" y="136" width="16" height="8"/><rect x="192" y="136" width="12" height="16"/>
      <rect x="76" y="152" width="16" height="8"/><rect x="100" y="152" width="8" height="16"/><rect x="116" y="152" width="16" height="8"/><rect x="140" y="152" width="8" height="16"/>
      <rect x="156" y="152" width="16" height="16"/><rect x="180" y="152" width="8" height="8"/><rect x="196" y="160" width="8" height="16"/>
      <rect x="76" y="168" width="8" height="16"/><rect x="92" y="176" width="16" height="8"/><rect x="116" y="168" width="8" height="16"/><rect x="132" y="176" width="16" height="8"/>
      <rect x="156" y="176" width="8" height="16"/><rect x="172" y="168" width="16" height="8"/><rect x="188" y="180" width="16" height="8"/>
      <rect x="76" y="192" width="16" height="12"/><rect x="100" y="192" width="16" height="8"/><rect x="124" y="192" width="8" height="12"/><rect x="140" y="196" width="16" height="8"/>
      <rect x="164" y="192" width="16" height="12"/><rect x="188" y="196" width="16" height="8"/>
    </g>
    <!-- Center Badge QRIS -->
    <rect x="84" y="88" width="52" height="40" rx="8" fill="#0D7A54" stroke="#FFFFFF" stroke-width="3"/>
    <text x="110" y="107" text-anchor="middle" fill="#FFFFFF" font-family="sans-serif" font-weight="800" font-size="12">QRIS</text>
    <text x="110" y="120" text-anchor="middle" fill="#A7F3D0" font-family="sans-serif" font-weight="700" font-size="8">SEHAT KUY</text>
  </svg>`;
  return wrap;
}

function pageForm() {
  const lock = store.get('skr_lock');
  if (!lock) {
    return StateView.empty(app, { title: 'Belum ada slot yang dipilih', text: 'Pilih lapangan dan slot jam terlebih dahulu.', actionText: 'Cek Jadwal', onAction: () => go('#/jadwal') });
  }
  let req = store.get('skr_req');
  if (!req) { req = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)); store.set('skr_req', req); }
  const saved = store.get('skr_form') || {};
  let current = lock;
  let expired = false;
  let skemaBayar = saved.skema_bayar || 'DP50'; // 'DP50' (Minimal 50%) | 'LUNAS' (100%)
  let metodeBayar = saved.metode_bayar || ''; // '' (belum dipilih) | 'QRIS' | 'TRANSFER'
  let bankDipilih = saved.bank || 'BCA';

  const BANKS = [
    { kode: 'BCA', nama: 'Bank BCA', norek: '8420-9912-34', an: 'PT Sehat Kuy Gelanggang Nusantara' },
    { kode: 'BRI', nama: 'Bank BRI', norek: '0142-01-009821-50-7', an: 'PT Sehat Kuy Gelanggang Nusantara' },
    { kode: 'Mandiri', nama: 'Bank Mandiri', norek: '137-00-8891234-5', an: 'PT Sehat Kuy Gelanggang Nusantara' },
    { kode: 'BNI', nama: 'Bank BNI', norek: '0981-2345-67', an: 'PT Sehat Kuy Gelanggang Nusantara' },
  ];

  const getTagihan = (total = current.total_harga) => {
    const bayarSekarang = skemaBayar === 'LUNAS' ? total : Math.round(total * 0.5);
    const sisaLokasi = total - bayarSekarang;
    const labelSkema = skemaBayar === 'LUNAS' ? 'Bayar Lunas (100%)' : 'DP 50%';
    return { bayarSekarang, sisaLokasi, labelSkema };
  };

  const durasi = el('select', { name: 'durasi_jam' });
  const fillDurasi = () => {
    const maks = Math.max(current.maks_durasi_tersedia || 1, current.durasi_jam);
    durasi.replaceChildren(...Array.from({ length: maks }, (_, i) => i + 1).map((n) => {
      const [h] = current.jam_mulai.split(':').map(Number);
      return el('option', { value: n, selected: n === current.durasi_jam, text: `${n} jam (${current.jam_mulai}–${String(h + n).padStart(2, '0')}:00)` });
    }));
  };
  fillDurasi();

  // Komponen Pembayaran (Minimal DP 50% atau Lunas 100%)
  const summaryLabelEl = el('span', { text: 'Tagihan DP 50%' });
  const dpNominalEl = el('strong', { class: 'dp-amount-highlight' });
  const sisaNominalEl = el('span', { class: 'dp-sisa-amount' });
  const qrisNominalBadge = el('div', { class: 'qris-amount-pill' });
  const bankNominalLabel = el('span', { text: 'Nominal Transfer (DP 50%):' });
  const bankNominalBadge = el('strong', { class: 'bank-dp-nominal' });
  const bankHintEl = el('p', { class: 'bank-transfer-hint' });
  const confirmTextEl = el('span');

  const btnSkemaDp = el('button', {
    type: 'button',
    class: 'payment-scheme-btn',
    onclick: () => setSkema('DP50')
  });
  const btnSkemaLunas = el('button', {
    type: 'button',
    class: 'payment-scheme-btn',
    onclick: () => setSkema('LUNAS')
  });

  const emptyMethodPrompt = el('div', { class: 'payment-empty-prompt' },
    el('b', { text: 'Belum ada metode pembayaran yang dipilih' }),
    el('p', { class: 'muted', text: 'Silakan klik salah satu metode di atas (QRIS atau Transfer Bank) untuk menampilkan barcode QRIS atau nomor rekening tujuan.' })
  );

  const qrisPanel = el('div', { class: 'payment-detail-panel qris-panel', hidden: true },
    el('div', { class: 'qris-card-box' },
      el('div', { class: 'qris-header-bar' },
        el('div', { class: 'qris-logo-text' },
          el('b', { text: 'QRIS' }),
          el('small', { text: 'QR Code Standar Pembayaran Nasional' })
        ),
        el('span', { class: 'qris-gpn-pill', text: 'GPN · Instant' })
      ),
      el('div', { class: 'qris-merchant-info' },
        el('div', { class: 'qris-merchant-name', text: 'SEHAT KUY RESERVE OFFICIAL' }),
        el('div', { class: 'qris-nmid', text: 'NMID: ID2026081234567 · Terminal: A01' })
      ),
      createQrisBarcodeSvg(),
      qrisNominalBadge,
      el('p', { class: 'qris-scan-hint', text: 'Scan kode QR di atas menggunakan GoPay, OVO, DANA, ShopeePay, LinkAja, atau Mobile Banking (BCA, Livin Mandiri, BRImo, BNI Mobile).' })
    )
  );

  const bankInfoBox = el('div', { class: 'bank-account-card' });
  const bankTabs = el('div', { class: 'bank-tabs' });

  const renderBankDetail = () => {
    const b = BANKS.find((x) => x.kode === bankDipilih) || BANKS[0];
    const { bayarSekarang, labelSkema } = getTagihan();
    bankTabs.replaceChildren(...BANKS.map((item) =>
      el('button', {
        type: 'button',
        class: `bank-tab-btn ${item.kode === bankDipilih ? 'active' : ''}`,
        onclick: () => {
          bankDipilih = item.kode;
          simpanForm();
          renderBankDetail();
        }
      }, item.kode)
    ));
    bankNominalLabel.textContent = `Nominal Transfer (${labelSkema}):`;
    bankNominalBadge.textContent = rupiah(bayarSekarang);
    bankHintEl.textContent = skemaBayar === 'LUNAS'
      ? 'Pastikan nominal transfer sesuai dengan total pelunasan 100%. Anda tidak perlu membayar lagi di lokasi GOR.'
      : 'Pastikan nominal transfer sesuai dengan tagihan DP 50%. Sisa 50% dilunasi di lokasi GOR sebelum bermain.';
    bankInfoBox.replaceChildren(
      el('div', { class: 'bank-account-top' },
        el('div', {},
          el('span', { class: 'bank-label-sm', text: b.nama }),
          el('div', { class: 'bank-norek-num', text: b.norek }),
          el('div', { class: 'bank-an-text', text: `a.n. ${b.an}` })
        ),
        el('button', {
          type: 'button',
          class: 'btn btn-secondary btn-copy-sm',
          text: 'Salin No. Rek',
          onclick: async () => {
            try {
              await navigator.clipboard.writeText(b.norek.replace(/-/g, ''));
              toast('success', `Nomor rekening ${b.kode} disalin!`);
            } catch {
              toast('info', `No. Rekening ${b.kode}: ${b.norek}`);
            }
          }
        })
      ),
      el('div', { class: 'bank-nominal-row' },
        bankNominalLabel,
        bankNominalBadge
      ),
      bankHintEl
    );
  };

  const bankPanel = el('div', { class: 'payment-detail-panel bank-panel', hidden: true },
    el('div', { class: 'bank-picker-label', text: 'Pilih Bank Tujuan Transfer:' }),
    bankTabs,
    bankInfoBox
  );

  const btnTabQris = el('button', {
    type: 'button',
    class: 'payment-method-tab',
    onclick: () => setMetode('QRIS')
  },
    el('span', { class: 'pm-tab-badge', text: 'QR' }),
    el('div', { class: 'pm-tab-text' },
      el('b', { text: 'QRIS (Scan Barcode)' }),
      el('small', { text: 'E-Wallet & M-Banking Instan' })
    )
  );

  const btnTabBank = el('button', {
    type: 'button',
    class: 'payment-method-tab',
    onclick: () => setMetode('TRANSFER')
  },
    el('span', { class: 'pm-tab-badge', text: 'TF' }),
    el('div', { class: 'pm-tab-text' },
      el('b', { text: 'Transfer Bank' }),
      el('small', { text: 'BCA · BRI · Mandiri · BNI' })
    )
  );

  const checkSudahBayar = el('input', { type: 'checkbox', id: 'f-konfirmasi-dp', checked: false });
  const confirmWrap = el('label', { class: 'payment-confirm-check', for: 'f-konfirmasi-dp', hidden: true },
    checkSudahBayar,
    confirmTextEl
  );

  const paymentSection = el('div', { class: 'payment-dp-section' },
    el('div', { class: 'payment-dp-header' },
      el('div', {},
        el('span', { class: 'payment-dp-pill', text: 'MINIMAL DP 50% / BISA LUNAS' }),
        el('h3', { text: 'Opsi & Metode Pembayaran Reservasi' }),
        el('p', { class: 'muted', text: 'Pilih nominal pembayaran (minimal DP 50% atau langsung Lunas 100%), lalu pilih metode pembayaran di bawah ini.' })
      ),
      el('div', { class: 'payment-dp-summary-badge' },
        summaryLabelEl,
        dpNominalEl,
        sisaNominalEl
      )
    ),
    el('div', { class: 'payment-scheme-group' },
      el('div', { class: 'payment-sub-label', text: '1. Pilih Nominal Pembayaran:' }),
      el('div', { class: 'payment-scheme-grid', role: 'radiogroup', 'aria-label': 'Pilihan nominal pembayaran' },
        btnSkemaDp,
        btnSkemaLunas
      )
    ),
    el('div', { class: 'payment-method-group' },
      el('div', { class: 'payment-sub-label', text: '2. Pilih Metode Pembayaran (QRIS / Transfer Bank):' }),
      el('div', { class: 'payment-method-tabs', role: 'tablist', 'aria-label': 'Pilih metode pembayaran' },
        btnTabQris,
        btnTabBank
      )
    ),
    emptyMethodPrompt,
    qrisPanel,
    bankPanel,
    confirmWrap
  );

  function setSkema(s) {
    skemaBayar = s;
    renderRingkas();
    simpanForm();
  }

  function setMetode(m) {
    metodeBayar = m;
    const belumPilih = !m;
    btnTabQris.classList.toggle('active', m === 'QRIS');
    btnTabBank.classList.toggle('active', m === 'TRANSFER');
    emptyMethodPrompt.hidden = !belumPilih;
    qrisPanel.hidden = m !== 'QRIS';
    bankPanel.hidden = m !== 'TRANSFER';
    confirmWrap.hidden = belumPilih;
    simpanForm();
  }

  function updatePaymentNumbers() {
    const total = current.total_harga;
    const dp50 = Math.round(total * 0.5);
    const { bayarSekarang, sisaLokasi, labelSkema } = getTagihan(total);

    btnSkemaDp.classList.toggle('active', skemaBayar === 'DP50');
    btnSkemaDp.replaceChildren(
      el('div', { class: 'scheme-top' },
        el('b', { text: 'DP 50% (Minimal)' }),
        el('span', { class: 'scheme-tag', text: '50%' })
      ),
      el('div', { class: 'scheme-price', text: rupiah(dp50) }),
      el('small', { text: `Sisa ${rupiah(total - dp50)} bayar di lokasi` })
    );

    btnSkemaLunas.classList.toggle('active', skemaBayar === 'LUNAS');
    btnSkemaLunas.replaceChildren(
      el('div', { class: 'scheme-top' },
        el('b', { text: 'Bayar Lunas 100%' }),
        el('span', { class: 'scheme-tag lunas', text: '100%' })
      ),
      el('div', { class: 'scheme-price', text: rupiah(total) }),
      el('small', { text: 'Tanpa sisa tagihan di lokasi GOR' })
    );

    summaryLabelEl.textContent = `Tagihan ${labelSkema}`;
    dpNominalEl.textContent = rupiah(bayarSekarang);
    sisaNominalEl.textContent = sisaLokasi > 0
      ? `Sisa pelunasan di lokasi: ${rupiah(sisaLokasi)}`
      : 'Lunas 100% (Tidak ada sisa di lokasi)';
    qrisNominalBadge.textContent = `Total Scan ${labelSkema}: ${rupiah(bayarSekarang)}`;
    confirmTextEl.textContent = `Saya sudah melakukan pembayaran ${labelSkema} sebesar ${rupiah(bayarSekarang)} melalui metode di atas.`;
    renderBankDetail();
  }

  const namaVal = saved.nama_pemesan || (currentUser ? currentUser.nama : '');
  // Saat login, nomor mengikuti akun agar reservasi pasti muncul di Riwayat
  const waVal = currentUser ? currentUser.no_whatsapp : (saved.no_whatsapp || '');
  const form = el('form', { novalidate: true, id: 'form-reservasi' },
    currentUser ? el('div', { class: 'logged-in-badge-banner' }, el('span', { text: `Akun Terverifikasi: ${currentUser.nama} · ${currentUser.no_whatsapp}` })) : null,
    field('nama_pemesan', 'Nama pemesan', { required: true, attrs: { autocomplete: 'name', maxlength: 60, value: namaVal } }),
    field('no_whatsapp', 'Nomor WhatsApp', { required: true, help: currentUser ? 'Mengikuti nomor akun Anda.' : 'Contoh 081234567890.', attrs: { inputmode: 'tel', autocomplete: 'tel', maxlength: 16, value: waVal, readonly: !!currentUser } }),
    field('durasi_jam', 'Durasi', { required: true, control: durasi, help: 'Pilihan mengikuti slot berurutan yang masih tersedia (maks. 3 jam).' }),
    field('catatan', 'Catatan', { control: el('textarea', { name: 'catatan', maxlength: 200, placeholder: 'Contoh: butuh rompi tim' }, saved.catatan || '') }),
    paymentSection);
  const banner = el('div', { id: 'form-banner' });
  const kirim = el('button', { class: 'btn btn-primary', type: 'submit', form: 'form-reservasi', text: 'Konfirmasi Pembayaran & Kirim Reservasi', id: 'btn-kirim' });
  const ubah = el('button', { class: 'btn btn-secondary', type: 'button', text: 'Ubah Slot' });
  const timerEl = el('div', { class: 'timer', 'aria-live': 'off' });
  const ringkas = el('div');

  const simpanForm = () => {
    const fd = new FormData(form);
    store.set('skr_form', {
      nama_pemesan: fd.get('nama_pemesan'),
      no_whatsapp: fd.get('no_whatsapp'),
      catatan: fd.get('catatan'),
      skema_bayar: skemaBayar,
      metode_bayar: metodeBayar,
      bank: bankDipilih,
    });
  };

  const renderRingkas = () => {
    const { bayarSekarang, sisaLokasi, labelSkema } = getTagihan();
    updatePaymentNumbers();
    ringkas.replaceChildren(el('dl', {},
      el('dt', { text: 'Lapangan' }), el('dd', { text: current.sub_lapangan ? `${current.venue_nama || getVenueName(current.nama_lapangan)} · ${current.sub_lapangan}` : current.nama_lapangan }),
      el('dt', { text: 'Tanggal' }), el('dd', { text: tanggalID(current.tanggal) }),
      el('dt', { text: 'Jam' }), el('dd', { text: `${current.jam_mulai}–${current.jam_selesai}` }),
      el('dt', { text: 'Total Sewa' }), el('dd', { text: rupiah(current.total_harga) }),
      el('dt', { text: `Dibayar (${labelSkema})` }), el('dd', { style: 'color:var(--pitch-dark);font-weight:800;', text: rupiah(bayarSekarang) }),
      el('dt', { text: 'Sisa di Lokasi' }), el('dd', { class: 'muted', text: sisaLokasi > 0 ? rupiah(sisaLokasi) : 'Rp 0 (Lunas)' })));
  };
  setMetode(metodeBayar);
  renderRingkas();

  app.replaceChildren(
    el('div', { class: 'crumb' }, el('a', { href: '#/', text: 'Beranda' }), ' › ', el('a', { href: `#/jadwal/${lock.id_lapangan}?tanggal=${lock.tanggal}`, text: 'Jadwal' }), ' › Form Reservasi'),
    el('div', { class: 'page-head' }, el('h1', { text: 'Isi Data Reservasi' }), el('span', { class: 'muted', text: 'Langkah 2 dari 3' })),
    banner,
    el('div', { class: 'two-col' },
      el('section', { class: 'card' }, form, el('div', { class: 'chips' }, kirim, ubah)),
      el('aside', { class: 'card summary' }, el('h3', { text: 'Ringkasan Slot' }), ringkas,
        el('p', { class: 'muted', style: 'margin:8px 0 0;font-size:13px', text: 'Slot ditahan untuk Anda' }), timerEl)));

  const lepasKeJadwal = () => go(`#/jadwal/${current.id_lapangan}?tanggal=${current.tanggal}`);
  const showConflict = (message) => {
    expired = true;
    kirim.hidden = true; // slot sudah dilepas: satu-satunya aksi yang masuk akal adalah memilih slot lain
    timerEl.textContent = 'Dilepas';
    store.del('skr_lock');
    banner.replaceChildren(el('div', { class: 'banner danger', role: 'alert' },
      el('span', { class: 'grow', text: `${message} Data yang Anda isi tetap tersimpan.` }),
      el('button', { class: 'btn btn-danger solid', type: 'button', text: 'Pilih Slot Lain', onclick: lepasKeJadwal })));
  };
  const tick = () => {
    if (expired) return;
    const sisa = Math.max(0, Math.round((current.berlaku_detik * 1000 - (Date.now() - current.diterima)) / 1000));
    timerEl.textContent = `Sisa ${String(Math.floor(sisa / 60)).padStart(2, '0')}:${String(sisa % 60).padStart(2, '0')}`;
    if (sisa === 0) showConflict('Waktu penahanan slot habis.');
  };
  tick();
  const iv = setInterval(tick, 1000);
  cleanup = () => clearInterval(iv);

  form.addEventListener('input', simpanForm);
  durasi.addEventListener('change', async () => {
    const n = Number(durasi.value);
    durasi.disabled = true;
    try {
      const res = await api.lock({ id_lapangan: current.id_lapangan, tanggal: current.tanggal, jam_mulai: current.jam_mulai, durasi_jam: n, ganti_token: current.lock_token });
      current = {
        ...current,
        ...res.data,
        diterima: Date.now()
      };
      store.set('skr_lock', current);
      renderRingkas(); fillDurasi();
      toast('success', `Slot ${current.jam_mulai}–${current.jam_selesai} ditahan 10 menit.`);
    } catch (e) {
      toast('error', e.message);
      durasi.value = String(current.durasi_jam); // kunci lama tetap berlaku (transaksi di server dibatalkan)
    } finally {
      durasi.disabled = false;
    }
  });
  ubah.addEventListener('click', async () => {
    try { await api.unlock(current.lock_token); } catch { /* kunci tetap kedaluwarsa otomatis */ }
    store.del('skr_lock');
    lepasKeJadwal();
  });

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (expired) return;
    if (!metodeBayar) {
      toast('error', 'Silakan pilih metode pembayaran (QRIS atau Transfer Bank) terlebih dahulu.');
      return;
    }
    if (!checkSudahBayar.checked) {
      toast('error', 'Centang konfirmasi bahwa Anda sudah melakukan pembayaran terlebih dahulu.');
      return;
    }
    const fd = new FormData(form);
    const infoBayar = `[${skemaBayar === 'LUNAS' ? 'Lunas 100%' : 'DP 50%'} · ${metodeBayar === 'QRIS' ? 'QRIS' : `Transfer ${bankDipilih}`}]`;
    const rawCatatan = String(fd.get('catatan') || '').trim();
    const catatanGabung = rawCatatan ? `${infoBayar} ${rawCatatan}`.slice(0, 200) : infoBayar;
    const body = {
      lock_token: current.lock_token, nama_pemesan: String(fd.get('nama_pemesan')).trim(),
      no_whatsapp: String(fd.get('no_whatsapp')).trim(), catatan: catatanGabung, request_id: req
    };
    // Validasi sisi klien hanya membantu pengguna; server tetap memvalidasi ulang.
    const errs = {};
    if (body.nama_pemesan.length < 3) errs.nama_pemesan = 'Nama minimal 3 huruf.';
    if (!/^(\+?62|0)8[\d\s-]{8,13}$/.test(body.no_whatsapp)) errs.no_whatsapp = 'Nomor WhatsApp harus diawali 08 dan berisi 10–13 digit, contoh 081234567890.';
    if (showFieldErrors(form, errs)) return;
    clearFieldErrors(form);
    banner.replaceChildren();
    withBusy(kirim, 'Memproses…', async () => {
      try {
        const res = await api.buatReservasi(body);
        clearInterval(iv);
        ['skr_lock', 'skr_form', 'skr_req'].forEach((k) => store.del(k));
        store.set('skr_wa', res.data.no_whatsapp);
        const { bayarSekarang, sisaLokasi, labelSkema } = getTagihan(res.data.total_harga);
        store.set('skr_last', {
          ...res.data,
          sub_lapangan: current.sub_lapangan,
          skema_bayar: labelSkema,
          metode_dp: metodeBayar === 'QRIS' ? 'QRIS (Instant Scan)' : `Transfer Bank ${bankDipilih}`,
          dp_dibayar: bayarSekarang,
          sisa_bayar: sisaLokasi,
        });
        toast('success', res.message);
        go(`#/konfirmasi/${encodeURIComponent(res.data.kode_reservasi)}`);
      } catch (e) {
        if (e.status === 422) return showFieldErrors(form, e.fields);
        if (e.status === 409) return showConflict(e.message);
        banner.replaceChildren(el('div', { class: 'banner danger', role: 'alert' },
          el('span', { class: 'grow', text: `${e.message} Data Anda tidak hilang.` }),
          el('button', { class: 'btn btn-secondary', type: 'button', text: 'Coba Lagi', onclick: () => form.requestSubmit() })));
      }
    });
  });
}

// ================================================================= P04 Konfirmasi Reservasi
async function pageKonfirmasi(kode) {
  const wa = store.get('skr_wa');
  const box = el('div');
  app.replaceChildren(box);
  const render = (r) => {
    const salin = el('button', {
      class: 'btn btn-secondary btn-copy', type: 'button', text: 'Salin Kode', onclick: async () => {
        try { await navigator.clipboard.writeText(r.kode_reservasi); toast('success', `Kode disalin: ${r.kode_reservasi}`); }
        catch { const s = window.getSelection(); const rg = document.createRange(); rg.selectNodeContents(kodeEl); s.removeAllRanges(); s.addRange(rg); toast('info', 'Tekan Ctrl+C untuk menyalin kode.'); }
      }
    });
    const kodeEl = el('span', { class: 'kode', text: r.kode_reservasi });
    const skemaTxt = (last && last.skema_bayar) ? last.skema_bayar : 'DP 50%';
    const dibayarNum = (last && typeof last.dp_dibayar === 'number') ? last.dp_dibayar : Math.round(r.total_harga * 0.5);
    const sisaNum = (last && typeof last.sisa_bayar === 'number') ? last.sisa_bayar : (r.total_harga - dibayarNum);
    box.replaceChildren(el('section', { class: 'card confirmation-card', style: 'max-width:640px;margin:0 auto' },
      el('div', { class: 'confirmation-badge-pill', text: 'Langkah 3 dari 3' }),
      el('h1', { text: 'Reservasi Terkirim' }),
      el('p', { class: 'muted', text: 'Reservasi Anda menunggu verifikasi admin. Simpan Kode Reservasi berikut untuk mengecek status.' }),
      el('div', { class: 'banner info booking-code-box' },
        el('div', { class: 'grow' },
          el('div', { class: 'booking-code-meta', text: 'Kode Reservasi' }),
          kodeEl
        ),
        salin
      ),
      el('div', { class: 'summary confirmation-summary-box' }, el('dl', {},
        el('dt', { text: 'Status' }), el('dd', {}, StatusBadge(r.status)),
        el('dt', { text: 'Lapangan' }), el('dd', { text: (last && last.sub_lapangan) ? `${getVenueName(r.lapangan.nama_lapangan)} · ${last.sub_lapangan}` : r.lapangan.nama_lapangan }),
        el('dt', { text: 'Tanggal' }), el('dd', { text: tanggalID(r.tanggal) }),
        el('dt', { text: 'Jam' }), el('dd', { text: `${r.jam_mulai}–${r.jam_selesai}` }),
        el('dt', { text: 'Pemesan' }), el('dd', { text: `${r.nama_pemesan} · ${r.no_whatsapp}` }),
        el('dt', { text: 'Metode Pembayaran' }), el('dd', { text: (last && last.metode_dp) ? `${last.metode_dp} · ${skemaTxt}` : 'QRIS / Transfer Bank' }),
        el('dt', { text: `Dibayar (${skemaTxt})` }), el('dd', { style: 'color:#0D7A54;', text: rupiah(dibayarNum) }),
        el('dt', { text: 'Sisa Pelunasan di Lokasi' }), el('dd', { text: sisaNum > 0 ? rupiah(sisaNum) : 'Rp 0 (Sudah Lunas)' }),
        el('dt', { text: 'Total Sewa' }), el('dd', { class: 'total-price', text: rupiah(r.total_harga) }))),
      el('div', { class: 'chips confirmation-actions' },
        el('a', { class: 'btn btn-primary', href: '#/riwayat', text: 'Lihat Riwayat Reservasi' }),
        el('a', { class: 'btn btn-secondary', href: '#/', text: 'Kembali ke Beranda' }))));
  };
  const last = store.get('skr_last');
  if (last && last.kode_reservasi === kode) render(last);
  if (!wa) {
    if (!last) StateView.empty(box, { title: 'Detail reservasi tidak tersedia', text: 'Masuk ke akun Anda lalu buka Riwayat Reservasi.', actionText: 'Buka Riwayat Reservasi', onAction: () => go('#/riwayat') });
    return;
  }
  if (!last) StateView.loading(box, 'Memuat detail reservasi…');
  try {
    render((await api.detailReservasi(kode, wa)).data);
  } catch (e) {
    if (!last) StateView.error(box, { message: e.message, onRetry: () => pageKonfirmasi(kode) });
  }
}

// ================================================================= P05 Riwayat Reservasi
function showRiwayatPreviewModal(r) {
  const existing = document.getElementById('riwayat-preview-overlay');
  if (existing) existing.remove();

  const photo = COURT_IMAGES[r.lapangan.jenis_olahraga] || 'assets/img/futsal.jpg';
  const venueName = getVenueName(r.lapangan.nama_lapangan);
  const dpEst = Math.round(r.total_harga * 0.5);

  const overlay = el('div', { id: 'riwayat-preview-overlay', class: 'user-modal-overlay' });
  const close = () => overlay.remove();

  const statusNoteText = {
    'Pending Approval': 'Menunggu verifikasi petugas GOR. Tunjukkan e-voucher ini saat datang ke lokasi.',
    'Disetujui': 'Reservasi telah disetujui. Silakan datang 15 menit sebelum jadwal bermain dan tunjukkan kode ini kepada petugas.',
    'Ditolak': `Reservasi ditolak oleh pengelola.${r.alasan_tolak ? ` Alasan: ${r.alasan_tolak}` : ''}`,
    'Dibatalkan': 'Reservasi ini telah dibatalkan dan slot sudah tidak aktif.',
  }[r.status] || '';

  const modal = el('div', { class: 'user-modal-card riwayat-preview-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': `Preview Reservasi ${r.kode_reservasi}` },
    el('div', { class: 'preview-ticket-banner' },
      el('img', { src: photo, alt: venueName, class: 'preview-ticket-img' }),
      el('div', { class: 'preview-ticket-overlay' }),
      el('button', { class: 'modal-close-btn preview-close-btn', type: 'button', text: '✕', 'aria-label': 'Tutup preview', onclick: close }),
      el('div', { class: 'preview-ticket-head-info' },
        el('span', { class: 'preview-sport-pill', text: r.lapangan.jenis_olahraga }),
        el('h2', { text: venueName }),
        el('span', { class: 'preview-sub-date', text: `${tanggalID(r.tanggal)} · ${r.jam_mulai}–${r.jam_selesai} WIB (${r.durasi_jam} Jam)` })
      )
    ),
    el('div', { class: 'preview-ticket-body' },
      el('div', { class: 'preview-code-bar' },
        el('div', {},
          el('span', { class: 'preview-code-label', text: 'KODE E-VOUCHER RESERVASI' }),
          el('div', { class: 'preview-code-val', text: r.kode_reservasi })
        ),
        el('div', { class: 'preview-code-actions' },
          StatusBadge(r.status),
          el('button', {
            type: 'button',
            class: 'btn btn-secondary btn-copy-sm',
            text: 'Salin Kode',
            onclick: async () => {
              try {
                await navigator.clipboard.writeText(r.kode_reservasi);
                toast('success', `Kode ${r.kode_reservasi} disalin!`);
              } catch {
                toast('info', `Kode Reservasi: ${r.kode_reservasi}`);
              }
            }
          })
        )
      ),
      el('div', { class: `preview-status-callout status-${r.status.toLowerCase().replace(/\s+/g, '-')}` },
        el('span', { text: statusNoteText })
      ),
      el('div', { class: 'preview-detail-grid' },
        el('div', { class: 'preview-detail-item' },
          el('span', { class: 'preview-label', text: 'Nama Pemesan' }),
          el('b', { text: r.nama_pemesan })
        ),
        el('div', { class: 'preview-detail-item' },
          el('span', { class: 'preview-label', text: 'Nomor WhatsApp' }),
          el('b', { text: r.no_whatsapp })
        ),
        el('div', { class: 'preview-detail-item' },
          el('span', { class: 'preview-label', text: 'Tanggal Main' }),
          el('b', { text: tanggalID(r.tanggal) })
        ),
        el('div', { class: 'preview-detail-item' },
          el('span', { class: 'preview-label', text: 'Jam & Durasi' }),
          el('b', { text: `${r.jam_mulai}–${r.jam_selesai} WIB (${r.durasi_jam} Jam)` })
        ),
        el('div', { class: 'preview-detail-item' },
          el('span', { class: 'preview-label', text: 'Waktu Pengajuan' }),
          el('b', { text: r.dibuat_pada || '–' })
        ),
        el('div', { class: 'preview-detail-item' },
          el('span', { class: 'preview-label', text: 'Waktu Verifikasi' }),
          el('b', { text: r.diverifikasi_pada || 'Menunggu Verifikasi' })
        ),
        r.catatan ? el('div', { class: 'preview-detail-item full' },
          el('span', { class: 'preview-label', text: 'Catatan Pemesan' }),
          el('b', { text: r.catatan })
        ) : null
      ),
      el('div', { class: 'preview-payment-box' },
        el('div', { class: 'preview-pay-row' },
          el('span', { text: 'Total Tarif Sewa Lapangan' }),
          el('b', { text: rupiah(r.total_harga) })
        ),
        el('div', { class: 'preview-pay-row' },
          el('span', { text: 'Minimal DP (50%) / Pembayaran Awal' }),
          el('b', { style: 'color:var(--pitch-dark)', text: `Min. ${rupiah(dpEst)} (QRIS / Transfer)` })
        )
      ),
      el('div', { class: 'preview-readonly-note' },
        el('span', { text: '🔒 Data reservasi bersifat final (read-only). Perubahan jadwal atau pembatalan hanya dapat dilakukan melalui konfirmasi pengelola GOR.' })
      ),
      el('div', { class: 'preview-modal-footer' },
        el('button', { type: 'button', class: 'btn btn-secondary', text: 'Cetak / Simpan PDF', onclick: () => window.print() }),
        el('button', { type: 'button', class: 'btn btn-primary', text: 'Tutup Preview', onclick: close })
      )
    )
  );

  overlay.appendChild(modal);
  document.body.appendChild(overlay);
  overlay.onclick = (e) => { if (e.target === overlay) close(); };
}

function pageRiwayat() {
  const hasil = el('div', { id: 'hasil-riwayat' });
  const statsBar = el('div', { class: 'riwayat-stats-bar', hidden: true });
  const filterBar = el('div', { class: 'riwayat-filter-bar', hidden: true });

  app.replaceChildren(
    el('div', { class: 'riwayat-hero-header' },
      el('div', {},
        el('span', { class: 'modal-badge', text: 'E-TICKET & RIWAYAT PEMESANAN' }),
        el('h1', { text: 'Riwayat Reservasi Saya' }),
        el('p', { class: 'muted', style: 'margin:4px 0 0', text: currentUser
          ? `Daftar seluruh reservasi lapangan untuk akun ${currentUser.nama} (${currentUser.no_whatsapp}). Klik "Lihat Preview" untuk melihat detail e-voucher.`
          : 'Riwayat hanya tersedia untuk pengguna yang sudah masuk.' })
      ),
      currentUser ? el('a', { class: 'btn btn-primary', href: '#/jadwal', text: '+ Buat Reservasi Baru' }) : null
    ),
    statsBar,
    filterBar,
    hasil
  );

  const mintaLogin = () => StateView.empty(hasil, {
    title: 'Silakan masuk terlebih dahulu', text: 'Masuk ke akun Anda untuk melihat riwayat reservasi.',
    actionText: 'Masuk', onAction: () => { tujuanLogin = '#/riwayat'; go('#/login'); },
  });
  if (!currentUser) return mintaLogin();

  let allItems = [];
  let statusFilter = '';

  const renderList = () => {
    const filtered = statusFilter ? allItems.filter((x) => x.status === statusFilter) : allItems;
    filterBar.querySelectorAll('.chip').forEach((c) => {
      c.setAttribute('aria-pressed', String(c.dataset.status === statusFilter));
    });
    if (!filtered.length) {
      return StateView.empty(hasil, {
        title: 'Tidak ada reservasi pada status ini',
        text: 'Coba pilih filter status lainnya untuk melihat riwayat Anda.',
        actionText: 'Tampilkan Semua',
        onAction: () => { statusFilter = ''; renderList(); }
      });
    }
    hasil.replaceChildren(el('div', { class: 'riwayat-cards-grid' }, filtered.map((r) => kartuRiwayat(r))));
  };

  const muat = async () => {
    StateView.loading(hasil, 'Memuat riwayat reservasi…');
    try {
      const res = await api.userRiwayat();
      allItems = res.data || [];
      if (!allItems.length) {
        statsBar.hidden = true;
        filterBar.hidden = true;
        return StateView.empty(hasil, { title: 'Belum ada reservasi', text: 'Reservasi yang Anda buat akan muncul di sini.', actionText: 'Cek Jadwal', onAction: () => go('#/jadwal') });
      }

      const counts = {
        total: allItems.length,
        pending: allItems.filter((x) => x.status === 'Pending Approval').length,
        disetujui: allItems.filter((x) => x.status === 'Disetujui').length,
        lainnya: allItems.filter((x) => x.status === 'Ditolak' || x.status === 'Dibatalkan').length,
      };

      statsBar.hidden = false;
      statsBar.replaceChildren(
        el('div', { class: 'riwayat-stat-card' },
          el('span', { class: 'r-stat-label', text: 'Total Reservasi' }),
          el('b', { class: 'r-stat-val', text: String(counts.total) })
        ),
        el('div', { class: 'riwayat-stat-card' },
          el('span', { class: 'r-stat-label', text: 'Menunggu Verifikasi' }),
          el('b', { class: 'r-stat-val amber', text: String(counts.pending) })
        ),
        el('div', { class: 'riwayat-stat-card' },
          el('span', { class: 'r-stat-label', text: 'Jadwal Disetujui' }),
          el('b', { class: 'r-stat-val green', text: String(counts.disetujui) })
        ),
        el('div', { class: 'riwayat-stat-card' },
          el('span', { class: 'r-stat-label', text: 'Ditolak / Riwayat Lalu' }),
          el('b', { class: 'r-stat-val muted', text: String(counts.lainnya) })
        )
      );

      const statuses = [
        ['', `Semua (${allItems.length})`],
        ['Pending Approval', `Pending Approval (${counts.pending})`],
        ['Disetujui', `Disetujui (${counts.disetujui})`],
        ['Ditolak', 'Ditolak'],
        ['Dibatalkan', 'Dibatalkan'],
      ];
      filterBar.hidden = false;
      filterBar.replaceChildren(
        el('div', { class: 'chips' }, statuses.map(([val, label]) =>
          el('button', {
            type: 'button',
            class: 'chip',
            'data-status': val,
            'aria-pressed': String(val === statusFilter),
            text: label,
            onclick: () => { statusFilter = val; renderList(); }
          })
        ))
      );

      renderList();
    } catch (e) {
      if (e.status === 401) { // sesi di server sudah berakhir
        currentUser = null;
        store.del('skr_user');
        updateUserNav();
        return mintaLogin();
      }
      StateView.error(hasil, { message: e.message, onRetry: muat });
    }
  };
  return muat();
}

function kartuRiwayat(r) {
  const photo = COURT_IMAGES[r.lapangan.jenis_olahraga] || 'assets/img/futsal.jpg';
  const venueName = getVenueName(r.lapangan.nama_lapangan);

  const statusDesc = {
    'Pending Approval': 'Menunggu verifikasi admin GOR. Klik Lihat Preview untuk detail e-voucher.',
    'Disetujui': 'Jadwal disetujui! Tunjukkan preview e-voucher ini kepada petugas saat tiba di lokasi.',
    'Ditolak': `Ditolak oleh pengelola: ${r.alasan_tolak || 'Jadwal tidak tersedia.'}`,
    'Dibatalkan': 'Reservasi telah dibatalkan.',
  }[r.status] || '';

  return el('article', { class: 'card riwayat-ticket-card', 'data-kode': r.kode_reservasi },
    el('div', { class: 'riwayat-card-media' },
      el('img', { src: photo, alt: venueName, class: 'riwayat-card-img', loading: 'lazy' }),
      el('span', { class: 'riwayat-sport-tag', text: r.lapangan.jenis_olahraga })
    ),
    el('div', { class: 'riwayat-card-main' },
      el('div', { class: 'riwayat-card-top' },
        el('div', { class: 'riwayat-kode-group' },
          el('span', { class: 'riwayat-kode-pill', text: r.kode_reservasi }),
          el('span', { class: 'riwayat-created-date', text: `Diajukan ${r.dibuat_pada || ''}` })
        ),
        StatusBadge(r.status)
      ),
      el('h3', { class: 'riwayat-venue-title', text: venueName }),
      el('div', { class: 'riwayat-info-pills' },
        el('div', { class: 'r-info-box' },
          el('span', { class: 'r-info-label', text: 'Tanggal Main' }),
          el('b', { text: tanggalID(r.tanggal) })
        ),
        el('div', { class: 'r-info-box' },
          el('span', { class: 'r-info-label', text: 'Jam & Durasi' }),
          el('b', { text: `${r.jam_mulai}–${r.jam_selesai} WIB (${r.durasi_jam} Jam)` })
        ),
        el('div', { class: 'r-info-box' },
          el('span', { class: 'r-info-label', text: 'Pemesan' }),
          el('b', { text: `${r.nama_pemesan}` })
        ),
        el('div', { class: 'r-info-box' },
          el('span', { class: 'r-info-label', text: 'Total Sewa' }),
          el('b', { class: 'r-price-text', text: rupiah(r.total_harga) })
        )
      ),
      el('div', { class: 'riwayat-card-bottom' },
        el('p', { class: `riwayat-status-note ${r.status === 'Ditolak' ? 'is-danger' : ''}`, text: statusDesc }),
        el('div', { class: 'riwayat-actions' },
          el('button', {
            type: 'button',
            class: 'btn btn-primary btn-preview-ticket',
            text: 'Lihat Preview E-Voucher',
            onclick: () => showRiwayatPreviewModal(r)
          })
        )
      )
    )
  );
}

window.addEventListener('hashchange', route);
route();
