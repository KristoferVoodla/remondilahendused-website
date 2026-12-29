<?php

declare(strict_types=1);

ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, private');
header('X-Content-Type-Options: nosniff');
header('X-Robots-Tag: noindex, nofollow');

function respond(int $status, array $data): never
{
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    exit;
}

try {
    require __DIR__ . '/contact-lib.php';
    $config = require __DIR__ . '/contact-config.php';
    $method = $_SERVER['REQUEST_METHOD'] ?? '';

    if (!in_array($method, ['GET', 'POST'], true)) {
        header('Allow: GET, POST');
        respond(405, ['message' => 'See päringuviis ei ole lubatud.']);
    }

    $local = PHP_SAPI === 'cli-server'
        && in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true);
    $https = isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off';
    $host = strtolower($_SERVER['HTTP_HOST'] ?? '');
    $hostName = parse_url('http://' . $host, PHP_URL_HOST);

    if ((!$https && !$local) || (!$local && !in_array($host, $config['hosts'], true))
        || ($local && !in_array($hostName, ['localhost', '127.0.0.1'], true))) {
        respond(403, ['message' => 'Ava kontaktivorm veebilehe turvalisel aadressil.']);
    }

    $expectedOrigin = ($https ? 'https://' : 'http://') . $host;
    $origin = $_SERVER['HTTP_ORIGIN'] ?? null;

    if (($origin !== null && $origin !== $expectedOrigin)
        || ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'cross-site') {
        respond(403, ['message' => 'Päringu päritolu ei sobi. Ava kontaktileht uuesti.']);
    }

    if (!$config['enabled']) {
        respond(503, ['message' => 'Vormi saatmine pole hetkel avatud. Palun kirjuta meile e-postiga.']);
    }

    $keys = contactTurnstile($config['state_directory']);
    session_name('rl_contact');
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    ini_set('session.gc_maxlifetime', '1800');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/api/',
        'secure' => !$local || $https,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);

    if (!session_start()) {
        throw new RuntimeException('Cannot initialize contact session.');
    }

    $now = time();

    if ($method === 'GET') {
        if (!isset($_SESSION['contact_token'], $_SESSION['contact_created'])
            || $now - $_SESSION['contact_created'] > 1800) {
            $_SESSION['contact_token'] = bin2hex(random_bytes(32));
            $_SESSION['contact_created'] = $now;
        }

        respond(200, ['token' => $_SESSION['contact_token'], 'sitekey' => $keys['sitekey'] ?? null]);
    }

    if (strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0])) !== 'application/json') {
        respond(415, ['message' => 'Vormi andmevorming ei sobi.']);
    }

    if ((int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 32768) {
        respond(413, ['message' => 'Päring on liiga suur. Lühenda töö kirjeldust.']);
    }

    $raw = file_get_contents('php://input', false, null, 0, 32769);

    if ($raw === false || strlen($raw) > 32768) {
        respond(413, ['message' => 'Päring on liiga suur.']);
    }

    try {
        $input = json_decode($raw, true, 8, JSON_THROW_ON_ERROR);
    } catch (JsonException) {
        respond(400, ['message' => 'Vormi andmed on vigased.']);
    }

    if (!is_array($input) || !isset($input['token']) || !is_string($input['token'])
        || !isset($_SESSION['contact_token'], $_SESSION['contact_created'])
        || !hash_equals($_SESSION['contact_token'], $input['token'])
        || $now - $_SESSION['contact_created'] > 1800) {
        respond(403, ['message' => 'Vormi turvakontroll aegus. Proovi uuesti.']);
    }

    if ($now - $_SESSION['contact_created'] < 3) {
        respond(422, ['message' => 'Palun oota hetk ja proovi uuesti.']);
    }

    if (!is_string($input['website'] ?? '') || ($input['website'] ?? '') !== '') {
        respond(422, ['message' => 'Päringu turvakontroll ebaõnnestus.']);
    }

    try {
        $fields = contactFields($input);
    } catch (InvalidArgumentException $error) {
        respond(422, ['message' => $error->getMessage()]);
    }

    if (contactSpam($fields)) {
        respond(422, ['message' => 'Palun kirjelda soovitud ehitus- või remonditööd või kirjuta info@remondilahendused.ee.']);
    }

    if ($keys !== null && !contactVerified($keys['secret'], $input['turnstile'] ?? null, $hostName)) {
        respond(422, ['message' => 'Turvakontroll ei õnnestunud. Proovi uuesti või kirjuta info@remondilahendused.ee.']);
    }

    $retry = contactReserve($config['state_directory'], $_SERVER['REMOTE_ADDR'] ?? '', $now);

    if ($retry > 0) {
        header('Retry-After: ' . $retry);
        respond(429, ['message' => 'Saatmispiirang on täitunud. Palun proovi hiljem või kirjuta e-postiga.']);
    }

    unset($_SESSION['contact_token'], $_SESSION['contact_created']);
    session_write_close();

    foreach (['recipient', 'sender'] as $key) {
        if (!filter_var($config[$key], FILTER_VALIDATE_EMAIL)
            || preg_match('/[\r\n]/', $config[$key])) {
            throw new RuntimeException('Invalid mail configuration.');
        }
    }

    $headers = [
        'From' => 'Remondilahendused <' . $config['sender'] . '>',
        'Reply-To' => $fields['email'],
        'MIME-Version' => '1.0',
        'Content-Type' => 'text/plain; charset=UTF-8',
        'Content-Transfer-Encoding' => 'base64',
    ];
    $body = chunk_split(base64_encode(contactMessage($fields)), 76, "\r\n");
    $sent = mail($config['recipient'], 'Uus hinnaparing - Remondilahendused', $body, $headers);

    if (!$sent) {
        throw new RuntimeException('Mail transport rejected the message.');
    }

    respond(200, ['message' => 'Aitäh! Sinu päring on saatmiseks vastu võetud.']);
} catch (Throwable $error) {
    // Keep customer data and internal paths out of logs and browser responses.
    error_log('Contact form failed: ' . get_class($error));
    respond(503, ['message' => 'Saatmine ei õnnestunud. Sinu tekst jäi vormi alles. Palun proovi hiljem või kirjuta e-postiga.']);
}
