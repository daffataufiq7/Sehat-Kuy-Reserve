<?php
declare(strict_types=1);

namespace App\Support;

use DateTimeImmutable;

/** Sumber waktu tunggal (Asia/Jakarta) agar aturan tanggal/jam konsisten di semua layanan. */
final class Clock
{
    public static function now(): DateTimeImmutable
    {
        return new DateTimeImmutable('now');
    }

    public static function nowString(): string
    {
        return self::now()->format('Y-m-d H:i:s');
    }

    public static function today(): string
    {
        return self::now()->format('Y-m-d');
    }
}
