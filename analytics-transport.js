// Gate Google Analytics and advertising collection at dispatch time, including batches queued by gtag.js.
self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const { hostname, pathname } = new URL(event.request.url);
  const analyticsHost = /(^|\.)(google-analytics\.com|analytics\.google\.com)$/.test(hostname);
  const googleCollect = /(^|\.)google\.[a-z.]+$/.test(hostname) && /\/collect$/.test(pathname);
  const signalsHost = /(^|\.)stats\.g\.doubleclick\.net$/.test(hostname);
  const adHost = /(^|\.)(googleadservices\.com|googlesyndication\.com|doubleclick\.net)$/.test(hostname)
    || (/(^|\.)google\.[a-z.]+$/.test(hostname) && /^\/pagead\//.test(pathname));

  if (analyticsHost || googleCollect) {
    event.respondWith(checkConsent(event.clientId, (state) => state?.analytics === true).then((granted) => (
      granted ? fetch(event.request) : new Response(null, { status: 204 })
    )));
  } else if (signalsHost) {
    event.respondWith(checkConsent(event.clientId, (state) => state?.analytics === true && state?.marketing === true).then((granted) => (
      granted ? fetch(event.request) : new Response(null, { status: 204 })
    )));
  } else if (adHost) {
    event.respondWith(checkConsent(event.clientId, (state) => state?.marketing === true).then((granted) => (
      granted ? fetch(event.request) : new Response(null, { status: 204 })
    )));
  }
});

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
