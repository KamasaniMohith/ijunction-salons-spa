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
      async function verifyRequestedImages(viewport) {
        const selector = [
          ".about-photo img",
          '.category[data-category-link="ayurvedic-products"] img',
          '#gallery a[href$="salon-reception.webp"] img'
        ].join(",");
        await page.locator(selector).evaluateAll((elements) => elements.forEach((image) => {
          image.loading = "eager";
        }));
        await page.waitForFunction((imageSelector) => [...document.querySelectorAll(imageSelector)]
          .every((image) => image.complete && image.naturalWidth > 0), selector, { timeout: 10000 });
        await page.locator(selector).evaluateAll((elements) => elements.forEach((image) => {
          image.loading = "lazy";
        }));
        const images = await page.locator(selector).evaluateAll((elements) => elements.map((image) => {
          return {
            alt: image.alt,
            width: Number(image.getAttribute("width")),
            height: Number(image.getAttribute("height")),
            naturalWidth: image.naturalWidth,
            naturalHeight: image.naturalHeight,
            loading: image.loading,
            srcset: image.srcset,
            currentSrc: new URL(image.currentSrc).pathname,
            objectFit: getComputedStyle(image).objectFit,
            illustrativeLabel: Boolean(image.parentElement.querySelector(".photo-label"))
          };
        }));
        assert.deepEqual(images.map(({ alt, width, height, loading, objectFit, illustrativeLabel }) =>
          ({ alt, width, height, loading, objectFit, illustrativeLabel })), [
          { alt: "Amber bottles of herbal oils, natural skincare ingredients, fresh herbs and Ayurvedic skincare arranged on a warm wooden table", width: 1024, height: 768, loading: "lazy", objectFit: "cover", illustrativeLabel: true },
          { alt: "Young Indian woman relaxing as a stylist gently tends to her long hair in a salon", width: 1024, height: 768, loading: "lazy", objectFit: "cover", illustrativeLabel: true },
          { alt: "Illuminated reception counter against a yellow feature wall at I Junction Salon & Spa", width: 984, height: 768, loading: "lazy", objectFit: "cover", illustrativeLabel: false }
        ], `${viewport}: image metadata or labels differ`);
        assert.equal(await page.locator('#gallery a[href$="salon-reception.webp"] .photo-label').count(), 0);
        assert.equal(await page.locator(".gallery-disclosure").textContent(), "The reception image is an AI reconstruction.");
        const galleryBounds = await page.locator("#gallery-strip").boundingBox();
        const disclosureBounds = await page.locator(".gallery-disclosure").boundingBox();
        assert.ok(disclosureBounds.y >= galleryBounds.y + galleryBounds.height, `${viewport}: reception disclosure is not below the gallery`);
        for (const [image, variants] of images.map((image, index) => [image, [
          ["ayurvedic-herbal-products-360.webp", "ayurvedic-herbal-products-720.webp", "ayurvedic-herbal-products.webp"],
          ["about-salon-experience-480.webp", "about-salon-experience-960.webp", "about-salon-experience.webp"],
          ["salon-reception.webp"]
        ][index]])) {
          assert.ok(image.naturalWidth > 0 && image.naturalHeight > 0, `${viewport}: ${image.alt} did not render`);
          assert.ok(variants.some((variant) => image.currentSrc.endsWith(variant)), `${viewport}: ${image.alt} did not select a WebP variant`);
          if (image.srcset) {
            assert.ok(image.srcset.includes(image.currentSrc.split("/").pop()), `${viewport}: responsive source is absent from srcset`);
          }
        }
      }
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
        if (width === 1440) {
          await verifyRequestedImages(`${width}x${height}`);
          const grid = await page.locator(".categories").evaluate((element) => {
            const style = getComputedStyle(element);
            return { columns: style.gridTemplateColumns.split(" ").length, rows: style.gridTemplateRows.split(" ").length };
          });
          assert.deepEqual(grid, { columns: 3, rows: 2 }, "desktop service categories should form three columns and two rows");
        }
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

      const galleryPhotos = page.locator("#gallery .gallery-track a.photo-frame");
      assert.equal(await galleryPhotos.count(), 6);
      assert.equal(await page.locator('#gallery a[href$="salon-nail-care.webp"]').count(), 0);
      assert.deepEqual(await galleryPhotos.evaluateAll((photos) => photos.map((photo) => new URL(photo.href).pathname)), [
        "/assets/images/salon-entrance.webp",
        "/assets/images/salon-exterior.webp",
        "/assets/images/salon-seating.webp",
        "/assets/images/salon-wash-area.webp",
        "/assets/images/salon-reception.webp",
        "/assets/images/salon-spa-tub.webp"
      ]);
      const contactPhones = await page.locator('#contact .contact-details a[href^="tel:"]').evaluateAll((links) => links.map((link) => ({
        href: link.getAttribute("href"),
        text: link.textContent.trim(),
        event: link.dataset.analyticsEvent
      })));
      const footerPhones = await page.locator('footer address a[href^="tel:"]').evaluateAll((links) => links.map((link) => ({
        href: link.getAttribute("href"),
        text: link.textContent.trim(),
        event: link.dataset.analyticsEvent
      })));
      const expectedPhones = [
        { href: "tel:+918035590539", text: "+91 80 3559 0539", event: "click_call" }
      ];
      assert.deepEqual(contactPhones, expectedPhones);
      assert.deepEqual(footerPhones, expectedPhones);
      const heroCalls = await page.locator(".visit a[href^='tel:']").evaluateAll((links) => links.map((link) => ({
        href: link.getAttribute("href"),
        text: link.textContent.trim(),
        event: link.dataset.analyticsEvent
      })));
      const whatsappContacts = await page.locator(".visit a[href^='https://wa.me/'], #contact .contact-details a[href^='https://wa.me/'], .quick-actions a[href^='https://wa.me/']").evaluateAll((links) => links.map((link) => ({
        pathname: new URL(link.href).pathname,
        text: link.textContent.trim(),
        event: link.dataset.analyticsEvent
      })));
      assert.deepEqual(heroCalls, expectedPhones);
      assert.deepEqual(whatsappContacts, [
        { pathname: "/919363010043", text: "+91 93630 10043", event: "click_whatsapp" },
        { pathname: "/919363010043", text: "+91 93630 10043", event: "click_whatsapp" },
        { pathname: "/919363010043", text: "WhatsApp", event: "click_whatsapp" }
      ]);
      const fallbackContact = await page.locator("noscript").evaluate((fallback) => {
        const markup = new DOMParser().parseFromString(fallback.textContent, "text/html");
        const url = new URL(markup.querySelector("a").getAttribute("href"));
        return { destination: url.origin + url.pathname, text: url.searchParams.get("text") };
      });
      assert.deepEqual(fallbackContact, { destination: "https://wa.me/919363010043", text: generalWhatsAppMessage });
      assert.deepEqual(await galleryPhotos.evaluateAll((photos) => Promise.all(photos.slice(2).map(async (photo) => {
        const image = photo.querySelector("img");
        const source = new Image();
        source.src = photo.href;
        await source.decode();
        return {
          alt: image.alt,
          width: Number(image.getAttribute("width")),
          height: Number(image.getAttribute("height")),
          naturalWidth: source.naturalWidth,
          naturalHeight: source.naturalHeight,
          loading: image.loading,
          href: new URL(photo.href).pathname
        };
      }))), [
        { alt: "Green upholstered seating in the salon waiting area", width: 768, height: 1152, naturalWidth: 768, naturalHeight: 1152, loading: "lazy", href: "/assets/images/salon-seating.webp" },
        { alt: "Wash basins and treatment chairs in the salon", width: 768, height: 1024, naturalWidth: 768, naturalHeight: 1024, loading: "lazy", href: "/assets/images/salon-wash-area.webp" },
        { alt: "Illuminated reception counter against a yellow feature wall at I Junction Salon & Spa", width: 984, height: 768, naturalWidth: 984, naturalHeight: 768, loading: "lazy", href: "/assets/images/salon-reception.webp" },
        { alt: "Hydrotherapy tub in the salon spa room", width: 768, height: 1152, naturalWidth: 768, naturalHeight: 1152, loading: "lazy", href: "/assets/images/salon-spa-tub.webp" }
      ]);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.locator('[data-gallery-step="1"]').first().click();
      assert.ok(await page.locator("#gallery-strip").evaluate((strip) => strip.scrollLeft > 0), "desktop gallery next control did not advance");
      await page.locator('[data-gallery-step="-1"]').first().click();
      assert.equal(await page.locator("#gallery-strip").evaluate((strip) => strip.scrollLeft), 0, "desktop gallery previous control did not return to the start");
      await galleryPhotos.last().click();
      assert.equal(await page.locator(".viewer-count").textContent(), "6 of 6");
      await page.locator(".viewer-controls [data-gallery-step='1']").click();
      assert.equal(await page.locator(".viewer-count").textContent(), "1 of 6", "fullscreen next did not wrap");
      await page.locator(".viewer-controls [data-gallery-step='-1']").click();
      assert.equal(await page.locator(".viewer-count").textContent(), "6 of 6", "fullscreen previous did not wrap");
      await page.keyboard.press("Escape");

      // Verify service filtering interaction
      await page.locator('[data-filter="hair"]').click();
      assert.equal(await page.locator('[data-service-category]:not([hidden])').count(), 1);
      assert.match(await page.locator('#filter-status').textContent(), /1 service shown/);
      const productDescription = "Explore our range of Ayurvedic products for hair, skin and personal care. Contact us for product availability and pricing.";
      await page.locator('[data-category-link="ayurvedic-products"]').click();
      assert.equal(await page.locator('[data-filter="ayurvedic-products"]').getAttribute("aria-pressed"), "true");
      assert.equal(await page.locator('[data-service-category]:not([hidden]) h3').textContent(), "Ayurvedic Products");
      assert.equal(await page.locator('[data-service-category="ayurvedic-products"] .fine-print').textContent(), productDescription);
      await page.locator('[data-service-category="ayurvedic-products"] a').click();
      assert.equal(await page.locator("#preferred-service").inputValue(), "Ayurvedic Products");
      await page.locator("#customer-name").fill("Test Client");
      await page.locator("#customer-phone").fill("9876543210");
      const appointmentDate = new Date(Date.parse(await page.locator("#preferred-date").getAttribute("min")) + 86400000).toISOString().slice(0, 10);
      await page.locator("#preferred-date").fill(appointmentDate);
      await page.locator("#preferred-time").fill("10:00");
      await page.locator(".form-submit").click();
      assert.match(await page.locator("#message-text").textContent(), /Service: Ayurvedic Products/);
      const productEnquiry = new URL(await page.locator("#continue-whatsapp").getAttribute("href"));
      assert.equal(productEnquiry.pathname, "/919363010043");
      assert.match(productEnquiry.searchParams.get("text"), /Service: Ayurvedic Products/);
      await page.locator('[data-filter="all"]').click();

      // Mobile viewports: check horizontal overflow, mobile menu toggle, and quick action bar
      for (const [width, height] of [[320, 640], [390, 844], [768, 1024]]) {
        await page.setViewportSize({ width, height });
        if (width === 320) {
          await verifyRequestedImages(`${width}x${height}`);
          assert.equal(await page.locator(".categories").evaluate((element) =>
            getComputedStyle(element).gridTemplateColumns.split(" ").length), 2, "mobile service categories should remain two columns");
        }
        const mobileLayout = await page.evaluate(() => ({
          documentWidth: document.documentElement.scrollWidth,
          actionBarVisible: getComputedStyle(document.querySelector(".quick-actions")).display !== "none"
        }));
        assert.equal(mobileLayout.documentWidth, width, `${width}x${height}: document has horizontal overflow`);
        assert.equal(mobileLayout.actionBarVisible, true, `${width}x${height}: mobile quick actions hidden`);
        const galleryStrip = page.locator("#gallery-strip");
        await galleryStrip.evaluate((strip) => {
          strip.scrollLeft = 0;
          strip.scrollBy({ left: strip.clientWidth, behavior: "instant" });
        });
        assert.ok(await galleryStrip.evaluate((strip) => strip.scrollLeft > 0), `${width}x${height}: gallery cannot be swiped`);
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
      for (const expected of ["I Junction Salons & Spa", "Serio Social", "+91 95199 42008", "+91 93630 10043", "+91 80 3559 0539", "Google Analytics", "Google Maps"]) {
        assert.ok(privacyText.includes(expected), `privacy.html missing ${expected}`);
      }
      assert.equal(await page.locator('a[href="tel:+918035590539"]').count(), 3);
      assert.equal(await page.locator('a[href="tel:+919363010043"]').count(), 0);
      assert.deepEqual(await page.locator('main a[href="tel:+918035590539"]').allTextContents(), ["+91 80 3559 0539"]);
      assert.deepEqual(await page.locator('main a[href^="https://wa.me/"]').allTextContents(), ["+91 93630 10043"]);
      assert.deepEqual(await page.locator('a[href^="https://wa.me/"]').evaluateAll((links) => links.map((link) => {
        const url = new URL(link.href);
        return { pathname: url.pathname, text: url.searchParams.get("text") };
      })), [
        { pathname: "/919363010043", text: generalWhatsAppMessage },
        { pathname: "/919363010043", text: generalWhatsAppMessage }
      ]);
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
    for (const allowed of [
      "index.html", "privacy.html", "robots.txt", "sitemap.xml", "analytics-transport.js", "assets/js/analytics.js",
      "assets/images/about-salon-experience-480.webp", "assets/images/about-salon-experience-960.webp",
      "assets/images/about-salon-experience.webp",
      "assets/images/ayurvedic-herbal-products-360.webp", "assets/images/ayurvedic-herbal-products-720.webp",
      "assets/images/ayurvedic-herbal-products.webp",
      "assets/images/salon-seating.webp", "assets/images/salon-wash-area.webp",
      "assets/images/salon-reception.webp", "assets/images/salon-spa-tub.webp"
    ]) {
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
