<?php
declare(strict_types=1);

namespace App\Repository;

use App\Support\Database;
use PDO;

final class ReservasiRepository
{
    private const KOLOM_R = 'r.id_reservasi, r.kode_reservasi, r.request_id, r.nama_pemesan, r.no_whatsapp, r.durasi_jam, r.catatan,
        r.status_reservasi, r.alasan_tolak, r.dibuat_pada, r.diverifikasi_pada, r.dibatalkan_pada, r.id_admin, r.dihapus_pada';

    /** Field sort yang diizinkan (K. Praktik 7): klien tidak boleh mengirim ekspresi sort bebas. */
    public const SORT = [
        'tanggal_main'   => ['tanggal', 'jam_mulai'],
        'dibuat_pada'    => ['r.dibuat_pada'],
        'kode_reservasi' => ['r.kode_reservasi'],
        'nama_pemesan'   => ['r.nama_pemesan'],
    ];

    private function baseSelect(): string
    {
        return 'SELECT ' . self::KOLOM_R . ',
                MIN(s.tanggal) AS tanggal, MIN(s.jam_mulai) AS jam_mulai, MAX(s.jam_selesai) AS jam_selesai,
                MIN(l.id_lapangan) AS id_lapangan, MIN(l.nama_lapangan) AS nama_lapangan,
                MIN(l.jenis_olahraga) AS jenis_olahraga, MIN(l.harga_per_jam) AS harga_per_jam,
                MIN(a.nama) AS nama_admin
            FROM reservasi r
            JOIN reservasi_slot rs ON rs.id_reservasi = r.id_reservasi
            JOIN slot s ON s.id_slot = rs.id_slot
            JOIN lapangan l ON l.id_lapangan = s.id_lapangan
            LEFT JOIN admin a ON a.id_admin = r.id_admin';
    }

    private function groupBy(): string
    {
        return ' GROUP BY ' . self::KOLOM_R;
    }

    public function findByKode(string $kode): ?array
    {
        $st = Database::pdo()->prepare($this->baseSelect() . ' WHERE r.kode_reservasi = ? AND r.dihapus_pada IS NULL' . $this->groupBy());
        $st->execute([$kode]);
        $row = $st->fetch();
        return $row ? $this->cast($row) : null;
    }

    public function findByRequestId(string $requestId): ?array
    {
        $st = Database::pdo()->prepare($this->baseSelect() . ' WHERE r.request_id = ?' . $this->groupBy());
        $st->execute([$requestId]);
        $row = $st->fetch();
        return $row ? $this->cast($row) : null;
    }

    public function listByWhatsapp(string $wa): array
    {
        $st = Database::pdo()->prepare($this->baseSelect() . ' WHERE r.no_whatsapp = ? AND r.dihapus_pada IS NULL'
            . $this->groupBy() . ' ORDER BY r.dibuat_pada DESC, r.id_reservasi DESC');
        $st->execute([$wa]);
        return array_map([$this, 'cast'], $st->fetchAll());
    }

    /**
     * Daftar untuk admin dengan urutan pemrosesan: filter → sort → paginate.
     * @return array{items: array, total: int}
     */
    public function search(array $f): array
    {
        $where = ['r.dihapus_pada IS NULL'];
        $params = [];
        if ($f['q'] !== null) {
            $like = '%' . strtr(mb_strtolower($f['q']), ['!' => '!!', '%' => '!%', '_' => '!_']) . '%';
            $where[] = "(LOWER(r.kode_reservasi) LIKE ? ESCAPE '!' OR LOWER(r.nama_pemesan) LIKE ? ESCAPE '!' OR r.no_whatsapp LIKE ? ESCAPE '!')";
            array_push($params, $like, $like, $like);
        }
        if ($f['status'] !== null) {
            $where[] = 'r.status_reservasi = ?';
            $params[] = $f['status'];
        }
        if ($f['id_lapangan'] !== null) {
            $where[] = 's.id_lapangan = ?';
            $params[] = $f['id_lapangan'];
        }
        if ($f['tanggal_dari'] !== null) {
            $where[] = 's.tanggal >= ?';
            $params[] = $f['tanggal_dari'];
        }
        if ($f['tanggal_sampai'] !== null) {
            $where[] = 's.tanggal <= ?';
            $params[] = $f['tanggal_sampai'];
        }
        $whereSql = ' WHERE ' . implode(' AND ', $where);
        $pdo = Database::pdo();

        $count = $pdo->prepare('SELECT COUNT(*) FROM (SELECT r.id_reservasi FROM reservasi r
            JOIN reservasi_slot rs ON rs.id_reservasi = r.id_reservasi
            JOIN slot s ON s.id_slot = rs.id_slot' . $whereSql . ' GROUP BY r.id_reservasi) t');
        $count->execute($params);
        $total = (int) $count->fetchColumn();

        $dir = $f['order'] === 'desc' ? 'DESC' : 'ASC';
        $order = implode(', ', array_map(static fn ($c) => "$c $dir", self::SORT[$f['sort']])) . ', r.id_reservasi ASC';
        $st = $pdo->prepare($this->baseSelect() . $whereSql . $this->groupBy() . " ORDER BY $order LIMIT ? OFFSET ?");
        $i = 1;
        foreach ($params as $p) {
            $st->bindValue($i++, $p, is_int($p) ? PDO::PARAM_INT : PDO::PARAM_STR);
        }
        $st->bindValue($i++, $f['per_page'], PDO::PARAM_INT);
        $st->bindValue($i, ($f['page'] - 1) * $f['per_page'], PDO::PARAM_INT);
        $st->execute();
        return ['items' => array_map([$this, 'cast'], $st->fetchAll()), 'total' => $total];
    }

