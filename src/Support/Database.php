<?php
declare(strict_types=1);

namespace App\Support;

use PDO;

/**
 * Satu koneksi PDO untuk satu request. Mendukung MySQL/MariaDB (XAMPP) dan SQLite (uji otomatis).
 * Query ditulis portabel: tanpa fungsi tanggal khusus DBMS (waktu dikirim dari PHP).
 */
final class Database
{
    private static ?PDO $pdo = null;

    public static function pdo(): PDO
    {
        if (self::$pdo === null) {
            self::$pdo = self::connect(config('db'));
        }
        return self::$pdo;
    }

    public static function connect(array $db, bool $withDbName = true): PDO
    {
        $options = [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
        ];
        if ($db['driver'] === 'sqlite') {
            $pdo = new PDO('sqlite:' . $db['sqlite_path'], null, null, $options);
            $pdo->exec('PRAGMA foreign_keys = ON');
            $pdo->exec('PRAGMA busy_timeout = 5000');
            return $pdo;
        }
        $dsn = sprintf('mysql:host=%s;port=%s;charset=utf8mb4', $db['host'], $db['port']);
        if ($withDbName) {
            $dsn .= ';dbname=' . $db['name'];
        }
        $pdo = new PDO($dsn, $db['user'], $db['pass'], $options);
        $pdo->exec("SET time_zone = '+07:00'");
        return $pdo;
    }

    public static function driver(): string
    {
        return config('db.driver');
    }

    /** Jalankan $fn di dalam transaksi; rollback bila ada exception (tidak ada perubahan parsial). */
    public static function transaction(callable $fn)
    {
        $pdo = self::pdo();
        if (self::driver() === 'sqlite') {
            // SQLite: kunci tulis sejak awal transaksi agar dua request bersamaan diproses berurutan (bukan SQLITE_BUSY)
            $pdo->exec('BEGIN IMMEDIATE');
            try {
                $result = $fn($pdo);
                $pdo->exec('COMMIT');
                return $result;
            } catch (\Throwable $e) {
                $pdo->exec('ROLLBACK');
                throw $e;
            }
        }
        $pdo->beginTransaction();
        try {
            $result = $fn($pdo);
            $pdo->commit();
            return $result;
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    public static function isUniqueViolation(\PDOException $e): bool
    {
        return $e->getCode() === '23000' || $e->getCode() === 23000
            || str_contains($e->getMessage(), 'UNIQUE constraint failed')
            || str_contains($e->getMessage(), 'Duplicate entry');
    }
}
