<?php
declare(strict_types=1);

/**
 * Uji integrasi API (06_Testing) — memanggil endpoint lewat HTTP seperti klien sungguhan.
 *
 *   1. Jalankan server:  php -S 127.0.0.1:8000 -t public public/router.php
 *   2. Jalankan uji   :  php tests/api_test.php --reset [--base=http://127.0.0.1:8000/api]
 *      (--reset membuat ulang database lewat database/setup.php; JANGAN dipakai pada database produksi)
 *
 * Hasil ditulis ke tests/hasil/api_test_result.json dan .md (hasil aktual setiap skenario).
 */
require __DIR__ . '/../src/bootstrap.php';

use App\Support\Database;

$opts = getopt('', ['base::', 'reset', 'base-broken::']);
$BASE = rtrim($opts['base'] ?? 'http://127.0.0.1:8000/api', '/');
$BROKEN = $opts['base-broken'] ?? null; // server kedua yang sengaja tidak bisa terhubung ke database
if (isset($opts['reset'])) {
    passthru(PHP_BINARY . ' ' . escapeshellarg(__DIR__ . '/../database/setup.php'), $rc);
    if ($rc !== 0) {
        exit("Setup database gagal\n");
    }
}

// ------------------------------------------------------------------ helper HTTP
function http(string $method, string $url, $body = null, ?string $jar = null, array $headers = [], bool $rawBody = false): array
{
    $ch = curl_init($url);
    $h = array_merge(['Accept: application/json'], $headers);
    if ($body !== null) {
        $h[] = 'Content-Type: application/json';
        curl_setopt($ch, CURLOPT_POSTFIELDS, $rawBody ? $body : json_encode($body));
    }
    curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => $h, CURLOPT_TIMEOUT => 20]);
    if ($jar) {
        curl_setopt($ch, CURLOPT_COOKIEJAR, $jar);
        curl_setopt($ch, CURLOPT_COOKIEFILE, $jar);
    }
    $raw = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    return [$status, json_decode((string) $raw, true), (string) $raw];
}

/** Kirim beberapa request bersamaan (uji double submit dan konflik). */
function parallel(array $reqs): array
{
    $mh = curl_multi_init();
    $hs = [];
    foreach ($reqs as $i => [$method, $url, $body, $jar, $headers]) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 20,
            CURLOPT_HTTPHEADER => array_merge(['Accept: application/json', 'Content-Type: application/json'], $headers ?? []),
            CURLOPT_POSTFIELDS => json_encode($body)]);
        if ($jar) {
            curl_setopt($ch, CURLOPT_COOKIEJAR, $jar);
            curl_setopt($ch, CURLOPT_COOKIEFILE, $jar);
        }
        curl_multi_add_handle($mh, $ch);
        $hs[$i] = $ch;
    }
    do {
        curl_multi_exec($mh, $running);
        curl_multi_select($mh);
    } while ($running > 0);
    $out = [];
    foreach ($hs as $i => $ch) {
        $out[$i] = [(int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE), json_decode((string) curl_multi_getcontent($ch), true)];
        curl_multi_remove_handle($mh, $ch);
    }
    curl_multi_close($mh);
    return $out;
}

$hasil = [];
function catat(string $id, string $skenario, string $kategori, string $kondisi, string $expected, string $aktual, bool $lulus): void
{
    global $hasil;
    $hasil[] = compact('id', 'skenario', 'kategori', 'kondisi', 'expected', 'aktual', 'lulus');
    printf("%s %-4s %s\n      aktual: %s\n", $lulus ? 'LULUS' : 'GAGAL', $id, $skenario, $aktual);
}
function errCode(?array $j): string { return $j['error']['code'] ?? '-'; }
function count_reservasi(): int { return (int) Database::pdo()->query('SELECT COUNT(*) FROM reservasi')->fetchColumn(); }
function status_db(string $kode): ?string {
    $st = Database::pdo()->prepare('SELECT status_reservasi FROM reservasi WHERE kode_reservasi = ?'); $st->execute([$kode]);
    return $st->fetchColumn() ?: null;
}
function slot_status(int $lap, string $tgl, string $jam): ?string {
    $st = Database::pdo()->prepare('SELECT status_slot FROM slot WHERE id_lapangan = ? AND tanggal = ? AND jam_mulai = ?');
    $st->execute([$lap, $tgl, $jam . ':00']);
    return $st->fetchColumn() ?: null;
}
function jar(): string { return tempnam(sys_get_temp_dir(), 'skr'); }

$tgl = fn (int $plus) => (new DateTimeImmutable('today'))->modify(sprintf('%+d day', $plus))->format('Y-m-d');
$WA = '081234567890';
$WA2 = '085700001111';

