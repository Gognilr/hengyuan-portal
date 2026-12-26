"""Real Playwright sessions, not manual approvals or physical-device evidence."""
import json
import re
import secrets
from importlib.metadata import version
from statistics import median
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

VIEWS = [(1440, 900), (390, 844)]
SITES = {
    'g0-carbon': {'zh': ('G0 碳材试验站', 'G0 碳材试验样品'), 'en': ('G0 Carbon Test Site', 'G0 Carbon Test Product')},
    'g0-materials': {'zh': ('G0 材料隔离站', 'G0 材料试验样品'), 'en': ('G0 Materials Isolation Site', 'G0 Materials Test Product')},
}
PAGES = {'home':'', 'article':'/about', 'list':'/products', 'detail':'/products/g0-sample'}


def check(ok, message):
    if not ok:
        raise AssertionError(message)


def write(folder, name, obj):
    with (folder / name).open('x') as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)


def fresh(browser, origin, size, token=None):
    context = browser.new_context(viewport={'width':size[0], 'height':size[1]}, service_workers='block',
                                  locale='zh-CN', timezone_id='UTC',
                                  extra_http_headers={'x-e01-measure':token} if token else {})
    context.route('**/*', lambda route: route.continue_() if route.request.url.startswith(origin+'/')
                  else route.abort())
    page = context.new_page()
    page.set_default_timeout(30000)
    return page


def routes(browser, origin, out):
    results = []
    for slug, names in SITES.items():
        for lang, pair in names.items():
            for index, path in enumerate(['', '/products/g0-sample']):
                # Each viewport has a fresh anonymous session; desktop revisited separately.
                for i, size in enumerate([*VIEWS, VIEWS[0]]):
                    p = fresh(browser, origin, size)
                    url = '/sites/' + slug + path + '?lang=' + lang
                    response = p.goto(origin + url)
                    title = p.title()
                    name = f'{slug}-{index}-{lang}-{i}.png'
                    p.screenshot(path=out/name)
                    results.append(dict(route=url, title=title, http=response.status, width=size[0],
                                        htmlLang=p.locator('html').get_attribute('lang'), screenshot=name,
                                        matches=pair[index] in title and p.url == origin + url))
                    p.context.close()
    write(out, 'routes.json', results)
    check(len(results) == 24 and all(r['matches'] and r['http'] == 200 for r in results),
          'missing route, wrong locale or site title')


def historical_account(browser, origin, out):
    page = fresh(browser, origin, VIEWS[0])
    page.goto(origin+'/admin')
    first = page.locator('#field-confirm-password')
    first.wait_for(state='visible')
    page.screenshot(path=out/'first-empty.png')
    role_field = page.locator('#field-role')
    write(out, 'entrance.json', {'route': urlsplit(page.url).path, 'visible':first.is_visible(),
          'roleSelectorVisible':role_field.is_visible(),
          'roleDisplay':role_field.inner_text() if role_field.is_visible() else None})
    password = secrets.token_hex(24)
    page.locator('#field-email').fill('first-e01@example.invalid')
    page.locator('#field-displayName').fill('合成首人')
    page.locator('#field-password').fill(password)
    first.fill(password)
    # Leave both role and tenant scope untouched.
    with page.expect_response(lambda r: urlsplit(r.url).path == '/api/users/first-register'
                              and r.request.method == 'POST') as event:
        page.locator('form button[type=submit]').last.click()
    registered = event.value
    check(registered.ok, 'first registration HTTP ' + str(registered.status))
    return account_permissions(page, origin, out, registered.status, 'first.json', 'firstStatus')


