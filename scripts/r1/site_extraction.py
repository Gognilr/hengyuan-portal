"""QY-49：两份已核准、停写且经 R1 还原的隔离副本 → 单站人工复核包。

调用方负责核实恢复审批、当前权限、程序及迁移版本。这里不连接服务、不合库，
不生成登录、授权、发布或自动导入数据。两端均可见的白名单字段才允许取旧值。
"""

import hashlib
import json
import re
import sqlite3
import unicodedata
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

if __package__:
    from . import backup_portal as r1, upgrade_offline as upgrade
else:
    import backup_portal as r1
    import upgrade_offline as upgrade


_FIELDS = {
    'sites': ('name', 'short_name', 'industry_sector', 'tagline'),
    'pages': ('title', 'page_hero_eyebrow', 'page_hero_summary'),
    'products': ('name', 'subtitle', 'summary', 'standard_code', 'packaging'),
    'posts': ('title', 'summary'),
    'documents': ('title', 'summary'),
}
_EXTRA = {
    'sites': 's.slug',
    'pages': 's.slug,s.is_home,s.page_role,s.feature_kind',
    'products': 's.slug,s.category_id,s.entry_kind',
    'posts': 's.slug,s.category,s.published_at,s.public_until,s.english_ready',
    'documents': '''s.category,s.doc_code,s.version,s.language_tag,s.revision,s.source_ref,
        s.license,s.applicability,s.file_id,s.file_digest,s.published_at,s.issued_at,s.expires_at,
        s.original_approval_media_id,s.original_approval_sha256,s.original_approval_issued_at,
        s.original_approval_revision''',
}
_KINDS = {'sites': 'site', 'pages': 'page', 'products': 'product', 'posts': 'post', 'documents': 'document'}
_SLUG = re.compile(r'[a-z0-9]+(?:-[a-z0-9]+)*')
_DATE = re.compile(r'[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z')


def _positive(value):
    return type(value) is int and 0 < value < 2**53


def _text(value, limit=300):
    return (isinstance(value, str) and 0 < len(value.encode('utf-16-le')) <= 2 * limit
            and value.strip() and not any(unicodedata.category(ch) in ('Cc', 'Cf', 'Zl', 'Zp') for ch in value))


def _display(value):
    # 只取编辑字段的短纯文本。来件、联系人、链接、富文本、附件名及私有出处均不投影。
    return _text(value, 1200) and not re.search(r'[@<>]|://|(?:\d[ ()+-]*){7}', unicodedata.normalize('NFKC', value))


def _date(value):
    if not isinstance(value, str) or not _DATE.fullmatch(value):
        return False
    try:
        datetime.fromisoformat(value)
        return True
    except ValueError:
        return False


def _now():
    return datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')


def _inventory(root):
    r1.require({p.name for p in root.iterdir()} == {'portal.sqlite', *r1.ROOTS}, '只接受干净的 R1 隔离还原目录')
    entries = r1.source_layout({key: root / key for key in r1.ROOTS})
    entries['portal.sqlite'] = r1.sig(r1.inspect_file(root / 'portal.sqlite'))
    return entries


def _digest(root, entries):
    # 全部共享库和两个媒体根都参与，包括未显式标站的子表、关系及共享文件。
    # 按路径和实际字节计算，不以“只读”标记或某几张站点表代替其他站复查。
    digest = hashlib.sha256()
    for key, stamp in sorted(entries.items()):
        path = root / key
        if stamp is None:
            digest.update(upgrade.row_hash((key, None)))
            continue
        r1.require(r1.sig(r1.inspect_file(path)) == stamp, '隔离副本文件已变化')
        digest.update(upgrade.row_hash((key, stamp[2], r1.hashpath(path))))
    r1.require(_inventory(root) == entries, '隔离副本清单已变化')
    return digest.hexdigest()


def _scope(db, site_id, transfer):
    row = db.execute("""SELECT s.slug,s.created_at,s.design_version,o.enterprise_key,e.id AS enterprise,
            s.enabled_modules_products,s.enabled_modules_downloads,s.enabled_modules_news,
            s.enabled_modules_bilingual,s.enabled_modules_procurement,
            COALESCE((SELECT MAX(id) FROM builder_events WHERE site_id=CAST(s.id AS TEXT)
                AND object_kind='site' AND action='transfer' AND outcome='success'),0) AS epoch
        FROM sites s LEFT JOIN site_ownerships o ON o.site_key=CAST(s.id AS TEXT)
        LEFT JOIN site_enterprises e ON CAST(e.id AS TEXT)=o.enterprise_key
        WHERE s.id=? AND s._status='published' AND s.site_status='active'""", (site_id,)).fetchone()
    r1.require(row and row['epoch'] == transfer and row['design_version'] in (None, 'legacy', 'v1')
               and _date(row['created_at']) and _text(row['slug'], 48) and _SLUG.fullmatch(row['slug']),
               '站点未开放、标识不可用或归属代次不符')
    r1.require(_positive(row['enterprise']) or (row['enterprise_key'] is None and transfer == 0),
               '站点归属记录不完整')
    return row


