"""E1 Linux/Ubuntu isolated harness. Only fresh temporary DBs, no caller target."""
import csv
import hashlib
import json
import os
import platform
import re
import secrets
import socket
import sqlite3
import subprocess
import sys
import tempfile
import time
from contextlib import closing, contextmanager
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
HERE = Path(__file__).resolve().parent
PLAN = ROOT / 'docs/v2/plan/data/source-baseline.csv'
OBJECTS = ['42986fe4492adc93e0c3675567c6886c4b1fd1cd', 'a758c31a80fba4b0ed85766bf29db1068b06bb8c']
TMP = Path(tempfile.gettempdir()).resolve()


def require(condition, message):
    if not condition:
        raise AssertionError(message)


def sha(file):
    with file.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def save(name, value):
    with (report / name).open('x') as f:
        json.dump(value, f, ensure_ascii=False, indent=2)


def git(*args):
    return subprocess.check_output(['git', '--no-optional-locks', *args], cwd=ROOT, text=True).strip()


def snapshot(label):
    with PLAN.open(encoding='utf-8-sig') as f:
        rows = list(csv.reader(f))[1:]
    require(len(rows) == len({r[1] for r in rows}) == 79, 'expected 79 distinct baseline files')
    items = {}
    for _, path, expected in rows:
        target = ROOT / path
        require(target.resolve().is_relative_to(ROOT) and not target.is_symlink(), 'foreign path')
        items[path] = dict(expected=expected, actual=git('hash-object', '--', path) if target.is_file() else None)
    data = dict(head=git('rev-parse', 'HEAD'), branch=git('branch', '--show-current'),
                status=git('status', '--porcelain=v1', '--untracked-files=all'),
                trackedDiff=hashlib.sha256(subprocess.check_output(
                    ['git', '--no-optional-locks', 'diff', '--binary', 'HEAD'], cwd=ROOT)).hexdigest(),
                protected=items, drift=[k for k,v in items.items() if v['expected'] != v['actual']],
                history={oid: subprocess.run(['git', 'cat-file', '-e', oid + '^{commit}'],
                                             cwd=ROOT, stderr=subprocess.DEVNULL).returncode == 0 for oid in OBJECTS})
    save(label + '-git.json', data)
    if label == 'after':
        require(data == json.loads((report / 'before-git.json').read_text()), 'protected worktree changed')
    return data


def now():
    return datetime.now(timezone.utc).isoformat()


def command(label, args, env, expected=0, marker='', secret_input=None, redact=()):
    start = now()
    p = subprocess.run(args, env=env, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                       timeout=650, text=True, input=secret_input)
    output = p.stdout
    for key in ('PAYLOAD_SECRET', 'PORTAL_DEMO_ADMIN_PASSWORD'):
        if env.get(key):
            output = output.replace(env[key], '<redacted>')
    for secret in redact:
        output = output.replace(secret, '<redacted>')
    (report / (label + '.log')).write_text(output)
    name = label + '.exit.json'
    save(name, dict(start=start, end=now(), command=[str(a).replace(str(work), '<temp>') for a in args],
                    exit=p.returncode, expected=expected, marker=marker, markerFound=marker in output))
    receipt = json.loads((report / name).read_text())
    require(receipt['exit'] == expected and receipt['markerFound'], 'inspect ' + name)
    return output


def versions():
    result = dict(platform=platform.platform(), python=platform.python_version(), sqlite=sqlite3.sqlite_version)
    for tool in ('node','pnpm'):
        result[tool] = command('version-' + tool, [tool, '--version'], os.environ).strip()
    save('versions.json', result)
    require(result['node'] == 'v24.22.3' and result['pnpm'] == '11.25.0', 'reference toolchain required')
    require(sys.version_info >= (3,12), 'Python 3.12+ required')


def fixture(name, demo=False):
    folder = work / name
    folder.mkdir(mode=0o700)
    db = folder / ('hengyuan-demo.sqlite' if demo else 'blank.sqlite')
    require(not os.path.lexists(db), 'refuse existing database')
    env = dict(os.environ, PORTAL_PROFILE='demo' if demo else 'production',
               NODE_ENV='development' if demo else 'production', DATABASE_URI=db.as_uri(),
               PAYLOAD_SECRET=secrets.token_hex(40), NEXT_PUBLIC_APP_URL='http://127.0.0.1:3000',
               PORTAL_MEDIA_DIR=str(folder/'media'))
    if demo:
        env.update(PORTAL_DEMO_DIR=str(folder), PORTAL_DEMO_ADMIN_PASSWORD=secrets.token_hex(24))
        command(name, ['node','--import','tsx','src/seed.ts'], env, marker='PORTAL_DEMO_COMPLETE')
        demo_password = env.pop('PORTAL_DEMO_ADMIN_PASSWORD')
    else:
        command(name, ['node','--import','tsx','scripts/init-production.ts'], env, marker='PORTAL_INIT_COMPLETE')
    require(db.is_file() and not db.is_symlink() and db.stat().st_nlink == 1, 'bad fixture')
    env['NODE_ENV'] = 'production'
    if demo:
        return db, env, demo_password
    return db, env