/** Lock + create cepat untuk menyiapkan data uji. */
$pesan = function (int $lap, string $tanggal, string $jam, int $durasi, string $nama, string $wa, ?string $req = null) use ($BASE): array {
    [$s1, $l] = http('POST', "$BASE/slot/lock", ['id_lapangan' => $lap, 'tanggal' => $tanggal, 'jam_mulai' => $jam, 'durasi_jam' => $durasi]);
    if ($s1 !== 201) {
        throw new RuntimeException("Lock gagal ($s1): " . json_encode($l));
    }
    [$s2, $r] = http('POST', "$BASE/reservasi", ['lock_token' => $l['data']['lock_token'], 'nama_pemesan' => $nama, 'no_whatsapp' => $wa, 'request_id' => $req]);
    return [$s2, $r, $l['data']];
};

// Sesi admin
$jarAdmin = jar(); $jarPetugas = jar();
[, $la] = http('POST', "$BASE/auth/login", ['username' => 'admin', 'password' => 'sehatkuy'], $jarAdmin);
[, $lp] = http('POST', "$BASE/auth/login", ['username' => 'petugas', 'password' => 'sehatkuy'], $jarPetugas);
$CSRF_A = ['X-CSRF-Token: ' . ($la['data']['csrf_token'] ?? '')];
$CSRF_P = ['X-CSRF-Token: ' . ($lp['data']['csrf_token'] ?? '')];
$patchA = fn (string $kode, array $body) => http('PATCH', "$BASE/reservasi/$kode/status", $body, $jarAdmin, $CSRF_A);

echo "Base URL: $BASE\nDriver DB: " . Database::driver() . "\nWaktu uji: " . date('Y-m-d H:i:s') . "\n\n";

// ================================================================== T01 Create valid
$sebelum = count_reservasi();
[$s, $l] = http('POST', "$BASE/slot/lock", ['id_lapangan' => 1, 'tanggal' => $tgl(1), 'jam_mulai' => '19:00', 'durasi_jam' => 2]);
[$s2, $r] = http('POST', "$BASE/reservasi", ['lock_token' => $l['data']['lock_token'], 'nama_pemesan' => '  Andi   Pratama ', 'no_whatsapp' => '+62 812-3456-7890', 'catatan' => 'Butuh rompi tim', 'request_id' => 'uji-t01-0001']);
$KODE1 = $r['data']['kode_reservasi'] ?? '';
catat('T01', 'Create reservasi valid (lock slot → kirim reservasi)', 'CRUD valid',
    "Futsal A, {$tgl(1)} 19:00, 2 jam; nama berspasi ganda; WA +62 812-3456-7890",
    '201 Created; status Pending Approval; kode SKR-YYMMDD-NN; nama & WA dinormalisasi; slot jadi Reserved; data +1',
    "lock $s; create $s2; kode $KODE1; status {$r['data']['status']}; nama \"{$r['data']['nama_pemesan']}\"; WA {$r['data']['no_whatsapp']}; slot 19:00=" . slot_status(1, $tgl(1), '19:00') . ', 20:00=' . slot_status(1, $tgl(1), '20:00') . '; jumlah data ' . $sebelum . '→' . count_reservasi(),
    $s === 201 && $s2 === 201 && preg_match('/^SKR-\d{6}-\d{2}$/', $KODE1) && $r['data']['status'] === 'Pending Approval'
    && $r['data']['nama_pemesan'] === 'Andi Pratama' && $r['data']['no_whatsapp'] === $WA && slot_status(1, $tgl(1), '19:00') === 'Reserved'
    && count_reservasi() === $sebelum + 1);

// ================================================================== T02 Read detail (pemilik)
[$s, $d] = http('GET', "$BASE/reservasi/$KODE1?no_whatsapp=$WA");
catat('T02', 'Read detail oleh pemesan (nomor WA cocok)', 'CRUD valid', "GET /reservasi/$KODE1?no_whatsapp=$WA",
    '200 OK; data lapangan, tanggal, jam, status (AC-03.2); tanpa field internal',
    "$s; {$d['data']['lapangan']['nama_lapangan']} {$d['data']['tanggal']} {$d['data']['jam_mulai']}–{$d['data']['jam_selesai']}; status {$d['data']['status']}; field id/request_id ada: " . (isset($d['data']['id_reservasi']) || isset($d['data']['request_id']) ? 'ya' : 'tidak'),
    $s === 200 && $d['data']['jam_mulai'] === '19:00' && $d['data']['jam_selesai'] === '21:00' && !isset($d['data']['request_id']));

// data tambahan untuk list
[, $rB] = $pesan(2, $tgl(1), '16:00', 1, 'Sinta Maharani', '085712345678');
[, $rC] = $pesan(1, $tgl(2), '08:00', 1, 'Rizky Hidayat', '081398765432');
[, $rD] = $pesan(3, $tgl(2), '18:00', 1, 'Dewi Lestari', '087811223344');
[, $rE] = $pesan(2, $tgl(3), '20:00', 1, 'Andika Saputra', $WA2);
$KB = $rB['data']['kode_reservasi']; $KC = $rC['data']['kode_reservasi']; $KD = $rD['data']['kode_reservasi']; $KE = $rE['data']['kode_reservasi'];