def _restrictions(db, site_id):
    return set(map(tuple, db.execute("""SELECT id,object_kind,object_id,action FROM builder_events
        WHERE site_id=? AND outcome='success' AND
        (action LIKE '%withdraw%' OR action LIKE '%delete%' OR action LIKE '%revoke%'
         OR action LIKE '%remove%' OR action LIKE '%expire%' OR action LIKE '%unpublish%'
         OR action LIKE '%destroy%' OR action='transfer')""", (str(site_id),))))


def _rows(db, table, site_id, locale):
    # 表名、列名均为本模块常量，不接收包内 SQL 或用户提供的字段清单。
    owner = 's.id' if table == 'sites' else 's.site_id'
    active = ("s.publication_state='approved' AND s.access_mode='download' AND s.withdrawn_at IS NULL"
              if table == 'documents' else "s._status='published'")
    if table in ('pages', 'products', 'posts'):
        # 必须在全部已发布对象上判冲突，不能通过筛掉一种语言来消解历史重名。
        duplicate = db.execute(f"""SELECT 1 FROM {table} WHERE site_id=? AND _status='published'
            AND slug IS NOT NULL GROUP BY slug HAVING count(*)>1 LIMIT 1""", (site_id,)).fetchone()
        r1.require(not duplicate, '同站已发布对象存在重复路径，需先核定身份')
    columns = ','.join('l.' + field for field in _FIELDS[table])
    rows = db.execute(f"""SELECT s.id,s.created_at,{_EXTRA[table]},{columns}
        FROM {table} s JOIN {table}_locales l ON l._parent_id=s.id AND l._locale=?
        WHERE {owner}=? AND {active} ORDER BY s.id""", (locale, site_id))
    result = {}
    for row in rows:
        r1.require(_positive(row['id']) and row['id'] not in result and len(result) < r1.MAX_FILES,
                   '站内对象标识冲突或数量超限')
        result[row['id']] = row
    return result


def _categories(db, site_id):
    return {row['id']: row for row in db.execute("""SELECT c.id,c.parent_id_id,c.slug,c.created_at,l.name
        FROM product_categories c JOIN product_categories_locales l ON l._parent_id=c.id AND l._locale='zh'
        WHERE c.site_id=?""", (site_id,))}


def _category_path(categories, key):
    path = []
    while key is not None:
        old, current = (rows.get(key) for rows in categories)
        if (not _positive(key) or key in path or len(path) >= 32 or not old or not current
                or any(old[k] != current[k] for k in ('parent_id_id', 'slug', 'created_at'))
                or not _date(old['created_at']) or not _text(old['slug'])
                or not _display(old['name']) or not _display(current['name'])):
            return None
        path.append(key)
        key = old['parent_id_id']
    return path


def _targets(row, products, now):
    if (row['category'] not in ('tds', 'msds', 'batch', 'esg', 'brochure', 'journal', 'compliance')
            or row['language_tag'] not in ('zh', 'zh-en') or not _positive(row['revision'])
            or not _text(row['doc_code'], 100) or not _text(row['version'], 80)
            or not _text(row['source_ref']) or not _text(row['license'])
            or not _positive(row['file_id']) or row['original_approval_media_id'] != row['file_id']
            or row['original_approval_revision'] != row['version'] or row['original_approval_issued_at'] != row['issued_at']
            or row['original_approval_sha256'] != row['file_digest']
            or not isinstance(row['file_digest'], str) or not re.fullmatch('[a-f0-9]{64}', row['file_digest'])
            or not _date(row['issued_at']) or not _date(row['published_at'])
            or not row['issued_at'] <= row['published_at'] <= now):
        return None
    targets = json.loads(row['applicability'], object_pairs_hook=r1.no_duplicates) if row['applicability'] else None
    if (not isinstance(targets, list) or len(targets) > 40
            or (not targets and row['category'] in ('tds', 'msds', 'batch'))):
        return None
    ids = []
    for ref in targets:
        # 形态级许可不能提升为产品级。只保留两点全部可定位的明确产品关系。
        if (not isinstance(ref, dict) or set(ref) != {'productId', 'formKey'} or ref['formKey'] is not None
                or not _positive(ref['productId']) or ref['productId'] not in products or ref['productId'] in ids):
            return None
        ids.append(ref['productId'])
    return ids


