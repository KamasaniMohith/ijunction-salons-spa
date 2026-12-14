import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(new URL("../references/analytics-test-tools/package.json", import.meta.url));
const { chromium } = require("playwright-core");
const root = new URL("../", import.meta.url);
const canonical = "https://www.ijunctionsalonandspa.com";
const measurementId = "G-TESTLOCAL1";
const consentKey = "serio.consent.v2";
const legacyConsentKey = "serio.analytics-consent.v1";
const chromePath = process.env.ANALYTICS_TEST_CHROME || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const browser = await chromium.launch({ executablePath: chromePath, headless: true });
const contentTypes = { css: "text/css", html: "text/html", js: "text/javascript", png: "image/png", svg: "image/svg+xml", webp: "image/webp", xml: "application/xml" };
const acceptBtn = '[data-consent-action="accept"]';
const rejectBtn = '[data-consent-action="reject"]';
const saveBtn = '[data-consent-action="save"]';
const categoriesGroup = ".consent-categories";
const analyticsBox = '[data-consent-category="analytics"]';
const marketingBox = '[data-consent-category="marketing"]';
const panel = "#analytics-consent";
const settings = "#analytics-settings";
const generalWhatsAppMessage = "Hi! I'm interested in your salon and spa services. Could you please share more details about the services, pricing and appointment availability?";
const markers = ["Mock Visitor", "5551234567", "private@example.test", "1234-01-01", "20:37", "wa.me", "919363010043", "918035590539", "+91 80 3559 0539", generalWhatsAppMessage, "private-referrer", "private-fragment"];

const mockTag = `
  const enabled = () => !window['ga-disable-${measurementId}'];
  const layer = window.dataLayer || [];
  window.defaultsQueuedBeforeTag = layer.some(([cmd, type, signals]) => (
    cmd === 'consent' && type === 'default'
    && signals?.analytics_storage === 'denied'
    && signals?.ad_storage === 'denied'
    && signals?.ad_user_data === 'denied'
    && signals?.ad_personalization === 'denied'
  ));
  const push = layer.push.bind(layer);
  let config;
  function collect(name, params = {}) {
    if (!enabled() || !config) return;
    const payload = new URLSearchParams({
      v: '2', tid: '${measurementId}', en: name, dl: location.href, dr: document.referrer
    });
    for (const [key, value] of Object.entries(params)) {
      if (key !== 'send_to') payload.set(key, String(value));
    }
    fetch('https://www.google-analytics.com/g/collect', {
      method: 'POST', mode: 'no-cors',
      headers: { 'content-type': 'text/plain;charset=UTF-8' },
      body: payload.toString()
    }).catch(() => {});
  }
  window.mockAutoEvent = collect;
  window.mockQueuedBatch = () => collect('previously_queued');
  window.mockSignalsPing = () => fetch('https://stats.g.doubleclick.net/g/collect', {
    method: 'POST', mode: 'no-cors', body: JSON.stringify({ name: 'signals_ping' })
  });
  layer.push = (...args) => {
    for (const [command, key, options] of args) {
      if (command === 'config' && enabled()) {
        config = options;
        document.cookie = options.cookie_prefix + '_ga=test; Path=/; Secure';
        document.cookie = options.cookie_prefix + '_ga_' + key.slice(2) + '=test; Path=/; Secure';
        document.cookie = '_ga=test; Path=/; Secure';
        document.cookie = '_ga_' + key.slice(2) + '=test; Path=/; Secure';
        if (options.send_page_view !== false) collect('page_view');
      }
      if (command === 'event') collect(key, options);
    }
    return push(...args);
  };
`;