// ================================================================== T03 Read list admin
[$s, $ls] = http('GET', "$BASE/reservasi?status=" . rawurlencode('Pending Approval'), null, $jarAdmin);
$kodes = array_column($ls['data'] ?? [], 'kode_reservasi');
$tgls = array_map(fn ($x) => $x['tanggal'] . ' ' . $x['jam_mulai'], $ls['data'] ?? []);
$sorted = $tgls; sort($sorted);
catat('T03', 'Read list antrean admin (default urut tanggal main terdekat)', 'CRUD valid', 'Login admin; GET /reservasi?status=Pending Approval',
    '200 OK; 5 reservasi Pending; urut tanggal+jam naik (BR-13); meta paginasi',
    "$s; total {$ls['meta']['total']}; urutan: " . implode(', ', $tgls) . "; page {$ls['meta']['page']}/{$ls['meta']['total_pages']}",
    $s === 200 && $ls['meta']['total'] === 5 && $tgls === $sorted);

// ================================================================== T04 Update admin: Setujui
[$s, $u] = $patchA($KODE1, ['status' => 'Disetujui']);
catat('T04', 'Update status oleh admin: Setujui', 'CRUD valid', "PATCH /reservasi/$KODE1/status {status: Disetujui} + CSRF",
    '200 OK; status Disetujui; slot Reserved → Terisi (BR-10); pesan konfirmasi',
    "$s; status {$u['data']['status']}; diverifikasi_oleh {$u['data']['diverifikasi_oleh']}; slot 19:00=" . slot_status(1, $tgl(1), '19:00') . ', 20:00=' . slot_status(1, $tgl(1), '20:00') . "; pesan \"{$u['message']}\"",
    $s === 200 && $u['data']['status'] === 'Disetujui' && slot_status(1, $tgl(1), '19:00') === 'Terisi' && slot_status(1, $tgl(1), '20:00') === 'Terisi');

// ================================================================== T05 Delete (arsip) oleh pengelola
$patchA($KC, ['status' => 'Ditolak', 'alasan_tolak' => 'Lapangan dipakai kegiatan kampus.']);
[$s, $del] = http('DELETE', "$BASE/reservasi/$KC", null, $jarAdmin, $CSRF_A);
[$s2] = http('GET', "$BASE/reservasi/$KC", null, $jarAdmin);
$masih = (int) Database::pdo()->query("SELECT COUNT(*) FROM reservasi WHERE kode_reservasi = '$KC'")->fetchColumn();
catat('T05', 'Delete (arsip/soft delete) reservasi Ditolak oleh pengelola', 'CRUD valid', "Reservasi $KC berstatus Ditolak; DELETE /reservasi/$KC",
    '200 OK; tidak tampil lagi (GET → 404); baris tetap ada di database untuk audit (BR-18)',
    "DELETE $s; GET sesudahnya $s2; baris di DB: $masih; dihapus_pada {$del['data']['dihapus_pada']}",
    $s === 200 && $s2 === 404 && $masih === 1);

// ================================================================== T06 Input salah (422)
$sebelum = count_reservasi();
[, $l] = http('POST', "$BASE/slot/lock", ['id_lapangan' => 1, 'tanggal' => $tgl(4), 'jam_mulai' => '10:00']);
[$s, $e] = http('POST', "$BASE/reservasi", ['lock_token' => $l['data']['lock_token'], 'nama_pemesan' => 'An', 'no_whatsapp' => '0812-34x', 'catatan' => str_repeat('x', 201)]);
catat('T06', 'Input salah: nama terlalu pendek, WA salah format, catatan > 200', 'Input salah',
    'nama "An", WA "0812-34x", catatan 201 karakter', '422 VALIDATION_ERROR; pesan per field; data tidak bertambah; slot tetap Dikunci',
    "$s " . errCode($e) . '; fields: ' . implode(' | ', array_map(fn ($k, $v) => "$k: $v", array_keys($e['error']['fields'] ?? []), $e['error']['fields'] ?? [])) . '; jumlah data ' . $sebelum . '→' . count_reservasi() . '; slot 10:00=' . slot_status(1, $tgl(4), '10:00'),
    $s === 422 && count($e['error']['fields']) === 3 && count_reservasi() === $sebelum && slot_status(1, $tgl(4), '10:00') === 'Dikunci');
$LOCK_T06 = $l['data']['lock_token'];

// ================================================================== T07 Field wajib kosong
[$s, $e] = http('POST', "$BASE/reservasi", []);
catat('T07', 'Field wajib kosong (body {})', 'Input salah', 'POST /reservasi dengan body kosong',
    '422; field lock_token, nama_pemesan, no_whatsapp wajib', "$s " . errCode($e) . '; fields: ' . implode(', ', array_keys($e['error']['fields'] ?? [])),
    $s === 422 && isset($e['error']['fields']['lock_token'], $e['error']['fields']['nama_pemesan'], $e['error']['fields']['no_whatsapp']));

