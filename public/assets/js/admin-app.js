// Aplikasi admin: P06 Login Admin · P07 Dashboard Admin – Antrean Reservasi · P08 Detail Verifikasi Reservasi
import { api, setCsrf } from './api.js';
import {
  el, rupiah, tanggalID, StatusBadge, StateView, showFieldErrors, clearFieldErrors,
  withBusy, toast, confirmDialog, dataTable,
} from './components.js';

const app = document.getElementById('app');
const nav = document.getElementById('admin-nav');
let user = null;
let lastAntrean = '#/antrean';
let cleanup = null;

function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/antrean';
  const [path, qs] = raw.split('?');
  return { parts: path.split('/').filter(Boolean), query: Object.fromEntries(new URLSearchParams(qs || '')) };
}
const go = (h) => { location.hash = h; };
function field(name, label, control, { help = '', required = false } = {}) {
  control.id = `f-${name}`;
  control.name = name;
  return el('div', { class: 'field' }, el('label', { for: control.id }, label, required ? el('span', { class: 'req', text: ' *' }) : null),
    control, help ? el('span', { class: 'help', text: help }) : null, el('span', { class: 'err' }));
}
function renderNav() {
  const { parts } = parseHash();
  const cur = parts[0] || 'antrean';
  nav.replaceChildren(...(user ? [
    el('a', { href: lastAntrean, 'aria-current': (cur === 'antrean' || cur === 'reservasi') ? 'page' : null, text: 'Antrean Reservasi' }),
    el('a', { href: '#/lapangan', 'aria-current': cur === 'lapangan' ? 'page' : null, text: 'Kelola Lapangan' }),
    el('a', { href: '#/payment', 'aria-current': cur === 'payment' ? 'page' : null, text: 'Rekap Payment' }),
    el('span', { class: 'admin-user-pill' },
      el('span', { class: 'admin-live-dot' }),
      el('span', { text: `${user.nama} (${user.role})` })),
    el('a', { href: '#/logout', text: 'Keluar' }),
  ] : []));
}
/** 401 di mana pun → kembali ke login dengan pesan yang jelas. */
function handleAuth(e) {
  if (e.status === 401) {
    user = null; setCsrf(null); renderNav();
    sessionStorage.setItem('skr_login_msg', 'Sesi admin berakhir. Silakan login lagi.');
    go('#/login');
    return true;
  }
  return false;
}

let urutanRender = 0;

async function route() {
  if (cleanup) { cleanup(); cleanup = null; }
  const { parts, query } = parseHash();
  document.body.classList.toggle('is-login-route', parts[0] === 'login');
  if (parts[0] === 'logout') {
    try { await api.logout(); } catch { /* tetap keluar di sisi klien */ }
    user = null; setCsrf(null); renderNav(); toast('success', 'Anda telah keluar.');
    return go('#/login');
  }
  if (!user && parts[0] !== 'login') {
    StateView.loading(app, 'Memeriksa sesi admin…');
    try {
      const me = await api.me();
      user = me.data; setCsrf(me.data.csrf_token);
    } catch (e) {
      if (e.status === 401) return go('#/login');
      return StateView.error(app, { message: e.message, onRetry: route });
    }
  }
  renderNav();
  if (parts[0] === 'login') return pageLogin();
  if (parts[0] === 'lapangan') return pageKelolaLapangan();
  if (parts[0] === 'payment') return pageRekapPayment();
  if (parts[0] === 'reservasi' && parts[1]) return pageDetail(decodeURIComponent(parts[1]));
  lastAntrean = location.hash || '#/antrean';
  const urutan = ++urutanRender;
  if (!app.querySelector('#hasil-antrean')) return pageAntrean(query);
  // Ganti filter/halaman: konten lama tetap tampil sampai data baru siap (tanpa kedip & lompat)
  const root = el('div');
  const hashAwal = location.hash;
  await pageAntrean(query, root);
  if (urutan === urutanRender && location.hash === hashAwal) app.replaceChildren(...root.childNodes);
}

