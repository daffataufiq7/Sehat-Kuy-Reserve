<?php
declare(strict_types=1);

namespace App\Repository;

use App\Support\Database;

final class LapanganRepository
{
    public function listAktif(?string $jenis): array
    {
        $sql = 'SELECT id_lapangan, nama_lapangan, jenis_olahraga, tipe, harga_per_jam, jam_buka, jam_tutup, fasilitas
                FROM lapangan WHERE status_aktif = 1';
        $params = [];
        if ($jenis !== null) {
            $sql .= ' AND jenis_olahraga = ?';
            $params[] = $jenis;
        }
        $sql .= ' ORDER BY nama_lapangan ASC, id_lapangan ASC';
        $st = Database::pdo()->prepare($sql);
        $st->execute($params);
        return array_map([$this, 'cast'], $st->fetchAll());
    }

    public function jenisTersedia(): array
    {
        $st = Database::pdo()->query('SELECT DISTINCT jenis_olahraga FROM lapangan WHERE status_aktif = 1 ORDER BY jenis_olahraga');
        return array_column($st->fetchAll(), 'jenis_olahraga');
    }

    public function findAktif(int $id): ?array
    {
        $st = Database::pdo()->prepare('SELECT id_lapangan, nama_lapangan, jenis_olahraga, tipe, harga_per_jam, jam_buka, jam_tutup, fasilitas
                                        FROM lapangan WHERE id_lapangan = ? AND status_aktif = 1');
        $st->execute([$id]);
        $row = $st->fetch();
        return $row ? $this->cast($row) : null;
    }

    private function cast(array $r): array
    {
        $r['id_lapangan'] = (int) $r['id_lapangan'];
        $r['harga_per_jam'] = (int) $r['harga_per_jam'];
        $r['jam_buka'] = substr((string) $r['jam_buka'], 0, 5);
        $r['jam_tutup'] = substr((string) $r['jam_tutup'], 0, 5);
        return $r;
    }
}
