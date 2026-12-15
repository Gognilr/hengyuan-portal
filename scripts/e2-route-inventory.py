"""List route conflicts on a *closed, restored copy* of a known R1 database.

Read-only. Never opens DATABASE_URI, materializes content or emits slug text.
The caller must not use a live file. Supply a path to a closed backup; WAL and
journals are rejected instead of being silently ignored by immutable mode.
"""
from __future__ import annotations

import argparse
from collections import defaultdict
from contextlib import closing
import json
from pathlib import Path
import re
import sqlite3


RESERVED = {
    'home', 'admin', 'api', 'sites', 'products', 'news', 'careers',
    'downloads', 'certificates', 'suppliers', 'support', 'ir',
}
SEGMENT = re.compile(r'[a-z0-9]+(?:-[a-z0-9]+)*')


def inspect(db: sqlite3.Connection) -> list[dict[str, object]]:
    owners: dict[tuple[int, str], set[str]] = defaultdict(set)
    rules: dict[tuple[int, str], str] = {}
    findings = []
    # The latest draft and published slug can legitimately differ for the same owner.
    records = db.execute("""
        SELECT site_id,id,slug,is_home,'page' FROM pages
        UNION ALL SELECT version_site_id,parent_id,version_slug,version_is_home,'page'
            FROM _pages_v WHERE latest=1
        UNION ALL SELECT site_id,id,"from",0,'redirect' FROM redirects WHERE active=1
        ORDER BY 1,2
    """)
    for site, doc, raw, home, kind in records:
        owner = f'{kind}/{doc}'
        path = raw if kind == 'redirect' else ('/' if home or raw == 'home' else '/' + (raw or ''))
        if site is None or doc is None or not raw:
            findings.append(dict(code='INCOMPLETE', site=site, owners=[owner]))
            continue
        parts = path.removeprefix('/').split('/')
        if (path != '/' or kind != 'page') and (
            not path.startswith('/') or len(parts) > 4 or parts[0] in RESERVED or
            any(len(part) > 48 or not SEGMENT.fullmatch(part) for part in parts)
        ):
            findings.append(dict(code='NON_CANONICAL', site=site, owners=[owner]))
        owners[site, path].add(owner)
    for (site, _), ids in owners.items():
        if len(ids) > 1:
            findings.append(dict(code='PATH_TAKEN', site=site, owners=sorted(ids)))
    for site, source, target in db.execute('SELECT site_id,"from","to" FROM redirects WHERE active=1 ORDER BY id'):
        rules[site, source] = target
    for site, source in rules:
        path = source
        seen = set()
        while (site, path) in rules:
            if path in seen or len(seen) >= 11:
                findings.append(dict(code='REDIRECT_LOOP_OR_LIMIT', site=site, owners=sorted(owners[site, source])))
                break
            seen.add(path)
            path = rules[site, path]
    return findings


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--closed-copy', type=Path, required=True)
    path = parser.parse_args().closed_copy
    if path.is_symlink() or not path.is_file() or any(Path(str(path)+suffix).exists() for suffix in ('-wal','-shm','-journal')):
        parser.error('A closed, regular SQLite copy without sidecars is required.')
    uri = path.resolve(strict=True).as_uri() + '?mode=ro&immutable=1'
    with closing(sqlite3.connect(uri, uri=True)) as db:
        db.execute('PRAGMA query_only=ON')
        db.execute('PRAGMA trusted_schema=OFF')
        if db.execute('PRAGMA quick_check').fetchone() != ('ok',):
            raise SystemExit('INVALID_SQLITE_COPY')
        findings = inspect(db)
        print(json.dumps(dict(schema='E2.route-inventory/1', count=len(findings), findings=findings)))
        if findings:
            raise SystemExit(2)


if __name__ == '__main__':
    main()