def _pdf(dbs, roots, out, site_id, doc, files, denied):
    media_id, digest = doc['file_id'], doc['file_digest']
    if ('media', str(media_id)) in denied:
        return False
    records = [db.execute("""SELECT filename,filesize,file_digest,created_at,revision FROM media m
        WHERE m.site_id=? AND m.id=? AND purpose='editorial' AND category='document'
        AND visibility='private' AND mime_type='application/pdf' AND expires_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM inquiries WHERE attachment_id=m.id)
        AND NOT EXISTS (SELECT 1 FROM media other WHERE other.id<>m.id AND other.filename=m.filename COLLATE NOCASE)
        """, (site_id, media_id)).fetchone() for db in dbs]
    if not records[0] or records[0] != records[1]:
        return False
    name, size, registered, created, revision = records[0]
    r1.require(_date(created) and _positive(revision) and registered == digest and _positive(size)
               and 5 <= size <= 32 * 1024**2 and isinstance(name, str) and name.lower().endswith('.pdf'),
               '资料原件登记不一致')
    r1.segment(name)
    for root in roots:
        path = r1.checked_path(root / 'private-media' / name)
        r1.require(r1.inspect_file(path).st_size == size and r1.hashpath(path) == digest, '资料原件大小或摘要不符')
    if digest not in files:
        key = 'private-media/' + digest + '.pdf'
        expected = {'bytes': size, 'sha256': digest}
        copied = r1.transfer(roots[0] / 'private-media' / name, out / key)
        r1.require(copied == expected and r1.hashpath(out / key) == digest, '提取原件读回不符')
        with (out / key).open('rb') as file:
            r1.require(file.read(5) == b'%PDF-', '资料原件格式不符')
            file.seek(max(0, size - 1024))
            r1.require(b'%%EOF' in file.read(), '资料原件不完整')
        files[digest] = {'path': key, **expected}
    return True


def _collect(dbs, roots, out, site_id, transfer):
    scopes = [_scope(db, site_id, transfer) for db in dbs]
    identity = ('slug', 'created_at', 'design_version', 'enterprise_key')
    r1.require(all(scopes[0][k] == scopes[1][k] for k in identity), '恢复点与基线的站点身份不一致')
    previous, latest = (_restrictions(db, site_id) for db in dbs)
    r1.require(previous <= latest, '基线缺少恢复点已有的限制记录')
    denied = {(kind, key) for _, kind, key, _ in latest - previous}
    r1.require(('site', str(site_id)) not in denied, '本站在两次备份之间发生撤回或销毁')

    def enabled(module):
        return all(scope['enabled_modules_' + module] == 1 for scope in scopes)

    now = _now()
    objects, files, products = [], {}, set()
    categories = [_categories(db, site_id) for db in dbs] if enabled('products') else []
    excluded = 0
    groups = [('sites', 'zh'), ('pages', 'zh'), ('products', 'zh'), ('posts', 'zh'), ('documents', 'zh')]
    if enabled('bilingual'):
        groups.append(('posts', 'en'))
    for table, locale in groups:
        module = {'products': 'products', 'posts': 'news', 'documents': 'downloads'}.get(table)
        before = _rows(dbs[0], table, site_id, locale)
        if module and not enabled(module):
            excluded += len(before)
            continue
        live = _rows(dbs[1], table, site_id, locale)
        kind = _KINDS[table]
        for key, old in before.items():
            excluded += 1
            new = live.get(key)
            if (not new or (kind, str(key)) in denied or not _date(old['created_at'])
                    or old['created_at'] != new['created_at']):
                continue
            fields = {name: old[name] for name in _FIELDS[table] if _display(old[name]) and _display(new[name])}
            if _FIELDS[table][0] not in fields:
                continue
            item = {'kind': kind, 'id': key, 'locale': locale, 'created_at': old['created_at'],
                    'fields': fields, 'changed_fields': [name for name in fields if old[name] != new[name]]}
            if table != 'documents':
                slug = old['slug']
                if (slug != new['slug'] or not _text(slug, 195) or len(slug.split('/')) > (4 if table == 'pages' else 1)
                        or not all(len(s) <= 48 and _SLUG.fullmatch(s) for s in slug.split('/'))):
                    continue
                item['slug'] = slug
            if table == 'pages':
                if (any(old[k] != new[k] for k in ('is_home', 'page_role', 'feature_kind'))
                        or old['feature_kind'] is not None or (old['is_home'] == 1) != (slug == 'home')
                        or slug.split('/')[0] in ('journal', 'applications', 'research', 'tour', 'members', 'admin',
                                                  'api', 'sites', 'products', 'news', 'careers', 'downloads',
                                                  'certificates', 'suppliers', 'support', 'ir')
                        or (slug.split('/')[0] in ('procurement', 'cooperation') and not enabled('procurement'))):
                    continue
            if table == 'products':
                if old['category_id'] != new['category_id'] or old['entry_kind'] != new['entry_kind']:
                    continue
                chain = _category_path(categories, old['category_id'])
                if chain is None:
                    continue
                item['category_path_ids'] = chain
                products.add(key)
            if table == 'posts':
                if (old['category'] != new['category'] or old['category'] not in ('company_news', 'industry_news')
                        or (locale == 'en' and (old['english_ready'] != 1 or new['english_ready'] != 1))
                        or any(not _date(row['published_at']) or row['published_at'] > now for row in (old, new))):
                    continue
            if table in ('posts', 'documents'):
                column = 'public_until' if table == 'posts' else 'expires_at'
                ends = [row[column] for row in (old, new) if row[column] is not None]
                if any(not _date(end) or end <= now for end in ends):
                    continue
                if ends:
                    item['valid_before'] = min(ends)
            if table == 'documents':
                # 核准版不可就地改写。两端许可、语言、用途、文件、文本必须完全相同。
                if (old != new or 'summary' not in fields or (old['language_tag'] == 'zh-en' and not enabled('bilingual'))):
                    continue
                ids = _targets(old, products, now)
                if ids is None or not _pdf(dbs, roots, out, site_id, old, files, denied):
                    continue
                item.update(product_ids=ids, media_id=old['file_id'], file_sha256=old['file_digest'],
                            revision=old['revision'])
            objects.append(item)
            excluded -= 1
    r1.require(objects, '两份副本没有可安全提取的本站对象')
    return {'format': 'qianyu-site-candidate-v1', 'site_id': site_id, 'transfer': transfer,
            'site_slug': scopes[0]['slug'], 'site_created_at': scopes[0]['created_at'],
            'use': '仅供隔离复核，重新核准后按现行流程另建草稿。禁止导入共享库或直接发布。',
            'scope': '中文站点、普通页面、产品、新闻与核准资料的指定字段，显式公开的英文新闻，产品级及独立 PDF。',
            'excluded_scope': '其他语言、形态级原件、图像、正文、历史块、来件、人员、授权、凭据及未列出的对象。',
            'objects': objects, 'files': list(files.values()), 'excluded': excluded}


