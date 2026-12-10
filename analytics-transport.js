// Gate Google Analytics and advertising collection at dispatch time, including batches queued by gtag.js.
self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const { hostname, pathname } = new URL(event.request.url);
  const analyticsHost = /(^|\.)(google-analytics\.com|analytics\.google\.com)$/.test(hostname);
  const ga4Collect = analyticsHost && pathname === "/g/collect";
  const googleHost = /(^|\.)google\.[a-z.]+$/.test(hostname);
  const googleAdsCollect = googleHost && /^\/ccm\/collect\/?$/.test(pathname);
  const googleCollectionPath = /(?:^|\/)(?:collect|batch)(?:\/|$)/.test(pathname);
  const unapprovedGoogleCollect = googleHost && googleCollectionPath && !googleAdsCollect;
  const signalsHost = /(^|\.)stats\.g\.doubleclick\.net$/.test(hostname);
  const adHost = /(^|\.)(googleadservices\.com|googlesyndication\.com|doubleclick\.net)$/.test(hostname)
    || (googleHost && (/^\/pagead\//.test(pathname) || googleAdsCollect));

  if (ga4Collect) {
    event.respondWith(checkConsent(event.clientId, (state) => state?.analytics === true).then(async (granted) => {
      if (!granted) return new Response(null, { status: 204 });
      const client = event.clientId && await self.clients.get(event.clientId);
      if (!client) return new Response(null, { status: 204 });
      const request = await sanitizeCollectionRequest(event.request, client);
      const stillGranted = await checkConsent(event.clientId, (state) => state?.analytics === true);
      return stillGranted ? fetch(request) : new Response(null, { status: 204 });
    }));
  } else if (signalsHost) {
    event.respondWith(checkConsent(event.clientId, (state) => state?.analytics === true && state?.marketing === true).then((granted) => (
      granted ? fetch(event.request) : new Response(null, { status: 204 })
    )));
  } else if (adHost) {
    event.respondWith(checkConsent(event.clientId, (state) => state?.marketing === true).then((granted) => (
      granted ? fetch(event.request) : new Response(null, { status: 204 })
    )));
  } else if (analyticsHost || unapprovedGoogleCollect) {
    event.respondWith(new Response(null, { status: 204 }));
  }
});

async function sanitizeCollectionRequest(request, client) {
  const page = new URL(client.url);
  const pageLocation = page.origin + (["/", "/privacy.html"].includes(page.pathname) ? page.pathname : "/");
  const pageReferrer = page.origin + "/";
  const url = new URL(request.url);
  sanitizeCollectionParameters(url.searchParams, pageLocation, pageReferrer);

  let body;
  if (request.method !== "GET" && request.method !== "HEAD" && request.body) {
    body = await request.clone().text();
    body = body.split(/\r?\n/).map((line) => {
      const parameters = new URLSearchParams(line);
      if (!parameters.has("en")) return line;
      sanitizeCollectionParameters(parameters, pageLocation, pageReferrer);
      return parameters.toString();
    }).join("\n");
  }

  const init = {
    method: request.method,
    headers: request.headers,
    mode: request.mode,
    credentials: request.credentials,
    cache: request.cache,
    redirect: request.redirect,
    referrer: "",
    referrerPolicy: "no-referrer",
    integrity: request.integrity,
    keepalive: request.keepalive,
    signal: request.signal
  };
  if (body !== undefined) init.body = body;
  return new Request(url.href, init);
}

function sanitizeCollectionParameters(parameters, pageLocation, pageReferrer) {
  if (!parameters.has("en")) return;
  parameters.set("dl", pageLocation);
  parameters.set("dr", pageReferrer);
  if (parameters.has("page_location")) parameters.set("page_location", pageLocation);
  if (parameters.has("page_referrer")) parameters.set("page_referrer", pageReferrer);
}

async function checkConsent(clientId, isAllowed) {
  const client = clientId && await self.clients.get(clientId);
  if (!client) return false;

  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    const finish = (granted) => {
      clearTimeout(timeout);
      port1.close();
      resolve(granted);
    };
    const timeout = setTimeout(() => finish(false), 1000);
    port1.onmessage = (event) => finish(isAllowed(event.data));
    try {
      client.postMessage("serio:analytics-transport", [port2]);
    } catch {
      finish(false);
    }
  }).catch(() => false);
}
