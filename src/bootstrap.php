<?php
declare(strict_types=1);

/**
 * Bootstrap: autoload kelas App\*, konfigurasi, zona waktu, dan koneksi database (PDO).
 */
spl_autoload_register(static function (string $class): void {
    if (strncmp($class, 'App\\', 4) !== 0) {
        return;
    }
    $file = __DIR__ . '/' . str_replace('\\', '/', substr($class, 4)) . '.php';
    if (is_file($file)) {
        require $file;
    }
});

$GLOBALS['APP_CONFIG'] = require __DIR__ . '/../config/config.php';
date_default_timezone_set($GLOBALS['APP_CONFIG']['app']['timezone']);

function config(string $path)
{
    $value = $GLOBALS['APP_CONFIG'];
    foreach (explode('.', $path) as $key) {
        $value = $value[$key];
    }
    return $value;
}
