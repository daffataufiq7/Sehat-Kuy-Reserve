<?php
declare(strict_types=1);

/**
 * Daftar endpoint (kontrak lengkap: 02_CRUD_Contract). Base URL: /api
 * Entitas CRUD inti: RESERVASI. LAPANGAN dan SLOT disediakan sebagai data pendukung (read + lock).
 */

use App\Auth\Auth;
use App\Http\ApiException;
use App\Http\Request;
use App\Http\Response;
use App\Http\Router;
use App\Repository\AdminRepository;
use App\Repository\LapanganRepository;
use App\Repository\PenggunaRepository;
use App\Service\ReservasiService;
use App\Service\SlotService;
use App\Support\Validator;

$router = new Router();

// ---------------------------------------------------------------- data pendukung (publik)
$router->add('GET', '/lapangan', function (Request $req) {
    $repo = new LapanganRepository();
    $in = Validator::make($req->query)->onlyFields(['jenis'])->in('jenis', $repo->jenisTersedia(), false, 'Jenis olahraga')->validate();
    $items = $repo->listAktif($in['jenis']);
    return Response::ok($items, $items ? '' : 'Belum ada lapangan untuk jenis ini.', ['total' => count($items), 'jenis_tersedia' => $repo->jenisTersedia()]);
});

$router->add('GET', '/lapangan/{id}/slot', function (Request $req, array $p) {
    if (!ctype_digit($p['id'])) {
        throw ApiException::notFound('Lapangan tidak ditemukan.');
    }
    return Response::ok((new SlotService())->jadwal((int) $p['id'], $req->query));
});

$router->add('POST', '/slot/lock', function (Request $req) {
    return Response::created((new SlotService())->lock($req->json()), 'Slot ditahan untuk Anda selama 10 menit.');
});

$router->add('DELETE', '/slot/lock/{token}', function (Request $req, array $p) {
    return Response::ok((new SlotService())->release($p['token']), 'Penahanan slot dilepas.');
});

// ---------------------------------------------------------------- RESERVASI (CRUD inti)
$router->add('POST', '/reservasi', function (Request $req) {
    [$data, $sudahAda] = (new ReservasiService())->create($req->json());
    return $sudahAda
        ? Response::ok($data, 'Reservasi ini sudah tercatat sebelumnya. Tidak ada data ganda yang dibuat.')
        : Response::created($data, 'Reservasi terkirim dan menunggu verifikasi admin. Simpan Kode Reservasi Anda.');
});

$router->add('GET', '/reservasi', function (Request $req) {
    $r = (new ReservasiService())->list($req);
    return Response::ok($r['items'], $r['items'] ? '' : 'Belum ada reservasi yang cocok dengan pencarian.', $r['meta']);
});

$router->add('GET', '/reservasi/{kode}', function (Request $req, array $p) {
    return Response::ok((new ReservasiService())->detail($p['kode'], $req->query));
});

$router->add('PATCH', '/reservasi/{kode}/status', function (Request $req, array $p) {
    $data = (new ReservasiService())->ubahStatus($p['kode'], $req);
    $pesan = [
        'Disetujui'  => 'Reservasi disetujui. Slot kini berstatus Terisi.',
        'Ditolak'    => 'Reservasi ditolak. Slot dikembalikan menjadi Tersedia.',
        'Dibatalkan' => 'Reservasi dibatalkan. Slot dikembalikan menjadi Tersedia.',
    ][$data['status']] ?? 'Status diperbarui.';
    return Response::ok($data, $pesan);
});

$router->add('DELETE', '/reservasi/{kode}', function (Request $req, array $p) {
    return Response::ok((new ReservasiService())->arsipkan($p['kode'], $req), 'Reservasi diarsipkan. Data tetap tersimpan untuk audit.');
});

$router->add('GET', '/riwayat', function (Request $req) {
    $r = (new ReservasiService())->riwayat($req->query);
    return Response::ok($r['items'], $r['items'] ? '' : 'Tidak ada reservasi dengan nomor WhatsApp dan Kode Reservasi tersebut.',
        ['total' => count($r['items'])]);
});

$router->add('GET', '/user/riwayat', function () {
    $items = (new ReservasiService())->riwayatAkun();
    return Response::ok($items, $items ? '' : 'Belum ada reservasi pada akun ini.', ['total' => count($items)]);
});

// ---------------------------------------------------------------- autentikasi admin (P06)
$router->add('POST', '/auth/login', function (Request $req) {
    $in = Validator::make($req->json())
        ->onlyFields(['username', 'password'])
        ->pattern('username', '/^[A-Za-z0-9_.]{3,30}$/', true, 'Username wajib diisi (3–30 huruf/angka).')
        ->text('password', 1, 100, true, 'Password')
        ->validate();
    $admin = (new AdminRepository())->findByUsername($in['username']);
    if (!$admin || !password_verify((string) ($req->json()['password'] ?? ''), $admin['password_hash'])) {
        throw new ApiException(401, 'LOGIN_GAGAL', 'Username atau password salah.');
    }
    $csrf = Auth::login($admin);
    return Response::ok(['nama' => $admin['nama'], 'username' => $admin['username'], 'role' => $admin['role'], 'csrf_token' => $csrf],
        'Login berhasil.');
});

$router->add('GET', '/auth/me', function () {
    $u = Auth::user() ?? throw ApiException::unauthenticated('Sesi admin tidak ditemukan. Silakan login.');
    return Response::ok($u + ['csrf_token' => Auth::csrfToken()]);
});

$router->add('POST', '/auth/logout', function () {
    Auth::logout();
    return Response::ok(null, 'Anda telah keluar.');
});

// ---------------------------------------------------------------- autentikasi pengguna (P01-P05)
$router->add('POST', '/user/login', function (Request $req) {
    $in = Validator::make($req->json())
        ->onlyFields(['identifier', 'password'])
        ->text('identifier', 1, 100, true, 'Username / Email / No. HP')
        ->text('password', 1, 100, true, 'Password')
        ->validate();

    $repo = new PenggunaRepository();
    $user = $repo->findByLogin($in['identifier']);
    if (!$user || !password_verify((string) ($req->json()['password'] ?? ''), $user['password_hash'])) {
        throw new ApiException(401, 'LOGIN_GAGAL', 'Username, email, nomor HP, atau password salah.');
    }

    Auth::startSession();
    $_SESSION['user'] = [
        'id_pengguna' => (int) $user['id_pengguna'],
        'nama'        => $user['nama'],
        'username'    => $user['username'],
        'email'       => $user['email'],
        'no_whatsapp' => $user['no_telp'],
    ];

    return Response::ok($_SESSION['user'], "Login berhasil! Selamat datang, {$user['nama']}.");
});

$router->add('GET', '/user/me', function () {
    Auth::startSession();
    $user = $_SESSION['user'] ?? null;
    return Response::ok($user);
});

$router->add('POST', '/user/logout', function () {
    Auth::startSession();
    unset($_SESSION['user']);
    return Response::ok(null, 'Anda telah keluar dari akun pengguna.');
});

$router->add('GET', '/user/members', function () {
    $members = (new PenggunaRepository())->all();
    return Response::ok($members);
});

return $router;
