<?php

declare(strict_types=1);

function contactFields(array $input): array
{
    $limits = ['name' => 100, 'email' => 254, 'phone' => 30, 'location' => 200, 'message' => 5000];
    $fields = [];

    foreach ($limits as $name => $limit) {
        $value = $input[$name] ?? '';

        if (!is_string($value) || !preg_match('//u', $value)) {
            throw new InvalidArgumentException('Kontrolli vormi välju.');
        }

        $value = trim(str_replace(["\r\n", "\r"], "\n", $value));
        $length = preg_match_all('/./us', $value);

        if ($length > $limit || preg_match('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/', $value)) {
            throw new InvalidArgumentException('Üks vormi väljadest on liiga pikk või vigane.');
        }

        if ($name !== 'message' && str_contains($value, "\n")) {
            throw new InvalidArgumentException('Kontrolli nime ja kontaktandmeid.');
        }

        $fields[$name] = $value;
    }

    if ($fields['name'] === '' || $fields['message'] === '') {
        throw new InvalidArgumentException('Täida nimi, e-post ja töö kirjeldus.');
    }

    if (!filter_var($fields['email'], FILTER_VALIDATE_EMAIL)) {
        throw new InvalidArgumentException('Sisesta korrektne e-posti aadress.');
    }

    return $fields;
}

function contactSpam(array $fields): bool
{
    $message = $fields['message'];
    $redirect = preg_match('~(?:message|contact|write to)\s+me\s+(?:on|via)\s+(?:max|whatsapp|telegram)\b~iu', $message);
    $links = preg_match_all('~https?://~i', $message);
    $risk = str_ends_with(strtolower($fields['email']), '.ru')
        || preg_match('/^(?:\+|00)7/', preg_replace('/[\s().-]/', '', $fields['phone']));

    return ($redirect && ($risk || preg_match("~if i don['’]t answer your call~iu", $message)))
        || ($links >= 2 && preg_match('~\b(?:buy backlinks|casino bonus|crypto investment)\b~i', $message));
}

function contactTurnstile(string $directory): ?array
{
    $path = $directory . '/turnstile.json';
    if (!file_exists($path)) {
        return null;
    }

    $keys = json_decode(file_get_contents($path), true, 4, JSON_THROW_ON_ERROR);
    foreach (['sitekey', 'secret'] as $name) {
        if (!is_string($keys[$name] ?? null) || trim($keys[$name]) === '') {
            throw new RuntimeException('Invalid Turnstile configuration.');
        }
    }
    return $keys;
}

function contactVerified(string $secret, mixed $token, string $host): bool
{
    if (!is_string($token) || $token === '' || strlen($token) > 2048 || !function_exists('curl_init')) {
        return false;
    }

    $curl = curl_init('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    curl_setopt_array($curl, [
        CURLOPT_POSTFIELDS => http_build_query(['secret' => $secret, 'response' => $token]),
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 3,
        CURLOPT_TIMEOUT => 8,
    ]);
    $response = curl_exec($curl);
    if (!is_string($response) || curl_getinfo($curl, CURLINFO_RESPONSE_CODE) !== 200) {
        return false;
    }
    $result = json_decode($response, true);
    return ($result['success'] ?? false) === true
        && ($result['hostname'] ?? null) === $host
        && ($result['action'] ?? null) === 'contact';
}

// A single lock protects both per-IP and site-wide limits across all sessions.
function contactReserve(string $directory, string $ip, int $now): int
{
    if (!is_dir($directory) && !mkdir($directory, 0700, true) && !is_dir($directory)) {
        throw new RuntimeException('Cannot initialize contact storage.');
    }

    $realDirectory = realpath($directory);
    $publicRoot = realpath(dirname(__DIR__));

    if ($realDirectory === false || $publicRoot === false) {
        throw new RuntimeException('Cannot resolve contact storage.');
    }

    $normalizedDirectory = strtolower(str_replace('\\', '/', $realDirectory)) . '/';
    $normalizedRoot = strtolower(str_replace('\\', '/', $publicRoot)) . '/';

    if (str_starts_with($normalizedDirectory, $normalizedRoot)) {
        throw new RuntimeException('Contact storage must be outside the public directory.');
    }

    $handle = fopen($realDirectory . '/limits.json', 'c+');

    if ($handle === false) {
        throw new RuntimeException('Cannot open contact storage.');
    }

    @chmod($realDirectory . '/limits.json', 0600);

    try {
        if (!flock($handle, LOCK_EX)) {
            throw new RuntimeException('Cannot lock contact storage.');
        }

        $raw = stream_get_contents($handle, 1048577);

        if ($raw === false || strlen($raw) > 1048576) {
            throw new RuntimeException('Invalid contact storage.');
        }

        $state = $raw === '' ? [
            'key' => bin2hex(random_bytes(32)),
            'ips' => [],
            'daily_start' => $now,
            'daily_count' => 0,
            'last_sent' => 0,
        ] : json_decode($raw, true, 16, JSON_THROW_ON_ERROR);

        if (!is_array($state) || !isset($state['key'], $state['ips'], $state['daily_start'],
            $state['daily_count'], $state['last_sent']) || !is_array($state['ips'])) {
            throw new RuntimeException('Invalid contact state.');
        }

        $state['ips'] = array_filter($state['ips'], fn ($entry) => $entry['start'] + 900 > $now);

        if ($state['daily_start'] + 86400 <= $now) {
            $state['daily_start'] = $now;
            $state['daily_count'] = 0;
        }

        $key = hash_hmac('sha256', $ip, $state['key']);
        $entry = $state['ips'][$key] ?? ['start' => $now, 'count' => 0];
        $retry = max(0, $state['last_sent'] + 6 - $now);

        if ($entry['count'] >= 3) {
            $retry = max($retry, $entry['start'] + 900 - $now);
        }

        if ($state['daily_count'] >= 100) {
            $retry = max($retry, $state['daily_start'] + 86400 - $now);
        }

        if ($retry > 0) {
            return $retry;
        }

        $entry['count']++;
        $state['ips'][$key] = $entry;
        $state['daily_count']++;
        $state['last_sent'] = $now;
        $encoded = json_encode($state, JSON_THROW_ON_ERROR);
        rewind($handle);

        if (!ftruncate($handle, 0) || fwrite($handle, $encoded) !== strlen($encoded) || !fflush($handle)) {
            throw new RuntimeException('Cannot save contact limits.');
        }

        return 0;
    } finally {
        flock($handle, LOCK_UN);
        fclose($handle);
    }
}

function contactMessage(array $fields): string
{
    return "Uus hinnapäring veebilehelt\n\n"
        . "Nimi: {$fields['name']}\n"
        . "E-post: {$fields['email']}\n"
        . 'Telefon: ' . ($fields['phone'] ?: 'Ei ole lisatud') . "\n"
        . 'Objekti asukoht: ' . ($fields['location'] ?: 'Ei ole lisatud') . "\n\n"
        . "Töö kirjeldus:\n{$fields['message']}\n";
}
