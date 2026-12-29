# Remondilahendused.ee

A custom website for Estonian construction and renovation company Kriskim OÜ. This project replaces the original WordPress-based site with a lightweight implementation using standard web technologies.

**Live website:** [remondilahendused.ee](https://remondilahendused.ee/)

## Project overview

The site presents the company's services, completed projects and contact information. It includes a responsive interface, image galleries and a PHP-based enquiry form. This repository is a sanitized portfolio copy of the website's source code.

## Technologies

- HTML5 and CSS3
- Vanilla JavaScript
- PHP and Apache
- Python (build tooling)
- WebP images and responsive image loading

## Features

- Responsive pages and mobile navigation
- Service listings and completed-project galleries
- Optimized, responsive image assets
- Contact form with server-side validation, CSRF token validation, rate limiting, spam filtering and optional Cloudflare Turnstile verification
- Security headers and clean URL redirects
- Cache-busted assets, canonical URLs and sitemap generation through the build script

## Run locally

Requires PHP 8.2+.

```bash
php -S 127.0.0.1:8000 -t .
```

Open [http://127.0.0.1:8000/](http://127.0.0.1:8000/). The contact form is intentionally disabled by default in this portfolio copy; no live email delivery is configured. See [DEPLOYMENT.md](DEPLOYMENT.md) for configuration and test instructions.

## Tests

```bash
php -n tests/contact-core.php
node tests/contact-ui.cjs
```

An HTTP integration test is also provided in `tests/contact-http.py`. It uses a local test SMTP server and a compatible PHP installation (see the deployment notes).

## Repository structure

```text
api/        PHP contact form and validation
assets/     Stylesheets, JavaScript and optimized images
tests/      Contact form unit, integration and UI tests
tools/      Production package builder
*.html      Website pages
.htaccess   Apache redirects and security headers
```

This public version excludes original project photographs, production credentials, private deployment details and the original private Git history. Image assets are included for demonstration of the website; publication of this repository does not grant permission to reuse company branding or photographs.

**Developer:** Kristofer Voodla
