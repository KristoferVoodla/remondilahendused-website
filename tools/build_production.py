"""Build a website ZIP without changing the source or activating mail delivery."""

from hashlib import sha256
from html import escape
from html.parser import HTMLParser
from pathlib import Path
import re
from urllib.parse import urlsplit
from zipfile import ZipFile, ZIP_DEFLATED


ROOT = Path(__file__).resolve().parents[1]
DOMAIN = 'https://remondilahendused.ee'
PAGES = {
    'index.html': '/',
    'teenused.html': '/teenused/',
    'tehtud-tood.html': '/tehtud-tood/',
    'kontakt.html': '/kontakt/',
    'privaatsus.html': '/privaatsus/',
}
DESCRIPTIONS = {
    'index.html': 'Ehitus- ja remonditööd: renoveerimine, vannitoad, plaatimine, katused ja müüritööd. Tutvu tehtud töödega ja küsi hinnapakkumist.',
    'teenused.html': 'Üldehitus ja renoveerimine, katuse- ja fassaaditööd, siseviimistlus, vannitoad, saunad, terrassid ja piirdeaiad. Tutvu töödega ja küsi hinnapakkumist.',
    'tehtud-tood.html': 'Tutvu Remondilahenduste tehtud ehitus- ja remonditööde galeriiga.',
    'kontakt.html': 'Küsi ehitus- või remonditööde hinnapakkumist. Helista +372 5349 8928, kirjuta info@remondilahendused.ee või saada päring kontaktivormi kaudu.',
    'privaatsus.html': 'Kriskim OÜ privaatsusteave: päringute andmed, veebimajutuse logid, küpsised ja sinu õigused.',
}


class Assets(HTMLParser):
    def __init__(self):
        super().__init__()
        self.paths = set()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        values = [attrs.get('src', '')]
        if tag == 'link' and attrs.get('rel') in {'stylesheet', 'icon', 'apple-touch-icon', 'preload'}:
            values.append(attrs.get('href', ''))
        if 'srcset' in attrs:
            values.extend(part.strip().split()[0] for part in attrs['srcset'].split(',') if part.strip())
        for value in values:
            if value.startswith('/assets/'):
                self.paths.add(value.lstrip('/'))


files = {}
assets = set()
for name, route in PAGES.items():
    source = (ROOT / name).read_text(encoding='utf-8')
    # Live Server needs file paths. Restore public routes, keeping fragments and queries.
    for filename, public_path in PAGES.items():
        source = re.sub(r'href="/' + re.escape(filename) + r'(?=["?#])', 'href="' + public_path, source)
    source, count = re.subn(r'\s*<meta\s+name="robots"\s+content="noindex, nofollow"\s*/?>', '', source)
    assert count == 1, f'Missing staging noindex marker: {name}'
    source, count = re.subn(
        r'<meta\s+name="description"\s+content="[^"]*"\s*/?>',
        '<meta name="description" content="' + escape(DESCRIPTIONS[name], quote=True) + '" />',
        source,
    )
    assert count == 1
    source = source.replace(
        '        <title>',
        f'        <link rel="canonical" href="{DOMAIN}{route}" />\n        <title>',
        1,
    )
    files[name] = source.encode('utf-8')
    parser = Assets()
    parser.feed(source)
    assets.update(parser.paths)

for asset in list(assets):
    if asset.endswith('.css'):
        css = (ROOT / asset).read_text(encoding='utf-8')
        for value in re.findall(r'url\([\'"]?([^\)\'"\s]+)', css):
            if not urlsplit(value).scheme and not value.startswith('data:'):
                resolved = (ROOT / asset).parent / value
                assets.add(resolved.resolve().relative_to(ROOT).as_posix())

for asset in assets:
    resolved = (ROOT / asset).resolve()
    assert resolved.is_relative_to(ROOT / 'assets') and resolved.is_file(), asset
    files[asset] = resolved.read_bytes()

# Version CSS dependencies before hashing the stylesheet itself.
def version(path):
    return sha256(files[path]).hexdigest()[:16]


def css_url(match):
    value = match[2]
    if urlsplit(value).scheme:
        return match[0]
    target = (ROOT / stylesheet).parent / value
    path = target.resolve().relative_to(ROOT).as_posix()
    return f'{match[1]}{value}?v={version(path)}'


for stylesheet in sorted(assets):
    if stylesheet.endswith('.css'):
        css = files[stylesheet].decode('utf-8')
        css = re.sub(r"""(url\(['"]?)([^)'"]+)""", css_url, css)
        files[stylesheet] = css.encode('utf-8')

# Include srcset candidates, gallery templates, preloads and icons.
for page in PAGES:
    html = files[page].decode('utf-8')
    html = re.sub(r'/(assets/[^"\s,]+)', lambda m: f'{m[0]}?v={version(m[1])}', html)
    files[page] = html.encode('utf-8')

for name in ['contact.php', 'contact-lib.php', 'contact-config.php']:
    source = (ROOT / 'api' / name).read_text(encoding='utf-8')
    files['api/' + name] = source.encode('utf-8')

rules = (ROOT / '.htaccess').read_text(encoding='utf-8')
rules = rules.replace('    RewriteEngine On', '''    RewriteEngine On

    # Use one public hostname for all pages.
    RewriteCond %{HTTP_HOST} ^www\\.remondilahendused\\.ee$ [NC]
    RewriteRule ^ https://remondilahendused.ee%{REQUEST_URI} [R=301,L,NE]''', 1)
files['.htaccess'] = rules.encode('utf-8')
files['robots.txt'] = (
    'User-agent: *\nDisallow: /api/\n\nSitemap: ' + DOMAIN + '/sitemap.xml\n'
).encode('utf-8')
files['sitemap.xml'] = (
    '<?xml version="1.0" encoding="UTF-8"?>\n'
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + ''.join(f'    <url><loc>{DOMAIN}{route}</loc></url>\n' for route in PAGES.values())
    + '</urlset>\n'
).encode('utf-8')

output_dir = ROOT / 'deployment'
output_dir.mkdir(exist_ok=True)
archive = output_dir / 'remondilahendused-production.zip'
with ZipFile(archive, 'w', ZIP_DEFLATED) as package:
    for name, content in sorted(files.items()):
        package.writestr(name, content)

with ZipFile(archive) as package:
    assert package.testzip() is None
    assert not any(name.startswith(('tests/', '.git/', 'tools/')) for name in package.namelist())
    for name, route in PAGES.items():
        html = package.read(name).decode('utf-8')
        assert 'noindex' not in html
        assert f'href="{DOMAIN}{route}"' in html
    assert 'noindex' in (ROOT / 'index.html').read_text(encoding='utf-8')

print(f'Production ZIP verified: {len(files)} files, {archive.stat().st_size:,} bytes')
print(archive)
