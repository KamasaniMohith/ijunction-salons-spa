const instances = new Map();
const consentKey = "serio.consent.v2";
const legacyConsentKey = "serio.analytics-consent.v1";
const consentVersion = 2;
const consentMaxAgeMs = 90 * 24 * 60 * 60 * 1000;
const cookiePrefix = "serio";
const transportUrl = new URL("../../analytics-transport.js", import.meta.url);
const deniedConsent = {
  analytics_storage: "denied",
  ad_storage: "denied",
  ad_user_data: "denied",
  ad_personalization: "denied"
};

function normalizeConsent(value, allowMarketing) {
  if (!value || typeof value !== "object") return null;
  if (typeof value.analytics !== "boolean" || typeof value.marketing !== "boolean") return null;
  return {
    analytics: value.analytics,
    marketing: allowMarketing === true ? value.marketing : false
  };
}

function sameConsent(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.analytics === b.analytics && a.marketing === b.marketing;
}

function buildSignals(consent, allowMarketing) {
  const analyticsGranted = consent?.analytics === true;
  const marketingGranted = allowMarketing === true && consent?.marketing === true;
  return {
    analytics_storage: analyticsGranted ? "granted" : "denied",
    ad_storage: marketingGranted ? "granted" : "denied",
    ad_user_data: marketingGranted ? "granted" : "denied",
    ad_personalization: marketingGranted ? "granted" : "denied"
  };
}

