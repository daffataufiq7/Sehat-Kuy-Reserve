<?php
declare(strict_types=1);

namespace App\Service;

use App\Auth\Auth;
use App\Http\ApiException;
use App\Http\Request;
use App\Repository\ReservasiRepository;
use App\Repository\SlotRepository;
use App\Support\Clock;
use App\Support\Database;
use App\Support\Validator;

/**
 * Modul CRUD inti: RESERVASI.
 * Urutan setiap aksi: validasi input → authentication/authorization → aturan domain & status terkini
 * → perubahan database dalam satu transaksi → respons (lihat 01_Data_Flow).
 */
final class ReservasiService
{
    public function __construct(
        private readonly ReservasiRepository $repo = new ReservasiRepository(),
        private readonly SlotRepository $slot = new SlotRepository()
    ) {
    }

    // ================================================================== CREATE  (UC-03 · FR-06, FR-09, FR-12)
    /** @return array{0: array, 1: bool} [reservasi, sudahTercatatSebelumnya] */
    public function create(array $body): array
    {
        $in = Validator::make($body)
            ->onlyFields(['lock_token', 'nama_pemesan', 'no_whatsapp', 'catatan', 'request_id'])
            ->pattern('lock_token', '/^[a-f0-9]{32}$/', true, 'Slot belum dipilih atau penahanan slot tidak valid. Pilih slot lagi.')
            ->nama('nama_pemesan')
            ->whatsapp('no_whatsapp')
            ->text('catatan', 0, 200, false, 'Catatan')
            ->pattern('request_id', '/^[A-Za-z0-9-]{8,64}$/', false, 'request_id tidak valid.')
            ->validate();

        // BR-15: request yang sama (double submit / kirim ulang) tidak membuat reservasi baru
        if ($in['request_id'] !== null && ($lama = $this->repo->findByRequestId($in['request_id']))) {
            return [$this->publik($lama), true];
        }

        $now = Clock::now();
        $nowStr = $now->format('Y-m-d H:i:s');
        $this->slot->releaseExpired($nowStr); // di luar transaksi agar tetap tersimpan walau transaksi dibatalkan
        try {
            $kode = Database::transaction(function () use ($in, $now, $nowStr) {
                $slots = $this->slot->findActiveLock($in['lock_token'], $nowStr);
                if (!$slots) {
                    throw ApiException::conflict('LOCK_TIDAK_VALID',
                        'Waktu penahanan slot sudah habis atau slot sudah dipesan pengguna lain. Pilih slot lagi.');
                }
                $this->cekSlotBerurutan($slots);
                if (new \DateTimeImmutable($slots[0]['tanggal'] . ' ' . $slots[0]['jam_mulai']) <= $now) {
                    throw ApiException::conflict('SLOT_LEWAT', 'Jam main slot ini sudah dimulai. Pilih slot lain.');
                }
                // BR-06: cek ulang lalu ubah Dikunci → Reserved secara atomik
                if ($this->slot->reserveByToken($in['lock_token'], $nowStr) !== count($slots)) {
                    throw ApiException::conflict('LOCK_TIDAK_VALID', 'Slot sudah dipesan pengguna lain saat Anda mengirim. Pilih slot lain.');
                }
                return $this->insertDenganKode($in, array_map(static fn ($s) => (int) $s['id_slot'], $slots), $now);
            });
        } catch (\PDOException $e) {
            // Dua request ber-request_id sama yang tiba hampir bersamaan: kembalikan data yang sudah tersimpan
            if ($in['request_id'] !== null && Database::isUniqueViolation($e) && ($lama = $this->repo->findByRequestId($in['request_id']))) {
                return [$this->publik($lama), true];
            }
            throw $e;
        }
        return [$this->publik($this->repo->findByKode($kode)), false];
    }

