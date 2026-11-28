<?php
declare(strict_types=1);

namespace App\Service;

use App\Http\ApiException;
use App\Repository\LapanganRepository;
use App\Repository\SlotRepository;
use App\Support\Clock;
use App\Support\Database;
use App\Support\Validator;

/** Jadwal slot (FR-02, FR-03) dan temporary lock (FR-13, BR-04, BR-05). */
final class SlotService
{
    public function __construct(
        private readonly LapanganRepository $lapangan = new LapanganRepository(),
        private readonly SlotRepository $slot = new SlotRepository()
    ) {
    }

    public function jadwal(int $idLapangan, array $query): array
    {
        $in = Validator::make($query)->date('tanggal', true)->validate();
        $lapangan = $this->lapanganAktif($idLapangan);
        $this->cekTanggal($in['tanggal'], 'tanggal');

        $now = Clock::now();
        $this->slot->releaseExpired($now->format('Y-m-d H:i:s'));
        $this->slot->ensureForDate($lapangan, $in['tanggal']);

        $slots = [];
        foreach ($this->slot->listForDate($idLapangan, $in['tanggal']) as $s) {
            $mulai = new \DateTimeImmutable($in['tanggal'] . ' ' . $s['jam_mulai']);
            $status = $s['status_slot'] === 'Tersedia' ? 'Tersedia' : 'Terisi'; // Dikunci/Reserved/Ditutup tampil Terisi
            if ($status === 'Tersedia' && $mulai <= $now) {
                $status = 'Lewat';
            }
            $slots[] = [
                'jam_mulai'    => substr($s['jam_mulai'], 0, 5),
                'jam_selesai'  => substr($s['jam_selesai'], 0, 5),
                'status'       => $status,
                'dapat_dipilih'=> $status === 'Tersedia',
            ];
        }
        return ['lapangan' => $lapangan, 'tanggal' => $in['tanggal'], 'slot' => $slots,
                'jumlah_tersedia' => count(array_filter($slots, static fn ($s) => $s['dapat_dipilih']))];
    }

    /** Kunci slot berurutan selama 10 menit. ganti_token: lepaskan kunci lama (mis. saat durasi diubah) dalam transaksi yang sama. */
    public function lock(array $body): array
    {
        $v = Validator::make($body)
            ->onlyFields(['id_lapangan', 'tanggal', 'jam_mulai', 'durasi_jam', 'ganti_token'])
            ->intRange('id_lapangan', 1, PHP_INT_MAX, true, 'Lapangan')
            ->date('tanggal', true)
            ->hour('jam_mulai', true)
            ->intRange('durasi_jam', 1, config('app.maks_durasi_jam'), false, 'Durasi', 1)
            ->pattern('ganti_token', '/^[a-f0-9]{32}$/', false, 'Token penahanan tidak valid.');
        $in = $v->validate();

        $lapangan = $this->lapanganAktif($in['id_lapangan']);
        $this->cekTanggal($in['tanggal'], 'tanggal');
        $now = Clock::now();
        $mulaiJam = (int) substr($in['jam_mulai'], 0, 2);
        $buka = (int) substr($lapangan['jam_buka'], 0, 2);
        $tutup = (int) substr($lapangan['jam_tutup'], 0, 2);
        if ($mulaiJam < $buka || $mulaiJam >= $tutup) {
            throw ApiException::validation(['jam_mulai' => "Jam operasional {$lapangan['jam_buka']}–{$lapangan['jam_tutup']}."]);
        }
        if ($mulaiJam + $in['durasi_jam'] > $tutup) {
            throw ApiException::validation(['durasi_jam' => "Durasi melewati jam tutup {$lapangan['jam_tutup']}."]);
        }
        if (new \DateTimeImmutable($in['tanggal'] . ' ' . $in['jam_mulai']) <= $now) {
            throw ApiException::validation(['jam_mulai' => 'Jam ini sudah lewat. Pilih jam lain.']);
        }

        $jamList = [];
        for ($i = 0; $i < $in['durasi_jam']; $i++) {
            $jamList[] = sprintf('%02d:00:00', $mulaiJam + $i);
        }
        $token = bin2hex(random_bytes(16));
        $until = $now->modify('+' . config('app.lock_menit') . ' minutes')->format('Y-m-d H:i:s');
        $nowStr = $now->format('Y-m-d H:i:s');

        $this->slot->releaseExpired($nowStr);           // di luar transaksi: kunci kedaluwarsa selalu dilepas
        $this->slot->ensureForDate($lapangan, $in['tanggal']);
        return Database::transaction(function () use ($in, $lapangan, $jamList, $token, $until, $mulaiJam, $tutup) {
            if ($in['ganti_token'] !== null) {
                $this->slot->releaseToken($in['ganti_token']);
            }
            $locked = $this->slot->lock($in['id_lapangan'], $in['tanggal'], $jamList, $token, $until);
            if ($locked !== count($jamList)) {
                // slot yang baru saja terkunci oleh percobaan ini dihitung milik pengguna; transaksi tetap di-rollback
                $maks = $this->maksBerurutan($in['id_lapangan'], $in['tanggal'], $mulaiJam, $tutup, $token);
                throw ApiException::conflict('SLOT_TIDAK_TERSEDIA', $maks === 0
                    ? 'Slot ini baru saja dipesan atau ditahan pengguna lain. Pilih slot lain.'
                    : "Hanya $maks jam berurutan yang masih tersedia mulai pukul " . substr($in['jam_mulai'], 0, 5) . '.',
                    ['maks_durasi_tersedia' => $maks]);
            }
            $maks = $this->maksBerurutan($in['id_lapangan'], $in['tanggal'], $mulaiJam, $tutup, $token);
            return [
                'lock_token'           => $token,
                'lock_sampai'          => $until,
                'berlaku_detik'        => config('app.lock_menit') * 60,
                'id_lapangan'          => $lapangan['id_lapangan'],
                'nama_lapangan'        => $lapangan['nama_lapangan'],
                'tanggal'              => $in['tanggal'],
                'jam_mulai'            => substr($jamList[0], 0, 5),
                'jam_selesai'          => sprintf('%02d:00', $mulaiJam + count($jamList)),
                'durasi_jam'           => count($jamList),
                'harga_per_jam'        => $lapangan['harga_per_jam'],
                'total_harga'          => $lapangan['harga_per_jam'] * count($jamList),
                'maks_durasi_tersedia' => $maks,
            ];
        });
    }

