<?php
declare(strict_types=1);

namespace App\Http;

final class Request
{
    private ?array $jsonBody = null;

    public function __construct(
        public readonly string $method,
        public readonly string $path,
        public readonly array $query,
        private readonly string $rawBody,
        private readonly array $headers
    ) {
    }

    public static function fromGlobals(): self
    {
        $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
        $path = $_SERVER['PATH_INFO'] ?? '';
        if ($path === '' && isset($_GET['__route'])) {
            $path = (string) $_GET['__route'];
        }
        if ($path === '') {
            // Tanpa PATH_INFO (mis. lewat .htaccess rewrite): ambil bagian setelah "/api"
            $uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
            $pos = strpos($uri, '/api/');
            $path = $pos === false ? '/' : substr($uri, $pos + 4);
            $path = preg_replace('#^/index\.php#', '', $path) ?: '/';
        }
        $path = '/' . trim($path, '/');
        $query = $_GET;
        unset($query['__route']);
        $headers = [];
        foreach ($_SERVER as $k => $v) {
            if (str_starts_with($k, 'HTTP_')) {
                $headers[strtolower(str_replace('_', '-', substr($k, 5)))] = $v;
            }
        }
        if (isset($_SERVER['CONTENT_TYPE'])) {
            $headers['content-type'] = $_SERVER['CONTENT_TYPE'];
        }
        return new self($method, $path, $query, (string) file_get_contents('php://input'), $headers);
    }

    public function header(string $name): ?string
    {
        return $this->headers[strtolower($name)] ?? null;
    }

    /** Body JSON wajib untuk POST/PATCH. Body bukan JSON object → 400. */
    public function json(): array
    {
        if ($this->jsonBody !== null) {
            return $this->jsonBody;
        }
        $type = (string) $this->header('content-type');
        if (!str_contains(strtolower($type), 'application/json')) {
            throw ApiException::badRequest('Format permintaan harus JSON (Content-Type: application/json).');
        }
        if (trim($this->rawBody) === '') {
            return $this->jsonBody = [];
        }
        $data = json_decode($this->rawBody, true);
        if (!is_array($data) || array_is_list($data) && $data !== []) {
            throw ApiException::badRequest('Isi permintaan bukan JSON yang valid.');
        }
        return $this->jsonBody = $data;
    }
}