@contextmanager
def read(db):
    require(db.resolve().is_relative_to(work) and db.is_file() and not db.is_symlink(), 'foreign database')
    with closing(sqlite3.connect(db.as_uri() + '?mode=ro', uri=True)) as c:
        c.execute('PRAGMA query_only=ON')
        yield c


def empty():
    for name in ['blank-a', 'blank-b']:
        db, env = fixture(name)
        with read(db) as c:
            rows = {t:c.execute('SELECT count(*) FROM ' + t).fetchone()[0] for t in ['users','sites','pages']}
        before = sha(db)
        try:
            command(name + '-retry', ['node','--import','tsx','scripts/init-production.ts'], env,
                    expected=1, marker='PORTAL_INIT_DATABASE_EXISTS')
        finally:
            save(name + '-counts.json', dict(counts=rows, before=before, after=sha(db)))
        require(not any(rows.values()) and before == sha(db), 'nonempty or changed DB')


def sample(name):
    db, env, demo_password = fixture(name, True)
    with read(db) as c:
        sites = c.execute('SELECT slug,site_status,_status,theme FROM sites ORDER BY slug').fetchall()
        products = c.execute('SELECT s.slug,p.slug FROM products p JOIN sites s ON p.site_id=s.id ORDER BY 1').fetchall()
        pages = c.execute('SELECT s.slug,p.slug FROM pages p JOIN sites s ON p.site_id=s.id ORDER BY 1').fetchall()
    save(name + '-seed.json', dict(sites=sites, products=products, pages=pages, sha256=sha(db)))
    slugs = ['g0-carbon','g0-materials']
    require([s[0] for s in sites] == slugs and all(s[1:3] == ('active','published') for s in sites),
            'unexpected demo sites or status')
    require(products == [(s,'g0-sample') for s in slugs] and pages == [(s,'home') for s in slugs],
            'unexpected seed paths')
    return db, env, demo_password


def enrich(name, db, env, demo_password):
    base = sha(db)
    folder = work / name
    folder.mkdir(mode=0o700)
    target = folder / 'hengyuan-demo.sqlite'
    with read(db) as c, closing(sqlite3.connect(target.as_uri() + '?mode=rwc', uri=True)) as dest:
        c.backup(dest)
    local = dict(env, PORTAL_DEMO_DIR=str(folder), PORTAL_MEDIA_DIR=str(folder/'media'),
                 DATABASE_URI=target.as_uri(), E01_COPY_SHA=sha(target))
    if name == 'z2':
        command('source-pdf', ['python','-B','tests/t1/make-pdf.py', str(folder)], local)
    command(name + '-factory', ['node','--import','tsx',str(HERE/'copy.mjs'), name],
            dict(local, PORTAL_DEMO_ADMIN_PASSWORD=demo_password),
            marker='E01_COPY_DONE')
    require(base == sha(db), 'seed was modified')
    save(name + '-sample.json', json.loads((folder/'summary.json').read_text()))
    return target, local


def compatibility():
    original, env, demo_password = sample('z2-base')
    db, _ = enrich('z2', original, env, demo_password)
    names = re.findall(r"""\bname:\s*['"]([^'"]+)['"]""", (ROOT/'src/migrations/index.ts').read_text())
    with read(db) as c:
        installed = [r[0] for r in c.execute('SELECT name FROM payload_migrations ORDER BY id')]
        broken = c.execute('PRAGMA foreign_key_check').fetchall()
        versions = c.execute('SELECT count(*) FROM _pages_v').fetchone()[0]
    save('ledger.json', dict(registered=names, installed=installed, brokenFK=broken, versions=versions))
    require(len(names) >= 3 and names == installed and not broken and versions > 0, 'ledger or references')
    for n in range(1, len(names)+1):
        folder = work / f'prefix-{n}'
        folder.mkdir()
        file = folder / 'fresh.sqlite'
        file.touch(mode=0o600, exist_ok=False)
        local = dict(env, DATABASE_URI=file.as_uri(), PORTAL_R1_MIGRATION_COPY=str(file),
                     PORTAL_PROFILE='production', PORTAL_MEDIA_DIR=str(folder/'media'))
        local.pop('PORTAL_DEMO_DIR')
        command('prefix-' + str(n), ['node','--import','tsx','scripts/r1/migrate-copy.ts', f'prefix:{n}'], local)
        with read(file) as c:
            markers = [r[0] for r in c.execute('SELECT name FROM payload_migrations ORDER BY id')]
            require(markers == names[:n] and not c.execute('PRAGMA foreign_key_check').fetchall(),
                    f'unexpected prefix {n}')
    history = json.loads((report/'before-git.json').read_text())['history']
    require(all(history.values()), 'missing old Git object; historical restore blocked (separate R1 receipt)')


