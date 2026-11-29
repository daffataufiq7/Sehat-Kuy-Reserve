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

    public function listSemua(): array
    {
        $st = Database::pdo()->query('SELECT id_lapangan, nama_lapangan, jenis_olahraga, tipe, harga_per_jam, jam_buka, jam_tutup, fasilitas, status_aktif
                                      FROM lapangan ORDER BY status_aktif DESC, id_lapangan ASC');
        return array_map([$this, 'castAdmin'], $st->fetchAll());
    }

    public function findById(int $id): ?array
    {
        $st = Database::pdo()->prepare('SELECT id_lapangan, nama_lapangan, jenis_olahraga, tipe, harga_per_jam, jam_buka, jam_tutup, fasilitas, status_aktif
                                        FROM lapangan WHERE id_lapangan = ?');
        $st->execute([$id]);
        $row = $st->fetch();
        return $row ? $this->castAdmin($row) : null;
    }

    public function insert(array $d): int
    {
        $pdo = Database::pdo();
        $st = $pdo->prepare('INSERT INTO lapangan (nama_lapangan, jenis_olahraga, tipe, harga_per_jam, jam_buka, jam_tutup, fasilitas, status_aktif)
                             VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
        $st->execute([
            $d['nama_lapangan'],
            $d['jenis_olahraga'],
            $d['tipe'],
            $d['harga_per_jam'],
            $d['jam_buka'],
            $d['jam_tutup'],
            $d['fasilitas'],
            $d['status_aktif'],
        ]);
        return (int) $pdo->lastInsertId();
    }

    public function update(int $id, array $d): void
    {
        $st = Database::pdo()->prepare('UPDATE lapangan SET nama_lapangan = ?, jenis_olahraga = ?, tipe = ?, harga_per_jam = ?, jam_buka = ?, jam_tutup = ?, fasilitas = ?, status_aktif = ?
                                        WHERE id_lapangan = ?');
        $st->execute([
            $d['nama_lapangan'],
            $d['jenis_olahraga'],
            $d['tipe'],
            $d['harga_per_jam'],
            $d['jam_buka'],
            $d['jam_tutup'],
            $d['fasilitas'],
            $d['status_aktif'],
            $id,
        ]);
    }

    private function cast(array $r): array
    {
        $r['id_lapangan'] = (int) $r['id_lapangan'];
        $r['harga_per_jam'] = (int) $r['harga_per_jam'];
        $r['jam_buka'] = substr((string) $r['jam_buka'], 0, 5);
        $r['jam_tutup'] = substr((string) $r['jam_tutup'], 0, 5);
        return $r;
    }

    private function castAdmin(array $r): array
    {
        $r = $this->cast($r);
        $r['status_aktif'] = (int) $r['status_aktif'];
        return $r;
    }
}
