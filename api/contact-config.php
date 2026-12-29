<?php

declare(strict_types=1);

// Public portfolio configuration. Sending is opt-in and disabled by default.
return [
    'enabled' => getenv('CONTACT_FORM_ENABLED') === '1',
    'recipient' => getenv('CONTACT_RECIPIENT') ?: 'contact@example.invalid',
    'sender' => getenv('CONTACT_SENDER') ?: 'noreply@example.invalid',
    'hosts' => array_values(array_filter(array_map('trim',
        explode(',', getenv('CONTACT_ALLOWED_HOSTS') ?: '')))),
    // The state directory must sit outside the public document root.
    'state_directory' => getenv('CONTACT_STATE_DIRECTORY')
        ?: dirname(__DIR__, 2) . '/remondilahendused-private',
];
