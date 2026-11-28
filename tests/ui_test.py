"""
Uji integrasi UI end-to-end (06_Testing) dengan Playwright: state loading/empty/error/success,
validasi, konflik slot, double submit, role access di UI, dan tampilan mobile.

Persiapan: server berjalan (php -S 127.0.0.1:8000 -t public public/router.php) dengan DB_DRIVER=sqlite,
database baru dari `php database/setup.php --demo`.
Jalankan: python3 tests/ui_test.py --base http://127.0.0.1:8000/ --db storage/database.sqlite
Hasil: tests/hasil/ui_test_result.json + tangkapan layar di tests/hasil/ui/.
Windows: set PYTHONUTF8=1; untuk memakai Microsoft Edge tambahkan --chromium "<path msedge.exe>".
"""
import argparse, datetime, json, os, sqlite3, time
from playwright.sync_api import sync_playwright, expect

ap = argparse.ArgumentParser()
ap.add_argument('--base', default='http://127.0.0.1:8000/')
ap.add_argument('--db', default=os.path.join(os.path.dirname(__file__), '..', 'storage', 'database.sqlite'))
ap.add_argument('--chromium', default=os.environ.get('CHROMIUM_PATH'))
args = ap.parse_args()
BASE = args.base.rstrip('/') + '/'
OUT = os.path.join(os.path.dirname(__file__), 'hasil', 'ui')
os.makedirs(OUT, exist_ok=True)
db = sqlite3.connect(args.db, isolation_level=None)
besok = (datetime.date.today() + datetime.timedelta(days=1)).isoformat()
lusa3 = (datetime.date.today() + datetime.timedelta(days=3)).isoformat()
hasil = []


def catat(id_, skenario, kategori, langkah, expected, aktual, lulus, bukti):
    hasil.append(dict(id=id_, skenario=skenario, kategori=kategori, langkah=langkah, expected=expected, aktual=aktual, lulus=bool(lulus), bukti=bukti))
    print(('LULUS' if lulus else 'GAGAL'), id_, skenario, '\n      aktual:', aktual)


def shot(page, name, full=False):
    page.screenshot(path=os.path.join(OUT, name), full_page=full)
    return 'ui/' + name


def jumlah():
    return db.execute('SELECT COUNT(*) FROM reservasi').fetchone()[0]


def new_page(browser, w=1280, h=900):
    ctx = browser.new_context(viewport={'width': w, 'height': h})
    page = ctx.new_page()
    page.route('**/fonts.googleapis.com/**', lambda r: r.abort())
    page.route('**/fonts.gstatic.com/**', lambda r: r.abort())
    return ctx, page


def masuk(page, username='fajri'):
    """Login akun pengguna demo (dibuat database/setup.php). Memesan dan melihat riwayat wajib login."""
    page.goto(BASE + 'index.html#/login', wait_until='domcontentloaded')
    page.locator('#app .modal-input').nth(0).fill(username)
    page.locator('#app .modal-input').nth(1).fill('123456789')
    page.locator('#app button[type=submit]').click()
    page.locator('.btn-logout-sm').wait_for()


def pilih_slot_dan_lanjut(page, lap, tanggal, jam, akun='fajri'):
    masuk(page, akun)
    page.goto(f'{BASE}index.html#/jadwal/{lap}?tanggal={tanggal}', wait_until='domcontentloaded')
    page.locator(f'.slot[data-jam="{jam}"]').click()
    page.locator('#btn-lanjut').click()
    page.wait_for_selector('#form-reservasi')