def extract_site(point: Path, current: Path, out: Path, site_id: int, transfer: int) -> dict[str, object]:
    """仅供恢复审批入口调用。异常时将未完成副本留在本轮新目录，由上层标记失败。"""
    r1.require(_positive(site_id) and type(transfer) is int and 0 <= transfer < 2**53, '站点或归属代次无效')
    point, current, out = map(r1.checked_path, (point, current, out))
    r1.distinct(point, current, out)
    r1.segment(out.name)
    r1.require(not any(p.name.lower() in ('public', 'wwwroot', 'htdocs') for p in (out, *out.parents)),
               '单站候选必须写到私有目录')
    out.mkdir(mode=0o700)
    (out / 'private-media').mkdir(mode=0o700)
    point_layout, current_layout = _inventory(point), _inventory(current)
    before = _digest(current, current_layout)
    with closing(r1.sqlite_open(point / 'portal.sqlite', True)) as old, \
            closing(r1.sqlite_open(current / 'portal.sqlite', True)) as live:
        for db in (old, live):
            db.execute('PRAGMA trusted_schema=OFF')
            db.execute('PRAGMA query_only=ON')
        r1.require(upgrade.manifest_rows(old) == upgrade.manifest_rows(live)
                   and upgrade.schema(old) == upgrade.schema(live), '恢复点和基线数据库版本不一致')
        old.row_factory = live.row_factory = sqlite3.Row
        package = _collect((old, live), (point, current), out, site_id, transfer)
    after = _digest(current, current_layout)
    r1.require(before == after and _inventory(point) == point_layout, '隔离提取期间来源发生变化')
    checked = _now()
    r1.require(all('valid_before' not in item or item['valid_before'] > checked for item in package['objects']),
               '提取期间有资料或新闻到期，请重新核定')
    package.update(checked_at=checked, other_sites_before=before, other_sites_after=after)
    raw = (json.dumps(package, ensure_ascii=False, sort_keys=True, indent=1) + '\n').encode()
    r1.require(len(raw) <= r1.MAX_MANIFEST, '单站复核清单超限')
    index = out / 'candidate.json'
    with index.open('xb') as file:
        file.write(raw)
    digest = hashlib.sha256(raw).hexdigest()
    r1.require(r1.hashpath(index) == digest, '单站复核清单读回不符')
    return {'objects': len(package['objects']), 'files': len(package['files']), 'excluded': package['excluded'],
            'candidate_sha256': digest, 'other_sites_before': before, 'other_sites_after': after}
