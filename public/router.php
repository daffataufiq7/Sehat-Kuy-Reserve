<?php
// Router untuk PHP built-in server: php -S localhost:8000 -t public public/router.php
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if (str_starts_with($path, '/api/') || $path === '/api') {
    $_SERVER['PATH_INFO'] = preg_replace('#^/api(/index\.php)?#', '', $path) ?: '/';
    require __DIR__ . '/../api/index.php';
    return true;
}
return false; // file statis (html, css, js) dilayani langsung
