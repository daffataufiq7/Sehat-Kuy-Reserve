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
  nav.replaceChildren(...(user ? [
    el('a', { href: lastAntrean, 'aria-current': 'page', text: 'Antrean Reservasi' }),
    el('span', { class: 'admin-user-pill' },
      el('span', { class: 'admin-live-dot' }),
      el('span', { text: `🏢 ${user.nama} (${user.role})` })),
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
  const { parts, query } = parseHash();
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
  const masuk = el('button', { class: 'btn btn-primary btn-block', type: 'submit', text: 'Masuk' });
  const form = el('form', { novalidate: true, class: 'card admin-login-card', style: 'max-width:440px;margin:32px auto;padding:28px;' },
    el('div', { class: 'admin-login-head' },
      el('div', { class: 'admin-login-icon' }, '🏢'),
      el('h1', { text: 'Portal Mitra GOR' }),
      el('p', { class: 'muted', text: 'Masuk untuk mengelola jadwal dan memverifikasi pesanan lapangan GOR Anda.' })),
    banner,
    field('username', 'Username', el('input', { autocomplete: 'username', maxlength: 30, placeholder: 'admin / petugas' }), { required: true }),
    field('password', 'Password', el('input', { type: 'password', autocomplete: 'current-password', placeholder: 'sehatkuy' }), { required: true }),
    masuk,
    el('div', { class: 'demo-hint', style: 'margin-top:16px;padding:10px 12px;background:var(--soft);border-radius:8px;font-size:12px;text-align:center;' },
      el('span', { class: 'muted', text: '💡 Akun Demo Mitra: ' }),
      el('code', { text: 'admin' }), el('span', { class: 'muted', text: ' (Pengelola) | ' }),
      el('code', { text: 'petugas' }), el('span', { class: 'muted', text: ' · Pass: ' }),
      el('code', { text: 'sehatkuy' })
    ));
  app.replaceChildren(form);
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
    const setujui = el('button', { class: 'btn btn-primary btn-block', type: 'button', text: '✓ Setujui' });
    setujui.onclick = async () => {
      const { confirmed } = await confirmDialog({ title: 'Setujui reservasi?', message: `${r.kode_reservasi} · ${r.lapangan.nama_lapangan} · ${tanggalID(r.tanggal)} ${r.jam_mulai}–${r.jam_selesai}. Slot akan berstatus Terisi.`, confirmText: 'Setujui' });
      if (confirmed && await jalankan(setujui, 'Memproses…', () => api.ubahStatus(r.kode_reservasi, { status: 'Disetujui' }))) pageDetail(kode);
      else if (confirmed) pageDetail(kode);
    };
    aksi.append(setujui);
  }
  if (r.aksi_tersedia.includes('Ditolak')) {
    const tolak = el('button', { class: 'btn btn-danger btn-block', type: 'button', text: '⚠ Tolak' });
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

  box.replaceChildren(el('div', { class: 'two-col' },
    el('section', { class: 'card summary' },
      el('div', { class: 'page-head', style: 'margin-bottom:4px' }, el('h1', { text: r.kode_reservasi }), StatusBadge(r.status)),
      el('dl', {},
        el('dt', { text: 'Pemesan' }), el('dd', { text: r.nama_pemesan }),
        el('dt', { text: 'WhatsApp' }), el('dd', { text: r.no_whatsapp }),
        el('dt', { text: 'Lapangan' }), el('dd', { text: r.lapangan.nama_lapangan }),
        el('dt', { text: 'Tanggal' }), el('dd', { text: tanggalID(r.tanggal) }),
        el('dt', { text: 'Jam' }), el('dd', { text: `${r.jam_mulai}–${r.jam_selesai} (${r.durasi_jam} jam)` }),
        el('dt', { text: 'Total' }), el('dd', { text: rupiah(r.total_harga) }),
        el('dt', { text: 'Catatan' }), el('dd', { text: r.catatan || '–' }),
        el('dt', { text: 'Dibuat' }), el('dd', { text: r.dibuat_pada }),
        r.diverifikasi_oleh ? [el('dt', { text: 'Diverifikasi' }), el('dd', { text: `${r.diverifikasi_oleh} · ${r.diverifikasi_pada}` })] : null,
        r.alasan_tolak ? [el('dt', { text: 'Alasan tolak' }), el('dd', { text: r.alasan_tolak })] : null)),
    el('aside', { class: 'card' }, el('h3', { text: 'Aksi' }), el('p', { class: 'muted', style: 'font-size:13px', text: `Peran Anda: ${user.role}` }), aksi)));
}

window.addEventListener('hashchange', route);
route();
