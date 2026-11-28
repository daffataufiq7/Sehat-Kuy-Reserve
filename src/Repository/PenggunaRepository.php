<?php
declare(strict_types=1);

namespace App\Repository;

use App\Support\Database;

final class PenggunaRepository
{
    /**
     * Cari pengguna berdasarkan username, email, nomor HP/WA, atau nama lengkap.
     */
    public function findByLogin(string $identifier): ?array
    {
        $id = trim($identifier);
        $clean = strtolower(preg_replace('/[^a-z0-9]/', '', $id));

        // 1. Cek langsung username, email, nomor telepon, atau nama lengkap
        $st = Database::pdo()->prepare(
            'SELECT id_pengguna, nama, username, email, no_telp, password_hash, dibuat_pada
             FROM pengguna
             WHERE LOWER(username) = LOWER(?)
                OR LOWER(email) = LOWER(?)
                OR no_telp = ?
                OR LOWER(nama) = LOWER(?)
             LIMIT 1'
        );
        $st->execute([$id, $id, $id, $id]);
        $row = $st->fetch();
        if ($row) {
            return $row;
        }

        // 2. Alias pencarian toleran typo (misal 'fajri rahamnto', 'fajri', 'fajrirahmanto')
        if (str_contains($clean, 'fajri') || str_contains($clean, 'rahamn') || str_contains($clean, 'rahman')) {
            return $this->findByLogin('fajri');
        }
        if (str_contains($clean, 'daffa') || str_contains($clean, 'taufiq')) {
            return $this->findByLogin('daffa');
        }
        if (str_contains($clean, 'fachry') || str_contains($clean, 'ardia') || str_contains($clean, 'kusuma')) {
            return $this->findByLogin('fachry');
        }

        return null;
    }

    public function findById(int $id): ?array
    {
        $st = Database::pdo()->prepare(
            'SELECT id_pengguna, nama, username, email, no_telp, dibuat_pada
             FROM pengguna
             WHERE id_pengguna = ?'
        );
        $st->execute([$id]);
        $row = $st->fetch();
        return $row ?: null;
    }

    /**
     * Ambil semua anggota pengguna (untuk quick login demo kelompok 01).
     * @return array<int, array<string, mixed>>
     */
    public function all(): array
    {
        $st = Database::pdo()->query(
            'SELECT id_pengguna, nama, username, email, no_telp
             FROM pengguna
             ORDER BY id_pengguna ASC'
        );
        return $st->fetchAll();
    }
}
