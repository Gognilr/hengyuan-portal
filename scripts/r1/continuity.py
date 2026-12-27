"""R1 synthetic-only recovery sets. Called by backup_portal, never by an HTTP request."""
import hashlib
import json
import os
import re
import sys
import time
import unicodedata
import uuid
from argparse import Namespace
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

if __package__:
    from . import backup_portal as r1, upgrade_offline as upgrade
    from .site_extraction import extract_site
else:
    import backup_portal as r1
    import upgrade_offline as upgrade
    from site_extraction import extract_site

require = r1.require
UUID = r'[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}'
HEX = r'[a-f0-9]{64}'


def _now():
    return datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')


def _ms(value):
    date = datetime.fromisoformat(value)
    require(date.tzinfo is not None, 'time zone required')
    return round(date.timestamp() * 1000)


def _number(n, minimum=0):
    return type(n) is int and minimum <= n < 2**53


def _sha(raw):
    return hashlib.sha256(raw.encode('utf-8')).hexdigest()


def _json(data):
    return json.dumps(data, sort_keys=True, ensure_ascii=False, separators=(',', ':'), allow_nan=False)


def _load(raw):
    return json.loads(raw, object_pairs_hook=r1.no_duplicates)


def _seal(folder, name, data):
    # No replacement, no reusable success marker on failure. Only this tiny
    # canonical record (without its trailing LF) is pinned by the studio.
    raw = _json(data)
    require(len(raw.encode()) <= 8192, 'record limit')
    target = folder / name
    with target.open('xb') as handle:
        handle.write((raw + '\n').encode())
        handle.flush()
        os.fsync(handle.fileno())
    require(target.read_bytes() == (raw + '\n').encode(), 'record readback failed')
    return _sha(raw)


def _space(args):
    env = os.environ
    require(args.offline_confirmed and env.get('PORTAL_RECOVERY_MODE') == 'isolated-sample'
            and env.get('PORTAL_PROFILE') == 'demo' and env.get('NODE_ENV') != 'production',
            'closed isolated demo required')
    origin = urlsplit(env.get('NEXT_PUBLIC_APP_URL', ''))
    require(origin.scheme in ('http', 'https') and origin.hostname in ('localhost', '127.0.0.1', '::1')
            and not origin.username and not origin.password and not origin.query and not origin.fragment
            and origin.path in ('', '/') and origin.port != 0, 'loopback profile required')
    raw = Path(args.space)
    require(raw.is_absolute() and '..' not in raw.parts and not str(raw).startswith(('//', '\\\\')),
            'local absolute space required')
    space = r1.checked_path(raw)
    r1.distinct(space, upgrade.ROOT)
    require(space != space.parent and space.resolve(strict=True) == space and
            not any(p.name.lower() in ('public', 'htdocs', 'wwwroot') for p in (space, *space.parents)),
            'private space required')
    demo, vault = (r1.checked_path(space / name) for name in ('demo', 'vault'))
    require(demo.is_dir() and vault.is_dir() and not os.path.samefile(demo, vault), 'separate demo and vault required')
    require(Path(env.get('PORTAL_DEMO_DIR', '')) == demo and
            Path(env.get('PORTAL_MEDIA_DIR', '')) == demo / 'private-media', 'wrong demo roots')
    return demo, vault


def _versions():
    env = os.environ
    instance = env.get('PORTAL_RECOVERY_INSTANCE', '')
    release = env.get('PORTAL_RELEASE_SHA', '')
    config = env.get('PORTAL_CONFIG_SHA256', '')
    require(re.fullmatch(UUID, instance) and re.fullmatch('[a-f0-9]{40}', release)
            and re.fullmatch(HEX, config), 'unidentified release or sample')
    return {'instance': instance, 'release': release, 'config': config,
            'lock': r1.hashpath(upgrade.ROOT / 'pnpm-lock.yaml')}


def _schema(db):
    markers = upgrade.manifest_rows(db)
    index = (upgrade.ROOT / 'src' / 'migrations' / 'index.ts').read_text(encoding='utf-8')
    names = re.findall(r"\bname:\s*'(\d{8}_\d{6}_[a-z0-9_]+)'", index)
    require(names and names[0] == upgrade.G0 and names == sorted(set(names)) and
            upgrade.known_history(markers, [(name, 1) for name in names]), 'unrecognized migration history')
    # Preserve all R1 reviewed DDL checks. No schema adoption or migration.
    definition = upgrade.schema(db)
    require(all(kind == 'table' for kind, _ in definition), 'unexpected view or trigger')
    rows = db.execute("""SELECT type,name,tbl_name,sql FROM sqlite_schema
                         WHERE name NOT GLOB 'sqlite_*' ORDER BY type,name""").fetchall()
    return {'migration': names[-1], 'history': _sha('\n'.join(names)), 'schema': _sha(_json(rows))}