async function fixture({ width = 390, enabled = true, marketingEnabled = false, stored, legacyStored, tag = "mock", workerStatus = 200, releaseTag, serviceWorkers = "allow" } = {}) {
  const context = await browser.newContext({ viewport: { width, height: width === 320 ? 640 : 900 }, reducedMotion: "reduce", serviceWorkers });
  const errors = [];
  const tagRequests = [];
  const collects = [];
  const signalsHits = [];
  const unapprovedCollections = [];
  const outs = [];
  context.on("page", (page) => {
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
  });
  await context.addInitScript(({ stored, legacyStored, consentKey, legacyConsentKey }) => {
    if (window.top !== window || !["http:", "https:"].includes(location.protocol)) return;
    if (stored !== undefined) localStorage.setItem(consentKey, stored);
    if (legacyStored !== undefined) localStorage.setItem(legacyConsentKey, legacyStored);
    window.blockedCtas = [];
    window.cls = 0;
    window.holdTransportMessages = false;
    window.heldTransportPorts = [];
    navigator.serviceWorker?.addEventListener("message", (event) => {
      if (window.holdTransportMessages && event.data === "serio:analytics-transport") {
        event.stopImmediatePropagation();
        window.heldTransportPorts.push(event.ports[0]);
      }
    });
    new PerformanceObserver((entries) => {
      for (const entry of entries.getEntries()) {
        if (!entry.hadRecentInput) window.cls += entry.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
    window.addEventListener("click", (event) => {
      const link = event.target.closest("a[data-analytics-event]");
      if (link && (link.protocol === "tel:" || ["click_whatsapp", "click_directions"].includes(link.dataset.analyticsEvent))) {
        window.blockedCtas.push(link.dataset.analyticsEvent);
        event.preventDefault();
      }
    });
  }, { stored, legacyStored, consentKey, legacyConsentKey });

  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "www.googletagmanager.com") {
      tagRequests.push(url.href);
      if (releaseTag) await releaseTag;
      if (tag === "blocked") return route.abort();
      return route.fulfill({ contentType: "text/javascript", body: mockTag });
    }
    const analyticsHost = /(^|\.)(google-analytics\.com|analytics\.google\.com)$/.test(url.hostname);
    const googleHost = /(^|\.)google\.[a-z.]+$/.test(url.hostname);
    if (analyticsHost && url.pathname === "/g/collect") {
      const parameters = new URLSearchParams(route.request().postData() || url.search);
      collects.push({
        name: parameters.get("en"),
        page: parameters.get("dl"),
        referrer: parameters.get("dr"),
        requestReferrer: route.request().headers().referer || null,
        parameters: Object.fromEntries(parameters)
      });
      return route.fulfill({ status: 204 });
    }
    if (analyticsHost || (googleHost && /(?:^|\/)(?:collect|batch)(?:\/|$)/.test(url.pathname))) {
      unapprovedCollections.push(url.href);
      return route.fulfill({ status: 204 });
    }
    if (url.hostname === "stats.g.doubleclick.net") {
      signalsHits.push(JSON.parse(route.request().postData()));
      return route.fulfill({ status: 204 });
    }
    if (url.hostname === "wa.me") outs.push(url.href);
    if (![
      "www.ijunctionsalonandspa.com", "ijunctionsalonandspa.com", "localhost", "salon-preview.vercel.app"
    ].includes(url.hostname) || url.pathname === "/private-referrer") {
      return route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Intercepted external destination</title>" });
    }
    const path = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    if (path === "analytics-transport.js" && workerStatus !== 200) {
      return route.fulfill({ status: workerStatus, contentType: "text/plain", body: "Not found" });
    }
    const extension = path.split(".").at(-1);
    let body = await readFile(new URL(path, root));
    if (path === "assets/js/site-analytics.js") {
      let text = body.toString();
      text = text.replace(/enabled:\s*(true|false)/, `enabled: ${enabled}`).replace("G-5DW0VLW8JP", measurementId);
      text = text.replace(/marketingEnabled:\s*(true|false)/, `marketingEnabled: ${marketingEnabled}`);
      body = text;
    }
    return route.fulfill({ contentType: contentTypes[extension] || "application/octet-stream", body });
  });

  const page = await context.newPage();
  return { context, page, errors, tagRequests, collects, signalsHits, unapprovedCollections, outs };
}