    /** BR-07: Kode SKR-YYMMDD-NN unik; NN berurutan per tanggal pembuatan. */
    private function insertDenganKode(array $in, array $slotIds, \DateTimeImmutable $now): string
    {
        $prefix = 'SKR-' . $now->format('ymd') . '-';
        $urut = $this->repo->countKodePrefix($prefix) + 1;
        for ($coba = 0; $coba < 5; $coba++, $urut++) {
            $kode = $prefix . str_pad((string) $urut, 2, '0', STR_PAD_LEFT);
            try {
                $id = $this->repo->insert([
                    'kode_reservasi' => $kode,
                    'request_id'     => $in['request_id'],
                    'nama_pemesan'   => $in['nama_pemesan'],
                    'no_whatsapp'    => $in['no_whatsapp'],
                    'durasi_jam'     => count($slotIds),
                    'catatan'        => $in['catatan'],
                    'dibuat_pada'    => $now->format('Y-m-d H:i:s'),
                ]);
                $this->repo->linkSlots($id, $slotIds);
                return $kode;
            } catch (\PDOException $e) {
                // Bentrok kode (dibuat bersamaan) → coba nomor berikutnya. Bentrok request_id → lempar ke atas.
                if (!Database::isUniqueViolation($e) || str_contains($e->getMessage(), 'request')) {
                    throw $e;
                }
            }
        }
        throw new \RuntimeException('Gagal membuat Kode Reservasi unik setelah 5 percobaan.');
    }

    private function cekSlotBerurutan(array $slots): void
    {
        for ($i = 1; $i < count($slots); $i++) {
            if ($slots[$i]['id_lapangan'] !== $slots[0]['id_lapangan'] || $slots[$i]['tanggal'] !== $slots[0]['tanggal']
                || substr($slots[$i]['jam_mulai'], 0, 5) !== substr($slots[$i - 1]['jam_selesai'], 0, 5)) {
                throw ApiException::conflict('LOCK_TIDAK_VALID', 'Slot yang ditahan tidak berurutan. Pilih slot lagi.');
            }
        }
    }

    // ================================================================== READ (pengguna)  (UC-04 · FR-10, BR-19)
    public function riwayat(array $query): array
    {
        $in = Validator::make($query)->whatsapp('no_whatsapp')->kodeReservasi('kode_reservasi')->validate();
        $r = $this->repo->findByKode($in['kode_reservasi']);
        if ($r === null || $r['no_whatsapp'] !== $in['no_whatsapp']) {
            // Tidak membedakan "kode tidak ada" dan "nomor tidak cocok" agar data orang lain tidak bisa ditebak
            return ['items' => [], 'no_whatsapp' => $in['no_whatsapp']];
        }
        return ['items' => array_map([$this, 'publik'], $this->repo->listByWhatsapp($in['no_whatsapp'])), 'no_whatsapp' => $in['no_whatsapp']];
    }

    /** Riwayat akun yang sedang login. Nomor WhatsApp diambil dari sesi server, bukan dari klien. */
    public function riwayatAkun(): array
    {
        Auth::startSession();
        $user = $_SESSION['user'] ?? throw ApiException::unauthenticated('Silakan masuk untuk melihat riwayat reservasi.');
        return array_map([$this, 'publik'], $this->repo->listByWhatsapp($user['no_whatsapp']));
    }

    public function detail(string $kode, array $query): array
    {
        $kode = $this->validKode($kode);
        $admin = Auth::user();
        if ($admin !== null) {
            $r = $this->repo->findByKode($kode) ?? throw ApiException::notFound('Reservasi tidak ditemukan.');
            return $this->admin($r);
        }
        $in = Validator::make($query)->whatsapp('no_whatsapp')->validate();
        $r = $this->repo->findByKode($kode) ?? throw ApiException::notFound('Reservasi tidak ditemukan.');
        $this->cekPemilik($r, $in['no_whatsapp']);
        return $this->publik($r);
    }

    // ================================================================== READ (admin)  (UC-05 · FR-08, BR-13)
    public function list(Request $req): array
    {
        Auth::requireAdmin($req, 'reservasi.list');
        $f = Validator::make($req->query)
            ->onlyFields(['q', 'status', 'id_lapangan', 'tanggal_dari', 'tanggal_sampai', 'sort', 'order', 'page', 'per_page'])
            ->text('q', 0, 50, false, 'Kata kunci')
            ->in('status', StatusFlow::SEMUA, false, 'Status')
            ->intRange('id_lapangan', 1, PHP_INT_MAX, false, 'Lapangan')
            ->date('tanggal_dari', false, 'Tanggal dari')
            ->date('tanggal_sampai', false, 'Tanggal sampai')
            ->in('sort', array_keys(ReservasiRepository::SORT), false, 'Sort', 'tanggal_main')
            ->in('order', ['asc', 'desc'], false, 'Urutan', 'asc')
            ->intRange('page', 1, 100000, false, 'Halaman', 1)
            ->intRange('per_page', 1, config('app.per_page_maks'), false, 'Jumlah per halaman', config('app.per_page_default'))
            ->validate();
        if ($f['tanggal_dari'] && $f['tanggal_sampai'] && $f['tanggal_dari'] > $f['tanggal_sampai']) {
            throw ApiException::validation(['tanggal_sampai' => 'Tanggal sampai tidak boleh sebelum tanggal dari.']);
        }
        $hasil = $this->repo->search($f);
        return [
            'items' => array_map([$this, 'admin'], $hasil['items']),
            'meta'  => [
                'page' => $f['page'], 'per_page' => $f['per_page'], 'total' => $hasil['total'],
                'total_pages' => (int) max(1, ceil($hasil['total'] / $f['per_page'])),
                'sort' => $f['sort'], 'order' => $f['order'],
                'filter' => array_filter(['q' => $f['q'], 'status' => $f['status'], 'id_lapangan' => $f['id_lapangan'],
                    'tanggal_dari' => $f['tanggal_dari'], 'tanggal_sampai' => $f['tanggal_sampai']], static fn ($v) => $v !== null),
                'jumlah_per_status' => $this->repo->countPerStatus(),
            ],
        ];
    }