// ================================================================== T08 Field yang tidak boleh diubah
[$s, $e] = http('POST', "$BASE/reservasi", ['lock_token' => $LOCK_T06, 'nama_pemesan' => 'Budi Santoso', 'no_whatsapp' => $WA2, 'status_reservasi' => 'Disetujui', 'id_admin' => 1]);
[$s2, $e2] = $patchA($KB, ['status' => 'Disetujui', 'kode_reservasi' => 'SKR-000000-01']);
catat('T08', 'Field sensitif dikirim klien (status_reservasi, id_admin, kode_reservasi)', 'Input salah',
    'POST /reservasi + status_reservasi & id_admin; PATCH + kode_reservasi', '422 untuk keduanya; field sensitif ditolak; status tidak berubah',
    "POST $s " . errCode($e) . ' (' . implode(', ', array_keys($e['error']['fields'] ?? [])) . "); PATCH $s2 " . errCode($e2) . ' (' . implode(', ', array_keys($e2['error']['fields'] ?? [])) . "); status $KB di DB: " . status_db($KB),
    $s === 422 && $s2 === 422 && isset($e['error']['fields']['status_reservasi'], $e['error']['fields']['id_admin']) && status_db($KB) === 'Pending Approval');

// ================================================================== T09 Pencarian kosong
[$s, $q] = http('GET', "$BASE/reservasi?q=zzzz&status=", null, $jarAdmin);
catat('T09', 'Hasil pencarian kosong (admin)', 'Pencarian kosong', 'GET /reservasi?q=zzzz', '200 OK; data [] + pesan empty state (bukan error)',
    "$s; data " . json_encode($q['data']) . "; pesan \"{$q['message']}\"; total {$q['meta']['total']}", $s === 200 && $q['data'] === [] && $q['meta']['total'] === 0);

// ================================================================== T10 Riwayat tidak cocok
[$s, $q] = http('GET', "$BASE/riwayat?no_whatsapp=089999999999&kode_reservasi=$KODE1");
catat('T10', 'Riwayat pengguna: nomor WA tidak cocok dengan kode', 'Pencarian kosong', "no_whatsapp=089999999999, kode $KODE1 (milik nomor lain)",
    '200 OK; data [] (tidak membocorkan reservasi orang lain); pesan empty state', "$s; data " . json_encode($q['data']) . "; pesan \"{$q['message']}\"",
    $s === 200 && $q['data'] === []);

// ================================================================== T11 Role tanpa izin (petugas hapus)
$patchA($KD, ['status' => 'Ditolak', 'alasan_tolak' => 'Lapangan sedang perawatan rutin.']);
[$s, $e] = http('DELETE', "$BASE/reservasi/$KD", null, $jarPetugas, $CSRF_P);
$dihapus = Database::pdo()->query("SELECT dihapus_pada FROM reservasi WHERE kode_reservasi = '$KD'")->fetchColumn();
catat('T11', 'Role tanpa izin: petugas mengarsipkan reservasi', 'Role tanpa izin', "Login petugas; DELETE /reservasi/$KD (status Ditolak)",
    '403 FORBIDDEN; data tidak berubah (dihapus_pada tetap kosong)', "$s " . errCode($e) . " \"{$e['error']['message']}\"; dihapus_pada=" . var_export($dihapus, true),
    $s === 403 && $dihapus === null);

// ================================================================== T12 Tanpa login
[$s, $e] = http('GET', "$BASE/reservasi");
[$s2, $e2] = http('PATCH', "$BASE/reservasi/$KB/status", ['status' => 'Disetujui']);
catat('T12', 'Tanpa login: buka antrean & setujui reservasi', 'Role tanpa izin', 'GET /reservasi dan PATCH status tanpa sesi admin',
    '401 UNAUTHENTICATED untuk keduanya; status tetap', "GET $s " . errCode($e) . "; PATCH $s2 " . errCode($e2) . "; status $KB: " . status_db($KB),
    $s === 401 && $s2 === 401 && status_db($KB) === 'Pending Approval');

// ================================================================== T13 Kepemilikan data
[$s, $e] = http('PATCH', "$BASE/reservasi/$KB/status", ['status' => 'Dibatalkan', 'no_whatsapp' => $WA2]);
catat('T13', 'Pengguna membatalkan reservasi milik orang lain', 'Role tanpa izin', "PATCH $KB {status: Dibatalkan, no_whatsapp: $WA2 (bukan pemilik)}",
    '403; status tetap Pending Approval', "$s " . errCode($e) . " \"{$e['error']['message']}\"; status: " . status_db($KB),
    $s === 403 && status_db($KB) === 'Pending Approval');