def _inspect(folder):
    path = folder / 'portal.sqlite'
    r1.inspect_file(path)
    with closing(r1.sqlite_open(path, True)) as db:
        r1.check_db(db)
        schema = _schema(db)
        roots = {name: folder / name for name in r1.ROOTS}
        layout = r1.source_layout(roots)
        seen = set()
        for name, size, digest in db.execute('SELECT filename,filesize,file_digest FROM media'):
            require(isinstance(name, str) and _number(size), 'invalid media reference')
            r1.segment(name)
            key = unicodedata.normalize('NFC', name).casefold()
            require(key not in seen and len(seen) < r1.MAX_FILES, 'ambiguous media')
            seen.add(key)
            matches = [root / name for kind, root in roots.items() if layout.get(kind + '/' + name)]
            require(matches and all(r1.inspect_file(p).st_size == size for p in matches), 'missing media')
            if digest is not None:
                require(re.fullmatch(HEX, digest) and r1.hashpath(matches[0]) == digest, 'registered digest mismatch')
            if len(matches) == 2:
                require(r1.hashpath(matches[0]) == r1.hashpath(matches[1]), 'ambiguous media bytes')
        private = sum(1 for k, stamp in layout.items() if k.startswith('private-media/') and stamp)
    return {**schema, 'privateFiles': private}


def _source_state(demo):
    db = demo / 'hengyuan-demo.sqlite'
    stamps = {}
    for suffix in ('', '-wal', '-journal'):
        path = r1.checked_path(str(db) + suffix)
        if not suffix or path.exists():
            stamps[suffix] = r1.sig(r1.inspect_file(path))
    return stamps, r1.source_layout({name: demo / name for name in r1.ROOTS})


def _capture(demo, folder, versions):
    state = _source_state(demo)
    # This timestamp is observed at the frozen boundary, never supplied by
    # the browser. Hold every writer closed throughout both media copies.
    captured = _now()
    info = r1.backup(Namespace(db=demo / 'hengyuan-demo.sqlite', offline_confirmed=True,
                              private_media=demo / 'private-media', public_media=demo / 'public-media',
                              out=folder / 'bundle'))
    inventory = _inspect(folder / 'bundle')
    require(state == _source_state(demo), 'source changed during capture')
    return {**versions, **inventory, 'capturedAt': captured, 'manifest': info['manifest_sha256'],
            'files': info['files'], 'bytes': info['bytes']}, state


def _checkpoint(args, demo, vault, versions):
    require(re.fullmatch('[a-zA-Z0-9_-]{1,48}', args.owner) and _number(args.retention_days, 1) and
            all(n is None or _number(n) for n in (args.loss_target_ms, args.duration_target_ms)),
            'invalid policy')
    key = str(uuid.uuid4())
    folder = vault / key
    folder.mkdir(mode=0o700)
    try:
        facts, _ = _capture(demo, folder, versions)
        record = {**facts, 'format': 'qy49-point-v1', 'id': key, 'owner': args.owner,
                  'retentionDays': args.retention_days, 'offsite': args.offsite,
                  'lossTargetMs': args.loss_target_ms, 'durationTargetMs': args.duration_target_ms}
        digest = _seal(folder, 'point.json', record)
    except Exception:
        print(_json({'status': 'failed', 'copyId': key, 'stage': 'snapshot'}), file=sys.stderr)
        raise
    print(_json({'id': key, 'point_sha256': digest, 'manifest_sha256': facts['manifest']}))
    return 0


def _restore(folder, out, facts):
    info = r1.restore(Namespace(backup=folder / 'bundle', out=out, expected_manifest_sha256=facts['manifest']))
    require(info['files'] == facts['files'] and info['bytes'] == facts['bytes'], 'inventory mismatch')
    require(all(facts[k] == v for k, v in _inspect(out).items()), 'restored versions or media differ')


def _point(args, vault, current):
    folder = r1.checked_path(vault / args.point_id)
    path = r1.checked_path(folder / 'point.json')
    r1.inspect_file(path, 8193)
    raw = path.read_bytes().decode('utf-8').removesuffix('\n')
    require(_sha(raw) == args.expected_point_sha256, 'untrusted recovery point')
    point = _load(raw)
    require(_json(point) == raw and point['format'] == 'qy49-point-v1' and point['id'] == args.point_id
            and re.fullmatch(HEX, point['manifest']), 'incorrect point')
    for key in ('instance', 'release', 'config', 'lock', 'migration', 'history', 'schema'):
        require(current[key] == point[key], 'incompatible recovery point')
    return folder, point


