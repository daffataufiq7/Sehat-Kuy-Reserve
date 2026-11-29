<?php
declare(strict_types=1);

/**
 * Entry point API untuk Vercel Serverless PHP Runtime (vercel-php).
 * Meneruskan seluruh permintaan /api/* ke front controller public/api/index.php.
 */
require __DIR__ . '/../public/api/index.php';