// ================================================================= P06 Login Admin
function pageLogin() {
  const msg = sessionStorage.getItem('skr_login_msg');
  sessionStorage.removeItem('skr_login_msg');
  const banner = el('div', {}, msg ? el('div', { class: 'banner warn', role: 'status', text: msg }) : null);
  const userIn = el('input', { autocomplete: 'username', maxlength: 30, placeholder: 'admin / petugas', class: 'modal-input' });
  const passIn = el('input', { type: 'password', autocomplete: 'current-password', placeholder: 'Masukkan password admin', class: 'modal-input' });
  const masuk = el('button', { class: 'btn btn-primary btn-block login-submit-btn', type: 'submit', text: 'Masuk ke Portal Admin' });

  const quickAdmin = el('div', { class: 'login-quick-accounts' },
    el('div', { class: 'login-quick-title', text: 'Pilih Cepat Akun Demo Mitra:' }),
    el('div', { class: 'login-quick-chips' },
      [
        { u: 'admin', label: 'Pengelola GOR', role: 'Akses Penuh + Arsip' },
        { u: 'petugas', label: 'Petugas Lapangan', role: 'Verifikasi Antrean' },
      ].map((m) =>
        el('button', {
          type: 'button',
          class: 'login-quick-chip',
          onclick: () => {
            userIn.value = m.u;
            passIn.value = 'sehatkuy';
            userIn.focus();
          }
        },
          el('span', { class: 'login-quick-avatar', text: m.u.charAt(0).toUpperCase() }),
          el('span', { class: 'login-quick-info' },
            el('b', { text: `${m.label} (${m.u})` }),
            el('small', { text: m.role })
          )
        )
      )
    )
  );

  const form = el('form', { novalidate: true, class: 'modal-form login-split-form' },
    banner,
    field('username', 'Username Admin', userIn, { required: true }),
    field('password', 'Password', passIn, { required: true, help: 'Password demo mitra: sehatkuy' }),
    masuk
  );

  const heroSlides = [
    { img: 'assets/img/badminton.jpg', sport: 'Badminton PBSI', venue: 'GOR Smash Badminton · 10 Court Karpet & Parquet' },
    { img: 'assets/img/futsal.jpg', sport: 'Futsal Indoor', venue: 'GOR Champion Futsal · 4 Lapangan Standar Turnamen' },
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

  app.replaceChildren(
    el('div', { class: 'login-split-screen' },
      el('div', { class: 'login-hero-side' },
        ...slideImgEls,
        el('div', { class: 'login-hero-overlay' }),
        el('div', { class: 'login-hero-content' },
          el('a', { class: 'login-brand-light', href: 'index.html' },
            el('span', { class: 'mark-light', 'aria-hidden': 'true' }),
            'Sehat Kuy Reserve · Mitra GOR'
          ),
          el('div', { class: 'login-hero-text' },
            el('span', { class: 'login-hero-pill', text: 'PORTAL MANAJEMEN MITRA GOR' }),
            el('h1', { text: 'Kelola Jadwal & Verifikasi Reservasi dalam Satu Dashboard' }),
            el('p', { text: 'Pantau antrean pemesanan lapangan secara real-time, setujui atau tolak pengajuan jadwal, dan kelola arsip operasional gelanggang olahraga Anda.' }),
            el('div', { class: 'login-hero-features' },
              el('div', { class: 'login-feature-item' },
                el('span', { class: 'login-feature-check', text: '✓' }),
                el('span', { text: 'Verifikasi Antrean Cepat (Setujui / Tolak dengan Alasan)' })
              ),
              el('div', { class: 'login-feature-item' },
                el('span', { class: 'login-feature-check', text: '✓' }),
                el('span', { text: 'Otorisasi Berbasis Peran (Pengelola & Petugas GOR)' })
              ),
              el('div', { class: 'login-feature-item' },
                el('span', { class: 'login-feature-check', text: '✓' }),
                el('span', { text: 'Sinkronisasi Status Slot Otomatis & Anti Bentrok' })
              )
            )
          ),
          el('div', { class: 'login-hero-footer' },
            el('div', { class: 'login-venue-badge' }, heroCaptionSport, heroCaptionText),
            el('div', { class: 'login-hero-gallery' }, ...thumbBtns)
          )
        )
      ),
      el('div', { class: 'login-form-side' },
        el('div', { class: 'login-form-topbar' },
          el('a', { href: 'index.html', class: 'login-back-link', text: '← Halaman Pengguna' }),
          el('a', { href: 'index.html#/login', class: 'login-admin-link', text: 'Login Pengguna' })
        ),
        el('div', { class: 'login-form-box' },
          el('div', { class: 'modal-head' },
            el('div', { class: 'modal-badge', text: 'PORTAL ADMIN & PETUGAS' }),
            el('h2', { text: 'Masuk ke Portal Mitra GOR' }),
            el('p', { class: 'muted', text: 'Gunakan akun pengelola atau petugas untuk mengelola antrean reservasi lapangan.' })
          ),
          quickAdmin,
          form
        )
      )
    )
  );

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const fd = new FormData(form);
    clearFieldErrors(form);
    withBusy(masuk, 'Memeriksa…', async () => {
      try {
        const res = await api.login(String(fd.get('username')).trim(), String(fd.get('password')));
        user = res.data; setCsrf(res.data.csrf_token);
        toast('success', `Selamat datang, ${user.nama}.`);
        go('#/antrean');
      } catch (e) {
        if (e.status === 422) return showFieldErrors(form, e.fields);
        banner.replaceChildren(el('div', { class: 'banner danger', role: 'alert', text: e.message }));
      }
    });
  });
}

