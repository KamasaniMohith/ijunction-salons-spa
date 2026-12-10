import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { access, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { extname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { test } from "node:test";

const runFile = promisify(execFile);

const require = createRequire(new URL("../references/analytics-test-tools/package.json", import.meta.url));
const { chromium } = require("playwright-core");
const root = fileURLToPath(new URL("../", import.meta.url));
const generalWhatsAppMessage = "Hi! I'm interested in your salon and spa services. Could you please share more details about the services, pricing and appointment availability?";
const contentTypes = {
  ".css": "text/css",
  ".html": "text/html",
  ".js": "text/javascript",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain",
  ".webp": "image/webp",
  ".xml": "application/xml"
};
const server = createServer(async (request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  const file = resolve(root, pathname === "/" ? "index.html" : "." + pathname);
  if (relative(root, file).startsWith("..")) {
    response.writeHead(404).end();
    return;
  }
  try {
    const body = await readFile(file);
    response.writeHead(200, { "content-type": contentTypes[extname(file)] || "application/octet-stream" });
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
});
server.listen(0, "127.0.0.1");
await new Promise((resolveListen) => server.once("listening", resolveListen));

const browser = await chromium.launch({
  executablePath: process.env.ANALYTICS_TEST_CHROME || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: true,
});

try {
  await test("desktop and mobile layouts, brand assets, privacy page and local SEO fit supported viewports", async () => {
    const context = await browser.newContext({ reducedMotion: "reduce" });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await page.route("**/*", async (route) => {
      if (new URL(route.request().url()).host === `127.0.0.1:${server.address().port}`) {
        await route.continue();
        return;
      }
      await route.fulfill({ status: 204 });
    });

    try {
      const base = `http://127.0.0.1:${server.address().port}/`;
      await page.goto(base);
      assert.equal(await page.title(), "I Junction Salons & Spa | Salon in Global Village, Bengaluru");
      assert.equal(await page.locator('link[rel="canonical"]').getAttribute("href"), "https://www.ijunctionsalonandspa.com/");
      const description = await page.locator('meta[name="description"]').getAttribute("content");
      assert.match(description, /I Junction Salon and Spa/);
      assert.match(description, /I Junction Saloon and Spa/);
      const bodyText = await page.locator("body").innerText();
      for (const phrase of ["I Junction Salon and Spa", "I Junction Saloon and Spa", "Global Village", "Bengaluru", "Bangalore"]) {
        assert.ok(bodyText.includes(phrase), `visible content is missing ${phrase}`);
      }

      const iconResults = await page.locator('link[rel="icon"], link[rel="apple-touch-icon"]').evaluateAll((links) =>
        Promise.all(links.map(async (link) => {
          const response = await fetch(link.href);
          const contentType = response.headers.get("content-type");
          const image = new Image();
          image.src = URL.createObjectURL(await response.blob());
          await image.decode();
          return {
            href: new URL(link.href).pathname,
            rel: link.rel,
            type: contentType,
            width: image.naturalWidth,
            height: image.naturalHeight
          };
        }))
      );
      assert.deepEqual(iconResults.map(({ href, width, height }) => [href, width, height]), [
        ["/assets/images/ij-monogram.svg", 96, 96],
        ["/assets/images/favicon-48.png", 48, 48],
        ["/assets/images/favicon-96.png", 96, 96],
        ["/assets/images/apple-touch-icon.png", 180, 180]
      ]);
      assert.deepEqual(iconResults.map(({ type }) => type), ["image/svg+xml", "image/png", "image/png", "image/png"]);

      // Verify robots.txt and sitemap.xml availability and contents
      const seoFiles = await page.evaluate(async () => {
        const robotsRes = await fetch("/robots.txt");
        const sitemapRes = await fetch("/sitemap.xml");
        return {
          robotsStatus: robotsRes.status,
          robotsText: await robotsRes.text(),
          sitemapStatus: sitemapRes.status,
          sitemapText: await sitemapRes.text()
        };
      });
      assert.equal(seoFiles.robotsStatus, 200);
      assert.match(seoFiles.robotsText, /Sitemap:\s*https:\/\/www\.ijunctionsalonandspa\.com\/sitemap\.xml/);
      assert.equal(seoFiles.sitemapStatus, 200);
      assert.match(seoFiles.sitemapText, /<loc>https:\/\/www\.ijunctionsalonandspa\.com\/<\/loc>/);
      assert.match(seoFiles.sitemapText, /<loc>https:\/\/www\.ijunctionsalonandspa\.com\/privacy\.html<\/loc>/);

      await page.locator(".brand-mark").evaluateAll((images) => Promise.all(images.map((image) => image.decode())));
      assert.ok(await page.locator(".brand-mark").count() === 2);

      for (const [width, height] of [
        [1280, 800], [1440, 900], [1512, 982], [1728, 1117],
        [1280, 600], [1440, 640], [1512, 680], [1728, 600]
      ]) {
        await page.setViewportSize({ width, height });
        const layout = await page.evaluate(() => {
          const bounds = (selector) => {
            const { x, y, width, height, right, bottom } = document.querySelector(selector).getBoundingClientRect();
            return { x, y, width, height, right, bottom };
          };
          const headerItems = [".brand", ".primary-nav", ".header-appointment"].map(bounds);
          const overflowing = [
            ".header-inner", ".hero-layout", ".categories", ".about-layout",
            ".enquiry-layout", ".enquiry-form", ".contact-layout", ".footer-layout"
          ].filter((selector) => {
            const element = document.querySelector(selector);
            return element.scrollWidth > element.clientWidth + 1;
          });
          return {
            viewport: { width: innerWidth, height: innerHeight },
            documentWidth: document.documentElement.scrollWidth,
            headerItems,
            overflowing,
            hero: bounds(".hero"),
            heroCopy: bounds(".hero-copy"),
            visit: bounds(".visit"),
            logoWidths: [...document.querySelectorAll(".brand-mark")].map((image) => image.getBoundingClientRect().width)
          };
        });
        assert.equal(layout.documentWidth, width, `${width}x${height}: document has horizontal overflow`);
        assert.deepEqual(layout.overflowing, [], `${width}x${height}: overflowing layout containers`);
        for (let index = 1; index < layout.headerItems.length; index += 1) {
          assert.ok(layout.headerItems[index - 1].right <= layout.headerItems[index].x + 1, `${width}x${height}: header items overlap`);
        }
        assert.ok(layout.heroCopy.right <= layout.visit.x + 1, `${width}x${height}: hero columns overlap`);
        assert.ok(layout.hero.bottom <= height, `${width}x${height}: hero extends below the viewport`);
        assert.deepEqual(layout.logoWidths, [40, 40], `${width}x${height}: logo sizing`);

        await page.locator("#gallery .gallery-track a.photo-frame").first().click();
        const viewer = await page.locator(".gallery-viewer").evaluate((dialog) => {
          const { top, bottom } = dialog.getBoundingClientRect();
          const image = dialog.querySelector("img").getBoundingClientRect();
          return { open: dialog.open, top, bottom, imageBottom: image.bottom };
        });
        assert.equal(viewer.open, true, `${width}x${height}: gallery did not open`);
        assert.ok(viewer.top >= 0 && viewer.bottom <= height, `${width}x${height}: gallery exceeds viewport`);
        assert.ok(viewer.imageBottom <= viewer.bottom, `${width}x${height}: gallery image exceeds dialog`);
        await page.keyboard.press("Escape");
        console.log(`${width}x${height}: no horizontal overflow; header, hero, columns and gallery fit`);
      }

      // Verify service filtering interaction
      await page.locator('[data-filter="hair"]').click();
      assert.equal(await page.locator('[data-service-category]:not([hidden])').count(), 1);
      assert.match(await page.locator('#filter-status').textContent(), /1 service shown/);
      await page.locator('[data-filter="all"]').click();

      // Mobile viewports: check horizontal overflow, mobile menu toggle, and quick action bar
      for (const [width, height] of [[320, 640], [390, 844], [768, 1024]]) {
        await page.setViewportSize({ width, height });
        const mobileLayout = await page.evaluate(() => ({
          documentWidth: document.documentElement.scrollWidth,
          actionBarVisible: getComputedStyle(document.querySelector(".quick-actions")).display !== "none"
        }));
        assert.equal(mobileLayout.documentWidth, width, `${width}x${height}: document has horizontal overflow`);
        assert.equal(mobileLayout.actionBarVisible, true, `${width}x${height}: mobile quick actions hidden`);
        await page.locator(".menu-toggle").click();
        assert.equal(await page.locator("#primary-nav").isVisible(), true, `${width}x${height}: mobile menu failed to open`);
        await page.keyboard.press("Escape");
        assert.equal(await page.locator("#primary-nav").isVisible(), false, `${width}x${height}: mobile menu failed to close`);
        console.log(`${width}x${height}: no horizontal overflow; mobile navigation and action bar fit`);
      }

      // Privacy Policy page metadata, content and responsive fit
      await page.goto(base + "privacy.html");
      assert.equal(await page.title(), "Privacy Policy | I Junction Salons & Spa");
      assert.equal(await page.locator('link[rel="canonical"]').getAttribute("href"), "https://www.ijunctionsalonandspa.com/privacy.html");
      const privacyText = await page.locator("main").innerText();
      for (const expected of ["I Junction Salons & Spa", "Serio Social", "+91 95199 42008", "+91 93630 10043", "Google Analytics", "Google Maps"]) {
        assert.ok(privacyText.includes(expected), `privacy.html missing ${expected}`);
      }
      assert.equal(await page.locator('a[href^="tel:+919363010043"]').count(), 4);
      assert.deepEqual(await page.locator('a[href^="https://wa.me/"]').evaluateAll((links) => links.map((link) => {
        const url = new URL(link.href);
        return { pathname: url.pathname, text: url.searchParams.get("text") };
      })), [{ pathname: "/919363010043", text: generalWhatsAppMessage }]);
      for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1280, 800], [1440, 900]]) {
        await page.setViewportSize({ width, height });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, `privacy.html ${width}x${height}: horizontal overflow`);
      }

      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
  await test("deterministic Vercel dist build and header allowlist", async () => {
    await runFile(process.execPath, [resolve(root, "scripts/build-dist.mjs")]);
    for (const allowed of ["index.html", "privacy.html", "robots.txt", "sitemap.xml", "analytics-transport.js", "assets/js/analytics.js"]) {
      await access(resolve(root, "dist", allowed));
    }
    for (const excluded of ["PRIVACY-NOTICE-DRAFT.md", "README.md", "tests", "references", "scripts", "vercel.json"]) {
      await assert.rejects(access(resolve(root, "dist", excluded)));
    }
    const vercelConfig = JSON.parse(await readFile(resolve(root, "vercel.json"), "utf8"));
    assert.equal(vercelConfig.outputDirectory, "dist");
    assert.equal(vercelConfig.buildCommand, "node scripts/build-dist.mjs");
    const workerHeaders = vercelConfig.headers.find((h) => h.source === "/analytics-transport.js")?.headers;
    assert.ok(workerHeaders?.some((h) => h.key === "Content-Type" && /application\/javascript/.test(h.value)));
  });
} finally {
  await browser.close();
  await new Promise((resolveClose, rejectClose) => server.close((error) => error ? rejectClose(error) : resolveClose()));
}
