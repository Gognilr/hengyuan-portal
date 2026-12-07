// Run with NODE_PATH pointing to an installed playwright-core and local Edge.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright-core");

const [out, hytclPort, verifyPort, mode, ...products] = process.argv.slice(2);
const password = process.env.P01_BROWSER_PASSWORD || "p01-local-only-password";

async function visit(page, url) {
  const response = await page.goto(url, { waitUntil: "domcontentloaded" });
  console.log(`GET ${url} -> ${response.status()} ${page.url()}`);
  assert.equal(response.status(), 200);
  return page.url();
}

async function login(page, origin) {
  await visit(page, origin + "/wp/wp-login.php");
  await page.locator("#user_login").fill("p01-local-admin");
  await page.locator("#user_pass").fill(password);
  await Promise.all([
    page.waitForURL("**/wp/wp-admin/**"),
    page.locator("#wp-submit").click(),
  ]);
}

async function main() {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  console.log(`Edge ${browser.version()}`);
  try {
    for (const [site, port] of [["hytcl", hytclPort], ["verify", verifyPort]]) {
      if (mode && site !== "verify") continue;
      const origin = `http://127.0.0.1:${port}`;
      const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
      await context.route("**/*", (route) => {
        const url = new URL(route.request().url());
        return url.origin === origin || !["http:", "https:"].includes(url.protocol)
          ? route.continue() : route.abort();
      });
      const page = await context.newPage();
      if (!mode) {
        const css = page.waitForResponse((r) => r.url().includes("/group-theme/assets/site.css"));
        await visit(page, origin + "/");
        assert.equal((await css).status(), 200);
        await page.screenshot({ path: path.join(out, `${site}-home.png`) });
        await login(page, origin);
        const js = page.waitForResponse((r) => r.url().includes("/group-core/assets/blocks.js"));
        await visit(page, origin + "/wp/wp-admin/post-new.php");
        assert.equal((await js).status(), 200);
        await page.waitForFunction(() => Boolean(window.wp?.blocks?.getBlockType("group/hero")));
        await page.screenshot({ path: path.join(out, `${site}-editor.png`) });
        console.log(`${site}: CSS and blocks.js loaded, group/hero registered`);
      } else {
        const links = [];
        for (const product of products) {
          const [id, url] = product.split("=", 2);
          assert.equal(new URL(url).origin, origin);
          const canonical = await visit(page, url);
          const alternates = await page.locator("link[hreflang]").evaluateAll((elements) =>
            Object.fromEntries(elements.map((item) => [item.hreflang, item.href])));
          const switches = await page.locator(".group-lang a, #p01-language-switch a").evaluateAll((elements) =>
            elements.map((item) => ({ href: item.href, label: item.textContent.trim() })));
          console.log(JSON.stringify({ id, canonical, alternates, switches }));
          links.push({ id, canonical, alternates, switches });
          await page.screenshot({ path: path.join(out, `${mode}-${id}.png`) });
        }
        const [zh, en, missing] = links;
        assert.deepEqual(zh.alternates, en.alternates);
        assert.ok(Object.values(zh.alternates).includes(zh.canonical));
        assert.ok(Object.values(zh.alternates).includes(en.canonical));
        assert.ok(zh.switches.some(({ href }) => href === en.canonical));
        assert.ok(en.switches.some(({ href }) => href === zh.canonical));
        assert.equal(Object.values(missing.alternates).includes(en.canonical), false);
        assert.ok(missing.switches.length > 0);
        if (mode === "polylang") {
          assert.match(new URL(en.canonical).pathname, /^\/en\//);
          assert.match(new URL(missing.switches[0].href).pathname, /^\/en\//);
          await visit(page, missing.switches[0].href);
        } else {
          assert.equal(missing.switches[0].href, origin + "/en/");
          const landing = await page.goto(missing.switches[0].href, { waitUntil: "domcontentloaded" });
          console.log(`Self-managed missing translation fallback -> HTTP ${landing.status()}`);
        }
        await login(page, origin);
        const productScript = mode === "polylang"
          ? page.waitForResponse((response) =>
            response.url().includes("/polylang/js/build/post.js")) : null;
        await visit(page, origin + "/wp/wp-admin/edit.php?post_type=hg_product");
        if (productScript) {
          assert.equal((await productScript).status(), 200);
          console.log("Polylang product admin script loaded");
        }
        const columns = await page.locator("thead .manage-column").evaluateAll((elements) =>
          elements.map((item) => ({ class: item.className, title: item.textContent.trim() })));
        const rows = await page.locator("tbody tr").evaluateAll((elements) =>
          elements.map((item) => ({
            id: item.id,
            controls: [...item.querySelectorAll("td[class*=language] a")].map((link) =>
              ({ label: link.getAttribute("aria-label") || link.title, href: link.href })),
          })));
        console.log(JSON.stringify({ columns, rows }));
        await page.screenshot({ path: path.join(out, `${mode}-product-list.png`) });
        const missingRow = rows.find((row) => row.id === `post-${missing.id}`);
        if (mode === "polylang") {
          assert.ok(missingRow.controls.some(({ href }) => href.includes("new_lang=en")));
        } else {
          assert.deepEqual(missingRow.controls, []);
        }
      }
      await context.close();
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