// ================================================================= P07 Dashboard Admin – Antrean Reservasi
async function pageAntrean(q, root = app) {
  const filter = { q: q.q || '', status: q.status ?? 'Pending Approval', id_lapangan: q.id_lapangan || '', tanggal_dari: q.tanggal_dari || '',
    tanggal_sampai: q.tanggal_sampai || '', sort: q.sort || 'tanggal_main', order: q.order || 'asc', page: q.page || '1' };
  // status selalu ditulis (kosong = semua status) agar pilihan "Semua status" tidak kembali ke default Pending
  const toHash = (f) => '#/antrean?' + new URLSearchParams(Object.entries(f).filter(([k, v]) => k === 'status' || (v !== '' && v != null))).toString();

  const stats = el('div', { class: 'stats' });
  const hasil = el('div', { id: 'hasil-antrean' });
  const sel = (opts, value) => el('select', {}, opts.map(([v, t]) => el('option', { value: v, selected: v === value, text: t })));
  const lapSelect = sel([['', 'Semua lapangan']], filter.id_lapangan);
  const form = el('form', { class: 'card', novalidate: true, style: 'margin-bottom:16px', role: 'search' },
    el('div', { class: 'toolbar' },
      field('q', 'Cari', el('input', { type: 'search', value: filter.q, placeholder: 'Kode, nama, atau nomor WA', maxlength: 50 })),
      field('status', 'Status', sel([['', 'Semua status'], ['Pending Approval', 'Pending Approval'], ['Disetujui', 'Disetujui'], ['Ditolak', 'Ditolak'], ['Dibatalkan', 'Dibatalkan']], filter.status)),
      field('id_lapangan', 'Lapangan', lapSelect),
      field('tanggal_dari', 'Tanggal main dari', el('input', { type: 'date', value: filter.tanggal_dari })),
      field('tanggal_sampai', 'Tanggal main sampai', el('input', { type: 'date', value: filter.tanggal_sampai })),
      field('sort', 'Urutkan', sel([['tanggal_main', 'Tanggal main'], ['dibuat_pada', 'Waktu dibuat'], ['kode_reservasi', 'Kode'], ['nama_pemesan', 'Nama pemesan']], filter.sort)),
      field('order', 'Arah', sel([['asc', 'Naik (A→Z, terdekat)'], ['desc', 'Turun (Z→A, terbaru)']], filter.order))),
    el('div', { class: 'chips' }, el('button', { class: 'btn btn-primary', type: 'submit', text: 'Terapkan' }),
      el('button', { class: 'btn btn-ghost', type: 'button', text: 'Reset filter', onclick: () => go('#/antrean') })));
  root.replaceChildren(el('div', { class: 'page-head' }, el('div', {}, el('h1', { text: 'Antrean Reservasi' }),
    el('p', { class: 'muted', style: 'margin:4px 0 0', text: 'Default: Pending Approval, urut tanggal main terdekat.' }))), stats, form, hasil);
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const fd = Object.fromEntries(new FormData(form));
    go(toHash({ ...fd, q: String(fd.q).trim(), page: '1' }));
  });
  api.lapangan().then((r) => r.data.forEach((l) => lapSelect.append(el('option', { value: l.id_lapangan, selected: String(l.id_lapangan) === filter.id_lapangan, text: l.nama_lapangan })))).catch(() => {});

  const load = async () => {
    StateView.loading(hasil, 'Memuat antrean reservasi…');
    try {
      const res = await api.daftarReservasi(filter);
      const js = res.meta.jumlah_per_status;
      stats.replaceChildren(...Object.entries(js).map(([s, n]) => el('div', { class: 'stat' }, el('b', { text: n }), StatusBadge(s))));
      if (!res.data.length) {
        const adaFilter = Object.keys(res.meta.filter).length > 0;
        return StateView.empty(hasil, adaFilter
          ? { title: 'Belum ada reservasi yang cocok', text: 'Tidak ada reservasi dengan filter ini. Ubah kata kunci atau reset filter.', actionText: 'Reset filter', onAction: () => go('#/antrean?status=') }
          : { title: 'Belum ada reservasi', text: 'Reservasi baru dari pengguna akan muncul di sini.' });
      }
      const m = res.meta;
      hasil.replaceChildren(
        dataTable([
          { label: 'Kode', render: (r) => el('b', { text: r.kode_reservasi }) },
          { label: 'Pemesan', render: (r) => el('span', {}, r.nama_pemesan, el('br'), el('span', { class: 'muted', text: r.no_whatsapp })) },
          { label: 'Lapangan', render: (r) => r.lapangan.nama_lapangan },
          { label: 'Tanggal & jam', render: (r) => `${tanggalID(r.tanggal)} · ${r.jam_mulai}–${r.jam_selesai}` },
          { label: 'Status', render: (r) => StatusBadge(r.status) },
          { label: 'Aksi', render: (r) => el('a', { class: 'btn btn-secondary', href: `#/reservasi/${encodeURIComponent(r.kode_reservasi)}`, text: 'Detail' }) },
        ], res.data),
        el('div', { class: 'pager' },
          el('span', { class: 'muted', text: `Halaman ${m.page} dari ${m.total_pages} · ${m.total} reservasi` }),
          el('div', { class: 'chips' },
            el('button', { class: 'btn btn-secondary', type: 'button', disabled: m.page <= 1, text: '‹ Sebelumnya', onclick: () => go(toHash({ ...filter, page: String(m.page - 1) })) }),
            el('button', { class: 'btn btn-secondary', type: 'button', disabled: m.page >= m.total_pages, text: 'Berikutnya ›', onclick: () => go(toHash({ ...filter, page: String(m.page + 1) })) }))));
    } catch (e) {
      if (handleAuth(e)) return;
      if (e.status === 422) { showFieldErrors(form, e.fields); return StateView.empty(hasil, { title: 'Filter tidak valid', text: Object.values(e.fields).join(' '), actionText: 'Reset filter', onAction: () => go('#/antrean') }); }
      StateView.error(hasil, { message: e.message, onRetry: load });
    }
  };
  await load();
}