@contextmanager
def serve(db, env, label=None):
    label = label or case
    require((ROOT/'.next/BUILD_ID').read_text().strip(), 'current G0 build required')
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    origin = f'http://127.0.0.1:{port}'
    counts = db.parent/'counts.jsonl'
    local = dict(env, NEXT_PUBLIC_APP_URL=origin, E01_COUNTS=str(counts))
    args = ['node','--require',str(HERE/'queries.cjs'),'node_modules/next/dist/bin/next',
            'start','-H','127.0.0.1','-p',str(port)]
    log = db.parent/(label + '-next.log')
    start = now()
    with log.open('x') as output:
        server = subprocess.Popen(args, cwd=ROOT, env=local, stdout=output, stderr=subprocess.STDOUT)
        try:
            for _ in range(240):
                require(server.poll() is None, 'server exited early')
                if 'Ready in' in log.read_text():
                    break
                time.sleep(.25)
            else:
                raise TimeoutError('loopback server')
            yield origin, counts
            require(server.poll() is None, 'server stopped')
        finally:
            if server.poll() is None:
                server.terminate()
            try:
                server.wait(timeout=15)
            except subprocess.TimeoutExpired:
                server.kill()
                server.wait()
            save(label + '-server.json', dict(command='next start -H 127.0.0.1', start=start, end=now(),
                 exit=server.returncode, build=(ROOT/'.next/BUILD_ID').read_text().strip()))
            (report/(label+'-server.log')).write_text(log.read_text().replace(local['PAYLOAD_SECRET'], '<redacted>'))


def screens(mode):
    import browser
    head = git('rev-parse', 'HEAD')
    if mode == 'account':
        db, env = fixture('first')
        with serve(db, env, 'T01-3-denied') as (origin, counts):
            browser.capture('account-denied', origin, report, counts, head)
        with read(db) as c:
            roles_before = c.execute('SELECT role FROM users').fetchall()
        save('denied-roles.json', roles_before)
        require(roles_before == [], 'anonymous setup must leave the users table empty')

        # Local tool only, privately piped into a stopped synthetic database.
        account = dict(email='local-e01@example.invalid', displayName='隔离候选管理员',
                       password=secrets.token_hex(32))
        create = ['node','--import','tsx','scripts/init-first-admin.ts']
        command('local-first', create, env, marker='PORTAL_INITIAL_ADMIN_CREATED',
                secret_input=json.dumps(account), redact=(account['password'],))
        command('local-first-repeat', create, env, expected=1, marker='PORTAL_INITIAL_ADMIN_REFUSED',
                secret_input=json.dumps(account), redact=(account['password'],))
        with serve(db, env, 'T01-3-local') as (origin, counts):
            role = browser.capture('account-local', origin, report, counts, head, account)
        with read(db) as c:
            roles = c.execute('SELECT role FROM users').fetchall()
        save('persisted-roles.json', roles)
        require(roles == [(role,)] == [('super_admin',)], 'first-user DB and session roles differ')
    else:
        db, env, demo_password = sample(mode + '-base')
        if mode == 'perf':
            db, env = enrich('about', db, env, demo_password)
        with serve(db, env) as (origin, counts):
            browser.capture(mode, origin, report, counts, head)


if __name__ == '__main__':
    os.umask(0o077)
    case, output = sys.argv[1:]
    report = Path(output).resolve(strict=True)
    require(report.parent == TMP and report.name.startswith('hy-e01-report-')
            and report.stat().st_mode & 0o077 == 0 and report.stat().st_uid == os.getuid()
            and not report.is_relative_to(ROOT), 'require external private evidence')
    require(ROOT == Path.cwd() and not any(p.name != '.env.example' for p in ROOT.glob('.env*')),
            'isolated checkout without dotenv files required')
    require(os.environ.pop('NODE_ENV', None) == 'test', 'E1 test launcher required')
    require(not any(k.startswith(('PORTAL_', 'PAYLOAD_', 'E01_', 'NEXT_PUBLIC_')) or k in
                    ['DATABASE_URI','NODE_OPTIONS','NODE_ENV'] for k in os.environ), 'unexpected inherited config')
    with tempfile.TemporaryDirectory(prefix='hy-e01-') as temp:
        work = Path(temp).resolve()
        if case == 'before':
            snapshot(case)
            versions()
        elif case == 'after':
            snapshot(case)
        else:
            {'T01-1': empty, 'T01-2': lambda: screens('routes'), 'T01-3': lambda: screens('account'),
             'T01-4': compatibility, 'T01-5': lambda: screens('perf')}[case]()
