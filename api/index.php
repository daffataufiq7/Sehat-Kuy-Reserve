<?php
declare(strict_types=1);

/**
 * Entry point API untuk Vercel Serverless PHP Runtime (vercel-php) & Front Controller API.
 */
require __DIR__ . '/../src/bootstrap.php';

use App\Http\ApiException;
use App\Http\Request;
use App\Http\Response;

$router = require __DIR__ . '/../src/routes.php';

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