    // ================================================================== UPDATE status  (UC-05 · FR-11, BR-08–BR-10, BR-16)
    public function ubahStatus(string $kode, Request $req): array
    {
        $kode = $this->validKode($kode);
        $body = $req->json();
        $v = Validator::make($body)
            ->onlyFields(['status', 'alasan_tolak', 'no_whatsapp'])
            ->in('status', [StatusFlow::DISETUJUI, StatusFlow::DITOLAK, StatusFlow::DIBATALKAN], true, 'Status tujuan');
        $target = in_array($body['status'] ?? null, StatusFlow::SEMUA, true) ? $body['status'] : null;
        if ($target === StatusFlow::DITOLAK) {
            $v->text('alasan_tolak', 10, 200, true, 'Alasan penolakan');
        } elseif (array_key_exists('alasan_tolak', $body)) {
            $v->addError('alasan_tolak', 'Alasan hanya diisi saat menolak reservasi.');
        }
        if ($target === StatusFlow::DIBATALKAN) {
            $v->whatsapp('no_whatsapp');
        } elseif (array_key_exists('no_whatsapp', $body)) {
            $v->addError('no_whatsapp', 'Nomor WhatsApp hanya dikirim pemesan saat membatalkan.');
        }
        $in = $v->validate();

        // Authentication & authorization
        $admin = null;
        if ($in['status'] === StatusFlow::DIBATALKAN) {
            if (Auth::user() !== null) {
                throw ApiException::forbidden('Pembatalan dilakukan oleh pemesan. Admin memakai aksi Tolak dengan alasan.');
            }
        } else {
            $admin = Auth::requireAdmin($req, 'reservasi.verifikasi', true);
        }

        $r = $this->repo->findByKode($kode) ?? throw ApiException::notFound('Reservasi tidak ditemukan.');
        if ($admin === null) {
            $this->cekPemilik($r, $in['no_whatsapp']);                       // BR-19
        }
        if (!StatusFlow::allowed($r['status_reservasi'], $in['status'])) { // status flow
            throw ApiException::conflict('TRANSISI_ILEGAL',
                "Reservasi berstatus {$r['status_reservasi']} tidak dapat diubah menjadi {$in['status']}.",
                ['status_saat_ini' => $r['status_reservasi']]);
        }
        $now = Clock::now();
        if ($in['status'] === StatusFlow::DIBATALKAN && new \DateTimeImmutable($r['tanggal'] . ' ' . $r['jam_mulai']) <= $now) {
            throw ApiException::conflict('TRANSISI_ILEGAL', 'Reservasi yang jam mainnya sudah dimulai tidak dapat dibatalkan.',
                ['status_saat_ini' => $r['status_reservasi']]);
        }

        $nowStr = $now->format('Y-m-d H:i:s');
        Database::transaction(function () use ($r, $in, $admin, $nowStr) {
            $set = match ($in['status']) {
                StatusFlow::DISETUJUI  => ['diverifikasi_pada' => $nowStr, 'id_admin' => $admin['id_admin']],
                StatusFlow::DITOLAK    => ['diverifikasi_pada' => $nowStr, 'id_admin' => $admin['id_admin'], 'alasan_tolak' => $in['alasan_tolak']],
                StatusFlow::DIBATALKAN => ['dibatalkan_pada' => $nowStr],
            };
            if ($this->repo->transition($r['id_reservasi'], StatusFlow::PENDING, $in['status'], $set) !== 1) {
                $terbaru = $this->repo->findByKode($r['kode_reservasi']);
                throw ApiException::conflict('STATUS_BERUBAH',
                    'Reservasi sudah diproses lebih dulu. Status terbaru: ' . ($terbaru['status_reservasi'] ?? 'tidak diketahui') . '.',
                    ['status_saat_ini' => $terbaru['status_reservasi'] ?? null]);
            }
            $slotKe = $in['status'] === StatusFlow::DISETUJUI ? 'Terisi' : 'Tersedia';
            if ($this->slot->changeForReservasi($r['id_reservasi'], 'Reserved', $slotKe) !== $r['durasi_jam']) {
                throw ApiException::conflict('SLOT_TIDAK_KONSISTEN', 'Status slot tidak sesuai dengan reservasi. Perubahan dibatalkan; hubungi pengelola.');
            }
        });
        $baru = $this->repo->findByKode($kode);
        return $admin ? $this->admin($baru) : $this->publik($baru);
    }