def account_permissions(page, origin, out, response_status, filename, status_key='loginStatus'):
    page.wait_for_url(origin + '/admin', wait_until='domcontentloaded')
    me = page.request.get(origin+'/api/users/me', max_redirects=0)
    access = page.request.get(origin+'/api/access', max_redirects=0)
    accounts = page.request.get(origin+'/api/account-access', max_redirects=0)
    check(me.ok and access.ok and accounts.status == 200, 'authenticated permissions missing')
    user = me.json()['user']
    directory = accounts.json()
    check(user['id'] == directory['actorId'] and directory['manage'] is True
          and directory['security'] is True, 'account management session does not match login')
    check(directory['strong'] == 'unconfigured', 'fresh installation misreports strong verification')
    check(not user.get('role') and not user.get('sites'), 'legacy fields exposed in session')
    owner, = directory['accounts']
    check(owner['id'] == user['id'] and owner['version'] == 0 and owner['frozen'] is False,
          'first administrator missing or not in legacy mode')
    role = owner['legacyRole']
    grants = owner['grants']
    sites = {g['site'] for g in grants if 'site' in g}
    check(not sites and not directory['sites'] and sorted(a for g in grants for a in g['actions']) ==
          ['accounts', 'assistant', 'directory', 'security', 'site.create', 'site.lifecycle'],
          'unexpected initial platform or site assignments')
    policy = access.json()['collections']
    check(isinstance(policy, dict) and 'users' in policy, 'missing permission response')
    # Payload 3.94 sanitizePermissions removes denied operations. Missing is never allowed.
    def operation(name, op):
        item = policy.get(name, {})
        raw = item if isinstance(item, bool) else item.get(op, False)
        if isinstance(raw, bool):
            return raw
        if isinstance(raw, dict) and isinstance(raw.get('permission'), bool):
            return 'scoped' if raw['permission'] and 'where' in raw else raw['permission']
        return None
    summary = {name:{op:operation(name,op) for op in ['create','read','update','delete']}
               for name in ['users','sites','pages']}
    write(out, filename, dict(role=role, scopeCount=len(sites),
                              permissions=summary, **{status_key: response_status}))
    check(role and all(isinstance(v.get('create'),bool) for v in summary.values()),
          'incomplete permissions')
    check(summary['users'] == dict(create=True, read=True, update='scoped', delete=False)
          and summary['sites']['create'] is True and summary['sites']['read'] is False
          and summary['sites']['update'] is False and all(v is False for v in summary['pages'].values()),
          'platform account permissions out of scope')
    page.context.close()
    return role


def registration_refused(browser, origin, out):
    page = fresh(browser, origin, VIEWS[0])
    page.goto(origin+'/admin')
    first = page.locator('#field-confirm-password')
    page.screenshot(path=out/'first-empty.png')
    role_field = page.locator('#field-role')
    write(out, 'entrance.json', {'route': urlsplit(page.url).path, 'visible':first.is_visible(),
          'roleSelectorVisible':role_field.is_visible(),
          'roleDisplay':role_field.inner_text() if role_field.is_visible() else None})
    password = secrets.token_hex(24)
    # Exercise the exact historical endpoint even if the empty-site UI hides
    # the form. A validation failure or unavailable service is not accepted.
    denied = page.request.post(origin+'/api/users/first-register', data={
        'email':'anonymous-e01@example.invalid','displayName':'拒绝样例','password':password,
        'confirmPassword':password}, max_redirects=0)
    check(denied.status == 403, 'anonymous first registration must be rejected, HTTP ' + str(denied.status))
    me = page.request.get(origin+'/api/users/me', max_redirects=0)
    check(me.status in (401, 403) or (me.ok and me.json().get('user') is None),
          'denied setup unexpectedly created an authenticated session')
    accounts = page.request.get(origin+'/api/account-access', max_redirects=0)
    check(accounts.status == 401 and 'accounts' not in accounts.json(), 'anonymous account directory')
    write(out, 'registration-denial.json', dict(status=denied.status, meStatus=me.status, authenticated=False))
    page.context.close()


def local_login(browser, origin, out, account):
    page = fresh(browser, origin, VIEWS[0])
    page.goto(origin+'/admin/login')
    login = page.request.post(origin+'/api/users/login', data={
        'email':account['email'], 'password':account['password']}, max_redirects=0)
    check(login.ok, 'local account login failed, HTTP ' + str(login.status))
    page.goto(origin+'/admin')
    role = account_permissions(page, origin, out, login.status, 'local-account.json')
    check(role == 'super_admin', 'the local account must be the actual authenticated platform administrator')
    return role