// ================================================================= P08 Detail Verifikasi Reservasi
async function pageDetail(kode) {
  const box = el('div');
  app.replaceChildren(el('div', { class: 'crumb' }, el('a', { href: lastAntrean, text: 'Antrean Reservasi' }), ` › ${kode}`), box);
  StateView.loading(box, 'Memuat detail reservasi…');
  let r;
  try {
    r = (await api.detailReservasi(kode)).data;
  } catch (e) {
    if (handleAuth(e)) return;
    if (e.status === 404) return StateView.empty(box, { title: 'Reservasi tidak ditemukan', text: e.message, actionText: 'Kembali ke antrean', onAction: () => go(lastAntrean) });
    return StateView.error(box, { message: e.message, onRetry: () => pageDetail(kode) });
  }
  const aksi = el('div', { class: 'grid' });
  const jalankan = async (btn, busy, fn) => withBusy(btn, busy, async () => {
    try {
      const res = await fn();
      toast('success', res.message);
      return true;
    } catch (e) {
      if (handleAuth(e)) return false;
      toast('error', e.status === 422 ? Object.values(e.fields)[0] || e.message : e.message);
      return false;
    }
  });
  if (r.aksi_tersedia.includes('Disetujui')) {
    const setujui = el('button', { class: 'btn btn-primary btn-block', type: 'button', text: 'Setujui' });
    setujui.onclick = async () => {
      const { confirmed } = await confirmDialog({ title: 'Setujui reservasi?', message: `${r.kode_reservasi} · ${r.lapangan.nama_lapangan} · ${tanggalID(r.tanggal)} ${r.jam_mulai}–${r.jam_selesai}. Slot akan berstatus Terisi.`, confirmText: 'Setujui' });
      if (confirmed && await jalankan(setujui, 'Memproses…', () => api.ubahStatus(r.kode_reservasi, { status: 'Disetujui' }))) pageDetail(kode);
      else if (confirmed) pageDetail(kode);
    };
    aksi.append(setujui);
  }
  if (r.aksi_tersedia.includes('Ditolak')) {
    const tolak = el('button', { class: 'btn btn-danger btn-block', type: 'button', text: 'Tolak' });
    tolak.onclick = async () => {
      const { confirmed, value } = await confirmDialog({ title: 'Tolak reservasi?', message: 'Alasan akan terlihat oleh pemesan di Riwayat Reservasi. Slot dikembalikan menjadi Tersedia.', confirmText: 'Tolak Reservasi', danger: true,
        input: { label: 'Alasan penolakan', min: 10, max: 200, help: 'Minimal 10 karakter, contoh: lapangan dipakai kegiatan kampus.' } });
      if (!confirmed) return;
      await jalankan(tolak, 'Memproses…', () => api.ubahStatus(r.kode_reservasi, { status: 'Ditolak', alasan_tolak: value }));
      pageDetail(kode);
    };
    aksi.append(tolak);
  }
  if (r.dapat_diarsipkan) {
    if (user.role === 'pengelola') {
      const arsip = el('button', { class: 'btn btn-danger btn-block', type: 'button', text: 'Arsipkan (hapus dari daftar)' });
      arsip.onclick = async () => {
        const { confirmed } = await confirmDialog({ title: 'Arsipkan reservasi?', message: `${r.kode_reservasi} (${r.status}) dihapus dari daftar aktif. Data tetap tersimpan untuk audit.`, confirmText: 'Arsipkan', danger: true });
        if (confirmed && await jalankan(arsip, 'Mengarsipkan…', () => api.arsipkan(r.kode_reservasi))) go(lastAntrean);
      };
      aksi.append(arsip);
    } else {
      aksi.append(el('p', { class: 'muted', text: 'Arsip hanya dapat dilakukan oleh pengelola.' }));
    }
  }
  if (!aksi.childNodes.length) aksi.append(el('p', { class: 'muted', text: `Reservasi berstatus ${r.status} sudah final; tidak ada aksi yang tersedia.` }));

  const payInfo = parsePaymentMeta(r);
  box.replaceChildren(el('div', { class: 'two-col' },
    el('section', { class: 'card summary' },
      el('div', { class: 'page-head', style: 'margin-bottom:4px' }, el('h1', { text: r.kode_reservasi }), StatusBadge(r.status)),
      el('dl', {},
        el('dt', { text: 'Pemesan' }), el('dd', { text: r.nama_pemesan }),
        el('dt', { text: 'WhatsApp' }), el('dd', { text: r.no_whatsapp }),
        el('dt', { text: 'Lapangan' }), el('dd', { text: r.lapangan.nama_lapangan }),
        el('dt', { text: 'Tanggal' }), el('dd', { text: tanggalID(r.tanggal) }),
        el('dt', { text: 'Jam' }), el('dd', { text: `${r.jam_mulai}–${r.jam_selesai} (${r.durasi_jam} jam)` }),
        el('dt', { text: 'Total Sewa' }), el('dd', { text: rupiah(r.total_harga) }),
        el('dt', { text: 'Skema & Metode Bayar' }), el('dd', { text: `${payInfo.skemaLabel} · ${payInfo.metodeLabel}` }),
        el('dt', { text: 'Nominal Masuk (DP/Lunas)' }), el('dd', { style: 'color:var(--pitch-dark);font-weight:800;', text: rupiah(payInfo.dibayar) }),
        el('dt', { text: 'Sisa Tagihan di Lokasi' }), el('dd', { text: payInfo.sisa > 0 ? rupiah(payInfo.sisa) : 'Rp 0 (Lunas)' }),
        el('dt', { text: 'Catatan' }), el('dd', { text: payInfo.catatanBersih || '–' }),
        el('dt', { text: 'Dibuat' }), el('dd', { text: r.dibuat_pada }),
        r.diverifikasi_oleh ? [el('dt', { text: 'Diverifikasi' }), el('dd', { text: `${r.diverifikasi_oleh} · ${r.diverifikasi_pada}` })] : null,
        r.alasan_tolak ? [el('dt', { text: 'Alasan tolak' }), el('dd', { text: r.alasan_tolak })] : null)),
    el('aside', { class: 'card' }, el('h3', { text: 'Aksi' }), el('p', { class: 'muted', style: 'font-size:13px', text: `Peran Anda: ${user.role}` }), aksi)));
}

const COURT_IMAGES = {
  Futsal: 'assets/img/futsal.jpg',
  Badminton: 'assets/img/badminton.jpg',
  Basket: 'assets/img/basket.jpg',
  Voli: 'assets/img/voli.jpg',
};

