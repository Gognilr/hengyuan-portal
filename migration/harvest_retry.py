#!/usr/bin/env python3
"""失败重试：只重试超时/断连类错误（404 等来源侧死链跳过），超时放宽到 45 秒、两次机会。"""
import json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import harvest as H
from urllib.parse import urljoin, urlparse
import urllib.request

def fetch2(url, timeout=45):
    last = None
    for _ in range(2):
        try:
            req = urllib.request.Request(url, headers=H.UA)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.headers.get_content_type() or '', r.read()
        except Exception as e:
            last = e
            time.sleep(2)
    raise last

def retry_site(key):
    out = os.path.join(H.BASE, key)
    m = json.load(open(os.path.join(out, 'manifest.json'), encoding='utf-8'))
    images = m['images']
    fixed_p = fixed_i = 0
    for entry in m['pages']:
        if 'error' not in entry:
            continue
        if '404' in entry['error'] or '403' in entry['error']:
            continue
        url = entry['url']
        try:
            ctype, body = fetch2(url)
        except Exception:
            continue
        if 'text/html' not in ctype:
            continue
        html = body.decode('utf-8', 'replace')
        ex = H.Extractor()
        try:
            ex.feed(html)
        except Exception:
            pass
        pf = H.slug(url, '.html')
        open(os.path.join(out, 'pages', pf), 'w', encoding='utf-8').write(html)
        tf = H.slug(url, '.txt')
        open(os.path.join(out, 'text', tf), 'w', encoding='utf-8').write('\n'.join(ex.text))
        page_imgs = []
        for src in ex.images:
            iu = urljoin(url, src)
            if iu in images and images[iu].get('file'):
                page_imgs.append(images[iu]['file']); continue
            ext = os.path.splitext(urlparse(iu).path)[1].lower()
            if ext not in ('.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg', '.bmp'):
                ext = '.img'
            fn = H.slug(iu, ext)
            try:
                _, ibody = fetch2(iu)
                open(os.path.join(out, 'images', fn), 'wb').write(ibody)
                images[iu] = {'file': fn, 'bytes': len(ibody), 'size': H.img_size(os.path.join(out, 'images', fn))}
                page_imgs.append(fn)
            except Exception as e:
                images[iu] = {'file': None, 'error': str(e)[:80]}
        entry.clear()
        entry.update({'url': url, 'title': ex.title, 'page': pf, 'text': tf, 'images': page_imgs})
        fixed_p += 1
        time.sleep(0.3)
    for iu, v in list(images.items()):
        if v.get('file'):
            continue
        ext = os.path.splitext(urlparse(iu).path)[1].lower()
        if ext not in ('.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg', '.bmp'):
            ext = '.img'
        fn = H.slug(iu, ext)
        try:
            _, ibody = fetch2(iu)
            open(os.path.join(out, 'images', fn), 'wb').write(ibody)
            images[iu] = {'file': fn, 'bytes': len(ibody), 'size': H.img_size(os.path.join(out, 'images', fn))}
            fixed_i += 1
        except Exception:
            pass
        time.sleep(0.2)
    json.dump(m, open(os.path.join(out, 'manifest.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    ok = sum(1 for p in m['pages'] if 'page' in p)
    iok = sum(1 for v in images.values() if v.get('file'))
    print(f"{key}: retry fixed pages={fixed_p} images={fixed_i} -> pages ok={ok}/{len(m['pages'])} images ok={iok}/{len(images)}")

if __name__ == '__main__':
    for key in sys.argv[1:]:
        retry_site(key)