def measure(browser, origin, out, counts, size, kind, index):
    token = 'e01-' + secrets.token_hex(12)
    p = fresh(browser, origin, size, token)
    cdp = p.context.new_cdp_session(p)
    cdp.send('Network.enable')
    cdp.send('Network.setCacheDisabled', {'cacheDisabled':True})
    cdp.send('Emulation.setCPUThrottlingRate', {'rate':4})
    cdp.send('Network.emulateNetworkConditions', {'offline':False, 'latency':100,
             'downloadThroughput':1250000, 'uploadThroughput':250000})
    types, lengths = {}, {}

    def received(e):
        types[e['requestId']] = e['type']

    def finished(e):
        lengths[e['requestId']] = e['encodedDataLength']

    cdp.on('Network.responseReceived', received)
    cdp.on('Network.loadingFinished', finished)
    path = '/sites/g0-carbon' + PAGES[kind] + '?lang=zh'
    r = p.goto(origin + path, wait_until='networkidle', timeout=90000)
    check(r.status == 200 and p.url == origin + path, 'page failed: ' + path)
    if kind == 'article':
        check('图文基线' in p.locator('main').inner_text(), 'missing pure article')
    duration = p.evaluate("performance.getEntriesByType('navigation')[0].loadEventEnd")
    if index == 1:
        p.screenshot(path=out/f'{kind}-{size[0]}.png')
    receipt = r.header_value('x-e01-receipt') or ''
    check(re.fullmatch(r'[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}', receipt),
          f'missing server receipt for {kind}/{size[0]}/{index}')
    attempts = [row for row in map(json.loads, counts.read_text().splitlines()) if row['id'] == token]
    matching = [row for row in attempts if row.get('receipt') == receipt]
    check(len(matching) == 1 and matching[0]['status'] == r.status and matching[0]['reads'] > 0,
          f'server SQL telemetry missing for {kind}/{size[0]}/{index}: '
          f'{len(attempts)} completed attempts, {len(matching)} matching receipts')
    resources = {key:[lengths[i] for i,v in types.items() if v == key]
                 for key in ['Document','Script','Image']}
    check(duration > 0 and sum(resources['Document']) > 0 and sum(resources['Script']) > 0,
          'incomplete browser telemetry')
    p.context.close()
    return dict(page=kind, route=path, width=size[0], iteration=index, loadMs=duration,
                htmlBytes=sum(resources['Document']), jsBytes=sum(resources['Script']),
                imageBytes=sum(resources['Image']), largestImageBytes=max(resources['Image'], default=0),
                reads=matching[0]['reads'], productReads=matching[0]['productReads'],
                completedAttempts=len(attempts))


def performance(browser, origin, out, counts, environment):
    aggregate = []
    with (out/'measurements.jsonl').open('x') as f:
        for size in VIEWS:
            for kind in PAGES:
                samples = []
                for i in range(1,6):
                    result = measure(browser, origin, out, counts, size, kind, i)
                    f.write(json.dumps(dict(**environment, **result)) + '\n')
                    f.flush()
                    samples.append(result)
                summary = {}
                for key in ['loadMs','htmlBytes','jsBytes','imageBytes','largestImageBytes','reads','productReads']:
                    values = [r[key] for r in samples]
                    summary[key] = {'median':median(values), 'worst':max(values)}
                aggregate.append(dict(page=kind, width=size[0], n=len(samples), stats=summary))
    check(len(aggregate)==8, 'incomplete viewport matrix')
    write(out, 'summary.json', aggregate)


def capture(mode, origin, out, counts, head, account=None):
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        try:
            info = dict(commit=head, browser=browser.version, playwright=version('playwright'))
            write(out, mode+'-browser.json', info)
            check(info['playwright'] == '1.62.0', 'reference Playwright required')
            if mode == 'account-denied':
                registration_refused(browser, origin, out)
            elif mode == 'account-local':
                return local_login(browser, origin, out, account)
            elif mode == 'routes':
                routes(browser, origin, out)
            else:
                performance(browser, origin, out, counts, info)
        finally:
            browser.close()