// ================================================================= P09 Kelola Lapangan & Tempat GOR
function showLapanganFormModal(initial, onSaved) {
  const existing = document.getElementById('admin-lapangan-modal');
  if (existing) existing.remove();

  const isEdit = !!initial;
  const overlay = el('div', { id: 'admin-lapangan-modal', class: 'user-modal-overlay' });
  const close = () => overlay.remove();

  const jamOpts = Array.from({ length: 19 }, (_, i) => {
    const h = String(i + 5).padStart(2, '0') + ':00';
    return [h, `${h} WIB`];
  });
  const sel = (opts, val) => el('select', { class: 'modal-input' }, opts.map(([v, t]) => el('option', { value: v, selected: String(v) === String(val), text: t })));

  const fNama = el('input', { class: 'modal-input', maxlength: 60, placeholder: 'Contoh: GOR Nusantara Arena', value: initial ? initial.nama_lapangan : '' });
  const fJenis = sel([['Futsal', 'Futsal'], ['Badminton', 'Badminton'], ['Basket', 'Basket'], ['Voli', 'Voli']], initial ? initial.jenis_olahraga : 'Futsal');
  const fTipe = sel([['Indoor', 'Indoor'], ['Outdoor', 'Outdoor']], initial ? initial.tipe : 'Indoor');
  const fHarga = el('input', { type: 'number', class: 'modal-input', min: 10000, max: 2000000, step: 5000, placeholder: '100000', value: initial ? initial.harga_per_jam : 85000 });
  const fBuka = sel(jamOpts, initial ? initial.jam_buka : '07:00');
  const fTutup = sel(jamOpts, initial ? initial.jam_tutup : '22:00');
  const fFasilitas = el('textarea', { class: 'modal-input', maxlength: 150, rows: 2, placeholder: 'Contoh: Sleman · Parkir luas, toilet, mushola, kantin, tribun' }, initial ? (initial.fasilitas || '') : '');
  const fStatus = sel([['1', 'Aktif (Tampil & Bisa Dipesan)'], ['0', 'Nonaktif / Renovasi (Disembunyikan)']], initial ? String(initial.status_aktif) : '1');

  const btnSimpan = el('button', { type: 'submit', class: 'btn btn-primary', text: isEdit ? 'Simpan Perubahan' : 'Tambah Tempat GOR' });
  const btnBatal = el('button', { type: 'button', class: 'btn btn-secondary', text: 'Batal', onclick: close });

  const form = el('form', { class: 'modal-form', novalidate: true },
    field('nama_lapangan', 'Nama Tempat / Venue GOR', fNama, { required: true }),
    el('div', { class: 'admin-form-row-2' },
      field('jenis_olahraga', 'Cabang Olahraga', fJenis, { required: true }),
      field('tipe', 'Tipe Arena', fTipe, { required: true })
    ),
    el('div', { class: 'admin-form-row-3' },
      field('harga_per_jam', 'Tarif / Jam (Rp)', fHarga, { required: true }),
      field('jam_buka', 'Jam Buka', fBuka, { required: true }),
      field('jam_tutup', 'Jam Tutup', fTutup, { required: true })
    ),
    field('fasilitas', 'Lokasi & Fasilitas GOR', fFasilitas, { help: 'Format disarankan: Lokasi · Daftar fasilitas (maks. 150 karakter)' }),
    field('status_aktif', 'Status Operasional', fStatus, { required: true }),
    el('div', { class: 'chips', style: 'justify-content:flex-end;margin-top:8px;' }, btnBatal, btnSimpan)
  );

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    clearFieldErrors(form);
    const body = {
      nama_lapangan: fNama.value.trim(),
      jenis_olahraga: fJenis.value,
      tipe: fTipe.value,
      harga_per_jam: Number(fHarga.value),
      jam_buka: fBuka.value,
      jam_tutup: fTutup.value,
      fasilitas: fFasilitas.value.trim() || null,
      status_aktif: Number(fStatus.value),
    };
    withBusy(btnSimpan, 'Menyimpan…', async () => {
      try {
        const res = isEdit
          ? await api.ubahLapangan(initial.id_lapangan, body)
          : await api.tambahLapangan(body);
        toast('success', res.message);
        close();
        if (onSaved) onSaved();
      } catch (e) {
        if (handleAuth(e)) { close(); return; }
        if (e.status === 422) { showFieldErrors(form, e.fields); return; }
        toast('error', e.message);
      }
    });
  });

  const modal = el('div', { class: 'user-modal-card admin-lapangan-modal-card', role: 'dialog', 'aria-modal': 'true' },
    el('div', { class: 'modal-head' },
      el('div', { class: 'modal-badge', text: isEdit ? `EDIT VENUE #${initial.id_lapangan}` : 'TAMBAH VENUE GOR BARU' }),
      el('button', { class: 'modal-close-btn', type: 'button', text: '✕', onclick: close }),
      el('h2', { text: isEdit ? `Edit ${initial.nama_lapangan}` : 'Tambah Tempat / Lapangan Baru' }),
      el('p', { class: 'muted', text: 'Atur nama tempat GOR, cabang olahraga, jam operasional, tarif sewa per jam, serta status aktif di halaman pengguna.' })
    ),
    form
  );

  overlay.appendChild(modal);
  document.body.appendChild(overlay);
  overlay.onclick = (e) => { if (e.target === overlay) close(); };
}

