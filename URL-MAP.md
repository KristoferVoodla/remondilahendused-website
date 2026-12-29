# Public routes

| Route | Source |
| --- | --- |
| / | index.html |
| /teenused/ | teenused.html |
| /tehtud-tood/ | tehtud-tood.html |
| /kontakt/ | kontakt.html |
| /privaatsus/ | privaatsus.html |

Apache rules in `.htaccess` map the clean routes to the source files and redirect the legacy enquiry URL to the contact form. The local PHP development server can serve the HTML files directly. The enquiry form uses the same-origin `/api/contact.php` endpoint.
