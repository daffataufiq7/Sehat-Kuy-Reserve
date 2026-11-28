<?php
declare(strict_types=1);

namespace App\Http;

/** Router sederhana: pola "/reservasi/{kode}/status" → handler(Request, array $params). */
final class Router
{
    private array $routes = [];

    public function add(string $method, string $pattern, callable $handler): void
    {
        $regex = '#^' . preg_replace('#\{(\w+)\}#', '(?P<$1>[^/]+)', $pattern) . '$#';
        $this->routes[] = [$method, $regex, $handler];
    }

    public function dispatch(Request $req): Response
    {
        $methodsForPath = [];
        foreach ($this->routes as [$method, $regex, $handler]) {
            if (!preg_match($regex, $req->path, $m)) {
                continue;
            }
            if ($method !== $req->method) {
                $methodsForPath[] = $method;
                continue;
            }
            $params = array_filter($m, 'is_string', ARRAY_FILTER_USE_KEY);
            return $handler($req, $params);
        }
        if ($methodsForPath) {
            header('Allow: ' . implode(', ', array_unique($methodsForPath)));
            throw new ApiException(405, 'METHOD_NOT_ALLOWED', 'Metode ' . $req->method . ' tidak didukung untuk alamat ini.');
        }
        throw new ApiException(404, 'NOT_FOUND', 'Endpoint tidak ditemukan.');
    }
}