// ================================================================== T14 Transisi ilegal
[$s, $e] = $patchA($KODE1, ['status' => 'Ditolak', 'alasan_tolak' => 'Mencoba menolak yang sudah disetujui.']);
[$s2, $e2] = http('PATCH', "$BASE/reservasi/$KODE1/status", ['status' => 'Dibatalkan', 'no_whatsapp' => $WA]);
catat('T14', 'Transisi status ilegal: Disetujui → Ditolak (admin) dan Disetujui → Dibatalkan (pemesan)', 'Transisi ilegal',
    "Reservasi $KODE1 sudah Disetujui", '409 TRANSISI_ILEGAL untuk keduanya; status tetap Disetujui; slot tetap Terisi',
    "admin $s " . errCode($e) . "; pemesan $s2 " . errCode($e2) . " \"{$e2['error']['message']}\"; status: " . status_db($KODE1) . '; slot 19:00=' . slot_status(1, $tgl(1), '19:00'),
    $s === 409 && $s2 === 409 && errCode($e) === 'TRANSISI_ILEGAL' && status_db($KODE1) === 'Disetujui' && slot_status(1, $tgl(1), '19:00') === 'Terisi');

// ================================================================== T15 Delete reservasi aktif
[$s, $e] = http('DELETE', "$BASE/reservasi/$KB", null, $jarAdmin, $CSRF_A);
catat('T15', 'Hapus reservasi yang masih aktif (Pending Approval)', 'Transisi ilegal', "Pengelola: DELETE /reservasi/$KB",
    '409 TIDAK_BOLEH_DIHAPUS; data tetap', "$s " . errCode($e) . "; status: " . status_db($KB), $s === 409 && errCode($e) === 'TIDAK_BOLEH_DIHAPUS');

// ================================================================== T16 Double booking (dua pengguna, slot sama)
$hasilLock = parallel([
    ['POST', "$BASE/slot/lock", ['id_lapangan' => 3, 'tanggal' => $tgl(5), 'jam_mulai' => '17:00', 'durasi_jam' => 1], null, []],
    ['POST', "$BASE/slot/lock", ['id_lapangan' => 3, 'tanggal' => $tgl(5), 'jam_mulai' => '17:00', 'durasi_jam' => 1], null, []],
]);
$st = array_column($hasilLock, 0); sort($st);
catat('T16', 'Dua pengguna menahan slot yang sama bersamaan', 'Konflik', "2 request POST /slot/lock bersamaan untuk Basket C {$tgl(5)} 17:00",
    'Satu 201, satu 409 SLOT_TIDAK_TERSEDIA; slot hanya dikunci satu token', 'status ' . implode(' & ', $st) . '; kode error: ' . errCode($hasilLock[0][1] ?? null) . '/' . errCode($hasilLock[1][1] ?? null),
    $st === [201, 409]);

// ================================================================== T17 Lock kedaluwarsa
[, $l] = http('POST', "$BASE/slot/lock", ['id_lapangan' => 4, 'tanggal' => $tgl(2), 'jam_mulai' => '09:00']);
Database::pdo()->prepare("UPDATE slot SET lock_sampai = ? WHERE lock_token = ?")->execute([(new DateTimeImmutable('-1 minute'))->format('Y-m-d H:i:s'), $l['data']['lock_token']]);
$sebelum = count_reservasi();
[$s, $e] = http('POST', "$BASE/reservasi", ['lock_token' => $l['data']['lock_token'], 'nama_pemesan' => 'Budi Santoso', 'no_whatsapp' => $WA2]);
catat('T17', 'Kirim setelah waktu penahanan 10 menit habis', 'Konflik', 'Lock dibuat lalu lock_sampai diundur ke 1 menit lalu (simulasi menunggu > 10 menit)',
    '409 LOCK_TIDAK_VALID; tidak ada reservasi tersimpan; slot kembali Tersedia', "$s " . errCode($e) . '; jumlah data ' . $sebelum . '→' . count_reservasi() . '; slot 09:00=' . slot_status(4, $tgl(2), '09:00'),
    $s === 409 && count_reservasi() === $sebelum);

// ================================================================== T18 Double submit
[, $l] = http('POST', "$BASE/slot/lock", ['id_lapangan' => 2, 'tanggal' => $tgl(4), 'jam_mulai' => '15:00']);
$body = ['lock_token' => $l['data']['lock_token'], 'nama_pemesan' => 'Citra Ayu', 'no_whatsapp' => '081211112222', 'request_id' => 'uji-t18-double-01'];
$sebelum = count_reservasi();
$par = parallel([['POST', "$BASE/reservasi", $body, null, []], ['POST', "$BASE/reservasi", $body, null, []]]);
[$s3, $r3] = http('POST', "$BASE/reservasi", $body);
$st = array_column($par, 0); sort($st);
$kodes = array_unique(array_filter([$par[0][1]['data']['kode_reservasi'] ?? null, $par[1][1]['data']['kode_reservasi'] ?? null, $r3['data']['kode_reservasi'] ?? null]));
catat('T18', 'Double submit: 2 request bersamaan + 1 kirim ulang dengan request_id sama', 'Double submit', 'request_id "uji-t18-double-01" dikirim 3 kali',
    'Hanya 1 reservasi tersimpan; request berikutnya 200 dengan kode yang sama (atau 409 bila bersamaan persis)',
    'status bersamaan ' . implode(' & ', $st) . "; kirim ulang $s3; kode unik: " . implode(', ', $kodes) . '; jumlah data ' . $sebelum . '→' . count_reservasi(),
    count_reservasi() === $sebelum + 1 && count($kodes) === 1 && $s3 === 200);

