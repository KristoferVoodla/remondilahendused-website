<?php

declare(strict_types=1);

require dirname(__DIR__) . '/api/contact-lib.php';

function check(bool $condition, string $message): void
{
    if (!$condition) {
        throw new RuntimeException($message);
    }
}

$input = [
    'name' => 'Jüri Õun',
    'email' => 'test@example.invalid',
    'phone' => '+372 5555 0000',
    'location' => 'Viljandimaa',
    'message' => "Vannitoa remont.\nSoovin hinnapakkumist.",
];

check(contactFields($input)['name'] === 'Jüri Õun', 'Unicode name was changed.');
check(str_contains(contactMessage(contactFields($input)), 'Viljandimaa'), 'Message lost location.');

foreach ([
    ['email' => "test@example.invalid\r\nBcc: other@example.invalid"],
    ['name' => ['unexpected']],
    ['message' => str_repeat('a', 5001)],
    ['name' => ''],
    ['email' => 'invalid'],
    ['location' => "\xFF"],
] as $invalid) {
    try {
        contactFields(array_replace($input, $invalid));
        throw new RuntimeException('Invalid input was accepted.');
    } catch (InvalidArgumentException) {
        // Expected validation failure.
    }
}

$directory = sys_get_temp_dir() . '/rl-core-test-' . bin2hex(random_bytes(8));

try {
    check(contactReserve($directory, '192.0.2.1', 10000) === 0, 'First request blocked.');
    check(contactReserve($directory, '192.0.2.2', 10001) === 5, 'Global cooldown bypassed.');
    check(contactReserve($directory, '192.0.2.1', 10006) === 0, 'Second request blocked.');
    check(contactReserve($directory, '192.0.2.1', 10012) === 0, 'Third request blocked.');
    check(contactReserve($directory, '192.0.2.1', 10018) === 882, 'IP limit bypassed.');
    check(contactReserve($directory, '192.0.2.1', 10901) === 0, 'IP window did not expire.');
    $raw = file_get_contents($directory . '/limits.json');
    check(!str_contains($raw, '192.0.2.'), 'Raw IP leaked into storage.');

    for ($i = 0; $i < 96; $i++) {
        check(contactReserve($directory, '198.51.100.' . $i, 10907 + $i * 6) === 0, 'Daily count mismatch.');
    }

    check(contactReserve($directory, '203.0.113.1', 12000) > 0, 'Daily limit bypassed.');
    check(contactReserve($directory, '203.0.113.1', 96401) === 0, 'Daily window did not reset.');
} finally {
    if (is_file($directory . '/limits.json')) {
        unlink($directory . '/limits.json');
    }

    if (is_dir($directory)) {
        rmdir($directory);
    }
}

echo "OK: validation, header injection, Unicode, global/IP/daily limits and hashed IP storage.\n";
