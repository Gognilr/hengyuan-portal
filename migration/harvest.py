#!/usr/bin/env python3
"""旧站素材收集：抓取页面 HTML、可见文本与图片原件，样式与版式一律丢弃。
用法: python3 harvest.py <site_key> <seed_url> [max_pages]
产物: evidence/<site_key>/{pages,text,images}/ + manifest.json
"""
import hashlib, json, os, re, struct, sys, time
from html.parser import HTMLParser
from urllib.parse import urljoin, urlparse, urldefrag
from urllib.request import Request, urlopen

UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36'}
BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'evidence')

def fetch(url, timeout=20):
    req = Request(url, headers=UA)
    with urlopen(req, timeout=timeout) as r:
        return r.status, r.headers.get_content_type() or '', r.read()

def slug(url, ext):
    h = hashlib.sha1(url.encode()).hexdigest()[:12]
    path = urlparse(url).path.strip('/').replace('/', '_') or 'index'
    return f"{path[:60]}-{h}{ext}"

class Extractor(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.title = ''
        self._in_title = False
        self._skip = 0
        self.text = []
        self.links = []
        self.images = []
    def handle_starttag(self, tag, attrs):
        d = dict(attrs)
        if tag in ('script', 'style', 'noscript'):
            self._skip += 1
        if tag == 'title':
            self._in_title = True
        if tag == 'a' and d.get('href'):
            self.links.append(d['href'])
        if tag == 'img':
            for k in ('src', 'data-src', 'data-original'):
                if d.get(k):
                    self.images.append(d[k]); break
    def handle_endtag(self, tag):
        if tag in ('script', 'style', 'noscript') and self._skip:
            self._skip -= 1
        if tag == 'title':
            self._in_title = False
    def handle_data(self, data):
        if self._skip:
            return
        t = data.strip()
        if self._in_title:
            self.title += t
        elif t:
            self.text.append(t)

def img_size(path):
    try:
        with open(path, 'rb') as f:
            head = f.read(32)
        if head[:8] == b'\x89PNG\r\n\x1a\n':
            w, h = struct.unpack('>II', head[16:24]); return [w, h]
        if head[:3] == b'GIF':
            w, h = struct.unpack('<HH', head[6:10]); return [w, h]
        if head[:2] == b'\xff\xd8':
            with open(path, 'rb') as f:
                data = f.read(65536)
            i = 2
            while i < len(data) - 9:
                if data[i] != 0xFF:
                    i += 1; continue
                marker = data[i + 1]
                if marker in (0xC0, 0xC1, 0xC2):
                    h, w = struct.unpack('>HH', data[i + 5:i + 9]); return [w, h]
                seg = struct.unpack('>H', data[i + 2:i + 4])[0]
                i += 2 + seg
    except Exception:
        pass
    return None

def main():
    key, seed = sys.argv[1], sys.argv[2]
    max_pages = int(sys.argv[3]) if len(sys.argv) > 3 else 400
    host = urlparse(seed).netloc
    out = os.path.join(BASE, key)
    for d in ('pages', 'text', 'images'):
        os.makedirs(os.path.join(out, d), exist_ok=True)
    seen, queue = set(), [seed]
    manifest, images = [], {}
    while queue and len(seen) < max_pages:
        url = urldefrag(queue.pop(0))[0]
        if url in seen:
            continue
        seen.add(url)
        try:
            status, ctype, body = fetch(url)
        except Exception as e:
            manifest.append({'url': url, 'error': str(e)[:120]})
            continue
        if 'text/html' not in ctype:
            continue
        html = body.decode('utf-8', 'replace')
        ex = Extractor()
        try:
            ex.feed(html)
        except Exception:
            pass
        pf = slug(url, '.html')
        with open(os.path.join(out, 'pages', pf), 'w', encoding='utf-8') as f:
            f.write(html)
        tf = slug(url, '.txt')
        with open(os.path.join(out, 'text', tf), 'w', encoding='utf-8') as f:
            f.write('\n'.join(ex.text))
        page_imgs = []
        for src in ex.images:
            iu = urljoin(url, src)
            if iu in images:
                page_imgs.append(images[iu]['file']); continue
            ext = os.path.splitext(urlparse(iu).path)[1].lower()
            if ext not in ('.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg', '.bmp'):
                ext = '.img'
            fn = slug(iu, ext)
            try:
                _, _, ibody = fetch(iu)
                with open(os.path.join(out, 'images', fn), 'wb') as f:
                    f.write(ibody)
                images[iu] = {'file': fn, 'bytes': len(ibody), 'size': img_size(os.path.join(out, 'images', fn))}
                page_imgs.append(fn)
            except Exception as e:
                images[iu] = {'file': None, 'error': str(e)[:80]}
        manifest.append({'url': url, 'title': ex.title, 'page': pf, 'text': tf, 'images': page_imgs})
        for href in ex.links:
            nxt = urldefrag(urljoin(url, href))[0]
            p = urlparse(nxt)
            if p.netloc == host and p.scheme in ('http', 'https') and nxt not in seen:
                if re.search(r'\.(zip|rar|exe|mp4|avi|mov)(\?|$)', nxt, re.I):
                    continue
                queue.append(nxt)
        time.sleep(0.25)
    with open(os.path.join(out, 'manifest.json'), 'w', encoding='utf-8') as f:
        json.dump({'site': key, 'seed': seed, 'pages': manifest,
                   'images': images}, f, ensure_ascii=False, indent=1)
    ok = sum(1 for m in manifest if 'page' in m)
    got = sum(1 for v in images.values() if v.get('file'))
    print(f"{key}: pages={ok}/{len(manifest)} images={got}/{len(images)}")

if __name__ == '__main__':
    main()
