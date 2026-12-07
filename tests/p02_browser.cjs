const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");

async function main() {
  const out = process.argv[2];
  const check = JSON.parse(readFileSync(path.join(out, "page-check.json"), "utf8"));
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  console.log(`Edge ${browser.version()}`);
  try {
    for (const role of ["source", "restored"]) {
      const origin = check[role];
      const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
      await context.route("**/*", (route) => {
        const url = new URL(route.request().url());
        return url.origin === origin || !["http:", "https:"].includes(url.protocol)
          ? route.continue() : route.abort();
      });
      try {
        const page = await context.newPage();
        const imageResponse = page.waitForResponse(origin + check.public);
        const response = await page.goto(origin + check.page);
        assert.equal(response.status(), 200);
        assert.equal((await imageResponse).status(), 200);
        assert.equal(page.url(), origin + check.page);
        const title = page.getByRole("heading", { name: check.title, exact: true });
        assert.equal(await title.isVisible(), true);
        const image = page.getByRole("img", { name: check.title, exact: true });
        assert.equal(await image.evaluate((element) => element.naturalWidth), 1);
        await page.screenshot({ path: path.join(out, `${role}-page.png`) });
        console.log(`${role}: ${page.url()} HTTP 200, heading and image visible`);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