// ================================================================== T19 Dua admin memproses bersamaan
[, $rF] = $pesan(1, $tgl(6), '07:00', 1, 'Fajar Nugroho', '081311113333');
$KF = $rF['data']['kode_reservasi'];
$par = parallel([
    ['PATCH', "$BASE/reservasi/$KF/status", ['status' => 'Disetujui'], $jarAdmin, $CSRF_A],
    ['PATCH', "$BASE/reservasi/$KF/status", ['status' => 'Ditolak', 'alasan_tolak' => 'Ditolak petugas pada saat bersamaan.'], $jarPetugas, $CSRF_P],
]);
$st = array_column($par, 0); sort($st);
$akhir = status_db($KF); $slotAkhir = slot_status(1, $tgl(6), '07:00');
catat('T19', 'Status berubah oleh request bersamaan (pengelola Setujui, petugas Tolak)', 'Konflik', "Reservasi $KF Pending; 2 PATCH bersamaan",
    'Tepat satu 200, satu 409; status akhir dan status slot konsisten', 'status ' . implode(' & ', $st) . "; status akhir $akhir; slot $slotAkhir",
    $st === [200, 409] && (($akhir === 'Disetujui' && $slotAkhir === 'Terisi') || ($akhir === 'Ditolak' && $slotAkhir === 'Tersedia')));

// ================================================================== T20 Search / filter / sort / pagination
[$s1, $a] = http('GET', "$BASE/reservasi?q=ANDI&status=", null, $jarAdmin);
[$s2, $b] = http('GET', "$BASE/reservasi?status=Ditolak&sort=dibuat_pada&order=desc", null, $jarAdmin);
[$s3, $c] = http('GET', "$BASE/reservasi?status=&per_page=2&page=2&sort=kode_reservasi", null, $jarAdmin);
[$s4, $d] = http('GET', "$BASE/reservasi?sort=" . rawurlencode('id; DROP TABLE reservasi') . '&order=sideways', null, $jarAdmin);
[$s5, $e] = http('GET', "$BASE/reservasi?q=" . rawurlencode("' OR 1=1 --") . '&status=', null, $jarAdmin);
$namaA = array_column($a['data'], 'nama_pemesan');
$kodeC = array_column($c['data'], 'kode_reservasi');
catat('T20', 'Search (huruf besar/kecil), filter status, sort, pagination, parameter ilegal', 'Search/filter/sort',
    'q=ANDI; status=Ditolak sort dibuat_pada desc; per_page=2&page=2 sort kode; sort berisi SQL; q berisi kutip SQL',
    'q menemukan "Andi Pratama" & "Andika Saputra"; filter hanya Ditolak; page 2 berisi 2 data berurutan kode; sort ilegal 422; q SQL diperlakukan teks biasa (200, kosong)',
    "q: $s1 → " . implode(', ', $namaA) . "; filter: $s2 → " . implode(', ', array_unique(array_column($b['data'], 'status'))) . "; page2: $s3 → " . implode(', ', $kodeC) . " (total {$c['meta']['total']}, {$c['meta']['total_pages']} hal); sort ilegal: $s4 " . errCode($d) . ' (' . implode(', ', array_keys($d['error']['fields'] ?? [])) . "); q SQL: $s5 total {$e['meta']['total']}",
    $s1 === 200 && count($namaA) === 2 && $s2 === 200 && array_unique(array_column($b['data'], 'status')) === ['Ditolak']
    && $s3 === 200 && count($kodeC) === 2 && $s4 === 422 && $s5 === 200 && $e['meta']['total'] === 0);

// ================================================================== T21 Tolak tanpa alasan
[$s, $e] = $patchA($KB, ['status' => 'Ditolak', 'alasan_tolak' => '  ']);
catat('T21', 'Admin menolak tanpa alasan', 'Input salah', "PATCH $KB {status: Ditolak, alasan_tolak: \"  \"}",
    '422; field alasan_tolak wajib; status tetap Pending (BR-09)', "$s " . errCode($e) . " (" . ($e['error']['fields']['alasan_tolak'] ?? '-') . "); status: " . status_db($KB),
    $s === 422 && isset($e['error']['fields']['alasan_tolak']) && status_db($KB) === 'Pending Approval');