    public function countPerStatus(): array
    {
        $st = Database::pdo()->query('SELECT status_reservasi, COUNT(*) AS jumlah FROM reservasi WHERE dihapus_pada IS NULL GROUP BY status_reservasi');
        $out = ['Pending Approval' => 0, 'Disetujui' => 0, 'Ditolak' => 0, 'Dibatalkan' => 0];
        foreach ($st->fetchAll() as $r) {
            $out[$r['status_reservasi']] = (int) $r['jumlah'];
        }
        return $out;
    }

    public function countKodePrefix(string $prefix): int
    {
        $st = Database::pdo()->prepare('SELECT COUNT(*) FROM reservasi WHERE kode_reservasi LIKE ?');
        $st->execute([$prefix . '%']);
        return (int) $st->fetchColumn();
    }

    public function insert(array $r): int
    {
        $pdo = Database::pdo();
        $st = $pdo->prepare("INSERT INTO reservasi (kode_reservasi, request_id, nama_pemesan, no_whatsapp, durasi_jam, catatan, status_reservasi, dibuat_pada)
                             VALUES (?, ?, ?, ?, ?, ?, 'Pending Approval', ?)");
        $st->execute([$r['kode_reservasi'], $r['request_id'], $r['nama_pemesan'], $r['no_whatsapp'], $r['durasi_jam'], $r['catatan'], $r['dibuat_pada']]);
        return (int) $pdo->lastInsertId();
    }

    public function linkSlots(int $idReservasi, array $slotIds): void
    {
        $st = Database::pdo()->prepare('INSERT INTO reservasi_slot (id_reservasi, id_slot) VALUES (?, ?)');
        foreach ($slotIds as $id) {
            $st->execute([$idReservasi, $id]);
        }
    }

    /** Transisi status dengan compare-and-set: berhasil hanya bila status terkini masih $dari. */
    public function transition(int $id, string $dari, string $ke, array $set): int
    {
        $cols = ['status_reservasi = ?'];
        $params = [$ke];
        foreach ($set as $k => $v) {
            $cols[] = "$k = ?";
            $params[] = $v;
        }
        array_push($params, $id, $dari);
        $st = Database::pdo()->prepare('UPDATE reservasi SET ' . implode(', ', $cols)
            . ' WHERE id_reservasi = ? AND status_reservasi = ? AND dihapus_pada IS NULL');
        $st->execute($params);
        return $st->rowCount();
    }

    /** Soft delete (arsip) untuk audit: baris tidak dihapus fisik. */
    public function softDelete(int $id, int $idAdmin, string $now, array $statusBoleh): int
    {
        $in = implode(',', array_fill(0, count($statusBoleh), '?'));
        $st = Database::pdo()->prepare("UPDATE reservasi SET dihapus_pada = ?, dihapus_oleh = ?
                                        WHERE id_reservasi = ? AND dihapus_pada IS NULL AND status_reservasi IN ($in)");
        $st->execute(array_merge([$now, $idAdmin, $id], $statusBoleh));
        return $st->rowCount();
    }

    private function cast(array $r): array
    {
        foreach (['id_reservasi', 'durasi_jam', 'id_lapangan', 'harga_per_jam'] as $k) {
            $r[$k] = (int) $r[$k];
        }
        $r['id_admin'] = $r['id_admin'] === null ? null : (int) $r['id_admin'];
        $r['jam_mulai'] = substr((string) $r['jam_mulai'], 0, 5);
        $r['jam_selesai'] = substr((string) $r['jam_selesai'], 0, 5);
        $r['total_harga'] = $r['harga_per_jam'] * $r['durasi_jam'];
        return $r;
    }
}
