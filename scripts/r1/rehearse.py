"""Rehearse a release from a sealed R1 backup. Never open a service's live DB."""
import argparse
import hashlib
import json
import re
import time
from pathlib import Path
from types import SimpleNamespace

from backup_portal import checked_path, distinct, require, restore
from quarantine_media import stage
from upgrade_offline import business_digest, check, manifest_rows, ro, schema, upgrade


def snapshot(path):
    with ro(path) as conn:
        check(conn)
        layout = schema(conn)
        history = manifest_rows(conn)
        tables = business_digest(conn, layout)
        digest = hashlib.sha256(json.dumps(tables, sort_keys=True).encode()).hexdigest()
        with path.open('rb') as stream:
            file_sha256 = hashlib.file_digest(stream, 'sha256').hexdigest()
        return dict(history=history, tables=len(tables), rows=sum(t[0] for t in tables.values()),
                    data_sha256=digest, file_sha256=file_sha256)


def rehearse(backup, out, digest):
    backup, out = map(checked_path, (backup, out))
    distinct(backup, out)
    require(re.fullmatch('[0-9a-f]{64}', digest), 'trusted SHA-256 required')
    require(out.parent.is_dir() and not any(p.name.lower() in ('public', 'htdocs', 'wwwroot')
                                            for p in (out, *out.parents)), 'private parent required')
    out.mkdir(mode=0o700, exist_ok=False)
    started = time.monotonic()

    def recover(target):
        return restore(SimpleNamespace(backup=backup, out=target, expected_manifest_sha256=digest))

    original = out / 'restored'
    receipt = recover(original)
    before = snapshot(original / 'portal.sqlite')
    candidate = out / 'candidate.sqlite'
    migration = upgrade(original / 'portal.sqlite', candidate)
    files = stage(candidate, original / 'private-media', original / 'public-media', out / 'media')
    after = snapshot(candidate)
    require(migration['rows_checked'] == before['rows'] and migration['business_tables_checked'] == before['tables'],
            'old business data not fully checked')
    rollback_start = time.monotonic()
    rollback = out / 'rollback'
    require(recover(rollback) == receipt, 'restored media or database changed')
    require(snapshot(rollback / 'portal.sqlite') == before, 'rollback mismatch')
    end = time.monotonic()
    report = dict(backup=receipt, original=before, migration=migration, media=files, candidate=after,
                  rollback_verified=True, rollback_seconds=round(end - rollback_start, 3),
                  total_seconds=round(end - started, 3))
    with (out / 'receipt.json').open('x', encoding='utf8') as stream:
        json.dump(report, stream, indent=2)
    return report


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--backup', required=True, type=Path)
    parser.add_argument('--out', required=True, type=Path)
    parser.add_argument('--expected-manifest-sha256', required=True)
    args = parser.parse_args()
    print(json.dumps(rehearse(args.backup, args.out, args.expected_manifest_sha256)))