async function pageKelolaLapangan() {
  const statsBox = el('div', { class: 'riwayat-stats-bar' });
  const filterBox = el('div', { class: 'admin-venue-toolbar' });
  const listBox = el('div', { id: 'admin-daftar-lapangan' });

  const btnTambah = el('button', {
    type: 'button',
    class: 'btn btn-primary',
    text: '+ Tambah Tempat / GOR Baru',
    onclick: () => showLapanganFormModal(null, load)
  });

  app.replaceChildren(
    el('div', { class: 'riwayat-hero-header' },
      el('div', {},
        el('span', { class: 'modal-badge', text: 'MANAJEMEN VENUE & TARIF GOR' }),
        el('h1', { text: 'Kelola Daftar Lapangan & Tempat GOR' }),
        el('p', { class: 'muted', style: 'margin:4px 0 0', text: 'Tambah tempat GOR baru, ubah tarif sewa per jam, sesuaikan jam buka/tutup, atau nonaktifkan lapangan yang sedang renovasi.' })
      ),
      btnTambah
    ),
    statsBox,
    filterBox,
    listBox
  );

  let items = [];
  let filterJenis = '';
  let filterStatus = 'ALL'; // ALL | 1 | 0

  const renderItems = () => {
    const filtered = items.filter((l) => {
      if (filterJenis && l.jenis_olahraga !== filterJenis) return false;
      if (filterStatus !== 'ALL' && String(l.status_aktif) !== filterStatus) return false;
      return true;
    });

    filterBox.querySelectorAll('[data-jenis]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.jenis === filterJenis)));
    filterBox.querySelectorAll('[data-st]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.st === filterStatus)));

    if (!filtered.length) {
      return StateView.empty(listBox, {
        title: 'Tidak ada lapangan pada filter ini',
        text: 'Coba reset filter cabang olahraga atau status operasional.',
        actionText: 'Tampilkan Semua',
        onAction: () => { filterJenis = ''; filterStatus = 'ALL'; renderItems(); }
      });
    }

    listBox.className = 'grid grid-3';
    listBox.replaceChildren(...filtered.map((l) => {
      const photo = COURT_IMAGES[l.jenis_olahraga] || 'assets/img/futsal.jpg';
      const aktif = l.status_aktif === 1;
      const toggleBtn = el('button', {
        type: 'button',
        class: `btn ${aktif ? 'btn-ghost' : 'btn-secondary'}`,
        text: aktif ? 'Nonaktifkan' : 'Aktifkan',
        onclick: () => withBusy(toggleBtn, 'Memproses…', async () => {
          try {
            const res = await api.ubahLapangan(l.id_lapangan, { status_aktif: aktif ? 0 : 1 });
            toast('success', res.message);
            await load();
          } catch (e) {
            if (!handleAuth(e)) toast('error', e.message);
          }
        })
      });

      return el('article', { class: `card court-card admin-court-card ${aktif ? '' : 'is-inactive'}` },
        el('div', { class: `court c-${l.jenis_olahraga} court-photo-wrap` },
          el('img', { src: photo, alt: l.nama_lapangan, class: 'court-photo', loading: 'lazy' }),
          el('div', { class: 'court-badges-overlay' },
            el('span', { class: 'court-pill-sport', text: `${l.jenis_olahraga} · ${l.tipe}` }),
            el('span', { class: `admin-venue-status-pill ${aktif ? 'aktif' : 'nonaktif'}`, text: aktif ? '● Aktif' : '○ Nonaktif / Renovasi' })
          ),
          el('div', { class: 'court-partner-tag', text: `ID #${l.id_lapangan}` })
        ),
        el('div', { class: 'court-card-body' },
          el('h3', { text: l.nama_lapangan }),
          el('div', { class: 'court-card-meta' },
            el('span', { class: 'court-hours', text: `Operasional: ${l.jam_buka}–${l.jam_tutup} WIB` }),
            el('div', { class: 'court-amenities', text: l.fasilitas || 'Belum ada keterangan fasilitas' })
          ),
          el('div', { class: 'court-card-footer admin-court-footer' },
            el('div', { class: 'price-wrap' },
              el('span', { class: 'price-label', text: 'Tarif Sewa' }),
              el('div', { class: 'price-val' }, rupiah(l.harga_per_jam), el('span', { text: ' / jam' }))
            ),
            el('div', { class: 'chips' },
              el('button', {
                type: 'button',
                class: 'btn btn-secondary',
                text: 'Edit Tempat',
                onclick: () => showLapanganFormModal(l, load)
              }),
              toggleBtn
            )
          )
        )
      );
    }));
  };

  const load = async () => {
    listBox.className = '';
    StateView.loading(listBox, 'Memuat daftar tempat & lapangan…');
    try {
      const res = await api.adminLapangan();
      items = res.data || [];
      const aktifCount = items.filter((x) => x.status_aktif === 1).length;
      const nonaktifCount = items.length - aktifCount;
      const avgPrice = items.length ? Math.round(items.reduce((a, b) => a + b.harga_per_jam, 0) / items.length) : 0;

      statsBox.replaceChildren(
        el('div', { class: 'riwayat-stat-card' },
          el('span', { class: 'r-stat-label', text: 'Total Venue GOR' }),
          el('b', { class: 'r-stat-val', text: `${items.length} Tempat` })
        ),
        el('div', { class: 'riwayat-stat-card' },
          el('span', { class: 'r-stat-label', text: 'Venue Aktif (Tayang)' }),
          el('b', { class: 'r-stat-val green', text: `${aktifCount} Aktif` })
        ),
        el('div', { class: 'riwayat-stat-card' },
          el('span', { class: 'r-stat-label', text: 'Nonaktif / Renovasi' }),
          el('b', { class: 'r-stat-val amber', text: `${nonaktifCount} Tempat` })
        ),
        el('div', { class: 'riwayat-stat-card' },
          el('span', { class: 'r-stat-label', text: 'Rata-rata Tarif / Jam' }),
          el('b', { class: 'r-stat-val', text: rupiah(avgPrice) })
        )
      );

      filterBox.replaceChildren(
        el('div', { class: 'chips' },
          [['', 'Semua Olahraga'], ['Futsal', 'Futsal'], ['Badminton', 'Badminton'], ['Basket', 'Basket'], ['Voli', 'Voli']].map(([val, label]) =>
            el('button', {
              type: 'button',
              class: 'chip',
              'data-jenis': val,
              'aria-pressed': String(val === filterJenis),
              text: label,
              onclick: () => { filterJenis = val; renderItems(); }
            })
          )
        ),
        el('div', { class: 'chips' },
          [['ALL', 'Semua Status'], ['1', 'Hanya Aktif'], ['0', 'Nonaktif']].map(([val, label]) =>
            el('button', {
              type: 'button',
              class: 'chip',
              'data-st': val,
              'aria-pressed': String(val === filterStatus),
              text: label,
              onclick: () => { filterStatus = val; renderItems(); }
            })
          )
        )
      );

      renderItems();
    } catch (e) {
      if (handleAuth(e)) return;
      StateView.error(listBox, { message: e.message, onRetry: load });
    }
  };

  await load();
}

// ================================================================= P10 Rekap Status Payment & Pendapatan
function parsePaymentMeta(r) {
  const raw = r.catatan || '';
  const m = raw.match(/^\[(Lunas 100%|DP 50%)\s*·\s*([^\]]+)\]\s*(.*)$/i);
  const isLunas = m ? m[1].toLowerCase().includes('lunas') : false;
  const metodeLabel = m ? m[2].trim() : (r.id_reservasi % 2 === 0 ? 'QRIS' : 'Transfer BCA');
  const catatanBersih = m ? m[3].trim() : raw;
  const skemaLabel = isLunas ? 'Lunas 100%' : 'DP 50%';

  if (r.status === 'Ditolak' || r.status === 'Dibatalkan') {
    return {
      isLunas,
      skemaLabel,
      metodeLabel,
      dibayar: 0,
      sisa: 0,
      paymentStatus: 'Void / Batal',
      paymentBadgeClass: 'badge-batal',
      catatanBersih,
    };
  }

  const dibayar = isLunas ? r.total_harga : Math.round(r.total_harga * 0.5);
  const sisa = r.total_harga - dibayar;
  let paymentStatus = 'DP 50% (Menunggu Verifikasi)';
  let paymentBadgeClass = 'badge-pending';
  if (r.status === 'Disetujui') {
    paymentStatus = isLunas ? 'Lunas 100% Terverifikasi' : 'DP 50% Terverifikasi';
    paymentBadgeClass = 'badge-setuju';
  } else if (isLunas) {
    paymentStatus = 'Lunas 100% (Menunggu Verifikasi)';
  }

  return {
    isLunas,
    skemaLabel,
    metodeLabel,
    dibayar,
    sisa,
    paymentStatus,
    paymentBadgeClass,
    catatanBersih,
  };
}

async function pageRekapPayment() {
  const statsBox = el('div', { class: 'riwayat-stats-bar' });
  const breakdownBox = el('div', { class: 'payment-recap-breakdown' });
  const filterBar = el('div', { class: 'admin-venue-toolbar' });
  const tableBox = el('div', { id: 'rekap-payment-table' });

  app.replaceChildren(
    el('div', { class: 'riwayat-hero-header' },
      el('div', {},
        el('span', { class: 'modal-badge', text: 'LAPORAN TRANSAKSI & STATUS PAYMENT' }),
        el('h1', { text: 'Rekapitulasi Status Payment & DP Reservasi' }),
        el('p', { class: 'muted', style: 'margin:4px 0 0', text: 'Pantau seluruh pembayaran masuk (DP 50% maupun Lunas 100% via QRIS & Transfer Bank), sisa tagihan di lokasi GOR, dan status verifikasi.' })
      ),
      el('button', { type: 'button', class: 'btn btn-secondary', text: 'Cetak Rekap / PDF', onclick: () => window.print() })
    ),
    statsBox,
    breakdownBox,
    filterBar,
    tableBox
  );

  let allRows = [];
  let filterStatus = 'AKTIF'; // 'ALL' | 'AKTIF' | 'Disetujui' | 'Pending Approval' | 'VOID'
  let filterMetode = '';      // '' | 'QRIS' | 'Transfer'

  const renderTable = () => {
    const filtered = allRows.filter((item) => {
      if (filterStatus === 'AKTIF' && (item.r.status === 'Ditolak' || item.r.status === 'Dibatalkan')) return false;
      if (filterStatus === 'VOID' && item.r.status !== 'Ditolak' && item.r.status !== 'Dibatalkan') return false;
      if ((filterStatus === 'Disetujui' || filterStatus === 'Pending Approval') && item.r.status !== filterStatus) return false;
      if (filterMetode === 'QRIS' && !item.pay.metodeLabel.toLowerCase().includes('qris')) return false;
      if (filterMetode === 'Transfer' && !item.pay.metodeLabel.toLowerCase().includes('transfer')) return false;
      return true;
    });

    filterBar.querySelectorAll('[data-pay-st]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.paySt === filterStatus)));
    filterBar.querySelectorAll('[data-pay-mt]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.payMt === filterMetode)));

    if (!filtered.length) {
      return StateView.empty(tableBox, {
        title: 'Tidak ada data transaksi pada filter ini',
        text: 'Ubah filter status pembayaran atau metode pembayaran untuk melihat transaksi lainnya.',
        actionText: 'Tampilkan Semua Transaksi',
        onAction: () => { filterStatus = 'ALL'; filterMetode = ''; renderTable(); }
      });
    }

    const subTotalNilai = filtered.reduce((acc, x) => acc + x.r.total_harga, 0);
    const subTotalMasuk = filtered.reduce((acc, x) => acc + x.pay.dibayar, 0);
    const subTotalSisa = filtered.reduce((acc, x) => acc + x.pay.sisa, 0);

    tableBox.replaceChildren(
      dataTable([
        { label: 'Kode & Tanggal', render: ({ r }) => el('div', {},
          el('b', { class: 'table-kode', text: r.kode_reservasi }),
          el('div', { class: 'muted', style: 'font-size:12px', text: `${tanggalID(r.tanggal)} · ${r.jam_mulai}–${r.jam_selesai}` })
        ) },
        { label: 'Pemesan', render: ({ r }) => el('div', {},
          el('b', { text: r.nama_pemesan }),
          el('div', { class: 'muted', style: 'font-size:12px', text: r.no_whatsapp })
        ) },
        { label: 'Venue GOR', render: ({ r }) => el('div', {},
          el('span', { text: r.lapangan.nama_lapangan }),
          el('div', { class: 'muted', style: 'font-size:11.5px', text: `${r.durasi_jam} Jam · ${r.lapangan.jenis_olahraga}` })
        ) },
        { label: 'Metode & Skema', render: ({ pay }) => el('div', {},
          el('span', { class: 'pay-method-pill', text: pay.metodeLabel }),
          el('span', { class: `pay-scheme-pill ${pay.isLunas ? 'lunas' : 'dp'}`, text: pay.skemaLabel })
        ) },
        { label: 'Total Sewa', render: ({ r }) => el('b', { class: 'num', text: rupiah(r.total_harga) }) },
        { label: 'Dana Masuk (DP/Lunas)', render: ({ pay }) => el('b', { class: 'num', style: 'color:var(--pitch-dark)', text: rupiah(pay.dibayar) }) },
        { label: 'Sisa di Lokasi', render: ({ pay }) => el('span', { class: 'num muted', text: pay.sisa > 0 ? rupiah(pay.sisa) : 'Rp 0 (Lunas)' }) },
        { label: 'Status Payment', render: ({ pay }) => el('span', { class: `badge ${pay.paymentBadgeClass}`, text: pay.paymentStatus }) },
        { label: 'Aksi', render: ({ r }) => el('a', { class: 'btn btn-secondary', href: `#/reservasi/${encodeURIComponent(r.kode_reservasi)}`, text: 'Cek Detail' }) },
      ], filtered),
      el('div', { class: 'card payment-recap-footer-bar' },
        el('span', { class: 'muted', text: `Menampilkan ${filtered.length} transaksi` }),
        el('div', { class: 'payment-recap-totals' },
          el('span', {}, 'Total Nilai Sewa: ', el('b', { text: rupiah(subTotalNilai) })),
          el('span', {}, 'Total Dana Masuk (DP/Lunas): ', el('b', { style: 'color:var(--pitch-dark)', text: rupiah(subTotalMasuk) })),
          el('span', {}, 'Total Sisa Pelunasan Lokasi: ', el('b', { text: rupiah(subTotalSisa) }))
        )
      )
    );
  };

  const load = async () => {
    StateView.loading(tableBox, 'Memuat rekapitulasi pembayaran…');
    try {
      const res = await api.daftarReservasi({ status: '', per_page: 50, sort: 'dibuat_pada', order: 'desc' });
      const items = res.data || [];
      allRows = items.map((r) => ({ r, pay: parsePaymentMeta(r) }));

      const verified = allRows.filter((x) => x.r.status === 'Disetujui');
      const pending = allRows.filter((x) => x.r.status === 'Pending Approval');
      const aktif = allRows.filter((x) => x.r.status === 'Disetujui' || x.r.status === 'Pending Approval');

      const danaVerified = verified.reduce((a, x) => a + x.pay.dibayar, 0);
      const danaPending = pending.reduce((a, x) => a + x.pay.dibayar, 0);
      const sisaPiutangLokasi = aktif.reduce((a, x) => a + x.pay.sisa, 0);
      const totalOmzetAktif = aktif.reduce((a, x) => a + x.r.total_harga, 0);

      const qrisTotal = aktif.filter((x) => x.pay.metodeLabel.toLowerCase().includes('qris')).reduce((a, x) => a + x.pay.dibayar, 0);
      const tfTotal = aktif.filter((x) => x.pay.metodeLabel.toLowerCase().includes('transfer')).reduce((a, x) => a + x.pay.dibayar, 0);

      statsBox.replaceChildren(
        el('div', { class: 'riwayat-stat-card' },
          el('span', { class: 'r-stat-label', text: 'Dana Masuk Terverifikasi' }),
          el('b', { class: 'r-stat-val green', text: rupiah(danaVerified) }),
          el('small', { class: 'muted', text: `${verified.length} reservasi disetujui` })
        ),
        el('div', { class: 'riwayat-stat-card' },
          el('span', { class: 'r-stat-label', text: 'DP/Lunas Menunggu Cek' }),
          el('b', { class: 'r-stat-val amber', text: rupiah(danaPending) }),
          el('small', { class: 'muted', text: `${pending.length} antrean pending approval` })
        ),
        el('div', { class: 'riwayat-stat-card' },
          el('span', { class: 'r-stat-label', text: 'Piutang Sisa Bayar di Lokasi' }),
          el('b', { class: 'r-stat-val', text: rupiah(sisaPiutangLokasi) }),
          el('small', { class: 'muted', text: 'Dilunasi pemesan saat datang' })
        ),
        el('div', { class: 'riwayat-stat-card' },
          el('span', { class: 'r-stat-label', text: 'Total Nilai Booking Aktif' }),
          el('b', { class: 'r-stat-val', text: rupiah(totalOmzetAktif) }),
          el('small', { class: 'muted', text: `${aktif.length} transaksi aktif` })
        )
      );

      breakdownBox.replaceChildren(
        el('div', { class: 'card payment-channel-card' },
          el('div', { class: 'channel-badge qris', text: 'QRIS' }),
          el('div', {},
            el('span', { class: 'r-stat-label', text: 'Total Masuk via QRIS (Instant)' }),
            el('div', { class: 'channel-val', text: rupiah(qrisTotal) })
          )
        ),
        el('div', { class: 'card payment-channel-card' },
          el('div', { class: 'channel-badge tf', text: 'BANK' }),
          el('div', {},
            el('span', { class: 'r-stat-label', text: 'Total Masuk via Transfer Bank' }),
            el('div', { class: 'channel-val', text: rupiah(tfTotal) })
          )
        )
      );

      filterBar.replaceChildren(
        el('div', { class: 'chips' },
          [
            ['AKTIF', `Transaksi Aktif (${aktif.length})`],
            ['Disetujui', `Payment Terverifikasi (${verified.length})`],
            ['Pending Approval', `Menunggu Cek (${pending.length})`],
            ['VOID', 'Ditolak / Batal'],
            ['ALL', `Semua (${allRows.length})`],
          ].map(([val, label]) =>
            el('button', {
              type: 'button',
              class: 'chip',
              'data-pay-st': val,
              'aria-pressed': String(val === filterStatus),
              text: label,
              onclick: () => { filterStatus = val; renderTable(); }
            })
          )
        ),
        el('div', { class: 'chips' },
          [
            ['', 'Semua Metode'],
            ['QRIS', 'Hanya QRIS'],
            ['Transfer', 'Hanya Transfer Bank'],
          ].map(([val, label]) =>
            el('button', {
              type: 'button',
              class: 'chip',
              'data-pay-mt': val,
              'aria-pressed': String(val === filterMetode),
              text: label,
              onclick: () => { filterMetode = val; renderTable(); }
            })
          )
        )
      );

      renderTable();
    } catch (e) {
      if (handleAuth(e)) return;
      StateView.error(tableBox, { message: e.message, onRetry: load });
    }
  };

  await load();
}

window.addEventListener('hashchange', route);
route();
