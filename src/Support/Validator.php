<?php
declare(strict_types=1);

namespace App\Support;

use App\Http\ApiException;

/**
 * Validasi input di server (G. Praktik 3): field wajib, tipe/format, batas nilai, normalisasi.
 * Validasi hanya menjawab "apakah input layak diproses?"; aturan domain ada di Service.
 * Semua pesan error dikumpulkan per field lalu dilempar sekaligus sebagai 422 VALIDATION_ERROR.
 */
final class Validator
{
    private array $errors = [];
    private array $clean = [];

    public function __construct(private readonly array $input)
    {
    }

    public static function make(array $input): self
    {
        return new self($input);
    }

    /** Tolak field yang tidak dikenal atau tidak boleh diubah klien (mis. status, kode_reservasi, id_admin). */
    public function onlyFields(array $allowed): self
    {
        foreach (array_keys($this->input) as $key) {
            if (!in_array($key, $allowed, true)) {
                $this->errors[$key] = 'Field ini tidak boleh dikirim atau diubah.';
            }
        }
        return $this;
    }

    public function nama(string $field, bool $required = true): self
    {
        $v = $this->str($field);
        if ($v === null || $v === '') {
            return $this->requiredError($field, $required, 'Nama pemesan wajib diisi.');
        }
        $v = preg_replace('/\s+/u', ' ', $v);
        $len = mb_strlen($v);
        if ($len < 3) {
            return $this->fail($field, 'Nama minimal 3 huruf.');
        }
        if ($len > 60) {
            return $this->fail($field, 'Nama maksimal 60 karakter.');
        }
        if (!preg_match("/^[\\p{L} .'-]+$/u", $v)) {
            return $this->fail($field, 'Nama hanya boleh berisi huruf, spasi, titik, apostrof, atau tanda hubung.');
        }
        $this->clean[$field] = $v;
        return $this;
    }

    /** Nomor WhatsApp dinormalisasi: spasi/tanda hubung dibuang, +62/62 diubah ke 0. Valid: 08 + 8–11 digit. */
    public function whatsapp(string $field, bool $required = true): self
    {
        $v = $this->str($field);
        if ($v === null || $v === '') {
            return $this->requiredError($field, $required, 'Nomor WhatsApp wajib diisi.');
        }
        $n = preg_replace('/[\s\-().]/', '', $v);
        if (str_starts_with($n, '+62')) {
            $n = '0' . substr($n, 3);
        } elseif (str_starts_with($n, '62')) {
            $n = '0' . substr($n, 2);
        }
        if (!preg_match('/^08\d{8,11}$/', $n)) {
            return $this->fail($field, 'Nomor WhatsApp harus diawali 08 dan berisi 10–13 digit, contoh 081234567890.');
        }
        $this->clean[$field] = $n;
        return $this;
    }

    public function kodeReservasi(string $field, bool $required = true): self
    {
        $v = $this->str($field);
        if ($v === null || $v === '') {
            return $this->requiredError($field, $required, 'Kode Reservasi wajib diisi.');
        }
        $v = strtoupper($v);
        if (!preg_match('/^SKR-\d{6}-\d{2,3}$/', $v)) {
            return $this->fail($field, 'Format Kode Reservasi: SKR-YYMMDD-NN, contoh SKR-261102-01.');
        }
        $this->clean[$field] = $v;
        return $this;
    }

    public function text(string $field, int $min, int $max, bool $required, string $label): self
    {
        $v = $this->str($field);
        if ($v === null || $v === '') {
            if ($required) {
                return $this->fail($field, "$label wajib diisi.");
            }
            $this->clean[$field] = null;
            return $this;
        }
        $v = trim(preg_replace('/[ \t]+/u', ' ', strip_tags($v)));
        $len = mb_strlen($v);
        if ($len < $min) {
            return $this->fail($field, "$label minimal $min karakter.");
        }
        if ($len > $max) {
            return $this->fail($field, "$label maksimal $max karakter.");
        }
        $this->clean[$field] = $v;
        return $this;
    }

