<?php
declare(strict_types=1);

namespace App\Repository;

use App\Support\Database;

/**
 * Akses tabel slot. Semua perubahan status slot memakai UPDATE bersyarat (compare-and-set):
 * baris hanya berubah bila status saat ini masih sesuai, sehingga dua pengguna tidak bisa
 * memesan slot yang sama walaupun request datang hampir bersamaan (BR-02, BR-06, NFR-05).
 */
final class SlotRepository
{
    /** BR-05: kunci yang sudah lewat batas waktu dikembalikan ke Tersedia. */
    public function releaseExpired(string $now): int
    {
        $st = Database::pdo()->prepare("UPDATE slot SET status_slot = 'Tersedia', lock_token = NULL, lock_sampai = NULL
                                        WHERE status_slot = 'Dikunci' AND lock_sampai < ?");
        $st->execute([$now]);
        return $st->rowCount();
    }

    /** Slot dibuat per jam sesuai jam operasional saat tanggal itu pertama kali dibuka (BR-01). */
    public function ensureForDate(array $lapangan, string $tanggal): void
    {
        $pdo = Database::pdo();
        $cek = $pdo->prepare('SELECT COUNT(*) FROM slot WHERE id_lapangan = ? AND tanggal = ?');
        $cek->execute([$lapangan['id_lapangan'], $tanggal]);
        $buka = (int) substr($lapangan['jam_buka'], 0, 2);
        $tutup = (int) substr($lapangan['jam_tutup'], 0, 2);
        if ((int) $cek->fetchColumn() >= $tutup - $buka) {
            return;
        }
        $ins = $pdo->prepare("INSERT INTO slot (id_lapangan, tanggal, jam_mulai, jam_selesai, status_slot) VALUES (?, ?, ?, ?, 'Tersedia')");
        for ($h = $buka; $h < $tutup; $h++) {
            try {
                $ins->execute([$lapangan['id_lapangan'], $tanggal, sprintf('%02d:00:00', $h), sprintf('%02d:00:00', $h + 1)]);
            } catch (\PDOException $e) {
                if (!Database::isUniqueViolation($e)) {
                    throw $e;
                }
            }
        }
    }

    public function listForDate(int $idLapangan, string $tanggal): array
    {
        $st = Database::pdo()->prepare('SELECT id_slot, jam_mulai, jam_selesai, status_slot, lock_token, lock_sampai
                                        FROM slot WHERE id_lapangan = ? AND tanggal = ? ORDER BY jam_mulai');
        $st->execute([$idLapangan, $tanggal]);
        return $st->fetchAll();
    }

    /** Kunci beberapa slot sekaligus; mengembalikan jumlah baris yang berhasil dikunci. */
    public function lock(int $idLapangan, string $tanggal, array $jamList, string $token, string $until): int
    {
        $in = implode(',', array_fill(0, count($jamList), '?'));
        $st = Database::pdo()->prepare("UPDATE slot SET status_slot = 'Dikunci', lock_token = ?, lock_sampai = ?
                                        WHERE id_lapangan = ? AND tanggal = ? AND jam_mulai IN ($in) AND status_slot = 'Tersedia'");
        $st->execute(array_merge([$token, $until, $idLapangan, $tanggal], $jamList));
        return $st->rowCount();
    }

    public function releaseToken(string $token): int
    {
        $st = Database::pdo()->prepare("UPDATE slot SET status_slot = 'Tersedia', lock_token = NULL, lock_sampai = NULL
                                        WHERE lock_token = ? AND status_slot = 'Dikunci'");
        $st->execute([$token]);
        return $st->rowCount();
    }

    public function findActiveLock(string $token, string $now): array
    {
        $st = Database::pdo()->prepare("SELECT id_slot, id_lapangan, tanggal, jam_mulai, jam_selesai, lock_sampai
                                        FROM slot WHERE lock_token = ? AND status_slot = 'Dikunci' AND lock_sampai > ?
                                        ORDER BY jam_mulai");
        $st->execute([$token, $now]);
        return $st->fetchAll();
    }

    /** Dikunci → Reserved, hanya bila kunci masih milik token ini dan belum kedaluwarsa (BR-06). */
    public function reserveByToken(string $token, string $now): int
    {
        $st = Database::pdo()->prepare("UPDATE slot SET status_slot = 'Reserved', lock_token = NULL, lock_sampai = NULL
                                        WHERE lock_token = ? AND status_slot = 'Dikunci' AND lock_sampai > ?");
        $st->execute([$token, $now]);
        return $st->rowCount();
    }

    /** Ubah status slot milik satu reservasi dari $dari ke $ke (BR-09, BR-10). */
    public function changeForReservasi(int $idReservasi, string $dari, string $ke): int
    {
        $st = Database::pdo()->prepare('UPDATE slot SET status_slot = ?
                                        WHERE status_slot = ? AND id_slot IN (SELECT id_slot FROM reservasi_slot WHERE id_reservasi = ?)');
        $st->execute([$ke, $dari, $idReservasi]);
        return $st->rowCount();
    }
}
