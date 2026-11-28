<?php
declare(strict_types=1);

namespace App\Http;

/**
 * Satu pola respons untuk semua endpoint (H. Praktik 4):
 *   sukses : {"data": ..., "message": "...", "meta": {...}?}
 *   gagal  : {"error": {"code": "...", "message": "...", "fields": {...}?}}
 */
final class Response
{
    public function __construct(public readonly int $status, public readonly array $body)
    {
    }

    public static function ok($data, string $message = '', ?array $meta = null, int $status = 200): self
    {
        $body = ['data' => $data, 'message' => $message];
        if ($meta !== null) {
            $body['meta'] = $meta;
        }
        return new self($status, $body);
    }

    public static function created($data, string $message): self
    {
        return self::ok($data, $message, null, 201);
    }

    public static function fromException(ApiException $e): self
    {
        $error = ['code' => $e->errorCode, 'message' => $e->getMessage()];
        if ($e->fields) {
            $error['fields'] = $e->fields;
        }
        if ($e->data) {
            $error['data'] = $e->data;
        }
        return new self($e->status, ['error' => $error]);
    }

    public function send(): void
    {
        http_response_code($this->status);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        header('X-Content-Type-Options: nosniff');
        echo json_encode($this->body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }
}