    public function intRange(string $field, int $min, int $max, bool $required, string $label, ?int $default = null): self
    {
        $raw = $this->input[$field] ?? null;
        if ($raw === null || $raw === '') {
            if ($required) {
                return $this->fail($field, "$label wajib diisi.");
            }
            $this->clean[$field] = $default;
            return $this;
        }
        if (is_string($raw) && preg_match('/^-?\d+$/', trim($raw))) {
            $raw = (int) trim($raw);
        }
        if (!is_int($raw)) {
            return $this->fail($field, "$label harus berupa bilangan bulat.");
        }
        if ($raw < $min || $raw > $max) {
            return $this->fail($field, "$label harus antara $min dan $max.");
        }
        $this->clean[$field] = $raw;
        return $this;
    }

    public function date(string $field, bool $required, string $label = 'Tanggal'): self
    {
        $v = $this->str($field);
        if ($v === null || $v === '') {
            return $this->requiredError($field, $required, "$label wajib diisi.");
        }
        $d = \DateTimeImmutable::createFromFormat('!Y-m-d', $v);
        if (!$d || $d->format('Y-m-d') !== $v) {
            return $this->fail($field, "$label harus berformat YYYY-MM-DD.");
        }
        $this->clean[$field] = $v;
        return $this;
    }

    /** Jam slot selalu tepat di awal jam (HH:00). */
    public function hour(string $field, bool $required, string $label = 'Jam mulai'): self
    {
        $v = $this->str($field);
        if ($v === null || $v === '') {
            return $this->requiredError($field, $required, "$label wajib diisi.");
        }
        if (!preg_match('/^([01]\d|2[0-3]):00(:00)?$/', $v)) {
            return $this->fail($field, "$label harus berformat HH:00, contoh 19:00.");
        }
        $this->clean[$field] = substr($v, 0, 5) . ':00';
        return $this;
    }

    public function in(string $field, array $allowed, bool $required, string $label, ?string $default = null): self
    {
        $v = $this->str($field);
        if ($v === null || $v === '') {
            if ($required) {
                return $this->fail($field, "$label wajib dipilih.");
            }
            $this->clean[$field] = $default;
            return $this;
        }
        if (!in_array($v, $allowed, true)) {
            return $this->fail($field, "$label tidak dikenal. Pilihan: " . implode(', ', $allowed) . '.');
        }
        $this->clean[$field] = $v;
        return $this;
    }

    public function pattern(string $field, string $regex, bool $required, string $message): self
    {
        $v = $this->str($field);
        if ($v === null || $v === '') {
            return $this->requiredError($field, $required, $message);
        }
        if (!preg_match($regex, $v)) {
            return $this->fail($field, $message);
        }
        $this->clean[$field] = $v;
        return $this;
    }

    public function addError(string $field, string $message): self
    {
        return $this->fail($field, $message);
    }

    public function hasError(string $field): bool
    {
        return isset($this->errors[$field]);
    }

    /** @return array data bersih; melempar 422 bila ada error. */
    public function validate(): array
    {
        if ($this->errors) {
            throw ApiException::validation($this->errors);
        }
        return $this->clean;
    }

    private function str(string $field): ?string
    {
        if (!array_key_exists($field, $this->input) || $this->input[$field] === null) {
            return null;
        }
        $v = $this->input[$field];
        if (is_int($v) || is_float($v)) {
            $v = (string) $v;
        }
        if (!is_string($v)) {
            $this->fail($field, 'Tipe data tidak valid.');
            return null;
        }
        return trim($v);
    }

    private function requiredError(string $field, bool $required, string $message): self
    {
        if (isset($this->errors[$field])) {
            return $this;
        }
        if ($required) {
            return $this->fail($field, $message);
        }
        $this->clean[$field] = null;
        return $this;
    }

    private function fail(string $field, string $message): self
    {
        $this->errors[$field] ??= $message;
        return $this;
    }
}