async function fillEnquiry(page) {
  await page.locator("#customer-name").fill(markers[0]);
  await page.locator("#customer-phone").fill(markers[1]);
  await page.locator("#preferred-service").selectOption({ index: 1 });
  const date = await page.locator("#preferred-date").getAttribute("min");
  const nextDay = new Date(Date.parse(date) + 86400000).toISOString().slice(0, 10);
  await page.locator("#preferred-date").fill(nextDay);
  await page.locator("#preferred-time").fill(markers[4]);
  await page.locator("#enquiry-notes").fill(markers[2]);
  return nextDay;
}

async function waitForEvents(page, count) {
  await page.waitForFunction((count) => window.dataLayer?.filter(([command]) => command === "event").length >= count, count);
}

for (const width of [320, 390, 768, 1440]) {
  await test(`${width}px: analytics-only UI, consent defaults before tag, 12 events, privacy page, withdrawal`, async () => {
    const { context, page, tagRequests, collects, signalsHits, errors, outs } = await fixture({ width });
    try {
      await page.goto(canonical + "/?utm_campaign=private%40example.test&date=1234-01-01#private-fragment", {
        referer: canonical + "/private-referrer?contact=5551234567"
      });
      await page.locator(acceptBtn).waitFor();
      assert.equal(await page.locator(acceptBtn).textContent(), "Accept analytics");
      assert.equal(await page.locator(rejectBtn).textContent(), "Reject");
      assert.equal(await page.locator(settings).textContent(), "Cookie Settings");
      assert.equal(await page.locator(categoriesGroup).isVisible(), false);
      assert.equal(await page.locator(saveBtn).isVisible(), false);

      assert.deepEqual(await page.locator('a[href^="tel:"]').evaluateAll((links) => links.map((link) => link.getAttribute("href"))),
        ["tel:+919363010043", "tel:+919363010043", "tel:+918035590539", "tel:+919363010043", "tel:+919363010043", "tel:+918035590539", "tel:+919363010043"]);
      const generalWhatsAppLinks = await page.locator('a[href^="https://wa.me/"]').evaluateAll((links) => links.map((link) => {
        const url = new URL(link.href);
        return { pathname: url.pathname, text: url.searchParams.get("text") };
      }));
      assert.equal(generalWhatsAppLinks.length, 4);
      assert.ok(generalWhatsAppLinks.every(({ pathname, text }) => pathname === "/919363010043" && text === generalWhatsAppMessage));
      assert.equal(await page.locator('a[href="https://maps.app.goo.gl/EUfuM6dwssaGWNzF6"]').count(), 1);
      assert.equal(await page.locator("#salon-map").getAttribute("loading"), "lazy");
      await page.locator(".map-toggle").click();
      assert.equal(await page.locator(".map-toggle").getAttribute("aria-pressed"), "true");

      const initialLayout = await page.evaluate(() => {
        const box = (selector) => document.querySelector(selector).getBoundingClientRect();
        const consent = box("#analytics-consent");
        const action = box(".quick-actions");
        return { width: document.documentElement.scrollWidth, consentBottom: consent.bottom, actionTop: action.top, consentLeft: consent.left, consentRight: consent.right };
      });
      assert.equal(initialLayout.width, width);
      assert.ok(initialLayout.consentLeft >= 0 && initialLayout.consentRight <= width);
      if (width < 900) assert.ok(initialLayout.consentBottom < initialLayout.actionTop);
      assert.equal(await page.evaluate(() => !!window.dataLayer), false);
      assert.deepEqual(tagRequests, []);

      await page.locator("#appointment-form").scrollIntoViewIfNeeded();
      await page.locator(panel).waitFor({ state: "hidden" });
      await page.evaluate(() => window.scrollTo(0, 0));

      // Reject
      await page.locator(rejectBtn).click();
      await page.reload();
      await page.locator(settings).waitFor();
      assert.equal(await page.locator(panel).isVisible(), false);
      const savedRejected = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), consentKey));
      assert.equal(savedRejected.version, 2);
      assert.equal(savedRejected.analytics, false);
      assert.equal(savedRejected.marketing, false);
      assert.equal(typeof savedRejected.updatedAt, "number");
      await page.locator('.hero-actions [data-analytics-event="view_services"]').click();
      await page.locator(".form-submit").click();
      assert.equal(await page.locator("#message-preview").isVisible(), false);
      await fillEnquiry(page);
      await page.locator(".form-submit").click();
      assert.equal(await page.locator("#message-preview").isVisible(), true);
      assert.deepEqual([tagRequests.length, collects.length], [0, 0]);

      // Reload and Accept analytics
      await page.reload();
      await page.locator(settings).click();
      assert.equal(await page.evaluate(() => document.activeElement.id), "analytics-consent");
      await page.keyboard.press("Escape");
      assert.equal(await page.evaluate(() => document.activeElement.id), "analytics-settings");
      await page.locator(settings).click();
      await page.locator(acceptBtn).click();
      await page.waitForFunction(() => !!window.mockAutoEvent);
      await page.waitForFunction(() => window.dataLayer.some(([command]) => command === "config"));

      // Verify consent defaults were queued BEFORE gtag.js executed
      assert.equal(await page.evaluate(() => window.defaultsQueuedBeforeTag), true);

      // Signals / advertising must stay blocked
      await page.evaluate(() => window.mockSignalsPing());
      assert.equal(signalsHits.length, 0);

      const scrollHit = context.waitForEvent("response", (response) => response.request().serviceWorker()
        && response.request().postData()?.includes("en=scroll"));
      await page.evaluate(() => window.mockAutoEvent("scroll"));
      await scrollHit;
      assert.deepEqual(collects.at(-1), {
        name: "scroll",
        page: canonical + "/",
        referrer: canonical + "/",
        requestReferrer: null,
        parameters: {
          v: "2",
          tid: measurementId,
          en: "scroll",
          dl: canonical + "/",
          dr: canonical + "/"
        }
      });

      const callLocation = width < 900 ? "mobile_bar" : "hero_details";
      await page.locator(`[data-analytics-event="click_call"][data-cta-location="${callLocation}"]`).click();
      await page.locator('a[href="tel:+919363010043"][data-cta-location="contact_details"]').click();
      await page.locator('a[href="tel:+918035590539"][data-cta-location="contact_details"]').click();
      await page.locator(`[data-analytics-event="click_whatsapp"][data-cta-location="${callLocation}"]`).click();
      await page.locator('[data-analytics-event="click_directions"]').click();
      await page.locator('.hero-actions [data-analytics-event="view_services"]').click();
      await page.locator('[data-category-link="hair"]').click();
      await page.locator('[data-filter="ayurvedic-products"]').click();
      await page.locator('[data-filter="ayurvedic-products"]').click();
      await page.locator('[data-category-link="ayurvedic-products"]').click();
      await page.locator(".form-submit").click();
      assert.equal(await page.locator("#message-preview").isVisible(), false);
      const nextDay = await fillEnquiry(page);
      await page.locator(".form-submit").click();
      const [popup] = await Promise.all([page.waitForEvent("popup"), page.locator("#continue-whatsapp").click()]);
      await popup.close();
      assert.equal(outs.length, 1);
      assert.equal(new URL(outs[0]).pathname, "/919363010043");
      assert.equal(new URL(outs[0]).searchParams.get("text"), await page.locator("#message-text").textContent());
      for (const marker of markers.slice(0, 3)) assert.ok(new URL(outs[0]).searchParams.get("text").includes(marker));

      await waitForEvents(page, 12);
      const commands = await page.evaluate(() => window.dataLayer.map((entry) => Array.from(entry)));
      assert.equal(commands.filter(([command]) => command === "js").length, 1);
      assert.equal(commands.filter(([command]) => command === "config").length, 1);
      assert.deepEqual(commands.filter(([command]) => command === "consent"), [
        ["consent", "default", { analytics_storage: "denied", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" }],
        ["consent", "update", { analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" }]
      ]);
      const configOptions = commands.find(([command]) => command === "config")[2];
      assert.equal(configOptions.allow_google_signals, false);
      assert.equal(configOptions.allow_ad_personalization_signals, false);
      const expected = [
        ["click_call", callLocation], ["click_call", "contact_details"], ["click_call", "contact_details"],
        ["click_whatsapp", callLocation], ["click_directions", "contact_map"],
        ["view_services", "hero", "all"], ["view_services", "category_card", "hair"],
        ["view_services", "menu_filter", "ayurvedic-products"], ["view_services", "category_card", "ayurvedic-products"],
        ["appointment_start", "appointment_form"], ["appointment_preview", "appointment_form"], ["appointment_handoff", "appointment_preview"]
      ];
      assert.deepEqual(commands.filter(([command]) => command === "event").map(([, name, params]) => [name, params.cta_location, ...(params.service_category ? [params.service_category] : [])]), expected);
      assert.equal(tagRequests.length, 1);
      assert.equal(new URL(tagRequests[0]).searchParams.get("id"), measurementId);

      // Withdraw via Reject
      await page.evaluate(() => { document.cookie = "unrelated=keep; Path=/; Secure"; });
      assert.ok((await context.cookies(canonical)).some(({ name }) => name === "_ga"));
      assert.ok((await context.cookies(canonical)).some(({ name }) => name === "_ga_TESTLOCAL1"));
      await page.locator(settings).click();
      await page.locator(rejectBtn).click();
      await page.locator(`[data-analytics-event="click_call"][data-cta-location="${callLocation}"]`).click();
      await page.evaluate(() => window.mockAutoEvent("scroll"));
      await page.evaluate(() => window.mockQueuedBatch());
      assert.equal(await page.evaluate(() => window["ga-disable-G-TESTLOCAL1"]), true);
      assert.deepEqual((await context.cookies(canonical)).filter(({ name }) => (
        ["_ga", "_ga_TESTLOCAL1", "serio_ga", "serio_ga_TESTLOCAL1"].includes(name)
      )), []);
      assert.ok((await context.cookies(canonical)).some(({ name, value }) => name === "unrelated" && value === "keep"));
      assert.equal(await page.locator("#message-preview").isVisible(), true);

      // Re-accept via Accept analytics -> configures once, no duplicate page_view
      await page.locator(settings).click();
      await page.locator(acceptBtn).click();
      const lastHit = context.waitForEvent("response", (response) => response.request().serviceWorker()
        && response.request().postData()?.includes("en=click_directions"));
      await page.locator('[data-analytics-event="click_directions"]').click();
      await lastHit;
      await page.evaluate(() => window.mockSignalsPing());
      assert.equal(signalsHits.length, 0);
      await waitForEvents(page, 11);
      assert.equal(await page.evaluate(() => window.dataLayer.filter(([command]) => command === "config").length), 1);
      assert.equal(tagRequests.length, 1);
      assert.equal(collects.filter(({ name }) => name === "page_view").length, 1);
      assert.equal(collects.length, 15);
      assert.ok(collects.every(({ page, referrer }) => page === canonical + "/" && referrer === canonical + "/"));
      for (const marker of [...markers, nextDay]) {
        assert.ok(!JSON.stringify(collects).includes(marker), `unexpected analytics data: ${marker}`);
      }

      // Navigate to Privacy Policy page from footer
      await page.locator('footer a[href="/privacy.html"]').click();
      await page.waitForURL(canonical + "/privacy.html");
      await page.waitForFunction(() => window.dataLayer?.some(([command]) => command === "config"));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      assert.equal(await page.locator('a[href="tel:+919519942008"]').count(), 2);
      await page.locator(settings).click();
      assert.equal(await page.locator(categoriesGroup).isVisible(), false);
      await page.locator("[data-close-analytics]").click();
      assert.ok(collects.some(({ page, name }) => page === canonical + "/privacy.html" && name === "page_view"));
      assert.ok(collects.every(({ page, referrer }) => (
        page === canonical + "/" || page === canonical + "/privacy.html"
      ) && referrer === canonical + "/"));

      assert.deepEqual(errors, []);
      const cls = await page.evaluate(() => window.cls);
      assert.ok(cls < 0.1, `CLS ${cls} at ${width}px`);
      console.log(`${width}px: analytics-only UI, defaults queued pre-tag, 10 events, /privacy.html, withdrawal, 0 PII, CLS ${cls.toFixed(3)}`);
    } finally {
      await context.close();
    }
  });
}

await test("stale legacy v1, expired v2, and missing timestamp reset to undecided all-denied", async () => {
  const ninetyOneDaysAgo = Date.now() - 91 * 24 * 60 * 60 * 1000;
  for (const init of [
    { legacyStored: "granted" },
    { stored: JSON.stringify({ version: 2, analytics: true, marketing: true, updatedAt: ninetyOneDaysAgo }) },
    { stored: JSON.stringify({ version: 2, analytics: true, marketing: false }) },
    { stored: JSON.stringify({ version: 1, analytics: true, marketing: true, updatedAt: Date.now() }) }
  ]) {
    const { context, page, tagRequests, collects, errors } = await fixture(init);
    try {
      await page.goto(canonical);
      await page.locator(acceptBtn).waitFor();
      assert.equal(await page.locator(panel).isVisible(), true);
      assert.equal(await page.evaluate((key) => localStorage.getItem(key), consentKey), null);
      assert.equal(await page.evaluate((key) => localStorage.getItem(key), legacyConsentKey), null);
      assert.equal(await page.evaluate(() => !!window.dataLayer), false);
      assert.deepEqual([tagRequests.length, collects.length, errors.length], [0, 0, 0]);
    } finally {
      await context.close();
    }
  }
});

await test("stored marketing:true stays denied while marketingEnabled is false", async () => {
  const { context, page, signalsHits, errors } = await fixture({
    stored: JSON.stringify({ version: 2, analytics: true, marketing: true, updatedAt: Date.now() })
  });
  try {
    await page.goto(canonical);
    await page.waitForFunction(() => window.dataLayer?.some(([command]) => command === "config"));
    const consentCommands = await page.evaluate(() => window.dataLayer.filter(([command]) => command === "consent").map((e) => Array.from(e)));
    assert.deepEqual(consentCommands, [
      ["consent", "default", { analytics_storage: "denied", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" }],
      ["consent", "update", { analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" }]
    ]);
    await page.evaluate(() => window.mockSignalsPing());
    assert.equal(signalsHits.length, 0);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

await test("analytics consent cannot forward advertising or unapproved Google collection paths", async () => {
  const { context, page, unapprovedCollections, errors } = await fixture({
    stored: JSON.stringify({ version: 2, analytics: true, marketing: false, updatedAt: Date.now() })
  });
  try {
    await page.goto(canonical);
    await page.waitForFunction(() => window.dataLayer?.some(([command]) => command === "config"));
    await page.evaluate(async () => {
      await Promise.all([
        "https://www.google.com/ccm/collect?en=ad_conversion",
        "https://www.google.com/ccm/collect/?en=ad_conversion_trailing_slash",
        "https://www.google.com/collect?en=unknown_collection",
        "https://www.google.com/collect/?en=unknown_trailing_slash",
        "https://www.google-analytics.com/collect?en=legacy_path"
      ].map((url) => fetch(url, { mode: "no-cors" })));
    });
    assert.deepEqual(unapprovedCollections, []);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

await test("future marketingEnabled:true supports independent categories without GA4 on marketing-only", async () => {
  const { context, page, tagRequests, collects, signalsHits, errors } = await fixture({ marketingEnabled: true });
  try {
    await page.goto(canonical);
    await page.locator(saveBtn).waitFor();
    assert.equal(await page.locator(categoriesGroup).isVisible(), true);
    await page.locator(marketingBox).check();
    await page.locator(saveBtn).click();
    assert.equal(await page.evaluate(() => !!window.dataLayer), false);
    assert.deepEqual([tagRequests.length, collects.length, signalsHits.length, errors.length], [0, 0, 0, 0]);
  } finally {
    await context.close();
  }
});

await test("unavailable or failing analytics-transport.js fails closed", async () => {
  const { context, page, tagRequests, collects, errors } = await fixture({
    workerStatus: 404,
    stored: JSON.stringify({ version: 2, analytics: true, marketing: false, updatedAt: Date.now() })
  });
  try {
    await page.goto(canonical);
    await page.locator(settings).waitFor();
    await fillEnquiry(page);
    await page.locator(".form-submit").click();
    assert.equal(await page.locator("#message-preview").isVisible(), true);
    assert.equal(await page.evaluate(() => window["ga-disable-G-TESTLOCAL1"]), true);
    assert.equal(await page.evaluate(() => !!window.dataLayer), false);
    assert.deepEqual([tagRequests.length, collects.length], [0, 0]);
    assert.ok(errors.every((message) => /404|ServiceWorker|Failed to load/i.test(message)));
  } finally {
    await context.close();
  }
});

await test("disabled build, localhost, apex and Vercel preview stay inert even with stored consent", async () => {
  const validConsent = JSON.stringify({ version: 2, analytics: true, marketing: true, updatedAt: Date.now() });
  for (const [url, enabled] of [
    [canonical, false], ["http://localhost:8000", true], ["https://salon-preview.vercel.app", true], ["https://ijunctionsalonandspa.com", true]
  ]) {
    const { context, page, tagRequests, collects, errors } = await fixture({ enabled, stored: validConsent });
    try {
      await page.goto(url);
      await page.locator(".form-submit").click();
      assert.equal(await page.locator(panel).isVisible(), false);
      assert.equal(await page.locator(settings).isVisible(), false);
      assert.equal(await page.evaluate(() => !!window.dataLayer), false);
      assert.deepEqual([tagRequests.length, collects.length], [0, 0], url);
      assert.deepEqual(errors, [], url);
    } finally {
      await context.close();
    }
  }
});

await test("withdrawal while loading queues defaults only, propagates across tabs, and re-accept configures once", async () => {
  const { promise, resolve } = Promise.withResolvers();
  const { context, page, tagRequests, collects } = await fixture({ releaseTag: promise });
  try {
    await page.goto(canonical);
    await page.locator(acceptBtn).click();
    await context.waitForEvent("request", (request) => request.url().startsWith("https://www.googletagmanager.com/gtag/js"));
    await page.locator('.hero-actions [data-analytics-event="view_services"]').click();
    await page.locator(settings).click();
    await page.locator(rejectBtn).click();
    resolve();
    await page.waitForFunction(() => !!window.mockAutoEvent);
    const commandsAfterWithdraw = await page.evaluate(() => window.dataLayer.map((e) => Array.from(e)));
    assert.deepEqual(commandsAfterWithdraw, [
      ["consent", "default", { analytics_storage: "denied", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" }]
    ]);
    await page.locator(settings).click();
    await page.locator(acceptBtn).click();
    await page.waitForFunction(() => window.dataLayer.some(([command]) => command === "config"));
    const other = await context.newPage();
    await other.goto(canonical);
    await other.locator(settings).click();
    await other.locator(rejectBtn).click();
    await page.waitForFunction(() => window["ga-disable-G-TESTLOCAL1"]);
    assert.deepEqual((await context.cookies(canonical)).filter(({ name }) => (
      ["_ga", "_ga_TESTLOCAL1", "serio_ga", "serio_ga_TESTLOCAL1"].includes(name)
    )), []);
    await page.evaluate(() => window.mockAutoEvent("scroll"));
    assert.equal(await page.evaluate(() => window.dataLayer.filter(([command]) => command === "config").length), 1);
    assert.equal(tagRequests.length, 2);
    assert.ok(collects.every(({ name }) => name === "page_view"));
    await page.reload();
    await page.locator(settings).waitFor();
    assert.equal(tagRequests.length, 2);
    assert.equal(await page.evaluate(() => !!window.mockAutoEvent), false);
    assert.deepEqual((await context.cookies(canonical)).filter(({ name }) => (
      ["_ga", "_ga_TESTLOCAL1", "serio_ga", "serio_ga_TESTLOCAL1"].includes(name)
    )), []);
  } finally {
    resolve();
    await context.close();
  }
});

await test("withdrawal during collection sanitization blocks the forwarded request", async () => {
  const { context, page, collects } = await fixture();
  try {
    await page.goto(canonical);
    const pageView = context.waitForEvent("response", (response) => response.request().serviceWorker()
      && response.request().postData()?.includes("en=page_view"));
    await page.locator(acceptBtn).click();
    await pageView;
    await page.waitForFunction(() => window.dataLayer?.some(([command]) => command === "config"));
    const sentBeforeProbe = collects.length;
    await page.evaluate(() => {
      window.holdTransportMessages = true;
      window.raceFetchDone = false;
      const body = new URLSearchParams({
        v: "2",
        tid: "G-TESTLOCAL1",
        en: "withdrawal_race_probe",
        dl: location.href,
        dr: document.referrer
      }).toString();
      fetch("https://www.google-analytics.com/g/collect", {
        method: "POST",
        mode: "no-cors",
        headers: { "content-type": "text/plain;charset=UTF-8" },
        body
      }).then(
        () => { window.raceFetchDone = true; },
        () => { window.raceFetchDone = true; }
      );
    });
    await page.waitForFunction(() => window.heldTransportPorts.length === 1);
    await page.evaluate(() => window.heldTransportPorts.shift().postMessage({ analytics: true, marketing: false }));
    await page.waitForFunction(() => window.heldTransportPorts.length === 1);
    await page.locator(settings).click();
    await page.locator(rejectBtn).click();
    await page.evaluate(() => window.heldTransportPorts.shift().postMessage({ analytics: false, marketing: false }));
    await page.waitForFunction(() => window.raceFetchDone);
    assert.equal(await page.evaluate(() => window["ga-disable-G-TESTLOCAL1"]), true);
    assert.equal(collects.length, sentBeforeProbe);
    assert.ok(!collects.some(({ name }) => name === "withdrawal_race_probe"));
  } finally {
    await context.close();
  }
});

await test("a blocked Google script leaves enquiry controls functional", async () => {
  const { context, page, tagRequests, collects, errors } = await fixture({ tag: "blocked" });
  try {
    await page.goto(canonical);
    await page.locator(acceptBtn).click();
    await fillEnquiry(page);
    await page.locator(".form-submit").click();
    assert.equal(await page.locator("#message-preview").isVisible(), true);
    assert.equal(tagRequests.length, 1);
    assert.deepEqual(collects, []);
    assert.ok(errors.every((message) => /Failed to load resource: net::ERR_FAILED/.test(message)));
  } finally {
    await context.close();
  }
});

await test("without service-worker control, analytics stays off even after acceptance", async () => {
  const { context, page, tagRequests, collects, errors } = await fixture({ serviceWorkers: "block" });
  try {
    await page.goto(canonical);
    await page.locator(acceptBtn).click();
    await fillEnquiry(page);
    await page.locator(".form-submit").click();
    assert.equal(await page.locator("#message-preview").isVisible(), true);
    assert.equal(await page.evaluate(() => !!window.dataLayer), false);
    assert.deepEqual([tagRequests.length, collects.length, errors.length], [0, 0, 0]);
  } finally {
    await context.close();
  }
});

await browser.close();
