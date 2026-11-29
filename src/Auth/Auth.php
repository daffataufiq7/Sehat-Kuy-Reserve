<?php
declare(strict_types=1);

namespace App\Auth;

use App\Http\ApiException;
use App\Http\Request;

/**
 * Authentication (siapa penggunanya?) dan authorization (apa yang boleh dilakukan?) untuk admin.
 * Pengguna publik tidak punya akun (DEC-03); kepemilikan reservasi dibuktikan dengan
 * pasangan nomor WhatsApp + Kode Reservasi (DEC-24) dan diperiksa di ReservasiService.
 */
final class Auth
{
    public const ROLE_PENGELOLA = 'pengelola';
    public const ROLE_PETUGAS = 'petugas';

    /** Matriks izin admin (L. Praktik 8). Pengguna publik ditangani terpisah. */
    private const IZIN = [
        'reservasi.list'       => [self::ROLE_PENGELOLA, self::ROLE_PETUGAS],
        'reservasi.detail'     => [self::ROLE_PENGELOLA, self::ROLE_PETUGAS],
        'reservasi.verifikasi' => [self::ROLE_PENGELOLA, self::ROLE_PETUGAS],
        'reservasi.arsip'      => [self::ROLE_PENGELOLA],
        'lapangan.list'        => [self::ROLE_PENGELOLA, self::ROLE_PETUGAS],
        'lapangan.kelola'      => [self::ROLE_PENGELOLA, self::ROLE_PETUGAS],
    ];

    public static function startSession(): void
    {
        if (session_status() === PHP_SESSION_ACTIVE) {
            return;
        }
        if (PHP_SAPI === 'cli') {          // skrip setup/seed: sesi cukup di memori
            $_SESSION ??= [];
            return;
        }
        session_name('SKRSESSID');
        session_set_cookie_params([
            'lifetime' => 0,
            'path'     => '/',
            'httponly' => true,
            'samesite' => 'Lax',
            'secure'   => (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off'),
        ]);
        session_start();
    }

    public static function login(array $admin): string
    {
        self::startSession();
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_regenerate_id(true);   // cegah session fixation
        }
        $_SESSION['admin'] = [
            'id_admin' => (int) $admin['id_admin'],
            'nama'     => $admin['nama'],
            'username' => $admin['username'],
            'role'     => $admin['role'],
        ];
        $_SESSION['csrf'] = bin2hex(random_bytes(16));
        return $_SESSION['csrf'];
    }

    public static function logout(): void
    {
        self::startSession();
        $_SESSION = [];
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_destroy();
        }
    }

    public static function user(): ?array
    {
        self::startSession();
        return $_SESSION['admin'] ?? null;
    }

    public static function csrfToken(): ?string
    {
        self::startSession();
        return $_SESSION['csrf'] ?? null;
    }

    /** Wajib login admin (401) + punya izin (403). Untuk aksi yang mengubah data, cek token CSRF. */
    public static function requireAdmin(Request $req, string $ability, bool $mutating = false): array
    {
        $user = self::user();
        if ($user === null) {
            throw ApiException::unauthenticated();
        }
        if ($mutating) {
            $token = $req->header('X-CSRF-Token');
            if (!$token || !hash_equals((string) self::csrfToken(), $token)) {
                throw ApiException::forbidden('Sesi tidak valid. Muat ulang halaman lalu coba lagi.', 'CSRF_TIDAK_VALID');
            }
        }
        if (!self::can($user, $ability)) {
            throw ApiException::forbidden('Peran Anda (' . $user['role'] . ') tidak memiliki izin untuk aksi ini.');
        }
        return $user;
    }

    public static function can(array $user, string $ability): bool
    {
        return in_array($user['role'], self::IZIN[$ability] ?? [], true);
    }
}