def _problem(error):
    if isinstance(error, FileNotFoundError):
        return 'missing'
    if not isinstance(error, ValueError):
        return 'unknown'
    reason = str(error)
    if reason in ('missing media', 'missing or unexpected entries', 'unexpected backup inventory', 'missing media root'):
        return 'missing'
    if reason in ('untrusted recovery point', 'manifest digest mismatch', 'content digest or size mismatch',
                  'registered digest mismatch', 'ambiguous media bytes', 'inventory mismatch'):
        return 'digest'
    if reason in ('incompatible recovery point', 'unrecognized migration history') or reason.startswith('R1_'):
        return 'version'
    if reason in ('expired approval or clock conflict', 'window is no longer current', 'approval scope mismatch',
                  'authority changed', 'active operator and site authority required', 'missing account'):
        return 'approval'
    if reason in ('frozen source or version changed', 'source changed during capture') or 'stop all writers' in reason:
        return 'writers'
    return 'unknown'


def _binding(facts, site, transfer, digest):
    return _sha('\n'.join(['qy49-v1', facts['instance'], site, str(transfer), digest, facts['release'],
                           facts['config'], facts['lock'], facts['history'], facts['schema']]))


def _authority(db, actor, duty, site, at):
    uid = actor['actorId']
    require(isinstance(uid, str) and re.fullmatch('[1-9][0-9]{0,15}', uid)
            and _number(actor['policyVersion'], 1), 'invalid actor')
    row = db.execute("""SELECT p.policy FROM account_policies p JOIN users u ON CAST(u.id AS TEXT)=p.user_key
                        WHERE p.user_key=?""", (uid,)).fetchone()
    require(row, 'missing account')
    policy = _load(row[0])
    grants = policy['grants']
    require(policy['frozen'] is False and _number(policy['version'], 1) and
            policy['version'] == actor['policyVersion'] and isinstance(grants, list)
            and len(set(g['id'] for g in grants)) == len(grants), 'authority changed')
    platform = configure = False
    for grant in grants:
        if 'expiresAt' in grant and _ms(grant['expiresAt']) <= at:
            continue
        if 'objectId' in grant or 'locale' in grant:
            continue
        if grant['duty'] == duty and grant['actions'] == [duty] and not {'site', 'resource'} & grant.keys():
            platform = True
        if (grant['duty'] == 'site_admin' and grant.get('site') == int(site)
                and grant.get('resource', 'sites') == 'sites' and isinstance(grant['actions'], list)
                and 'configure' in grant['actions']):
            configure = True
    require(platform and configure, 'active operator and site authority required')


def _approval(restored, args, facts, report):
    site = args.site
    now = _ms(_now())
    with closing(r1.sqlite_open(restored / 'portal.sqlite', True)) as db:
        db.execute('PRAGMA trusted_schema=OFF')
        transfer, revision = db.execute("""SELECT
            COALESCE((SELECT MAX(id) FROM builder_events WHERE site_id=? AND object_kind='site'
                      AND action='transfer' AND outcome='success'),0),
            COALESCE((SELECT revision FROM builder_revisions WHERE object_key=?),1)""",
            (site, 'site/' + site)).fetchone()
        require(_number(transfer) and _number(revision, 1), 'invalid current revision')
        binding = _binding(facts, site, transfer, args.expected_point_sha256)
        report.update(transfer=transfer, binding=binding)
        rows = db.execute("""SELECT e.id,e.action,e.actor_id,e.time,e.details,e.outcome,e.object_id,
                              e.from_rev,e.to_rev,r.state,r.step,r.operation,r.site_id,r.result_ids
            FROM builder_events e LEFT JOIN builder_requests r
            ON r.actor_request=e.actor_id||'/'||e.request_id AND r.actor_id=e.actor_id AND r.request_id=e.request_id
            WHERE e.site_id=? AND e.object_kind='continuity' ORDER BY e.id DESC LIMIT 3""", (site,)).fetchall()
        require(len(rows) == 3 and str(rows[0][0]) == args.window, 'window is no longer current')
        actors = {}
        prior_time = 0
        expiry = None
        for row, (action, role, duty) in zip(reversed(rows), (
                ('request', 'applicant', 'recovery'), ('approve', 'approver', 'recovery'),
                ('window', 'operator', 'environment')), strict=True):
            event, verb, actor, when, raw, outcome, obj, old, new, state, step, operation, tenant, result = row
            require(verb == 'continuity-' + action and obj == site and outcome == 'success' and old == new == revision
                    and tenant == site and operation == 'sites/' + site + '/continuity' and state == 'ready'
                    and step == 'complete', 'incomplete approval chain')
            details = _load(raw)
            receipt = _load(result)
            require(receipt['eventId'] == str(event) and receipt['action'] == action and receipt['siteId'] == site,
                    'receipt mismatch')
            stamp = _ms(when)
            if expiry is None:
                expiry = _ms(details['expiresAt'])
                require(stamp < expiry <= stamp + 3600000, 'invalid authorization lifetime')
            require(prior_time <= stamp <= _ms(facts['capturedAt']) <= now < expiry and
                    _ms(details['expiresAt']) == expiry, 'expired approval or clock conflict')
            prior_time = stamp
            require(details['siteId'] == site and details['transfer'] == transfer and details['revision'] == revision
                    and details['digest'] == args.expected_point_sha256 and details['binding'] == binding,
                    'approval scope mismatch')
            actors[role] = details[role]
            require(actors[role]['actorId'] == actor and all(details[k] == v for k, v in actors.items()),
                    'decision author mismatch')
            _authority(db, actors[role], duty, site, now)
        require(actors['applicant']['actorId'] != actors['approver']['actorId'], 'separate approval required')


