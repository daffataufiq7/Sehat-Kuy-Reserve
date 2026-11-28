<?php
declare(strict_types=1);

namespace App\Service;

/**
 * Status flow reservasi (J. Praktik 6). Status bukan sekadar label: perubahan hanya lewat transisi berikut,
 * dan selalu diperiksa di server terhadap status terkini sebelum disimpan.
 *
 *   Pending Approval ──Setujui (admin)──▶ Disetujui   → slot Reserved → Terisi   (BR-10)
 *          │──────────Tolak + alasan (admin)──▶ Ditolak → slot Reserved → Tersedia (BR-09)
 *          └──────────Batalkan (pemesan)───▶ Dibatalkan → slot Reserved → Tersedia (BR-16)
 *   Disetujui, Ditolak, Dibatalkan = status akhir (tidak dapat berubah lagi).
 */
final class StatusFlow
{
    public const PENDING = 'Pending Approval';
    public const DISETUJUI = 'Disetujui';
    public const DITOLAK = 'Ditolak';
    public const DIBATALKAN = 'Dibatalkan';

    public const SEMUA = [self::PENDING, self::DISETUJUI, self::DITOLAK, self::DIBATALKAN];

    /** status awal => [status tujuan => pelaku yang berhak] */
    public const TRANSISI = [
        self::PENDING    => [self::DISETUJUI => 'admin', self::DITOLAK => 'admin', self::DIBATALKAN => 'pemesan'],
        self::DISETUJUI  => [],
        self::DITOLAK    => [],
        self::DIBATALKAN => [],
    ];

    /** Status akhir yang boleh diarsipkan (soft delete). */
    public const BOLEH_ARSIP = [self::DITOLAK, self::DIBATALKAN];

    public static function allowed(string $dari, string $ke): bool
    {
        return isset(self::TRANSISI[$dari][$ke]);
    }
}
