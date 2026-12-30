"""Read the local Next release build. No browser session, live host or external network required."""
import argparse
import http.client
import json
import ssl
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlencode
from xml.etree import ElementTree

if not __debug__:
    raise RuntimeError('Run acceptance with assertions enabled')

ROOT = '/sites/hytcl'
HOST = 'edition.example.invalid'


class Page(HTMLParser):
    def __init__(self, body):
        super().__init__()
        self.images, self.links, self.words = set(), set(), []
        self.hidden = False
        self.feed(body.decode())

    def handle_starttag(self, tag, attrs):
        fields = dict(attrs)
        if tag in ('style', 'script'):
            self.hidden = True
        if tag == 'img':
            self.images.add(fields['src'])
        if tag == 'a' and fields.get('href', '').startswith(ROOT + '/'):
            self.links.add(fields['href'].split('#')[0])

    def handle_endtag(self, tag):
        if tag in ('style', 'script'):
            self.hidden = False

    def handle_data(self, text):
        if not self.hidden:
            self.words.append(text)


def check(port, source, mapping, certificate=None):
    host = '127.0.0.1:' + str(port) if certificate else HOST
    tls = ssl.create_default_context(cafile=str(certificate)) if certificate else None
    def read(path, status=200, image=False):
        assert path.startswith('/') and not path.startswith('//')
        conn = (http.client.HTTPSConnection('127.0.0.1', port, timeout=45, context=tls) if tls
                else http.client.HTTPConnection('127.0.0.1', port, timeout=45))
        try:
            conn.request('GET', path, headers={'Host': host})
            response = conn.getresponse()
            assert response.status == status, (path, response.status, status)
            if image:
                assert response.headers.get_content_maintype() == 'image', path
            return response.read()
        finally:
            conn.close()

    def path(key):
        value = mapping[key] if mapping else key
        return ROOT if key == 'home' else ROOT + '/' + value

    catalog = json.loads((source / 'catalog.json').read_text('utf8'))
    news = json.loads((source / 'news.json').read_text('utf8'))
    sections = ('home about culture plant process institute sustainability notices cooperation '
                'feedstock supplies tenders exchange talent contact feedback compare news products').split()
    titles = {'products/' + p['id']: p['name'] for p in catalog['products']}
    titles.update({'news/report-' + n['slug']: n['title'] for n in news})
    keys = sections + list(titles)
    assert len(keys) == len(set(map(path, keys))) == 48
    sitemap = ElementTree.fromstring(read('/sitemap.xml'))
    urls = [row.text for row in sitemap.findall('.//{*}loc')]
    origin = 'https://' + host
    assert all(u.startswith(origin + '/') for u in urls) and len(urls) == len(set(urls))
    listed = {u[len(origin):] for u in urls}
    # The public discovery projection deliberately excludes complaint content.
    assert set(map(path, keys)) - listed == {path('feedback')}
    assets, links, checked = set(), set(), []
    for key in keys:
        page = Page(read(path(key)))
        text = ''.join(page.words)
        assert len(text.strip()) > 35 and 'Application error' not in text, key
        if key in titles:
            assert titles[key] in text, key
        if key in ('exchange', 'contact'):
            assert ('lab-v1' in text) == bool(mapping), key
        if key == 'contact':
            for email in ('marketing-1@hythjt.com', 'marketing-2@hythjt.com', 'market-service@hyshjt.com'):
                assert email in text
        if key == 'feedback':
            assert 'hytsjb@hyshjt.com' in text
        if key == 'compare':
            for item in catalog['indicators']:
                assert item['name'] in text, item['name']
        if key == 'products':
            for item in catalog['products']:
                assert item['name'] in text, item['name']
        assets.update(page.images)
        links.update(page.links)
        checked.append(path(key))
    assert len(assets) >= 30
    for image in sorted(assets):
        assert image.startswith(('/qianyu/', '/api/media/file/', '/images/')), image
        assert len(read(image, image=True)) > 100, image
    for term, key in [('接头焦', 'products/joint'), ('绿色工厂', 'news/report-15')]:
        result = json.loads(read('/api/search?' + urlencode(dict(site='hytcl', lang='zh', q=term))))
        assert path(key) in [hit['href'] for hit in result['results']], term
    for extra in sorted((links | {u for u in listed if u.startswith(ROOT + '/')}) - set(checked)):
        read(extra)
    read(ROOT + '/products/not-listed', 404)
    if mapping:
        for slug in ('products/electrode-coke', 'products/anode-coke', 'privacy', 'responsibility'):
            read(ROOT + '/' + slug, 404)
        for site in ('hyshjt', 'sdrlxc'):
            for suffix in ('', '?lang=en', '/news'):
                read('/sites/' + site + suffix)
    print(json.dumps(dict(routes=checked, images=len(assets), links=len(links), sitemap=len(urls),
                          searches=2, other_sites=2 if mapping else 0, test_routes=bool(mapping))))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', required=True, type=int)
    parser.add_argument('--source', required=True, type=Path)
    parser.add_argument('--mapping', type=Path)
    parser.add_argument('--certificate', type=Path, help='Trusted local TLS certificate for loopback HTTPS')
    args = parser.parse_args()
    check(args.port, args.source, json.loads(args.mapping.read_text('utf8')) if args.mapping else None, args.certificate)
