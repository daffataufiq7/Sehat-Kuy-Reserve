# Sehat Kuy Reserve – Modul CRUD Reservasi (Pertemuan 10)

Implementasi satu modul CRUD inti **RESERVASI** yang terintegrasi dari UI sampai database:
request → validasi server → authentication/authorization → business rules & status flow → transaksi database → response JSON → state UI.

- **Backend:** PHP 8 tanpa framework (PDO), cocok untuk XAMPP. Database MySQL/MariaDB (atau SQLite untuk uji otomatis).
- **Frontend:** HTML + CSS + JavaScript (ES module) yang memanggil API; tidak ada akses database langsung dari UI.
- **Pengujian:** `tests/api_test.php` (28 skenario API) dan `tests/ui_test.py` (11 skenario UI, Playwright).

## Struktur folder

```
config/config.php            konfigurasi DB & aturan (lock 10 menit, maks 3 jam, maks 30 hari)
database/schema.mysql.sql    skema MySQL/MariaDB (impor lewat phpMyAdmin)
database/schema.sqlite.sql   skema SQLite (uji otomatis)
database/setup.php           buat ulang database + data awal (+ --demo contoh reservasi)
src/Http/                    Request, Response (pola respons seragam), Router, ApiException
src/Support/                 Database (transaksi), Validator (validasi server), Clock
src/Auth/Auth.php            sesi admin, CSRF, matriks izin role
src/Repository/              akses tabel lapangan, slot, reservasi, admin
src/Service/                 SlotService (jadwal, temporary lock), ReservasiService (CRUD + status flow), StatusFlow
src/routes.php               daftar endpoint
public/api/index.php         front controller API (+ .htaccess untuk URL /api/...)
public/index.html            P01–P05 (pengguna)  · public/admin.html  P06–P08 (admin)
public/assets/js/api.js      API client terpusat (base URL, CSRF, timeout, format error)
public/assets/js/components.js  komponen reusable: StateView, StatusBadge, FormField error, Toast, ConfirmDialog, DataTable
tests/                       uji API & UI; hasil di tests/hasil/
```

## Menjalankan di XAMPP (Windows)

1. Salin folder `sehat-kuy-reserve` ke `C:\xampp\htdocs\`.
2. Jalankan Apache dan MySQL dari XAMPP Control Panel.
3. Buat database dan data awal (pilih salah satu):
   - Command Prompt: `cd C:\xampp\htdocs\sehat-kuy-reserve` lalu `C:\xampp\php\php.exe database\setup.php --demo`
   - atau impor `database/schema.mysql.sql` di phpMyAdmin, lalu jalankan perintah di atas tanpa `--demo` untuk mengisi lapangan dan akun admin.
4. Buka `http://localhost/sehat-kuy-reserve/public/` (pengguna) dan `http://localhost/sehat-kuy-reserve/public/admin.html` (admin).

Bila password MySQL root tidak kosong, set environment variable `DB_PASS` atau ubah nilai bawaan di `config/config.php`.

## Menjalankan tanpa XAMPP (PHP built-in server + SQLite)

```bash
DB_DRIVER=sqlite php database/setup.php --demo
DB_DRIVER=sqlite php -S 127.0.0.1:8000 -t public public/router.php
```
Windows (Command Prompt): `set DB_DRIVER=sqlite` sebelum kedua perintah.

## Akun demo

Akun admin (login di `admin.html`):

| Username | Password | Role | Boleh |
|---|---|---|---|
| admin | sehatkuy | pengelola | lihat antrean, Setujui/Tolak, arsipkan reservasi Ditolak/Dibatalkan |
| petugas | sehatkuy | petugas | lihat antrean, Setujui/Tolak (tidak boleh arsip) |

Akun pengguna (login lewat tombol **Masuk**; bisa memakai username, email, atau nomor WhatsApp):

| Username | Password | Nomor WhatsApp |
|---|---|---|
| fajri | 123456789 | 081234567890 |
| daffa | 123456789 | 085712345678 |
| fachry | 123456789 | 087811223344 |

Jadwal lapangan bisa dilihat tanpa login. **Memesan** dan membuka **Riwayat Reservasi** wajib login. Riwayat
menampilkan semua reservasi dengan nomor WhatsApp akun, dan nomor di form reservasi mengikuti akun.

## Endpoint ringkas (kontrak lengkap: 02_CRUD_Contract)

| Aksi | Method + Route | Izin |
|---|---|---|
| Daftar lapangan | `GET /api/lapangan?jenis=` | publik |
| Jadwal slot | `GET /api/lapangan/{id}/slot?tanggal=YYYY-MM-DD` | publik |
| Tahan slot 10 menit | `POST /api/slot/lock` · lepas: `DELETE /api/slot/lock/{token}` | publik |
| **Create** reservasi | `POST /api/reservasi` | publik (butuh lock_token) |
| **Read** list antrean | `GET /api/reservasi?q=&status=&id_lapangan=&tanggal_dari=&tanggal_sampai=&sort=&order=&page=&per_page=` | admin |
| **Read** detail | `GET /api/reservasi/{kode}` (`?no_whatsapp=` untuk pemesan) | admin / pemesan |
| **Read** riwayat akun (dipakai halaman Riwayat) | `GET /api/user/riwayat` | pengguna login |
| **Read** riwayat lewat kode (tidak dipakai UI) | `GET /api/riwayat?no_whatsapp=&kode_reservasi=` | pemesan |
| **Update** status | `PATCH /api/reservasi/{kode}/status` | admin (Setujui/Tolak) · pemesan (Batalkan) |
| **Delete** (arsip) | `DELETE /api/reservasi/{kode}` | pengelola |
| Login / sesi / keluar admin | `POST /api/auth/login` · `GET /api/auth/me` · `POST /api/auth/logout` | – |
| Login / sesi / keluar pengguna | `POST /api/user/login` · `GET /api/user/me` · `POST /api/user/logout` | – |

Tanpa mod_rewrite, ganti `/api/` dengan `/api/index.php/` (frontend sudah memakai bentuk ini).

## Menjalankan pengujian

```bash
# terminal 1
DB_DRIVER=sqlite PHP_CLI_SERVER_WORKERS=4 php -S 127.0.0.1:8000 -t public public/router.php
# terminal 2 (membuat ulang database! jangan pada data asli)
DB_DRIVER=sqlite php tests/api_test.php --reset --base=http://127.0.0.1:8000/api
DB_DRIVER=sqlite php database/setup.php --demo && python3 tests/ui_test.py --base http://127.0.0.1:8000/ --db storage/database.sqlite
```

Uji T28 (server error 500) memerlukan server kedua yang sengaja diarahkan ke database yang tidak ada, misalnya
`DB_DRIVER=sqlite DB_SQLITE_PATH=/tidak/ada/db.sqlite php -S 127.0.0.1:8001 -t public public/router.php`, lalu tambahkan
`--base-broken=http://127.0.0.1:8001/api`. Tanpa opsi itu T28 dilewati.

Uji UI di Windows (PowerShell): jalankan `$env:PYTHONUTF8='1'` dulu agar hasil uji bisa ditulis. Untuk memakai
Microsoft Edge, tambahkan `--chromium "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"`.

Untuk menguji di MySQL XAMPP: `php tests/api_test.php --reset --base=http://localhost/sehat-kuy-reserve/public/api/index.php`
(skrip uji membaca konfigurasi DB yang sama dengan aplikasi).
