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

function pageLogin() {
  if (currentUser) {
    app.replaceChildren(
      el('div', { class: 'card user-login-page-card' },
        el('div', { class: 'modal-badge', text: 'AKUN PENGGUNA' }),
        el('h2', { text: `Halo, ${currentUser.nama}` }),
        el('p', { class: 'muted', text: `Anda sedang login sebagai ${currentUser.username} (${currentUser.email} · ${currentUser.no_whatsapp}).` }),
        el('div', { class: 'chips', style: 'margin-top:20px;' },
          el('a', { class: 'btn btn-primary', href: '#/jadwal', text: 'Mulai Reservasi' }),
          el('a', { class: 'btn btn-secondary', href: '#/riwayat', text: 'Riwayat Reservasi' }),
          el('button', { class: 'btn btn-danger', type: 'button', text: 'Keluar Akun', onclick: handleLogout })
        )
      )
    );
    return;
  }

  const idInput = el('input', { type: 'text', placeholder: 'fajri / fajri@gmail.com / 081234567890', class: 'modal-input' });
  const passInput = el('input', { type: 'password', placeholder: '123456789', class: 'modal-input' });
  const submitBtn = el('button', { class: 'btn btn-primary btn-block', type: 'submit', text: 'Masuk Sekarang' });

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

  const form = el('form', { class: 'modal-form' },
    el('div', { class: 'field' },
      el('label', {}, 'Username / Email / No. WhatsApp', el('span', { class: 'req', text: ' *' })),
      idInput,
      el('span', { class: 'help', text: 'Bisa gunakan username (fajri), gmail (fajri@gmail.com), atau no. WhatsApp (081234567890).' })
    ),
    el('div', { class: 'field' },
      el('label', {}, 'Password', el('span', { class: 'req', text: ' *' })),
      passInput,
      el('span', { class: 'help', text: 'Password default kelompok: 123456789' })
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
    el('div', { class: 'card user-login-page-card' },
      el('div', { class: 'modal-head' },
        el('div', { class: 'modal-badge', text: 'LOGIN PENGGUNA' }),
        el('h2', { text: 'Masuk ke Sehat Kuy Reserve' }),
        el('p', { class: 'muted', text: 'Silakan masuk untuk melakukan reservasi lapangan atau melihat riwayat pemesanan Anda.' })
      ),
      form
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
async function pageBeranda(jenis, root = app) {
  const list = el('div', { class: 'grid grid-3', id: 'daftar-lapangan' });
  const chips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Filter jenis olahraga' });
  root.replaceChildren(
    el('section', { class: 'card hero-card' },
      el('p', { class: 'meta-line', text: 'PLATFORM BOOKING GOR & VENUE OLAHRAGA TERPADU' }),
      el('h1', { text: 'Sewa Lapangan & GOR Olahraga Favoritmu Jadi Lebih Mudah' }),
      el('p', { class: 'muted', text: 'Platform reservasi gelanggang olahraga terpadu. Pilih venue GOR mitra di sekitarmu, tentukan nomor lapangan, cek ketersediaan slot jam secara langsung, dan amankan reservasi tanpa ribet chat WhatsApp!' }),
      el('div', { style: 'display:flex;gap:12px;align-items:center;flex-wrap:wrap;' },
        el('a', { class: 'btn btn-primary', href: '#/jadwal', text: 'Cek Jadwal' }),
        currentUser ? el('a', { class: 'btn btn-secondary', href: '#/riwayat', text: 'Cek Riwayat Reservasi' }) : null),
      el('div', { class: 'platform-features' },
        el('span', { class: 'platform-pill', text: 'Mitra GOR Terverifikasi' }),
        el('span', { class: 'platform-pill', text: 'Slot Real-Time (Anti Bentrok)' }),
        el('span', { class: 'platform-pill', text: 'Bayar Fleksibel di Lokasi' }))),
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

  const durasi = el('select', { name: 'durasi_jam' });
  const fillDurasi = () => {
    const maks = Math.max(current.maks_durasi_tersedia || 1, current.durasi_jam);
    durasi.replaceChildren(...Array.from({ length: maks }, (_, i) => i + 1).map((n) => {
      const [h] = current.jam_mulai.split(':').map(Number);
      return el('option', { value: n, selected: n === current.durasi_jam, text: `${n} jam (${current.jam_mulai}–${String(h + n).padStart(2, '0')}:00)` });
    }));
  };
  fillDurasi();
  const namaVal = saved.nama_pemesan || (currentUser ? currentUser.nama : '');
  // Saat login, nomor mengikuti akun agar reservasi pasti muncul di Riwayat
  const waVal = currentUser ? currentUser.no_whatsapp : (saved.no_whatsapp || '');
  const form = el('form', { novalidate: true, id: 'form-reservasi' },
    currentUser ? el('div', { class: 'logged-in-badge-banner' }, el('span', { text: `Akun Terverifikasi: ${currentUser.nama} · ${currentUser.no_whatsapp}` })) : null,
    field('nama_pemesan', 'Nama pemesan', { required: true, attrs: { autocomplete: 'name', maxlength: 60, value: namaVal } }),
    field('no_whatsapp', 'Nomor WhatsApp', { required: true, help: currentUser ? 'Mengikuti nomor akun Anda.' : 'Contoh 081234567890.', attrs: { inputmode: 'tel', autocomplete: 'tel', maxlength: 16, value: waVal, readonly: !!currentUser } }),
    field('durasi_jam', 'Durasi', { required: true, control: durasi, help: 'Pilihan mengikuti slot berurutan yang masih tersedia (maks. 3 jam).' }),
    field('catatan', 'Catatan', { control: el('textarea', { name: 'catatan', maxlength: 200, placeholder: 'Contoh: butuh rompi tim' }, saved.catatan || '') }));
  const banner = el('div', { id: 'form-banner' });
  const kirim = el('button', { class: 'btn btn-primary', type: 'submit', form: 'form-reservasi', text: 'Kirim Reservasi', id: 'btn-kirim' });
  const ubah = el('button', { class: 'btn btn-secondary', type: 'button', text: 'Ubah Slot' });
  const timerEl = el('div', { class: 'timer', 'aria-live': 'off' });
  const ringkas = el('div');

  const renderRingkas = () => ringkas.replaceChildren(el('dl', {},
    el('dt', { text: 'Lapangan' }), el('dd', { text: current.sub_lapangan ? `${current.venue_nama || getVenueName(current.nama_lapangan)} · ${current.sub_lapangan}` : current.nama_lapangan }),
    el('dt', { text: 'Tanggal' }), el('dd', { text: tanggalID(current.tanggal) }),
    el('dt', { text: 'Jam' }), el('dd', { text: `${current.jam_mulai}–${current.jam_selesai}` }),
    el('dt', { text: 'Total' }), el('dd', { text: rupiah(current.total_harga) })));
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

  form.addEventListener('input', () => {
    const fd = new FormData(form);
    store.set('skr_form', { nama_pemesan: fd.get('nama_pemesan'), no_whatsapp: fd.get('no_whatsapp'), catatan: fd.get('catatan') });
  });
  durasi.addEventListener('change', async () => {
    const n = Number(durasi.value);
    durasi.disabled = true;
    try {
      const res = await api.lock({ id_lapangan: current.id_lapangan, tanggal: current.tanggal, jam_mulai: current.jam_mulai, durasi_jam: n, ganti_token: current.lock_token });
      current = { ...res.data, diterima: Date.now() };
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
    const fd = new FormData(form);
    const body = {
      lock_token: current.lock_token, nama_pemesan: String(fd.get('nama_pemesan')).trim(),
      no_whatsapp: String(fd.get('no_whatsapp')).trim(), catatan: String(fd.get('catatan') || '').trim() || null, request_id: req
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
        store.set('skr_last', res.data);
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
        el('dt', { text: 'Total (bayar di lokasi)' }), el('dd', { class: 'total-price', text: rupiah(r.total_harga) }))),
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
function pageRiwayat() {
  const hasil = el('div', { id: 'hasil-riwayat' });
  app.replaceChildren(
    el('div', { class: 'page-head' }, el('div', {}, el('h1', { text: 'Riwayat Reservasi' }),
      el('p', { class: 'muted', style: 'margin:4px 0 0', text: currentUser ? `Semua reservasi dengan nomor WhatsApp ${currentUser.no_whatsapp}.` : 'Riwayat hanya tersedia untuk pengguna yang sudah masuk.' }))),
    hasil);

  const mintaLogin = () => StateView.empty(hasil, {
    title: 'Silakan masuk terlebih dahulu', text: 'Masuk ke akun Anda untuk melihat riwayat reservasi.',
    actionText: 'Masuk', onAction: () => { tujuanLogin = '#/riwayat'; go('#/login'); },
  });
  if (!currentUser) return mintaLogin();

  const muat = async () => {
    StateView.loading(hasil, 'Memuat riwayat reservasi…');
    try {
      const res = await api.userRiwayat();
      if (!res.data.length) {
        return StateView.empty(hasil, { title: 'Belum ada reservasi', text: 'Reservasi yang Anda buat akan muncul di sini.', actionText: 'Cek Jadwal', onAction: () => go('#/jadwal') });
      }
      hasil.replaceChildren(el('div', { class: 'grid' }, res.data.map((r) => kartuRiwayat(r, currentUser.no_whatsapp, muat))));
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
function kartuRiwayat(r, wa, refresh) {
  const aksi = el('div', { class: 'chips' });
  if (r.status === 'Ditolak') aksi.append(el('a', { class: 'btn btn-secondary', href: `#/jadwal/${r.lapangan.id_lapangan}`, text: 'Pesan Slot Lain' }));
  if (r.dapat_dibatalkan) {
    const batal = el('button', { class: 'btn btn-danger', type: 'button', text: 'Batalkan Reservasi' });
    batal.onclick = async () => {
      const { confirmed } = await confirmDialog({ title: 'Batalkan reservasi?', message: `Reservasi ${r.kode_reservasi} akan dibatalkan dan slot ${r.jam_mulai}–${r.jam_selesai} dilepas untuk pengguna lain. Aksi ini tidak dapat diurungkan.`, confirmText: 'Ya, Batalkan', danger: true });
      if (!confirmed) return;
      await withBusy(batal, 'Membatalkan…', async () => {
        try {
          const res = await api.ubahStatus(r.kode_reservasi, { status: 'Dibatalkan', no_whatsapp: wa });
          toast('success', res.message);
        } catch (e) {
          toast('error', e.message);
        }
      });
      refresh();
    };
    aksi.append(batal);
  }
  return el('article', { class: 'card', 'data-kode': r.kode_reservasi },
    el('div', { class: 'page-head', style: 'margin-bottom:6px' }, el('h3', { text: r.kode_reservasi }), StatusBadge(r.status)),
    el('div', { class: 'meta-line', text: `${r.lapangan.nama_lapangan} · ${tanggalID(r.tanggal)} · ${r.jam_mulai}–${r.jam_selesai} · ${rupiah(r.total_harga)}` }),
    r.status === 'Pending Approval' ? el('p', { class: 'muted', style: 'margin:6px 0', text: 'Menunggu verifikasi admin. Cek lagi nanti.' }) : null,
    r.status === 'Disetujui' ? el('p', { style: 'margin:6px 0', text: 'Disetujui. Datang pada jadwal dan tunjukkan Kode Reservasi.' }) : null,
    r.status === 'Ditolak' ? el('div', { class: 'banner danger', style: 'margin:8px 0' }, el('span', { class: 'grow', text: `Alasan: ${r.alasan_tolak}` })) : null,
    aksi);
}

window.addEventListener('hashchange', route);
route();