// ================================================================== T22 Pembatalan oleh pemesan
[$s, $u] = http('PATCH', "$BASE/reservasi/$KE/status", ['status' => 'Dibatalkan', 'no_whatsapp' => $WA2]);
catat('T22', 'Update oleh pemesan: batalkan reservasi sendiri yang masih Pending', 'CRUD valid', "PATCH $KE {status: Dibatalkan, no_whatsapp: $WA2 (pemilik)}",
    '200; status Dibatalkan; slot kembali Tersedia (BR-16)', "$s; status {$u['data']['status']}; slot 20:00=" . slot_status(2, $tgl(3), '20:00') . "; pesan \"{$u['message']}\"",
    $s === 200 && $u['data']['status'] === 'Dibatalkan' && slot_status(2, $tgl(3), '20:00') === 'Tersedia');

// ================================================================== T23 CSRF
[$s, $e] = http('PATCH', "$BASE/reservasi/$KB/status", ['status' => 'Disetujui'], $jarAdmin);
catat('T23', 'Admin login tetapi request tanpa token CSRF', 'Role tanpa izin', "PATCH $KB tanpa header X-CSRF-Token",
    '403 CSRF_TIDAK_VALID; status tetap', "$s " . errCode($e) . '; status: ' . status_db($KB), $s === 403 && errCode($e) === 'CSRF_TIDAK_VALID' && status_db($KB) === 'Pending Approval');

// ================================================================== T24 Request rusak / endpoint salah
[$s1, $e1] = http('POST', "$BASE/reservasi", '{"nama_pemesan": "Andi",', null, [], true);
[$s2, $e2] = http('GET', "$BASE/tidak-ada");
[$s3, $e3] = http('PUT', "$BASE/reservasi");
catat('T24', 'JSON rusak, endpoint tidak ada, metode tidak didukung', 'Gangguan API', 'Body JSON terpotong; GET /tidak-ada; PUT /reservasi',
    '400 BAD_REQUEST, 404 NOT_FOUND, 405 METHOD_NOT_ALLOWED — semuanya JSON dengan pola error yang sama', "$s1 " . errCode($e1) . "; $s2 " . errCode($e2) . "; $s3 " . errCode($e3),
    $s1 === 400 && $s2 === 404 && $s3 === 405 && errCode($e1) === 'BAD_REQUEST');

// ================================================================== T25 Aturan tanggal
[$s1, $e1] = http('GET', "$BASE/lapangan/1/slot?tanggal=" . $tgl(-1));
[$s2, $e2] = http('POST', "$BASE/slot/lock", ['id_lapangan' => 1, 'tanggal' => $tgl(31), 'jam_mulai' => '10:00']);
[$s3, $e3] = http('POST', "$BASE/slot/lock", ['id_lapangan' => 4, 'tanggal' => $tgl(1), 'jam_mulai' => '20:00', 'durasi_jam' => 2]);
[$s4, $e4] = http('GET', "$BASE/lapangan/5/slot?tanggal=" . $tgl(1));
catat('T25', 'Aturan domain tanggal & jam: kemarin, > 30 hari, melewati jam tutup, lapangan nonaktif', 'Input salah',
    "tanggal {$tgl(-1)}; tanggal {$tgl(31)}; Voli D 20:00 durasi 2 (tutup 21:00); lapangan id 5 nonaktif",
    '422, 422, 422, 404 dengan pesan yang menjelaskan', "$s1 (" . ($e1['error']['fields']['tanggal'] ?? '') . "); $s2 (" . ($e2['error']['fields']['tanggal'] ?? '') . "); $s3 (" . ($e3['error']['fields']['durasi_jam'] ?? '') . "); $s4 " . errCode($e4),
    $s1 === 422 && $s2 === 422 && $s3 === 422 && $s4 === 404);

// ================================================================== T26 Ganti durasi (re-lock) gagal tetap menyimpan kunci lama
[, $l1] = http('POST', "$BASE/slot/lock", ['id_lapangan' => 2, 'tanggal' => $tgl(5), 'jam_mulai' => '18:00']);
[, $lx] = http('POST', "$BASE/slot/lock", ['id_lapangan' => 2, 'tanggal' => $tgl(5), 'jam_mulai' => '19:00']);
[$s, $e] = http('POST', "$BASE/slot/lock", ['id_lapangan' => 2, 'tanggal' => $tgl(5), 'jam_mulai' => '18:00', 'durasi_jam' => 2, 'ganti_token' => $l1['data']['lock_token']]);
$tok = Database::pdo()->query("SELECT lock_token FROM slot WHERE id_lapangan = 2 AND tanggal = '{$tgl(5)}' AND jam_mulai = '18:00:00'")->fetchColumn();
catat('T26', 'Ubah durasi 1 → 2 jam saat jam berikutnya sudah ditahan orang lain', 'Konflik',
    "Pengguna A menahan 18:00; pengguna B menahan 19:00; A minta 18:00–20:00 dengan ganti_token",
    '409 SLOT_TIDAK_TERSEDIA + maks_durasi_tersedia 1; kunci lama A (18:00) tetap berlaku (transaksi dibatalkan, tidak ada perubahan parsial)',
    "$s " . errCode($e) . ' "' . ($e['error']['message'] ?? '') . '"; maks ' . ($e['error']['data']['maks_durasi_tersedia'] ?? '-') . '; token 18:00 masih milik A: ' . ($tok === $l1['data']['lock_token'] ? 'ya' : 'tidak'),
    $s === 409 && ($e['error']['data']['maks_durasi_tersedia'] ?? null) === 1 && $tok === $l1['data']['lock_token']);

