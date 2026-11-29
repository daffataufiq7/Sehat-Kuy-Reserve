// API client terpusat: satu tempat untuk base URL, header JSON, token CSRF, timeout, dan format error.
// UI tidak pernah mengakses database langsung; semua aksi lewat endpoint di 02_CRUD_Contract.

// Default memakai api/index.php agar jalan di XAMPP tanpa mod_rewrite.
export const API_BASE = window.SKR_API_BASE || 'api/index.php';
const TIMEOUT_MS = 15000;

export class ApiError extends Error {
  constructor(status, code, message, fields = {}, data = {}) {
    super(message);
    this.status = status; this.code = code; this.fields = fields; this.data = data;
  }
}

function csrf() {
  try { return sessionStorage.getItem('skr_csrf') || ''; } catch { return ''; }
}
export function setCsrf(token) {
  try { token ? sessionStorage.setItem('skr_csrf', token) : sessionStorage.removeItem('skr_csrf'); } catch { /* storage diblokir */ }
}

export async function request(method, path, { query, body } = {}) {
  const url = new URL(API_BASE + path, window.location.href);
  Object.entries(query || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
  });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET' && csrf()) headers['X-CSRF-Token'] = csrf();
  let res;
  try {
    res = await fetch(url, { method, headers, credentials: 'same-origin', signal: ctrl.signal,
      body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch (e) {
    throw new ApiError(0, 'NETWORK_ERROR', e.name === 'AbortError'
      ? 'Server terlalu lama merespons. Periksa koneksi lalu coba lagi.'
      : 'Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.');
  } finally {
    clearTimeout(timer);
  }
  let json = null;
  try { json = await res.json(); } catch { /* respons bukan JSON */ }
  if (!res.ok) {
    const err = json && json.error ? json.error : {};
    throw new ApiError(res.status, err.code || 'SERVER_ERROR',
      err.message || 'Terjadi gangguan pada server. Coba lagi beberapa saat lagi.', err.fields || {}, err.data || {});
  }
  return json || { data: null, message: '' };
}

export const api = {
  lapangan: (jenis) => request('GET', '/lapangan', { query: { jenis } }),
  jadwal: (id, tanggal) => request('GET', `/lapangan/${id}/slot`, { query: { tanggal } }),
  lock: (body) => request('POST', '/slot/lock', { body }),
  unlock: (token) => request('DELETE', `/slot/lock/${token}`),
  buatReservasi: (body) => request('POST', '/reservasi', { body }),
  detailReservasi: (kode, no_whatsapp) => request('GET', `/reservasi/${encodeURIComponent(kode)}`, { query: { no_whatsapp } }),
  riwayat: (no_whatsapp, kode_reservasi) => request('GET', '/riwayat', { query: { no_whatsapp, kode_reservasi } }),
  ubahStatus: (kode, body) => request('PATCH', `/reservasi/${encodeURIComponent(kode)}/status`, { body }),
  arsipkan: (kode) => request('DELETE', `/reservasi/${encodeURIComponent(kode)}`),
  daftarReservasi: (query) => request('GET', '/reservasi', { query }),
  login: (username, password) => request('POST', '/auth/login', { body: { username, password } }),
  me: () => request('GET', '/auth/me'),
  logout: () => request('POST', '/auth/logout', { body: {} }),
  userLogin: (identifier, password) => request('POST', '/user/login', { body: { identifier, password } }),
  userMe: () => request('GET', '/user/me'),
  userLogout: () => request('POST', '/user/logout', { body: {} }),
  userMembers: () => request('GET', '/user/members'),
  userRiwayat: () => request('GET', '/user/riwayat'),
  adminLapangan: () => request('GET', '/admin/lapangan'),
  tambahLapangan: (body) => request('POST', '/admin/lapangan', { body }),
  ubahLapangan: (id, body) => request('PATCH', `/admin/lapangan/${id}`, { body }),
};
