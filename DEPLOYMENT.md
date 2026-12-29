# Local development and deployment notes

This is a public portfolio copy, not a production configuration. The contact form is disabled by default and the example mail addresses are non-deliverable.

## Preview

```bash
php -S 127.0.0.1:8000 -t .
```

Use the local HTML pages. Apache is required to reproduce the production clean URL redirects and security headers defined in `.htaccess`.

## Contact form configuration

Only configure mail delivery in an authorized environment. The PHP configuration reads these environment variables:

| Variable | Purpose |
| --- | --- |
| CONTACT_FORM_ENABLED | Set to 1 only when configuration and authorized mail transport have been verified |
| CONTACT_RECIPIENT | Authorized recipient address |
| CONTACT_SENDER | Authorized sender address |
| CONTACT_ALLOWED_HOSTS | Comma-separated allowed hostnames for non-local requests |
| CONTACT_STATE_DIRECTORY | Private writable directory outside every public document root |

Optional Cloudflare Turnstile keys belong in `turnstile.json` in the private state directory, never in the repository or deployment ZIP. Do not commit credentials, runtime data, or production configuration.

## Tests

```bash
php -n tests/contact-core.php
node tests/contact-ui.cjs
```

The Python HTTP integration test uses a loopback SMTP stub and expects a PHP installation that supports the test's SMTP settings (such as PHP on Windows). Run it with the path to the compatible PHP executable:

```bash
python tests/contact-http.py /path/to/php
```

No real customer messages should be used in tests.

## Build

```bash
python tools/build_production.py
```

The script generates a ZIP in the ignored `deployment/` directory, versions assets, generates a sitemap and canonical URLs, and preserves the disabled-by-default contact configuration. Do not deploy the portfolio package to a live website without reviewing the environment configuration and testing the intended installation.
