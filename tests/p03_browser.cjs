const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const path = require('node:path');
const { chromium } = require('playwright-core');

const args = process.argv.slice(2);
const out = args[0];
let expectedHytclPort = process.env.HYTCL_PORT || '';
let expectedVerifyPort = process.env.VERIFY_PORT || '';
for (let i = 1; i < args.length; i++) {
    if (args[i] === '--hytcl-port' && args[i + 1]) expectedHytclPort = args[++i];
    else if (args[i] === '--verify-port' && args[i + 1]) expectedVerifyPort = args[++i];
}
const fixture = JSON.parse(readFileSync(path.join(out, 'fixture.json'), 'utf8'));
const { origin, other } = fixture;
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
assert.match(other, /^http:\/\/127\.0\.0\.1:\d+$/);
if (expectedHytclPort) assert.equal(origin, `http://127.0.0.1:${expectedHytclPort}`);
if (expectedVerifyPort) assert.equal(other, `http://127.0.0.1:${expectedVerifyPort}`);
const password = 'p03-fictional-local-password';
const metaKey = '_hg_material_details';
const admin = '/wp/wp-admin/';
const edit = (id) => admin + 'post.php?action=edit&post=' + id;
const list = (type) => admin + 'edit.php?post_type=' + type;

async function session(browser, site, login, viewport, action, secret = password) {
    const context = await browser.newContext({ viewport });
    await context.route('**/*', (route) => {
        const url = new URL(route.request().url());
        return url.origin === site || !['http:', 'https:'].includes(url.protocol)
            ? route.continue() : route.abort();
    });
    try {
        const page = await context.newPage();
        await page.goto(site + '/wp/wp-login.php');
        await page.locator('#user_login').fill(login);
        await page.locator('#user_pass').fill(secret);
        await page.locator('#wp-submit').click();
        assert.ok([admin, admin + 'profile.php'].includes(new URL(page.url()).pathname), page.url());
        const nonce = await page.request.get(site + admin + 'admin-ajax.php?action=rest-nonce');
        assert.equal(nonce.status(), 200);
        const token = await nonce.text();
        assert.match(token, /^[a-z0-9]{10}$/);
        const rest = (method, route, data) => page.request.fetch(site + '/wp-json/wp/v2/' + route, {
            method, headers: { 'X-WP-Nonce': token }, data,
        });
        await action(page, rest);
    } finally {
        await context.close();
    }
}

async function hasMenus(page, site, visible, hidden) {
    await page.goto(site + admin);
    for (const href of visible) {
        assert.equal(await page.locator('#adminmenu a[href="' + href + '"]').count() > 0, true, href);
    }
    for (const href of hidden) {
        assert.equal(await page.locator('#adminmenu a[href="' + href + '"]').count(), 0, href);
    }
}

async function http(response, status) {
    assert.equal(response.status(), status,
        response.status() === status ? response.url() : (await response.text()).slice(0, 1200));
    return response;
}