// ================================================================== T27 Nilai di luar batas (setara "quantity nol/negatif")
$r0 = http('POST', "$BASE/slot/lock", ['id_lapangan' => 1, 'tanggal' => $tgl(6), 'jam_mulai' => '12:00', 'durasi_jam' => 0]);
$r4 = http('POST', "$BASE/slot/lock", ['id_lapangan' => 1, 'tanggal' => $tgl(6), 'jam_mulai' => '12:00', 'durasi_jam' => 4]);
$rt = http('POST', "$BASE/slot/lock", ['id_lapangan' => 1, 'tanggal' => $tgl(6), 'jam_mulai' => '12:30', 'durasi_jam' => 'dua']);
$terkunci = (int) Database::pdo()->query("SELECT COUNT(*) FROM slot WHERE id_lapangan = 1 AND tanggal = '{$tgl(6)}' AND status_slot = 'Dikunci'")->fetchColumn();
catat('T27', 'Durasi 0, durasi 4 jam, durasi teks, dan jam tidak bulat', 'Input salah', 'POST /slot/lock durasi_jam 0 / 4 / "dua", jam_mulai 12:30',
    '422 dengan pesan batas nilai (1–3 jam) dan format jam; tidak ada slot yang terkunci',
    "durasi 0: {$r0[0]} (" . ($r0[1]['error']['fields']['durasi_jam'] ?? '') . "); durasi 4: {$r4[0]}; teks + 12:30: {$rt[0]} (" . implode(', ', array_keys($rt[1]['error']['fields'] ?? [])) . "); slot terkunci: $terkunci",
    $r0[0] === 422 && $r4[0] === 422 && $rt[0] === 422 && isset($rt[1]['error']['fields']['durasi_jam'], $rt[1]['error']['fields']['jam_mulai']) && $terkunci === 0);

// ================================================================== T28 Gangguan server (database tidak bisa diakses)
if ($BROKEN) {
    [$s, $e, $raw] = http('GET', rtrim($BROKEN, '/') . '/lapangan');
    catat('T28', 'Gangguan server: database tidak dapat diakses', 'Gangguan API', 'Server kedua dijalankan dengan path database yang salah',
        '500 SERVER_ERROR; pesan aman untuk pengguna + request_id; tanpa stack trace/path file', "$s " . errCode($e) . " \"{$e['error']['message']}\" request_id {$e['error']['request_id']}; memuat path/stack: " . (preg_match('#(/home|\.php|Stack|PDOException)#', $raw) ? 'ya' : 'tidak'),
        $s === 500 && errCode($e) === 'SERVER_ERROR' && !preg_match('#(/home|\.php|Stack|PDOException)#', $raw));
}

// ------------------------------------------------------------------ simpan hasil
$lulus = count(array_filter($hasil, fn ($h) => $h['lulus']));
printf("\nRingkasan: %d dari %d skenario lulus.\n", $lulus, count($hasil));
@mkdir(__DIR__ . '/hasil', 0777, true);
$meta = ['dijalankan_pada' => date('Y-m-d H:i:s'), 'base_url' => $BASE, 'driver_db' => Database::driver(), 'php' => PHP_VERSION,
         'lulus' => $lulus, 'total' => count($hasil)];
file_put_contents(__DIR__ . '/hasil/api_test_result.json', json_encode(['meta' => $meta, 'hasil' => $hasil], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
$md = "# Hasil uji API Sehat Kuy Reserve\n\nDijalankan: {$meta['dijalankan_pada']} · PHP {$meta['php']} · DB {$meta['driver_db']} · {$lulus}/" . count($hasil) . " lulus\n\n| ID | Skenario | Expected | Hasil aktual | Status |\n|---|---|---|---|---|\n";
foreach ($hasil as $h) {
    $md .= "| {$h['id']} | {$h['skenario']} | {$h['expected']} | " . str_replace('|', '/', $h['aktual']) . ' | ' . ($h['lulus'] ? 'Lulus' : 'Gagal') . " |\n";
}
file_put_contents(__DIR__ . '/hasil/api_test_result.md', $md);
exit($lulus === count($hasil) ? 0 : 1);
