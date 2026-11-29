<?php
declare(strict_types=1);

/**
 * Membuat ulang database + data awal.
 *   php database/setup.php           → skema + lapangan + akun admin
 *   php database/setup.php --demo    → ditambah contoh reservasi (lewat service, jadi aturan bisnis tetap berlaku)
 * Driver mengikuti config/config.php (DB_DRIVER=mysql untuk XAMPP, sqlite untuk uji otomatis).
 */
require __DIR__ . '/../src/bootstrap.php';

use App\Auth\Auth;
use App\Http\Request;
use App\Repository\AdminRepository;
use App\Service\ReservasiService;
use App\Service\SlotService;
use App\Support\Clock;
use App\Support\Database;

$db = config('db');
if ($db['driver'] === 'sqlite') {
    @mkdir(dirname($db['sqlite_path']), 0777, true);
    @unlink($db['sqlite_path']);
    $pdo = Database::pdo();
    $sql = file_get_contents(__DIR__ . '/schema.sqlite.sql');
} else {
    $pdo = Database::connect($db, false);
    $sql = str_replace('sehat_kuy_reserve', $db['name'], file_get_contents(__DIR__ . '/schema.mysql.sql'));
}
$sql = preg_replace('/^\s*--.*$/m', '', $sql);
foreach (array_filter(array_map('trim', explode(';', $sql))) as $stmt) {
    $pdo->exec($stmt);
}
echo "Skema {$db['driver']} dibuat.\n";

$pdo = Database::pdo();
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
$usersKelompok = [
    ['Fajri Rahmanto', 'fajri', 'fajri@gmail.com', '081234567890', password_hash('123456789', PASSWORD_DEFAULT), $nowStr],
    ['Daffa Taufiqurahman', 'daffa', 'daffa@gmail.com', '085712345678', password_hash('123456789', PASSWORD_DEFAULT), $nowStr],
    ['Fachry Ardiakusuma', 'fachry', 'fachry@gmail.com', '087811223344', password_hash('123456789', PASSWORD_DEFAULT), $nowStr],
];
foreach ($usersKelompok as $u) {
    $userStmt->execute($u);
}

echo "Data awal: 13 lapangan (12 aktif, 1 nonaktif), akun admin/sehatkuy (pengelola), petugas/sehatkuy (petugas), dan 3 akun pengguna kelompok 01 (Fajri, Daffa, Fachry).\n";

if (in_array('--demo', $argv, true)) {
    $slot = new SlotService();
    $res = new ReservasiService();
    $besok = Clock::now()->modify('+1 day')->format('Y-m-d');
    $lusa = Clock::now()->modify('+2 days')->format('Y-m-d');
    $buat = function (int $lap, string $tgl, string $jam, int $durasi, string $nama, string $wa) use ($slot, $res) {
        $lock = $slot->lock(['id_lapangan' => $lap, 'tanggal' => $tgl, 'jam_mulai' => $jam, 'durasi_jam' => $durasi]);
        return $res->create(['lock_token' => $lock['lock_token'], 'nama_pemesan' => $nama, 'no_whatsapp' => $wa, 'catatan' => null])[0];
    };
    $a = $buat(1, $besok, '19:00', 2, 'Andi Pratama', '081234567890');
    $b = $buat(2, $besok, '16:00', 1, 'Sinta Maharani', '085712345678');
    $c = $buat(1, $lusa, '08:00', 1, 'Rizky Hidayat', '081398765432');
    $d = $buat(3, $lusa, '18:00', 1, 'Dewi Lestari', '087811223344');
    $buat(2, $lusa, '20:00', 1, 'Andi Pratama', '081234567890');

    $admin = $admins->findByUsername('admin');
    $csrf = Auth::login($admin);
    $patch = static fn (array $body) => new Request('PATCH', '/', [], json_encode($body), ['content-type' => 'application/json', 'x-csrf-token' => $csrf]);
    $res->ubahStatus($b['kode_reservasi'], $patch(['status' => 'Disetujui']));
    $res->ubahStatus($c['kode_reservasi'], $patch(['status' => 'Ditolak', 'alasan_tolak' => 'Lapangan dipakai kegiatan kampus pada jam tersebut.']));
    Auth::logout();
    $res->ubahStatus($d['kode_reservasi'], new Request('PATCH', '/', [], json_encode(['status' => 'Dibatalkan', 'no_whatsapp' => '087811223344']), ['content-type' => 'application/json']));
    echo "Contoh reservasi: {$a['kode_reservasi']} (Pending), {$b['kode_reservasi']} (Disetujui), {$c['kode_reservasi']} (Ditolak), {$d['kode_reservasi']} (Dibatalkan) + 1 Pending.\n";
}