def _extract(args, demo, vault, versions):
    require(re.fullmatch(UUID, args.point_id) and re.fullmatch(HEX, args.expected_point_sha256)
            and all(re.fullmatch('[1-9][0-9]{0,15}', key) and _number(int(key), 1)
                    for key in (args.site, args.window)), 'invalid scope')
    # A given approval has one write-once destination. Concurrent execution,
    # replay and reuse after failure all stop before opening the source.
    run = vault / ('run-' + versions['instance'] + '-' + args.site + '-' + args.window)
    run.mkdir(mode=0o700)
    started = time.monotonic_ns()
    report = {'format': 'qy49-result-v1', 'siteId': args.site, 'window': args.window,
              'copyId': str(uuid.uuid4()), 'point': args.expected_point_sha256,
              'startedAt': _now(), 'status': 'failed', 'stage': 'snapshot'}
    try:
        current, frozen = _capture(demo, run, versions)
        _seal(run, 'current.json', current)
        latest = run / 'current'
        _restore(run, latest, current)
        report['stage'] = 'authorization'
        _approval(latest, args, current, report)
        report['stage'] = 'point'
        folder, point = _point(args, vault, current)
        loss = _ms(current['capturedAt']) - _ms(point['capturedAt'])
        require(loss >= 0, 'clock conflict')
        old = run / 'point'
        _restore(folder, old, point)
        report['stage'] = 'extraction'
        package = run / 'incomplete'
        summary = extract_site(old, latest, package, int(args.site), report['transfer'])
        report['stage'] = 'readback'
        require(_number(summary['objects'], 1) and _number(summary['files']) and
                summary['other_sites_before'] == summary['other_sites_after'] and
                re.fullmatch(HEX, summary['other_sites_before']) and
                r1.hashpath(package / 'candidate.json') == summary['candidate_sha256'],
                'candidate readback failed')
        _approval(latest, args, current, report)
        require(_source_state(demo) == frozen and _versions() == versions and
                report['startedAt'] <= current['capturedAt'] <= _now(), 'frozen source or version changed')
        r1.publish(package, run / 'site')
        report.update(status='extracted', currentAt=current['capturedAt'], lossMs=loss,
                      currentManifest=current['manifest'], pointManifest=point['manifest'],
                      candidate=summary['candidate_sha256'], objects=summary['objects'], files=summary['files'],
                      excluded=summary['excluded'], othersUnchanged=True,
                      before=summary['other_sites_before'], after=summary['other_sites_after'])
    except Exception as error:
        # The private run, current snapshot and any partial candidate remain
        # quarantined. No exception text, media paths or user fields leave it.
        report.update(status='failed', problem=_problem(error))
    report.update(finishedAt=_now(), elapsedMs=(time.monotonic_ns() - started) // 1_000_000)
    if report['finishedAt'] < report['startedAt']:
        report['status'] = 'failed'
    digest = _seal(run, 'result.json', report)
    print(_json({'copyId': report['copyId'], 'status': report['status'], 'stage': report['stage'],
                 'problem': report.get('problem'),
                 'result_sha256': digest}))
    return 0 if report['status'] == 'extracted' else 2


def run(args):
    try:
        demo, vault = _space(args)
        versions = _versions()
        if args.command == 'checkpoint':
            return _checkpoint(args, demo, vault, versions)
        require(args.command == 'extract-site', 'unsupported operation')
        return _extract(args, demo, vault, versions)
    except Exception:
        print('隔离操作未完成。请核对环境、停写声明、清单和全新目标，保留已有副本。', file=sys.stderr)
        return 2
