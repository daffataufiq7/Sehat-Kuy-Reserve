<?php
declare(strict_types=1);

namespace App\Support;

use App\Auth\Auth;
use App\Http\Request;
use App\Repository\AdminRepository;
use App\Service\ReservasiService;
use App\Service\SlotService;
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
            $needsSeed = !is_file($db['sqlite_path']) || filesize($db['sqlite_path']) === 0;
            if ($needsSeed) {
                @mkdir(dirname($db['sqlite_path']), 0777, true);
            }
            $pdo = new PDO('sqlite:' . $db['sqlite_path'], null, null, $options);
            $pdo->exec('PRAGMA foreign_keys = ON');
            $pdo->exec('PRAGMA busy_timeout = 5000');
            if ($needsSeed) {
                self::$pdo = $pdo;
                self::autoSeedSqlite($pdo);
            }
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

    /** Inisialisasi otomatis database SQLite (mis. di serverless Vercel /tmp) bila belum ada. */
    private static function autoSeedSqlite(PDO $pdo): void
    {
        $schemaPath = __DIR__ . '/../../database/schema.sqlite.sql';
        if (!is_file($schemaPath)) {
            return;
        }
        $sql = preg_replace('/^\s*--.*$/m', '', (string) file_get_contents($schemaPath));
        foreach (array_filter(array_map('trim', explode(';', (string) $sql))) as $stmt) {
            $pdo->exec($stmt);
        }

        $lap = $pdo->prepare('INSERT INTO lapangan (nama_lapangan, jenis_olahraga, tipe, harga_per_jam, jam_buka, jam_tutup, fasilitas, status_aktif) VALUES (?,?,?,?,?,?,?,?)');
        foreach ([
            ['GOR Champion Futsal', 'Futsal', 'Indoor', 100000, '07:00:00', '22:00:00', 'Sleman · Toilet, parkir luas, kantin, rompi tim', 1],
            ['GOR Smash Badminton', 'Badminton', 'Indoor', 60000, '07:00:00', '22:00:00', 'Kota Yogyakarta · Ruang ganti, toilet, kantin, net standar', 1],
            ['ProBall Arena Basketball Hub', 'Basket', 'Outdoor', 80000, '07:00:00', '22:00:00', 'Bantul · Parkir, lampu malam, tribun penonton', 1],
            ['Garuda Sport Center Voli', 'Voli', 'Outdoor', 70000, '07:00:00', '21:00:00', 'Sleman · Parkir, net standar, shower', 1],
            ['GOR Champion Futsal (Cabang 2 - Renovasi)', 'Futsal', 'Outdoor', 90000, '07:00:00', '22:00:00', 'Sedang renovasi lantai', 0],
            ['Arena Nusantara Futsal Center', 'Futsal', 'Indoor', 110000, '08:00:00', '23:00:00', 'Depok Sleman · Vinyl standar FIFA, loker digital, mushola, kafe', 1],
            ['Mataram Premier Futsal Arena', 'Futsal', 'Indoor', 95000, '07:00:00', '23:00:00', 'Umbulharjo · Rumput sintetis premium, skor digital, parkir luas', 1],
            ['Istora Kaliurang Badminton Hall', 'Badminton', 'Indoor', 65000, '06:00:00', '22:00:00', 'Kaliurang · 8 court karpet BWF, pro shop senar raket, tribun', 1],
            ['Srikandi Badminton Arena', 'Badminton', 'Indoor', 55000, '07:00:00', '22:00:00', 'Gamping · Lantai vinyl anti-slip, ruang tunggu AC, kantin sehat', 1],
            ['Hoopers 3x3 & Fullcourt Arena', 'Basket', 'Indoor', 120000, '08:00:00', '22:00:00', 'Seturan · Parquet kayu maple, shot clock 24s, ruang ganti shower', 1],
            ['StreetBall Mandala Court', 'Basket', 'Outdoor', 75000, '06:00:00', '22:00:00', 'Kridosono · Lantai akrilik cushion warna, lampu sorot LED malam', 1],
            ['Jogja Volley Dome', 'Voli', 'Indoor', 85000, '07:00:00', '22:00:00', 'Mlati Sleman · Matras Taraflex FIVB, tribun 200 kursi, ruang medis', 1],
            ['Merapi Spike Volley Center', 'Voli', 'Indoor', 65000, '07:00:00', '21:00:00', 'Pakem · Lapangan indoor sejuk, net antena resmi, parkir bus/mobil', 1],
        ] as $row) {
            $lap->execute($row);
        }

        $admins = new AdminRepository();
        $admins->create('Pengelola Lapangan', 'admin', 'sehatkuy', Auth::ROLE_PENGELOLA);
        $admins->create('Petugas Jaga', 'petugas', 'sehatkuy', Auth::ROLE_PETUGAS);

        $userStmt = $pdo->prepare('INSERT INTO pengguna (nama, username, email, no_telp, password_hash, dibuat_pada) VALUES (?,?,?,?,?,?)');
        $nowStr = Clock::now()->format('Y-m-d H:i:s');
        foreach ([
            ['Fajri Rahmanto', 'fajri', 'fajri@gmail.com', '081234567890', password_hash('123456789', PASSWORD_DEFAULT), $nowStr],
            ['Daffa Taufiqurahman', 'daffa', 'daffa@gmail.com', '085712345678', password_hash('123456789', PASSWORD_DEFAULT), $nowStr],
            ['Fachry Ardiakusuma', 'fachry', 'fachry@gmail.com', '087811223344', password_hash('123456789', PASSWORD_DEFAULT), $nowStr],
        ] as $u) {
            $userStmt->execute($u);
        }

        try {
            $slot = new SlotService();
            $res = new ReservasiService();
            $besok = Clock::now()->modify('+1 day')->format('Y-m-d');
            $lusa = Clock::now()->modify('+2 days')->format('Y-m-d');
            $buat = static function (int $idLap, string $tgl, string $jam, int $durasi, string $nama, string $wa, string $cat) use ($slot, $res) {
                $lock = $slot->lock(['id_lapangan' => $idLap, 'tanggal' => $tgl, 'jam_mulai' => $jam, 'durasi_jam' => $durasi]);
                return $res->create(['lock_token' => $lock['lock_token'], 'nama_pemesan' => $nama, 'no_whatsapp' => $wa, 'catatan' => $cat])[0];
            };
            $buat(1, $besok, '19:00', 2, 'Fajri Rahmanto', '081234567890', '[DP 50% · QRIS] Latihan tim futsal');
            $b = $buat(2, $besok, '16:00', 1, 'Daffa Taufiqurahman', '085712345678', '[Lunas 100% · QRIS] Sparring badminton');
            $c = $buat(6, $lusa, '08:00', 1, 'Fachry Ardiakusuma', '087811223344', '[DP 50% · Transfer BCA] Turnamen kelas');
            $buat(10, $lusa, '18:00', 2, 'Daffa Taufiqurahman', '085712345678', '[DP 50% · Transfer Mandiri] Main fullcourt');

            $nowV = Clock::now()->format('Y-m-d H:i:s');
            $pdo->prepare("UPDATE reservasi SET status_reservasi = 'Disetujui', diverifikasi_pada = ?, id_admin = 1 WHERE kode_reservasi = ?")
                ->execute([$nowV, $b['kode_reservasi']]);
            $pdo->prepare("UPDATE slot SET status_slot = 'Terisi' WHERE id_slot IN (SELECT id_slot FROM reservasi_slot WHERE id_reservasi = (SELECT id_reservasi FROM reservasi WHERE kode_reservasi = ?))")
                ->execute([$b['kode_reservasi']]);

            $pdo->prepare("UPDATE reservasi SET status_reservasi = 'Ditolak', diverifikasi_pada = ?, id_admin = 1, alasan_tolak = ? WHERE kode_reservasi = ?")
                ->execute([$nowV, 'Lapangan dipakai kegiatan kampus pada jam tersebut.', $c['kode_reservasi']]);
            $pdo->prepare("UPDATE slot SET status_slot = 'Tersedia' WHERE id_slot IN (SELECT id_slot FROM reservasi_slot WHERE id_reservasi = (SELECT id_reservasi FROM reservasi WHERE kode_reservasi = ?))")
                ->execute([$c['kode_reservasi']]);
        } catch (\Throwable) {
            // abaikan bila seed reservasi demo gagal
        }
    }
}