    public function release(string $token): array
    {
        if (!preg_match('/^[a-f0-9]{32}$/', $token)) {
            throw ApiException::validation(['lock_token' => 'Token penahanan tidak valid.']);
        }
        return ['dilepas' => $this->slot->releaseToken($token)];
    }

    /** Jumlah slot berurutan mulai jam X yang Tersedia (atau sedang dikunci oleh token ini), maksimal 3. */
    private function maksBerurutan(int $idLapangan, string $tanggal, int $mulai, int $tutup, ?string $token): int
    {
        $byJam = [];
        foreach ($this->slot->listForDate($idLapangan, $tanggal) as $s) {
            $byJam[(int) substr($s['jam_mulai'], 0, 2)] = $s;
        }
        $n = 0;
        for ($h = $mulai; $h < $tutup && $n < config('app.maks_durasi_jam'); $h++) {
            $s = $byJam[$h] ?? null;
            $ok = $s && ($s['status_slot'] === 'Tersedia' || ($token !== null && $s['status_slot'] === 'Dikunci' && $s['lock_token'] === $token));
            if (!$ok) {
                break;
            }
            $n++;
        }
        return $n;
    }

    private function lapanganAktif(int $id): array
    {
        $l = $this->lapangan->findAktif($id);
        if ($l === null) {
            throw ApiException::notFound('Lapangan tidak ditemukan atau sedang tidak aktif.');
        }
        return $l;
    }

    /** BR-03 + BR-17: tanggal lewat dan tanggal lebih dari 30 hari ke depan tidak dapat dipilih. */
    private function cekTanggal(string $tanggal, string $field): void
    {
        $today = Clock::today();
        $maks = Clock::now()->modify('+' . config('app.maks_hari_ke_depan') . ' days')->format('Y-m-d');
        if ($tanggal < $today) {
            throw ApiException::validation([$field => 'Tanggal sudah lewat. Pilih hari ini atau tanggal berikutnya.']);
        }
        if ($tanggal > $maks) {
            throw ApiException::validation([$field => 'Reservasi paling jauh ' . config('app.maks_hari_ke_depan') . ' hari ke depan.']);
        }
    }
}