// One Google tag per site. Event names, parameter names and values are allowlisted.
export function createAnalytics({ enabled, marketingEnabled = false, measurementId, pageUrl, events }) {
  if (enabled !== true || !/^G-[A-Z0-9]+$/.test(measurementId)) return null;
  const canonical = new URL(pageUrl);
  if (canonical.protocol !== "https:" || location.origin !== canonical.origin) return null;
  if (instances.has(measurementId)) return instances.get(measurementId);

  const allowMarketing = marketingEnabled === true;
  const safePageUrl = canonical.origin + canonical.pathname;
  const disabledKey = "ga-disable-" + measurementId;
  const observers = new Set();
  const pending = [];
  let consent = readConsent();
  let memoryOnly = false;
  let tagState = "idle";
  let defaultsQueued = false;
  let configured = false;

  function hasTransportControl() {
    return navigator.serviceWorker?.controller?.scriptURL === transportUrl.href;
  }

  function removeLegacyKey() {
    try {
      localStorage.removeItem(legacyConsentKey);
    } catch {
      // Ignore storage cleanup errors when storage is unavailable.
    }
  }

  function readConsent(fallback = null) {
    try {
      removeLegacyKey();
      const saved = localStorage.getItem(consentKey);
      if (saved === null) return null;

      const parsed = JSON.parse(saved);
      const now = Date.now();
      const validTimestamp = typeof parsed?.updatedAt === "number"
        && Number.isFinite(parsed.updatedAt)
        && parsed.updatedAt <= now + 60_000
        && now - parsed.updatedAt <= consentMaxAgeMs;
      if (!parsed || parsed.version !== consentVersion || !validTimestamp) {
        try {
          localStorage.removeItem(consentKey);
        } catch {
          // Ignore storage removal errors.
        }
        return null;
      }
      return normalizeConsent(parsed, allowMarketing);
    } catch {
      return fallback;
    }
  }

  function gtag() {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push(arguments);
  }

  function send(name, parameters) {
    if (consent?.analytics !== true || window[disabledKey] || !hasTransportControl()) return;
    try {
      gtag("event", name, {
        ...parameters,
        page_location: safePageUrl,
        page_referrer: canonical.origin + "/",
        send_to: measurementId
      });
    } catch {
      // A blocked or failing tag must not affect the caller.
    }
  }

  function queueConsentDefaults() {
    window.dataLayer = window.dataLayer || [];
    if (defaultsQueued) return;
    defaultsQueued = true;
    gtag("consent", "default", { ...deniedConsent });
  }

  function load() {
    if (consent?.analytics !== true || window[disabledKey] || !hasTransportControl()) {
      tagState = "idle";
      pending.length = 0;
      return;
    }
    queueConsentDefaults();
    const script = document.createElement("script");
    script.async = true;
    script.referrerPolicy = "no-referrer";
    script.src = "https://www.googletagmanager.com/gtag/js?id=" + measurementId;
    script.addEventListener("load", () => {
      tagState = "loaded";
      if (!memoryOnly) syncConsent();
      if (consent?.analytics === true && !window[disabledKey] && hasTransportControl()) {
        configure();
      } else {
        window[disabledKey] = true;
        pending.length = 0;
        clearAnalyticsCookies();
      }
    }, { once: true });
    script.addEventListener("error", () => {
      script.remove();
      tagState = "idle";
      window[disabledKey] = true;
      pending.length = 0;
    }, { once: true });
    tagState = "loading";
    document.head.append(script);
  }

  async function prepareTransport() {
    const workers = navigator.serviceWorker;
    if (!workers) return false;
    if (hasTransportControl()) {
      workers.getRegistration("/").then((reg) => reg?.update().catch(() => {})).catch(() => {});
      return true;
    }

    let registration = await workers.getRegistration("/");
    const existing = registration && (registration.installing || registration.waiting || registration.active);
    if (existing && existing.scriptURL !== transportUrl.href) return false;
    if (!existing) registration = await workers.register(transportUrl, { scope: "/" });
    if (hasTransportControl()) return true;

    return new Promise((resolve) => {
      let settled = false;
      const tracked = registration && (registration.installing || registration.waiting);
      function finish(result = hasTransportControl()) {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        workers.removeEventListener("controllerchange", onControllerChange);
        tracked?.removeEventListener("statechange", onStateChange);
        resolve(result);
      }
      function onControllerChange() {
        if (hasTransportControl()) finish(true);
      }
      function onStateChange() {
        if (tracked.state === "redundant" && !hasTransportControl()) finish(false);
      }
      const timeout = setTimeout(() => finish(), 4000);
      workers.addEventListener("controllerchange", onControllerChange);
      tracked?.addEventListener("statechange", onStateChange);
    });
  }

  async function start() {
    if (tagState === "failed") {
      window[disabledKey] = true;
      pending.length = 0;
      return;
    }
    if (tagState === "ready") {
      if (!hasTransportControl()) {
        failClosed();
        return;
      }
      syncLoadedTag();
      return;
    }
    if (tagState === "loaded") {
      if (!hasTransportControl()) {
        failClosed();
        return;
      }
      configure();
      return;
    }
    if (tagState !== "idle") return;
    tagState = "gating";
    try {
      const controlled = await prepareTransport();
      if (!memoryOnly) syncConsent();
      if (controlled && consent?.analytics === true && hasTransportControl() && !window[disabledKey]) {
        load();
      } else {
        window[disabledKey] = true;
        tagState = controlled ? "idle" : "failed";
        pending.length = 0;
      }
    } catch {
      failClosed();
    }
  }

  function failClosed() {
    tagState = "failed";
    window[disabledKey] = true;
    pending.length = 0;
    clearAnalyticsCookies();
    syncLoadedTag();
  }

  function syncLoadedTag() {
    if (!configured) return;
    const analyticsGranted = consent?.analytics === true && !window[disabledKey] && hasTransportControl();
    const marketingGranted = allowMarketing && consent?.marketing === true;
    const signalsAllowed = analyticsGranted && marketingGranted;
    try {
      gtag("consent", "update", buildSignals(analyticsGranted ? consent : null, allowMarketing));
      gtag("set", {
        ads_data_redaction: !marketingGranted,
        allow_google_signals: signalsAllowed,
        allow_ad_personalization_signals: signalsAllowed
      });
    } catch {
      // Ignore tag errors on consent updates.
    }
  }

  function configure() {
    if (configured) {
      syncLoadedTag();
      return;
    }
    if (consent?.analytics !== true || window[disabledKey] || !hasTransportControl()) {
      pending.length = 0;
      return;
    }
    tagState = "failed";
    const signalsAllowed = allowMarketing && consent?.marketing === true;
    try {
      queueConsentDefaults();
      gtag("consent", "update", buildSignals(consent, allowMarketing));
      gtag("set", {
        ads_data_redaction: !signalsAllowed,
        page_location: safePageUrl,
        page_referrer: canonical.origin + "/",
        linker: { accept_incoming: false }
      });
      gtag("js", new Date());
      gtag("config", measurementId, {
        page_location: safePageUrl,
        page_referrer: canonical.origin + "/",
        ignore_referrer: true,
        allow_google_signals: signalsAllowed,
        allow_ad_personalization_signals: signalsAllowed,
        cookie_prefix: cookiePrefix,
        cookie_domain: "none",
        cookie_path: "/",
        cookie_flags: "SameSite=Lax;Secure",
        cookie_expires: 90 * 24 * 60 * 60,
        cookie_update: false
      });
      configured = true;
      tagState = "ready";
      for (const [name, parameters] of pending) {
        if (consent?.analytics !== true || window[disabledKey] || !hasTransportControl()) break;
        send(name, parameters);
      }
    } catch {
      window[disabledKey] = true;
    } finally {
      pending.length = 0;
    }
  }

  function clearAnalyticsCookies() {
    try {
      const suffix = measurementId.slice(2);
      const names = new Set([
        "_ga",
        "_ga_" + suffix,
        cookiePrefix + "_ga",
        cookiePrefix + "_ga_" + suffix
      ]);
      const host = location.hostname;
      const domains = new Set([null, host, "." + host]);
      const parentDomain = host.replace(/^www\./, "");
      if (parentDomain !== host) {
        domains.add(parentDomain);
        domains.add("." + parentDomain);
      }
      for (const name of names) {
        for (const domain of domains) {
          document.cookie = name + "=; Max-Age=0; Path=/; SameSite=Lax; Secure"
            + (domain ? "; Domain=" + domain : "");
        }
      }
    } catch {
      // Some browsers disable cookie access entirely.
    }
  }

  function applyConsent() {
    const analyticsGranted = consent?.analytics === true;
    window[disabledKey] = !analyticsGranted || tagState === "failed";
    if (analyticsGranted) {
      start();
    } else {
      pending.length = 0;
      clearAnalyticsCookies();
      syncLoadedTag();
      clearAnalyticsCookies();
    }
  }

  function updateConsent(value) {
    if (sameConsent(value, consent)) return;
    consent = value;
    applyConsent();
    for (const observer of observers) observer(consent);
  }

  function syncConsent() {
    updateConsent(readConsent(consent));
  }

  window.addEventListener("storage", (event) => {
    if (event.key === consentKey || event.key === legacyConsentKey || event.key === null) syncConsent();
  });
  window.addEventListener("pageshow", () => syncConsent());
  window.addEventListener("focus", () => syncConsent());
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) syncConsent();
  });
  navigator.serviceWorker?.addEventListener("controllerchange", () => {
    if (tagState !== "idle" && !hasTransportControl()) failClosed();
  });
  navigator.serviceWorker?.addEventListener("message", (event) => {
    if (event.source?.scriptURL !== transportUrl.href || event.data !== "serio:analytics-transport") return;
    if (!memoryOnly) syncConsent();
    const latest = memoryOnly ? consent : readConsent(consent);
    const analyticsOk = consent?.analytics === true && latest?.analytics === true && !window[disabledKey] && hasTransportControl();
    event.ports[0]?.postMessage({
      analytics: analyticsOk,
      marketing: allowMarketing && consent?.marketing === true && latest?.marketing === true
    });
  });

  const analytics = {
    get consent() {
      return consent ? { ...consent } : null;
    },
    get marketingEnabled() {
      return allowMarketing;
    },
    onConsentChange(observer) { observers.add(observer); },
    setConsent(value) {
      const normalized = normalizeConsent(value, allowMarketing);
      if (!normalized) return;
      try {
        localStorage.setItem(consentKey, JSON.stringify({
          version: consentVersion,
          ...normalized,
          updatedAt: Date.now()
        }));
        localStorage.removeItem(legacyConsentKey);
        memoryOnly = false;
      } catch {
        // Apply the choice for the current page when storage is unavailable.
        memoryOnly = true;
      }
      updateConsent(normalized);
    },
    track(name, values = {}) {
      if (!memoryOnly) syncConsent();
      if (consent?.analytics !== true || window[disabledKey] || !Object.hasOwn(events, name)) return;
      const parameters = {};
      for (const [key, allowed] of Object.entries(events[name])) {
        if (!allowed.includes(values[key])) return;
        parameters[key] = values[key];
      }
      if (tagState === "ready") {
        if (!hasTransportControl()) {
          failClosed();
          return;
        }
        send(name, parameters);
      } else if ((tagState === "gating" || tagState === "loading") && pending.length < 24) {
        pending.push([name, parameters]);
      }
    }
  };

  instances.set(measurementId, analytics);
  applyConsent();
  return analytics;
}