async function main() {
    const browser = await chromium.launch({ channel: 'msedge', headless: true });
    const desktop = { width: 1440, height: 1000 };
    const run = Date.now();
    console.log('Edge ' + browser.version());
    let newsId, revisionId;
    try {
        await session(browser, origin, 'p03-editor', desktop, async (page, rest) => {
            await hasMenus(page, origin, [
                'edit.php?post_type=hg_news', 'edit.php?post_type=hg_product',
                'edit.php?post_type=hg_application', 'edit.php?post_type=hg_disclosure', 'upload.php',
            ], ['edit.php', 'edit.php?post_type=hg_procurement', 'edit.php?post_type=hg_research',
                'edit.php?post_type=hg_lead', 'admin.php?page=hg-review', 'admin.php?page=group-settings']);
            await page.screenshot({ path: path.join(out, 'editor-menu.png') });
            for (const target of [list('hg_procurement'), edit(fixture.procurement), edit(fixture.lead),
                edit(fixture.publicProduct), edit(fixture.oldNotice), admin + 'admin.php?page=hg-review',
                admin + 'admin.php?page=group-settings', admin + 'tools.php?page=hg-audit']) {
                await http(await page.request.get(origin + target), 403);
            }
            for (const [route, data] of [
                ['hg_disclosure/' + fixture.notice, { status: 'publish' }],
                ['hg_disclosure/' + fixture.notice, { status: 'future', date: '2035-01-01T00:00:00' }],
                ['hg_disclosure/' + fixture.notice, { status: 'private' }],
                ['hg_disclosure/' + fixture.oldNotice, { content: 'TEST denied overwrite' }],
                ['hg_procurement/' + fixture.procurement, { status: 'draft' }],
                ['hg_product/' + fixture.product, { status: 'publish' }],
                ['hg_product/' + fixture.publicProduct, { title: 'TEST denied overwrite' }],
                ['hg_research/' + fixture.research, { title: 'TEST denied unassigned section' }],
            ]) {
                await http(await rest('POST', route, data), 403);
            }
            const productScreen = await page.goto(origin + edit(fixture.product));
            await http(productScreen, 200);
            await page.waitForFunction(() =>
                Boolean(window.wp?.plugins?.getPlugin('hg-material-editor')));
            assert.equal((await page.request.get(origin + '/app/plugins/group-core/assets/material-editor.js')).status(), 200);
            const fields = { [metaKey]: fixture.material, moq: '0' };
            const response = await http(await rest('POST', 'hg_product/' + fixture.product, {
                content: 'P03 TEST material edited.', meta: fields,
            }), 200);
            const stored = (await response.json()).meta[metaKey];
            assert.deepEqual(stored, fixture.material);
            assert.equal(stored.grades[0].values.ash, 0);
            assert.equal(stored.grades[0].values.size.min, 0);
            assert.equal(stored.grades[0].values.finish, '0');
            assert.equal(stored.grades[1].values.ash, null);
            assert.equal(Object.hasOwn(stored.grades[1].values, 'size'), false);
            const materialRoute = 'hg_product/' + fixture.product;
            const revisionCount = (await (await rest('GET', materialRoute + '/revisions')).json()).length;
            await page.reload();
            await page.waitForFunction(() =>
                Boolean(window.wp?.data?.select('core/editor')?.getCurrentPostId()));
            const onboarding = page.getByRole('button', { name: 'Close', exact: true });
            for (const button of await onboarding.all()) {
                if (await button.isVisible()) { await button.click(); break; }
            }
            const definition = page.getByRole('textbox', { name: '产品系列、牌号、指标和资料版本' });
            const settings = page.getByRole('button', { name: 'Settings', exact: true });
            if (await settings.getAttribute('aria-pressed') === 'false') {
                await settings.click();
            }
            if (!await definition.isVisible()) {
                await page.getByRole('button', { name: '材料结构化字段' }).click();
            }
            await definition.fill(JSON.stringify({ ...fixture.material, family: 'TEST revised carbon' }, null, 2));
            await page.getByRole('button', { name: '应用字段' }).click();
            const save = page.waitForResponse((r) => r.request().method() === 'POST'
                && new URL(r.url()).pathname === '/wp-json/wp/v2/' + materialRoute);
            await page.getByRole('button', { name: /^(Save|Save draft)$/ }).click();
            await http(await save, 200);
            await page.screenshot({ path: path.join(out, 'editor-material.png') });
            const revisions = await (await http(await rest('GET', materialRoute + '/revisions'), 200)).json();
            assert.ok(revisions.length > revisionCount);
            const previousMaterial = revisions.find((version) => version.meta[metaKey]?.family === 'TEST carbon');
            assert.ok(previousMaterial);
            assert.equal(previousMaterial.meta[metaKey].grades[0].values.ash, 0);
            assert.equal(previousMaterial.meta[metaKey].grades[1].values.ash, null);
            const invalid = structuredClone(fixture.material);
            invalid.documents[0].sha256 = '0'.repeat(64);
            await http(await rest('POST', materialRoute, {
                title: 'TEST INVALID MATERIAL TITLE', meta: { [metaKey]: invalid },
            }), 400);
            const persisted = await (await rest('GET', materialRoute + '?context=edit')).json();
            assert.equal(persisted.meta[metaKey].documents[0].sha256, fixture.material.documents[0].sha256);
            assert.notEqual(persisted.title.raw, 'TEST INVALID MATERIAL TITLE');
            const pdf = await http(await page.request.get(fixture.fileUrl), 200);
            assert.equal(createHash('sha256').update(await pdf.body()).digest('hex'), fixture.material.documents[0].sha256);
            const application = await http(await rest('POST', 'hg_application/' + fixture.application, {
                meta: { product_ids: fixture.product + ', ' + fixture.publicProduct + ', ' + fixture.product },
            }), 200);
            assert.equal((await application.json()).meta.product_ids, fixture.product + ',' + fixture.publicProduct);
            await http(await rest('POST', 'hg_application/' + fixture.application, {
                meta: { product_ids: String(fixture.lead) },
            }), 400);
            const notice = await http(await rest('POST', 'hg_disclosure/' + fixture.notice, {
                status: 'pending', meta: { document_no: 'P03-TEST-001' },
            }), 200);
            assert.equal((await notice.json()).status, 'pending');
            console.log('Editor: restricted menus and endpoints, material draft/revision and application saved, important notice submitted.');
        });

        await session(browser, origin, 'p03-editor', { width: 390, height: 844 }, async (page, rest) => {
            await http(await page.goto(origin + admin + 'post-new.php?post_type=hg_news'), 200);
            await page.waitForFunction(() =>
                Boolean(window.wp?.data?.select('core/editor')?.getCurrentPostId()));
            const close = page.getByRole('button', { name: 'Close', exact: true });
            for (const button of await close.all()) {
                if (await button.isVisible()) { await button.click(); break; }
            }
            newsId = await page.evaluate((run) => {
                const { dispatch, select } = window.wp.data;
                dispatch('core/editor').editPost({
                    title: 'P03 TEST news ' + run,
                    slug: 'p03-test-news-' + run,
                });
                dispatch('core/block-editor').insertBlocks(window.wp.blocks.createBlock('core/paragraph', {
                    content: 'P03 TEST revision one.',
                }));
                return select('core/editor').getCurrentPostId();
            }, run);
            await page.getByRole('button', { name: 'Publish', exact: true }).first().click();
            const publish = page.waitForResponse((r) => r.request().method() === 'POST'
                && new URL(r.url()).pathname === '/wp-json/wp/v2/hg_news/' + newsId);
            await page.getByRole('button', { name: 'Publish', exact: true }).last().click();
            assert.equal((await publish).status(), 200);
            await page.screenshot({ path: path.join(out, 'editor-mobile-news.png') });
            const first = await (await http(await rest('GET', 'hg_news/' + newsId + '?context=edit'), 200)).json();
            assert.equal(first.status, 'publish');
            assert.match(first.content.raw, /P03 TEST revision one/);
            const front = await http(await page.request.get(first.link), 200);
            assert.match(await front.text(), /P03 TEST revision one/);
            await http(await rest('POST', 'hg_news/' + newsId, { content: 'P03 TEST revision two.' }), 200);
            const revisions = await (await http(await rest('GET', 'hg_news/' + newsId + '/revisions'), 200)).json();
            revisionId = revisions.find((item) => item.content.rendered.includes('P03 TEST revision one')).id;
            await http(await page.goto(origin + admin + 'revision.php?revision=' + revisionId), 200);
            const restore = page.getByRole('button', { name: 'Restore This Revision' });
            await restore.click();
            await page.waitForURL(/post\.php\?.*(action=edit|message=5)/);
            const restored = await (await http(await rest('GET', 'hg_news/' + newsId + '?context=edit'), 200)).json();
            assert.match(restored.content.raw, /P03 TEST revision one/);
            console.log('Mobile news: published through the editor, public response 200, revision restored through WordPress.');
        });

        await session(browser, origin, 'p03-reviewer', desktop, async (page, rest) => {
            await hasMenus(page, origin, ['admin.php?page=hg-review'], [
                'edit.php?post_type=hg_news', 'edit.php?post_type=hg_product', 'upload.php',
                'edit.php?post_type=hg_lead', 'admin.php?page=group-settings',
            ]);
            await http(await page.goto(origin + admin + 'admin.php?page=hg-review'), 200);
            const submission = page.getByRole('article').filter({ hasText: new RegExp('#' + fixture.notice + '\\b') });
            assert.equal(await submission.getByRole('heading', { name: 'P03-TEST-NOTICE', exact: true }).isVisible(), true);
            assert.equal(await page.getByRole('heading', { name: 'P03-TEST-PROCUREMENT', exact: true }).count(), 0);
            await page.screenshot({ path: path.join(out, 'reviewer-queue.png') });
            await http(await rest('POST', 'hg_disclosure/' + fixture.notice, { status: 'publish' }), 403);
            await http(await rest('POST', 'hg_news/' + newsId, { content: 'TEST denied' }), 403);
            await http(await page.request.get(origin + edit(fixture.lead)), 403);
            await http(await page.request.get(origin + '/?post_type=hg_disclosure&p=' + fixture.notice), 404);
            console.log('Reviewer: sees only assigned pending disclosure, cannot edit/publish or read lead records.');
        });

        await session(browser, origin, 'p03-handler', desktop, async (page, rest) => {
            await hasMenus(page, origin, ['edit.php?post_type=hg_lead'], [
                'post-new.php?post_type=hg_lead', 'edit.php?post_type=hg_news', 'upload.php',
                'admin.php?page=hg-review', 'admin.php?page=group-settings',
            ]);
            await http(await page.goto(origin + edit(fixture.lead)), 200);
            assert.match(await page.locator('#hg-lead-handling').innerText(), /p03-fictional-contact@example\.test/);
            await page.screenshot({ path: path.join(out, 'handler-lead.png') });
            await page.locator('#hg-lead-status').selectOption('in_progress');
            await page.locator('#publish').click();
            await page.waitForURL(/post\.php.*message=/);
            assert.equal(await page.locator('#hg-lead-status').inputValue(), 'in_progress');
            await http(await rest('GET', 'hg_lead/' + fixture.lead), 404);
            await http(await rest('POST', 'hg_news/' + newsId, { content: 'TEST denied' }), 403);
            for (const target of [admin + 'post-new.php?post_type=hg_lead', edit(fixture.notice),
                admin + 'admin.php?page=hg-review']) {
                await http(await page.request.get(origin + target), 403);
            }
            console.log('Handler: updates the fictional lead status without access to publication or review.');
        });

        await session(browser, other, 'p03-editor', desktop, async (page, rest) => {
            await hasMenus(page, other, [], ['edit.php?post_type=hg_news', 'edit.php?post_type=hg_product',
                'edit.php?post_type=hg_lead', 'admin.php?page=hg-review']);
            await http(await rest('POST', 'hg_news', { title: 'TEST denied cross-site' }), 403);
            await http(await page.request.get(other + list('hg_product')), 403);
            console.log('Peer site: same fictional login retains subscriber permissions only.');
        });
        await session(browser, origin, 'p01-local-admin', desktop, async (page) => {
            await http(await page.goto(origin + admin + 'tools.php?page=hg-audit'), 200);
            assert.equal(await page.getByRole('cell', { name: 'revision:restored', exact: true }).count() > 0, true);
            assert.equal(await page.getByRole('cell', { name: 'lead:status', exact: true }).count() > 0, true);
            await page.screenshot({ path: path.join(out, 'administrator-audit.png') });
            await http(await page.goto(origin + admin + 'user-edit.php?user_id=' + fixture.editorId), 200);
            assert.equal(await page.locator('[name="group_sections[]"][value="hg_product"]').isChecked(), true);
            assert.equal(await page.locator('[name="group_sections[]"][value="hg_procurement"]').isChecked(), false);
            console.log('Administrator: audit rows and the existing editor’s site-local section settings are visible.');
        }, 'p01-local-only-password');
        require('node:fs').writeFileSync(path.join(out, 'browser-objects.json'),
            JSON.stringify({ newsId, revisionId }));
    } finally {
        await browser.close();
    }
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
