<?php
declare(strict_types=1);

namespace App\Http;

/**
 * Error yang sudah dipetakan ke status HTTP + kode error (lihat 02_CRUD_Contract).
 * Pesan ditulis untuk pengguna; detail teknis tidak pernah dikirim ke klien.
 */
final class ApiException extends \RuntimeException
{
    public function __construct(
        public readonly int $status,
        public readonly string $errorCode,
        string $message,
        public readonly array $fields = [],
        public readonly array $data = []
    ) {
        parent::__construct($message);
    }

    public static function validation(array $fields, string $message = 'Periksa kembali data yang diisi.'): self
    {
        return new self(422, 'VALIDATION_ERROR', $message, $fields);
    }

    public static function badRequest(string $message): self
    {
        return new self(400, 'BAD_REQUEST', $message);
    }

    public static function unauthenticated(string $message = 'Silakan login sebagai admin terlebih dahulu.'): self
    {
        return new self(401, 'UNAUTHENTICATED', $message);
    }

    public static function forbidden(string $message, string $code = 'FORBIDDEN'): self
    {
        return new self(403, $code, $message);
    }

    public static function notFound(string $message = 'Data tidak ditemukan.'): self
    {
        return new self(404, 'NOT_FOUND', $message);
    }

    public static function conflict(string $code, string $message, array $data = []): self
    {
        return new self(409, $code, $message, [], $data);
    }
}
