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

    private const COOKIE_ADMIN = 'SKR_ADM_TOKEN';
    private const COOKIE_USER  = 'SKR_USR_TOKEN';

    /** Matriks izin admin (L. Praktik 8). Pengguna publik ditangani terpisah. */
    private const IZIN = [
        'reservasi.list'       => [self::ROLE_PENGELOLA, self::ROLE_PETUGAS],
        'reservasi.detail'     => [self::ROLE_PENGELOLA, self::ROLE_PETUGAS],
        'reservasi.verifikasi' => [self::ROLE_PENGELOLA, self::ROLE_PETUGAS],
        'reservasi.arsip'      => [self::ROLE_PENGELOLA],
        'lapangan.list'        => [self::ROLE_PENGELOLA, self::ROLE_PETUGAS],
        'lapangan.kelola'      => [self::ROLE_PENGELOLA, self::ROLE_PETUGAS],
    ];

    private static function secretKey(): string
    {
        $envKey = getenv('APP_SECRET');
        return ($envKey !== false && $envKey !== '') ? $envKey : 'skr-serverless-hmac-secret-key-2026-ti-k';
    }

    private static function makeSignedToken(array $payload): string
    {
        $json = json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        $b64 = rtrim(strtr(base64_encode((string) $json), '+/', '-_'), '=');
        $sig = hash_hmac('sha256', $b64, self::secretKey());
        return $b64 . '.' . $sig;
    }

    private static function verifySignedToken(?string $token): ?array
    {
        if (!$token || !str_contains($token, '.')) {
            return null;
        }
        [$b64, $sig] = explode('.', $token, 2);
        $expected = hash_hmac('sha256', $b64, self::secretKey());
        if (!hash_equals($expected, $sig)) {
            return null;
        }
        $raw = base64_decode(strtr($b64, '-_', '+/'), true);
        if ($raw === false) {
            return null;
        }
        $data = json_decode($raw, true);
        return is_array($data) ? $data : null;
    }

    private static function setSignedCookie(string $name, string $value, int $ttl = 86400): void
    {
        if (PHP_SAPI === 'cli' || headers_sent()) {
            return;
        }
        $secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
            || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
        setcookie($name, $value, [
            'expires'  => $value === '' ? time() - 3600 : time() + $ttl,
            'path'     => '/',
            'httponly' => true,
            'samesite' => 'Lax',
            'secure'   => $secure,
        ]);
    }

    public static function startSession(): void
    {
        if (session_status() !== PHP_SESSION_ACTIVE) {
            if (PHP_SAPI === 'cli') {
                $_SESSION ??= [];
            } else {
                $secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
                    || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
                session_name('SKRSESSID');
                session_set_cookie_params([
                    'lifetime' => 0,
                    'path'     => '/',
                    'httponly' => true,
                    'samesite' => 'Lax',
                    'secure'   => $secure,
                ]);
                @session_start();
            }
        }
        // Pulihkan sesi dari signed cookie bila di lingkungan serverless (container berganti)
        if (empty($_SESSION['admin']) && !empty($_COOKIE[self::COOKIE_ADMIN])) {
            $adm = self::verifySignedToken((string) $_COOKIE[self::COOKIE_ADMIN]);
            if ($adm && isset($adm['id_admin'], $adm['csrf'])) {
                $_SESSION['admin'] = [
                    'id_admin' => (int) $adm['id_admin'],
                    'nama'     => (string) $adm['nama'],
                    'username' => (string) $adm['username'],
                    'role'     => (string) $adm['role'],
                ];
                $_SESSION['csrf'] = (string) $adm['csrf'];
            }
        }
        if (empty($_SESSION['user']) && !empty($_COOKIE[self::COOKIE_USER])) {
            $usr = self::verifySignedToken((string) $_COOKIE[self::COOKIE_USER]);
            if ($usr && isset($usr['id_pengguna'], $usr['no_whatsapp'])) {
                $_SESSION['user'] = [
                    'id_pengguna' => (int) $usr['id_pengguna'],
                    'nama'        => (string) $usr['nama'],
                    'username'    => (string) $usr['username'],
                    'email'       => (string) $usr['email'],
                    'no_whatsapp' => (string) $usr['no_whatsapp'],
                ];
            }
        }
    }

    public static function login(array $admin): string
    {
        self::startSession();
        if (session_status() === PHP_SESSION_ACTIVE && PHP_SAPI !== 'cli') {
            @session_regenerate_id(true);   // cegah session fixation
        }
        $csrf = bin2hex(random_bytes(16));
        $_SESSION['admin'] = [
            'id_admin' => (int) $admin['id_admin'],
            'nama'     => $admin['nama'],
            'username' => $admin['username'],
            'role'     => $admin['role'],
        ];
        $_SESSION['csrf'] = $csrf;
        $token = self::makeSignedToken($_SESSION['admin'] + ['csrf' => $csrf]);
        self::setSignedCookie(self::COOKIE_ADMIN, $token);
        return $csrf;
    }

    public static function loginUser(array $userPayload): void
    {
        self::startSession();
        $_SESSION['user'] = $userPayload;
        $token = self::makeSignedToken($userPayload);
        self::setSignedCookie(self::COOKIE_USER, $token);
    }

    public static function logoutUser(): void
    {
        self::startSession();
        unset($_SESSION['user'], $_COOKIE[self::COOKIE_USER]);
        self::setSignedCookie(self::COOKIE_USER, '');
    }

    public static function logout(): void
    {
        self::startSession();
        unset($_SESSION['admin'], $_SESSION['csrf'], $_COOKIE[self::COOKIE_ADMIN]);
        self::setSignedCookie(self::COOKIE_ADMIN, '');
        if (session_status() === PHP_SESSION_ACTIVE && empty($_SESSION['user'])) {
            @session_destroy();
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
