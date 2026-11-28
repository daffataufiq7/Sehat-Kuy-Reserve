// Komponen reusable (M. Praktik 9): StateView, StatusBadge, FormField errors, busy button, ConfirmDialog, Toast, DataTable.
// Semua teks dimasukkan lewat textContent, sehingga data dari server tidak dieksekusi sebagai HTML.

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([k, v]) => {
    if (v === undefined || v === null || v === false) return;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  });
  children.flat().forEach((c) => { if (c !== null && c !== undefined && c !== false) node.append(c instanceof Node ? c : document.createTextNode(String(c))); });
  return node;
}

export const rupiah = (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');
const HARI = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export function tanggalID(iso, withDay = true) {
  if (!iso) return '–';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return `${withDay ? HARI[dt.getDay()] + ', ' : ''}${d} ${BULAN[m - 1]} ${y}`;
}
export function isoDate(date) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

// ---------- StatusBadge: label + warna sama di semua layar ----------
const BADGE = { 'Pending Approval': 'badge-pending', Disetujui: 'badge-ok', Ditolak: 'badge-tolak', Dibatalkan: 'badge-batal', Terisi: 'badge-terisi' };
export function StatusBadge(status) {
  return el('span', { class: `badge ${BADGE[status] || 'badge-terisi'}`, text: status });
}

// ---------- StateView: loading / empty / error ----------
export const StateView = {
  loading(container, text = 'Memuat data…') {
    container.replaceChildren(el('div', { class: 'state', role: 'status', 'aria-live': 'polite', 'data-state': 'loading' },
      el('div', { class: 'spinner', 'aria-hidden': 'true' }), el('p', { text })));
  },
  empty(container, { title, text, actionText, onAction }) {
    container.replaceChildren(el('div', { class: 'state', 'data-state': 'empty' },
      el('h3', { text: title }), el('p', { text }),
      actionText ? el('button', { class: 'btn btn-secondary', type: 'button', onclick: onAction, text: actionText }) : null));
  },
  error(container, { message, onRetry }) {
    container.replaceChildren(el('div', { class: 'state error', role: 'alert', 'data-state': 'error' },
      el('h3', { text: 'Data gagal dimuat' }), el('p', { text: message }),
      onRetry ? el('button', { class: 'btn btn-secondary', type: 'button', onclick: onRetry, text: 'Coba Lagi' }) : null));
  },
};

// ---------- FormField: tampilkan / hapus error per field dari respons 422 ----------
export function clearFieldErrors(form) {
  form.querySelectorAll('.field.invalid').forEach((f) => f.classList.remove('invalid'));
  form.querySelectorAll('[aria-invalid]').forEach((i) => i.removeAttribute('aria-invalid'));
}
export function showFieldErrors(form, fields) {
  clearFieldErrors(form);
  let first = null;
  Object.entries(fields || {}).forEach(([name, msg]) => {
    const input = form.querySelector(`[name="${name}"]`);
    if (!input) return;
    const wrap = input.closest('.field');
    wrap.classList.add('invalid');
    wrap.querySelector('.err').textContent = msg;
    input.setAttribute('aria-invalid', 'true');
    first = first || input;
  });
  if (first) first.focus();
  return !!first;
}

// ---------- Tombol sibuk: cegah submit ganda ----------
export async function withBusy(button, busyText, fn) {
  if (button.getAttribute('aria-busy') === 'true') return undefined;
  const label = button.textContent;
  button.setAttribute('aria-busy', 'true');
  button.disabled = true;
  button.textContent = busyText;
  try {
    return await fn();
  } finally {
    button.removeAttribute('aria-busy');
    button.disabled = false;
    button.textContent = label;
  }
}

// ---------- Toast: feedback sukses/gagal ----------
export function toast(type, message) {
  let box = document.querySelector('.toasts');
  if (!box) { box = el('div', { class: 'toasts', 'aria-live': 'polite' }); document.body.append(box); }
  const t = el('div', { class: `toast ${type}`, role: type === 'error' ? 'alert' : 'status' },
    el('span', { text: message }), el('button', { type: 'button', 'aria-label': 'Tutup', text: '×', onclick: () => t.remove() }));
  box.append(t);
  setTimeout(() => t.remove(), 6000);
}

// ---------- ConfirmDialog: konfirmasi aksi penting/destruktif (opsional dengan input alasan) ----------
export function confirmDialog({ title, message, confirmText, danger = false, input = null }) {
  return new Promise((resolve) => {
    const field = input ? el('div', { class: 'field' },
      el('label', { for: 'dlg-input', text: input.label }, el('span', { class: 'req', text: ' *' })),
      el('textarea', { id: 'dlg-input', name: 'dlg_input', maxlength: input.max || 200, placeholder: input.placeholder || '' }),
      el('span', { class: 'help', text: input.help || '' }), el('span', { class: 'err' })) : null;
    const dlg = el('dialog', { class: 'confirm', 'aria-labelledby': 'dlg-title' });
    const form = el('form', { method: 'dialog' },
      el('h2', { id: 'dlg-title', text: title }), el('p', { text: message }), field,
      el('div', { class: 'actions' },
        el('button', { class: 'btn btn-secondary', value: 'batal', type: 'submit', text: 'Batal', formnovalidate: true }),
        el('button', { class: `btn ${danger ? 'btn-danger solid' : 'btn-primary'}`, value: 'ok', type: 'submit', text: confirmText })));
    form.addEventListener('submit', (e) => {
      const ok = e.submitter && e.submitter.value === 'ok';
      if (ok && input) {
        const v = form.querySelector('textarea').value.trim();
        if (v.length < (input.min || 1)) {
          e.preventDefault();
          showFieldErrors(form, { dlg_input: `${input.label} minimal ${input.min} karakter.` });
          return;
        }
      }
      dlg.returnValue = ok ? 'ok' : 'batal';
    });
    dlg.addEventListener('close', () => {
      const value = input ? form.querySelector('textarea').value.trim() : null;
      dlg.remove();
      resolve({ confirmed: dlg.returnValue === 'ok', value });
    });
    dlg.append(form);
    document.body.append(dlg);
    dlg.showModal();
  });
}

// ---------- DataTable: tabel desktop yang menjadi kartu di mobile ----------
export function dataTable(columns, rows) {
  const thead = el('thead', {}, el('tr', {}, columns.map((c) => el('th', { scope: 'col', text: c.label }))));
  const tbody = el('tbody', {}, rows.map((r) => el('tr', {}, columns.map((c) => {
    const v = c.render ? c.render(r) : r[c.key];
    return el('td', { 'data-label': c.label }, v instanceof Node ? v : String(v ?? '–'));
  }))));
  return el('div', { class: 'table-wrap' }, el('table', { class: 'data' }, thead, tbody));
}
