<?php
/**
 * Konfigurasi aplikasi Sehat Kuy Reserve.
 * Nilai bawaan cocok untuk XAMPP (MySQL/MariaDB, user root tanpa password).
 * Setiap nilai dapat ditimpa lewat environment variable tanpa mengubah file ini.
 */
$env = static function (string $key, ?string $default = null): ?string {
    $v = getenv($key);
    return ($v === false || $v === '') ? $default : $v;
};

$isVercel = ($env('VERCEL') !== null) || ($env('VERCEL_ENV') !== null);
$defaultDriver = $isVercel ? 'sqlite' : 'mysql';
$defaultSqlitePath = $isVercel ? (sys_get_temp_dir() . '/sehat_kuy_reserve.sqlite') : (__DIR__ . '/../storage/database.sqlite');
$defaultLogPath = $isVercel ? (sys_get_temp_dir() . '/sehat_kuy_app.log') : (__DIR__ . '/../storage/logs/app.log');

return [
    'db' => [
        'driver'      => $env('DB_DRIVER', $defaultDriver),            // mysql | sqlite
        'host'        => $env('DB_HOST', '127.0.0.1'),
        'port'        => $env('DB_PORT', '3306'),
        'name'        => $env('DB_NAME', 'sehat_kuy_reserve'),
        'user'        => $env('DB_USER', 'root'),
        'pass'        => $env('DB_PASS', ''),
        'sqlite_path' => $env('DB_SQLITE_PATH', $defaultSqlitePath),
    ],
    'app' => [
        'timezone'          => 'Asia/Jakarta',
        'lock_menit'        => 10,   // BR-05: slot ditahan 10 menit
        'maks_durasi_jam'   => 3,    // BR-04: maksimal 3 jam berurutan
        'maks_hari_ke_depan'=> 30,   // A-08 (asumsi P10): reservasi paling jauh 30 hari ke depan
        'per_page_default'  => 10,
        'per_page_maks'     => 50,
        'log_path'          => $defaultLogPath,
        'debug'             => $env('APP_DEBUG', '0') === '1',
    ],
];