with sync_playwright() as p:
    launch = {'args': ['--no-sandbox']}
    if args.chromium:
        launch['executable_path'] = args.chromium
    browser = p.chromium.launch(**launch)

    # ---------------------------------------------------------------- T29 loading state
    ctx, page = new_page(browser)
    tertahan = []
    page.route('**/api/index.php/lapangan*', lambda r: tertahan.append(r))   # respons ditahan dulu
    page.goto(BASE + 'index.html#/', wait_until='domcontentloaded')
    loading = page.locator('[data-state="loading"]')
    loading.wait_for(state='visible')
    terlihat = loading.is_visible()
    teks_loading = loading.inner_text()
    b = shot(page, 'T29_loading_P01.png')
    page.wait_for_timeout(1500)
    for r in tertahan:
        r.continue_()
    page.wait_for_selector('#daftar-lapangan article')
    catat('T29', 'Loading state saat daftar lapangan dimuat (respons API ditahan ±1,5 detik)', 'State UI',
          'Buka P01 dengan respons /lapangan ditahan ±1,5 detik', 'Indikator "Memuat daftar lapangan…" tampil, lalu diganti kartu lapangan',
          f'loading terlihat: {terlihat}; teks: "{teks_loading}"; kartu setelah selesai: {page.locator("#daftar-lapangan article").count()}',
          terlihat and page.locator('#daftar-lapangan article').count() == 4, b)
    ctx.close()

    # ---------------------------------------------------------------- T30 gangguan API + Coba Lagi
    ctx, page = new_page(browser)
    page.route('**/api/index.php/lapangan*', lambda r: r.abort())
    page.goto(BASE + 'index.html#/', wait_until='domcontentloaded')
    page.wait_for_selector('[data-state="error"]')
    pesan = page.locator('[data-state="error"] p').inner_text()
    b1 = shot(page, 'T30_error_P01.png')
    page.unroute('**/api/index.php/lapangan*')
    page.get_by_role('button', name='Coba Lagi').click()
    page.wait_for_selector('#daftar-lapangan article')
    b2 = shot(page, 'T30_pulih_P01.png')
    catat('T30', 'Gangguan API (koneksi gagal) lalu pulih dengan Coba Lagi', 'Gangguan API',
          'Blokir request /lapangan → klik Coba Lagi setelah koneksi pulih', 'Error state + pesan aman + tombol Coba Lagi; setelah dicoba lagi data tampil',
          f'pesan: "{pesan}"; kartu setelah Coba Lagi: {page.locator("#daftar-lapangan article").count()}',
          'Tidak dapat terhubung' in pesan and page.locator('#daftar-lapangan article').count() == 4, f'{b1}, {b2}')
    ctx.close()

    # ---------------------------------------------------------------- T31 validasi client + server
    ctx, page = new_page(browser)
    pilih_slot_dan_lanjut(page, 1, lusa3, '10:00')
    wa_terkunci = page.get_attribute('#f-no_whatsapp', 'readonly') is not None
    page.fill('#f-nama_pemesan', 'An')
    page.click('#btn-kirim')
    err_client = page.locator('.field.invalid').count()
    b1 = shot(page, 'T31_validasi_client_P03.png')
    page.fill('#f-nama_pemesan', 'Andi 123')     # lolos cek klien, ditolak server (huruf saja)
    n0 = jumlah()
    page.click('#btn-kirim')
    page.wait_for_selector('.field.invalid')
    err_server = page.locator('.field.invalid .err').first.inner_text()
    b2 = shot(page, 'T31_validasi_server_P03.png')
    catat('T31', 'Input salah di form reservasi (validasi klien lalu validasi server 422)', 'Input salah',
          'Login → nama "An" → Kirim; lalu nama "Andi 123" → Kirim', 'Nomor WhatsApp terkunci mengikuti akun; pesan di bawah field; data tidak terkirim; pesan server tampil di field yang sama',
          f'WA terkunci: {wa_terkunci}; field error (klien): {err_client}; pesan server: "{err_server}"; jumlah data {n0}→{jumlah()}',
          wa_terkunci and err_client == 1 and 'huruf' in err_server and jumlah() == n0, f'{b1}, {b2}')

    # ---------------------------------------------------------------- T32 success end-to-end
    page.fill('#f-nama_pemesan', 'Andi Pratama')
    page.select_option('select[name="durasi_jam"]', '2')
    page.wait_for_function("document.querySelector('.summary dd:nth-of-type(3)').textContent.includes('12:00')")
    page.fill('textarea[name="catatan"]', 'Butuh rompi tim')
    b0 = shot(page, 'T32_form_terisi_P03.png')
    page.click('#btn-kirim')
    page.wait_for_selector('.kode')
    kode = page.locator('.kode').inner_text()
    toast = page.locator('.toast', has_text='Reservasi terkirim').inner_text().replace('×', '').strip()
    b1 = shot(page, 'T32_sukses_P04.png')
    page.get_by_role('link', name='Lihat Riwayat Reservasi').click()
    page.wait_for_selector(f'[data-kode="{kode}"]')
    badge = page.locator(f'[data-kode="{kode}"] .badge').inner_text()
    b2 = shot(page, 'T32_riwayat_P05.png')
    catat('T32', 'Create dari UI: pilih slot → ubah durasi 2 jam → kirim → konfirmasi → riwayat', 'CRUD valid',
          f'Futsal A {lusa3} 10:00, durasi 2 jam, data valid', 'P04 menampilkan Kode Reservasi + Pending Approval + toast sukses; P05 menampilkan reservasi baru',
          f'kode {kode}; toast "{toast[:60]}…"; badge di P05: {badge}', kode.startswith('SKR-') and badge == 'Pending Approval', f'{b0}, {b1}, {b2}')
    ctx.close()

    # ---------------------------------------------------------------- T33 double submit dari UI
    ctx, page = new_page(browser)
    pilih_slot_dan_lanjut(page, 2, lusa3, '13:00', 'daffa')
    page.fill('#f-nama_pemesan', 'Citra Ayu')
    n0 = jumlah()
    page.evaluate("() => { const b = document.querySelector('#btn-kirim'); b.click(); b.click(); b.click(); }")
    busy = page.locator('#btn-kirim').inner_text() if page.locator('#btn-kirim').count() else '(sudah pindah halaman)'
    page.wait_for_selector('.kode')
    catat('T33', 'Double submit dari UI: tombol Kirim diklik 3 kali cepat', 'Double submit',
          'Tiga klik beruntun pada Kirim Reservasi', 'Tombol berubah "Memproses…" dan nonaktif; hanya satu reservasi tersimpan',
          f'label tombol saat proses: "{busy}"; jumlah data {n0}→{jumlah()}', jumlah() == n0 + 1, shot(page, 'T33_double_submit_P04.png'))
    ctx.close()

    # ---------------------------------------------------------------- T34 konflik: penahanan habis saat mengisi form
    ctx, page = new_page(browser)
    pilih_slot_dan_lanjut(page, 3, lusa3, '16:00', 'fachry')
    page.fill('#f-nama_pemesan', 'Dewi Lestari')
    db.execute("UPDATE slot SET lock_sampai = '2000-01-01 00:00:00' WHERE status_slot = 'Dikunci' AND id_lapangan = 3")
    n0 = jumlah()
    page.click('#btn-kirim')
    page.wait_for_selector('.banner.danger')
    banner = page.locator('.banner.danger').inner_text()
    timer = page.locator('.timer').inner_text()
    nama_tetap = page.input_value('#f-nama_pemesan')
    b = shot(page, 'T34_konflik_P03.png')
    page.get_by_role('button', name='Pilih Slot Lain').click()
    page.wait_for_selector('.slot')
    catat('T34', 'Slot tidak lagi ditahan saat Kirim (simulasi lewat 10 menit)', 'Konflik',
          'Isi form → kunci di database dikedaluwarsakan → Kirim', 'Banner + "Pilih Slot Lain", timer "Dilepas", isian tetap, tidak ada data tersimpan',
          f'banner "{banner[:70]}…"; timer {timer}; nama tetap "{nama_tetap}"; jumlah data {n0}→{jumlah()}; kembali ke P02: {page.locator(".slot").count() > 0}',
          'Pilih Slot Lain' in banner and timer == 'Dilepas' and nama_tetap == 'Dewi Lestari' and jumlah() == n0, b)
    ctx.close()

    # ---------------------------------------------------------------- T35 empty state + search/filter/sort di P07
    ctx, page = new_page(browser)
    page.goto(BASE + 'admin.html#/login', wait_until='domcontentloaded')
    page.fill('#f-username', 'admin'); page.fill('#f-password', 'sehatkuy'); page.click('button[type=submit]')
    page.wait_for_selector('table.data')
    page.fill('#f-q', 'zzzz'); page.select_option('#f-status', ''); page.click('text=Terapkan')
    page.wait_for_selector('[data-state="empty"]')
    kosong = page.locator('[data-state="empty"] h3').inner_text()
    b1 = shot(page, 'T35_empty_P07.png')
    page.get_by_role('button', name='Reset filter').first.click()
    page.wait_for_selector('table.data')
    page.fill('#f-q', 'andi'); page.select_option('#f-status', ''); page.select_option('#f-sort', 'dibuat_pada'); page.select_option('#f-order', 'desc')
    page.click('text=Terapkan')
    page.wait_for_function("location.hash.includes('sort=dibuat_pada')")
    page.wait_for_selector('table.data')
    baris = page.locator('table.data tbody tr').count()
    hash_ = page.evaluate('location.hash')
    b2 = shot(page, 'T35_search_sort_P07.png', True)
    catat('T35', 'Admin: pencarian tanpa hasil (empty state) lalu search + filter + sort', 'Search/filter/sort',
          'q=zzzz → Reset filter → q=andi, status semua, sort waktu dibuat turun', 'Empty state "Belum ada reservasi yang cocok" + Reset filter; hasil "andi" tampil; parameter tersimpan di URL',
          f'empty: "{kosong}"; baris hasil "andi": {baris}; URL {hash_}', kosong == 'Belum ada reservasi yang cocok' and baris >= 2 and 'q=andi' in hash_, f'{b1}, {b2}')

    # ---------------------------------------------------------------- T36 Tolak dengan alasan (update admin) + dialog validasi
    kode_pending = db.execute("SELECT kode_reservasi FROM reservasi WHERE status_reservasi = 'Pending Approval' AND nama_pemesan = 'Citra Ayu'").fetchone()[0]
    page.goto(f'{BASE}admin.html#/reservasi/{kode_pending}', wait_until='domcontentloaded')
    page.get_by_role('button', name='Tolak', exact=True).click()
    page.fill('#dlg-input', 'penuh')
    page.get_by_role('button', name='Tolak Reservasi').click()
    dlg_err = page.locator('dialog .err').inner_text()
    b1 = shot(page, 'T36_dialog_alasan_P08.png')
    page.fill('#dlg-input', 'Lapangan dipakai turnamen internal kampus.')
    page.get_by_role('button', name='Tolak Reservasi').click()
    page.wait_for_selector('.badge-tolak')
    toast = page.locator('.toast').last.inner_text().replace('×', '').strip()
    b2 = shot(page, 'T36_ditolak_P08.png')
    catat('T36', 'Admin menolak reservasi: alasan terlalu pendek lalu alasan valid', 'Business rule',
          f'P08 {kode_pending} → Tolak → alasan "penuh" → alasan 40 karakter', 'Dialog menahan alasan < 10 karakter; setelah valid status Ditolak + toast',
          f'pesan dialog: "{dlg_err}"; toast "{toast[:60]}"; status DB {db.execute("SELECT status_reservasi FROM reservasi WHERE kode_reservasi=?", (kode_pending,)).fetchone()[0]}',
          'minimal 10' in dlg_err and 'ditolak' in toast.lower(), f'{b1}, {b2}')
    arsip_pengelola = page.get_by_role('button', name='Arsipkan (hapus dari daftar)').count()
    ctx.close()

    # ---------------------------------------------------------------- T37 role access di UI (petugas vs pengelola)
    ctx, page = new_page(browser)
    page.goto(BASE + 'admin.html#/login', wait_until='domcontentloaded')
    page.fill('#f-username', 'petugas'); page.fill('#f-password', 'sehatkuy'); page.click('button[type=submit]')
    page.wait_for_selector('table.data, [data-state]')
    page.goto(f'{BASE}admin.html#/reservasi/{kode_pending}', wait_until='domcontentloaded')
    page.wait_for_selector('aside .grid')
    arsip_petugas = page.get_by_role('button', name='Arsipkan (hapus dari daftar)').count()
    catatan = page.locator('aside .grid').inner_text()
    b = shot(page, 'T37_petugas_P08.png')
    catat('T37', 'Role access di UI: tombol Arsipkan hanya untuk pengelola', 'Role access',
          f'Buka {kode_pending} (Ditolak) sebagai pengelola, lalu sebagai petugas', 'Pengelola melihat Arsipkan; petugas tidak, diganti keterangan',
          f'tombol untuk pengelola: {arsip_pengelola}; untuk petugas: {arsip_petugas}; keterangan petugas: "{catatan.strip()}"',
          arsip_pengelola == 1 and arsip_petugas == 0 and 'pengelola' in catatan, b)
    ctx.close()

    # ---------------------------------------------------------------- T38 pembatalan oleh pemesan di P05
    ctx, page = new_page(browser)
    kode_andi = db.execute("SELECT kode_reservasi FROM reservasi WHERE status_reservasi='Pending Approval' AND no_whatsapp='081234567890' ORDER BY id_reservasi DESC").fetchone()[0]
    page.goto(f'{BASE}index.html#/riwayat', wait_until='domcontentloaded')
    page.wait_for_selector('#hasil-riwayat [data-state="empty"]')
    tertutup = page.locator('[data-kode]').count() == 0 and not page.is_visible('[data-nav="riwayat"]')
    masuk(page)
    page.click('[data-nav="riwayat"]')
    page.wait_for_selector(f'[data-kode="{kode_andi}"]')
    page.locator(f'[data-kode="{kode_andi}"]').get_by_role('button', name='Batalkan Reservasi').click()
    page.get_by_role('button', name='Ya, Batalkan').click()
    page.wait_for_selector(f'[data-kode="{kode_andi}"] .badge-batal')
    b = shot(page, 'T38_dibatalkan_P05.png', True)
    st = db.execute('SELECT status_reservasi FROM reservasi WHERE kode_reservasi=?', (kode_andi,)).fetchone()[0]
    sisa_tombol = page.locator(f'[data-kode="{kode_andi}"]').get_by_role('button', name='Batalkan Reservasi').count()
    catat('T38', 'Pemesan membatalkan reservasi Pending dari Riwayat Reservasi', 'CRUD valid',
          f'Buka P05 tanpa login → login → Batalkan {kode_andi} → konfirmasi', 'Tanpa login riwayat tertutup; setelah login: dialog konfirmasi, status Dibatalkan, tombol Batalkan hilang',
          f'tertutup tanpa login: {tertutup}; status DB {st}; tombol Batalkan tersisa: {sisa_tombol}', tertutup and st == 'Dibatalkan' and sisa_tombol == 0, b)
    ctx.close()

    # ---------------------------------------------------------------- T39 tampilan mobile 390 px
    lebar = {}
    ctx, page = new_page(browser, 390, 844)
    masuk(page)
    for nama, url in [('P02', f'index.html#/jadwal/1?tanggal={besok}'), ('P05', 'index.html#/riwayat')]:
        page.goto(BASE + url, wait_until='domcontentloaded'); page.wait_for_timeout(700)
        # scrollWidth saja tidak cukup: overflow-x: hidden menyembunyikan konten yang terpotong
        lebar[nama] = page.evaluate("Math.max(document.documentElement.scrollWidth, document.getElementById('app').getBoundingClientRect().width)")
        shot(page, f'T39_mobile_{nama}.png', True)
    page.goto(BASE + 'admin.html#/login', wait_until='domcontentloaded')
    page.fill('#f-username', 'admin'); page.fill('#f-password', 'sehatkuy'); page.click('button[type=submit]')
    page.wait_for_selector('table.data, [data-state]'); page.wait_for_timeout(500)
    lebar['P07'] = page.evaluate('document.documentElement.scrollWidth')
    shot(page, 'T39_mobile_P07.png', True)
    catat('T39', 'Tampilan mobile 390 px tanpa horizontal scroll (NFR-01)', 'Responsive',
          'Viewport 390×844: P02, P05, P07', 'Lebar halaman = 390 px; tabel antrean menjadi kartu',
          'scrollWidth ' + ', '.join(f'{k}={v}' for k, v in lebar.items()), all(v <= 390 for v in lebar.values()),
          'ui/T39_mobile_P02.png, ui/T39_mobile_P05.png, ui/T39_mobile_P07.png')
    ctx.close()
    browser.close()

lulus = sum(1 for h in hasil if h['lulus'])
print(f'\nRingkasan UI: {lulus} dari {len(hasil)} skenario lulus.')
meta = {'dijalankan_pada': datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S'), 'base_url': BASE, 'lulus': lulus, 'total': len(hasil)}
with open(os.path.join(os.path.dirname(__file__), 'hasil', 'ui_test_result.json'), 'w') as f:
    json.dump({'meta': meta, 'hasil': hasil}, f, ensure_ascii=False, indent=2)