    // ================================================================== DELETE (arsip/soft delete)  (BR-18)
    public function arsipkan(string $kode, Request $req): array
    {
        $kode = $this->validKode($kode);
        $admin = Auth::requireAdmin($req, 'reservasi.arsip', true);
        $r = $this->repo->findByKode($kode) ?? throw ApiException::notFound('Reservasi tidak ditemukan atau sudah diarsipkan.');
        if (!in_array($r['status_reservasi'], StatusFlow::BOLEH_ARSIP, true)) {
            throw ApiException::conflict('TIDAK_BOLEH_DIHAPUS',
                "Reservasi berstatus {$r['status_reservasi']} masih aktif dan tidak dapat dihapus. Hanya status Ditolak atau Dibatalkan yang dapat diarsipkan.",
                ['status_saat_ini' => $r['status_reservasi']]);
        }
        $now = Clock::nowString();
        if ($this->repo->softDelete($r['id_reservasi'], $admin['id_admin'], $now, StatusFlow::BOLEH_ARSIP) !== 1) {
            throw ApiException::conflict('STATUS_BERUBAH', 'Reservasi sudah berubah. Muat ulang data.');
        }
        return ['kode_reservasi' => $kode, 'dihapus_pada' => $now];
    }

    // ================================================================== helper
    private function validKode(string $kode): string
    {
        return Validator::make(['kode_reservasi' => rawurldecode($kode)])->kodeReservasi('kode_reservasi')->validate()['kode_reservasi'];
    }

    private function cekPemilik(array $r, string $wa): void
    {
        if (!hash_equals($r['no_whatsapp'], $wa)) {
            throw ApiException::forbidden('Nomor WhatsApp tidak cocok dengan Kode Reservasi ini.');
        }
    }

    /** Data untuk pemesan: tanpa field internal (id, request_id, id_admin). */
    private function publik(array $r): array
    {
        return [
            'kode_reservasi'   => $r['kode_reservasi'],
            'status'           => $r['status_reservasi'],
            'nama_pemesan'     => $r['nama_pemesan'],
            'no_whatsapp'      => $r['no_whatsapp'],
            'lapangan'         => ['id_lapangan' => $r['id_lapangan'], 'nama_lapangan' => $r['nama_lapangan'], 'jenis_olahraga' => $r['jenis_olahraga']],
            'tanggal'          => $r['tanggal'],
            'jam_mulai'        => $r['jam_mulai'],
            'jam_selesai'      => $r['jam_selesai'],
            'durasi_jam'       => $r['durasi_jam'],
            'total_harga'      => $r['total_harga'],
            'catatan'          => $r['catatan'],
            'alasan_tolak'     => $r['alasan_tolak'],
            'dibuat_pada'      => $r['dibuat_pada'],
            'diverifikasi_pada'=> $r['diverifikasi_pada'],
            'dibatalkan_pada'  => $r['dibatalkan_pada'],
            'dapat_dibatalkan' => $r['status_reservasi'] === StatusFlow::PENDING
                && new \DateTimeImmutable($r['tanggal'] . ' ' . $r['jam_mulai']) > Clock::now(),
        ];
    }

    private function admin(array $r): array
    {
        return $this->publik($r) + [
            'diverifikasi_oleh' => $r['nama_admin'],
            'aksi_tersedia'     => array_keys(array_filter(StatusFlow::TRANSISI[$r['status_reservasi']] ?? [], static fn ($p) => $p === 'admin')),
            'dapat_diarsipkan'  => in_array($r['status_reservasi'], StatusFlow::BOLEH_ARSIP, true),
        ];
    }
}
