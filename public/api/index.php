<?php
declare(strict_types=1);

/**
 * Front controller API.
 *   XAMPP tanpa rewrite : http://localhost/sehat-kuy-reserve/public/api/index.php/reservasi
 *   XAMPP + .htaccess   : http://localhost/sehat-kuy-reserve/public/api/reservasi
 *   PHP built-in server : php -S localhost:8000 -t public public/router.php → http://localhost:8000/api/reservasi
 */
require __DIR__ . '/../../src/bootstrap.php';

use App\Http\ApiException;
use App\Http\Request;
use App\Http\Response;

$router = require __DIR__ . '/../../src/routes.php';

try {
    $response = $router->dispatch(Request::fromGlobals());
} catch (ApiException $e) {
    $response = Response::fromException($e);
} catch (\Throwable $e) {
    // Detail teknis hanya ke log server; pengguna menerima pesan aman + id untuk pelaporan.
    $id = bin2hex(random_bytes(4));
    @error_log(sprintf("[%s] %s %s | %s: %s @ %s:%d\n", date('c'), $id, $_SERVER['REQUEST_URI'] ?? '',
        get_class($e), $e->getMessage(), $e->getFile(), $e->getLine()), 3, config('app.log_path'));
    $response = new Response(500, ['error' => [
        'code'       => 'SERVER_ERROR',
        'message'    => 'Terjadi gangguan pada server. Coba lagi beberapa saat lagi.',
        'request_id' => $id,
    ]]);
}
$response->send();
