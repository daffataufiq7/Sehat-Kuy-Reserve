<?php
declare(strict_types=1);

namespace App\Repository;

use App\Support\Database;

final class AdminRepository
{
    public function findByUsername(string $username): ?array
    {
        $st = Database::pdo()->prepare('SELECT id_admin, nama, username, password_hash, role FROM admin WHERE username = ?');
        $st->execute([$username]);
        $row = $st->fetch();
        return $row ?: null;
    }

    public function create(string $nama, string $username, string $password, string $role): int
    {
        $pdo = Database::pdo();
        $st = $pdo->prepare('INSERT INTO admin (nama, username, password_hash, role) VALUES (?, ?, ?, ?)');
        $st->execute([$nama, $username, password_hash($password, PASSWORD_DEFAULT), $role]);
        return (int) $pdo->lastInsertId();
    }
}
