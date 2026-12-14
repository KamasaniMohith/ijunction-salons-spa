# I Junction Salons & Spa

A static website built with HTML, CSS and JavaScript, managed by Serio Social on behalf of I Junction Salons & Spa.

## Architecture

- [index.html](index.html): Single-page salon showcase, service menu, gallery viewer, WhatsApp appointment draft builder, Google Maps embed and footer.
- [privacy.html](privacy.html): Privacy notice covering I Junction Salons & Spa, Serio Social website management, appointment/WhatsApp handling, Google Maps, optional analytics-only launch behavior, future advertising boundaries and withdrawal.
- [assets/css/styles.css](assets/css/styles.css): Responsive ivory, gold and charcoal design system, mobile action bar and consent UI.
- [assets/js/main.js](assets/js/main.js): Mobile navigation, scroll-linked section indicators, service filtering, WhatsApp draft preparation, gallery lightbox and map interaction toggle.
- [assets/js/site-analytics.js](assets/js/site-analytics.js): Site configuration (`enabled: false`, `marketingEnabled: false`), canonical path allowlist (`/` and `/privacy.html`), consent UI bindings and allowlisted event listeners.
- [assets/js/analytics.js](assets/js/analytics.js): Reusable Basic Consent Mode v2 controller, queued consent defaults before tag execution, versioned consent storage (`serio.consent.v2` with 90-day TTL), cross-tab/lifecycle sync, Service Worker lifecycle verification and fail-closed gating.
- [analytics-transport.js](analytics-transport.js): Root-scoped (`/`) Service Worker transport gate blocking unconsented GA4, Google Signals and advertising requests (including queued `gtag.js` batches) at dispatch time.
- [scripts/build-dist.mjs](scripts/build-dist.mjs), [vercel.json](vercel.json), [.vercelignore](.vercelignore): Deterministic `dist/` build for Vercel, allowlist verification, `/index.html` permanent redirect, JavaScript `Content-Type` headers and HTML/worker revalidation headers.
- [robots.txt](robots.txt), [sitemap.xml](sitemap.xml): Crawler directives and canonical sitemap (`/` and `/privacy.html`).

## Local preview

From the repository root, start Python’s static server.

```powershell
python -m http.server 8000 --bind 127.0.0.1
```

Open [the local website](http://127.0.0.1:8000/) or [the privacy notice](http://127.0.0.1:8000/privacy.html). Analytics and consent controls remain inert on `localhost`.

## Production files and deterministic Vercel `dist/` build

Run the deterministic build script to stage a clean `dist/` directory containing only the production allowlist (`index.html`, `privacy.html`, `robots.txt`, `sitemap.xml`, `analytics-transport.js` and `assets/`):

```powershell
node scripts/build-dist.mjs
```

[vercel.json](vercel.json) runs `node scripts/build-dist.mjs` as `buildCommand` and publishes `dist/` as `outputDirectory`. Internal files (`PRIVACY-NOTICE-DRAFT.md`, `README.md`, `tests/`, `references/`, `scripts/`, `vercel.json`) are excluded from `dist/`, and [.vercelignore](.vercelignore) excludes `PRIVACY-NOTICE-DRAFT.md`, `README.md`, `tests/`, `references/` and `dist/` from upload.

`vercel.json` configures:
- Permanent redirect from `/index.html` to `/`.
- `Cache-Control: public, max-age=0, must-revalidate` on `/`, `/privacy.html` and `/analytics-transport.js`.
- `Content-Type: application/javascript; charset=utf-8` on `/analytics-transport.js` and `/assets/js/(.*)`.

Keep HTTPS and apex-to-`www` redirects active in the Vercel project. Both `dist/` and `references/` are Git-ignored.

## Privacy policy, consent behavior and analytics-only initial launch

- **Privacy policy URL:** `https://www.ijunctionsalonandspa.com/privacy.html` (linked from the website footer and consent panel).
- **Business contact** — Call `+91 80 3559 0539` (`tel:+918035590539`) or use WhatsApp at `+91 93630 10043` (`https://wa.me/919363010043`).
- **Privacy contact:** `+91 95199 42008`.
- **Production measurement ID:** `G-5DW0VLW8JP` (pinned to `https://www.ijunctionsalonandspa.com`; disabled on `localhost`, apex and Vercel preview URLs).

### Feature flag & Consent Mode v2 behavior

`marketingEnabled` in [assets/js/site-analytics.js](assets/js/site-analytics.js) ships set to `false` for an **analytics-only initial launch**:

- The visible consent UI shows **Accept analytics**, **Reject** and **Cookie Settings** (plus **Privacy Policy** and **Close**). Marketing toggles are hidden while `marketingEnabled: false`.
- All four Google Consent Mode v2 signals default to `denied` (`analytics_storage`, `ad_storage`, `ad_user_data`, `ad_personalization`) and consent defaults are queued in `window.dataLayer` **before** `gtag.js` executes.
- While `marketingEnabled: false`, all advertising signals (`ad_storage`, `ad_user_data`, `ad_personalization`), `allow_google_signals`, `allow_ad_personalization_signals` and `ads_data_redaction: true` remain locked to non-advertising settings even if stored consent previously contained marketing keys.
- Future marketing controls remain built into [assets/js/analytics.js](assets/js/analytics.js) and [assets/js/site-analytics.js](assets/js/site-analytics.js) behind `marketingEnabled: true` (requiring explicit approval before activation).

### Fail-closed safeguards, withdrawal and browser limitations

- Optional `gtag.js` loads only after `analytics-transport.js` takes root (`/`) Service Worker control. If Service Workers are unavailable, another worker owns the scope, installation fails/goes `redundant`, or controller control is lost mid-session, analytics fails closed (`ga-disable` set, pending queue cleared, cookies expired).
- Consent is stored under `serio.consent.v2` with an `updatedAt` timestamp and 90-day max age. Legacy `serio.analytics-consent.v1` and expired/malformed entries are treated as stale and reset to undecided (analytics off).
- Cross-tab and focus/visibility synchronization (`storage`, `pageshow`, `focus`, `visibilitychange`, plus live verification in `track()` and the Service Worker `message` handler) keeps withdrawal synchronized across tabs.
- Withdrawing consent sets `window["ga-disable-G-5DW0VLW8JP"] = true`, updates Consent Mode signals to `denied`, drops queued events, expires `serio_ga` and `serio_ga_<stream suffix>` cookies (`Path=/; SameSite=Lax; Secure`), and signals `analytics-transport.js` to return `204` for subsequent GA/Signals/ad requests.
- **Known browser limitations:** Requests already dispatched over the network before withdrawal cannot be recalled; an already-loaded `gtag.js` script remains in page memory until navigation/reload; if storage is disabled, consent applies in memory for the current document only; and during tab closing, if `clients.get(clientId)` returns no client, `analytics-transport.js` fails closed (`false`).

### Allowlisted analytics events

All GA4 event payloads exclude names, phone numbers, email addresses, appointment form inputs, preferred dates/times, enquiry notes, WhatsApp message contents, destination phone numbers and full WhatsApp URLs. `page_location` uses the allowlisted canonical path (`/` or `/privacy.html`) and `page_referrer` is normalized to `https://www.ijunctionsalonandspa.com/`.

| Event | Trigger | Parameters |
| --- | --- | --- |
| `click_call` | Activate a business phone link | `cta_location`: `hero_details`, `contact_details`, `contact_actions`, `footer` or `mobile_bar` |
| `click_whatsapp` | Activate a general WhatsApp contact link | `cta_location`: `hero_details`, `contact_details`, `contact_actions` or `mobile_bar` |
| `click_directions` | Activate Get Directions | `cta_location`: `contact_map` |
| `view_services` | Activate a services link/card or change active menu filter | `cta_location`: `header`, `hero`, `about`, `footer`, `category_card` or `menu_filter`; `service_category`: `all`, `hair`, `makeup`, `grooming`, `massage`, `spa` or `ayurvedic-products` |
| `appointment_start` | First interaction with appointment fields in current document (not replayed) | `cta_location`: `appointment_form` |
| `appointment_preview` | Enquiry passes validation and WhatsApp draft appears | `cta_location`: `appointment_form` |
| `appointment_handoff` | Activate Continue to WhatsApp from preview (booking intent only, not a confirmed booking) | `cta_location`: `appointment_preview` |

## Exact production analytics activation step

`enabled` ships set to `false` in [assets/js/site-analytics.js](assets/js/site-analytics.js). Only after manual GA4 dashboard setup, privacy/consent sign-off and isolated/DebugView real-tag verification, change `enabled: false` to `enabled: true` in `assets/js/site-analytics.js`. Leave `marketingEnabled: false` for the analytics-only initial launch.

## Testing commands

With Node.js 22+ and Chrome installed (with `playwright-core` under `references/analytics-test-tools`):

```powershell
node scripts/build-dist.mjs
node --test tests/analytics-browser.mjs
node --test tests/responsive-brand-browser.mjs
```

All external requests (Google Tag Manager, Google Analytics, DoubleClick Signals, WhatsApp, external links) are intercepted in Playwright. macOS Safari and Windows WebKit are not installed in this environment and remain unverified natively.

## Local-business structured data (`BeautySalon` JSON-LD)

`BeautySalon` JSON-LD remains deferred until the client confirms the missing fields (verified street `PostalAddress`, confirmed `openingHoursSpecification`, legal business name if applicable, and confirmed service/price details). Confirmed facts ready: `name` (`I Junction Salons & Spa`), `alternateName` (`I Junction Salon and Spa`, `I Junction Saloon and Spa`), `url` (`https://www.ijunctionsalonandspa.com/`), `telephone` (`+91 80 3559 0539`), `image` (`https://www.ijunctionsalonandspa.com/assets/images/salon-share.jpg`). WhatsApp enquiries go to `+91 93630 10043`.

## Required GA4 dashboard settings (manual — not yet applied)

Configure these settings in the `G-5DW0VLW8JP` GA4 property before enabling production tracking:

- **Data retention:** `14 months`.
- **Reset user data on new activity:** `OFF`.
- **Google Signals data collection:** `OFF` for the analytics-only initial launch (and keep `allow_google_signals: false` in code while `marketingEnabled: false`; if marketing/Signals are later enabled, keep subject to visitor consent).
- **Advertising personalization:** `OFF` / disabled while `marketingEnabled: false` (subject to visitor consent if later enabled).
- **Automatic user-provided data collection:** `OFF`.
- **Redact data — Email & sensitive URL query parameters:** `ON`; add `text`, `phone`, `name`, `email` and `message` to redacted query parameters.
- **Enhanced measurement:** Enable **Page views** and **Scrolls** only; in Page views advanced settings, turn **OFF** *Page changes based on browser history events*.
- **Automatic outbound clicks, form interactions, site search, video engagement, file downloads:** `OFF`.
- **Cross-domain linking:** `OFF`.
- **Google Ads linking:** Pending authorized Google Ads account (do not link unverified accounts).
- **Key events (lead intent only):** Mark `click_call`, `click_whatsapp`, `click_directions` and `appointment_handoff` as lead-intent key events (do not report `appointment_handoff` as a confirmed booking or sale).
- **Custom dimensions:** Register `cta_location` and `service_category` as event-scoped custom dimensions if needed in standard reports.

## Remaining pre-activation & post-deployment manual steps

### Before activation
1. Obtain client sign-off on [privacy.html](privacy.html), consent controls, street address (`452, Garuda Arcade...`), opening hours (`9 AM – 9 PM, daily`) and provisional massage price ranges; inject verified `BeautySalon` JSON-LD once confirmed.
2. Apply all GA4 dashboard settings listed above in `G-5DW0VLW8JP`.
3. Verify real `gtag.js` execution in an isolated GA4 test property / DebugView (confirming consent defaults queue before tag execution, `page_view`, scroll, 7 events, withdrawal and zero PII).
4. Set `enabled: true` in [assets/js/site-analytics.js](assets/js/site-analytics.js) and deploy to Vercel.

### Post-deployment verification
1. Verify GA4 **Realtime** and **DebugView** on production.
2. Verify domain ownership in **Google Search Console**.
3. Submit `https://www.ijunctionsalonandspa.com/sitemap.xml` in Google Search Console.
4. Run URL inspection and request indexing for `/` and `/privacy.html`.
5. Verify favicon crawlability (`/assets/images/ij-monogram.svg`, `favicon-48.png`, `favicon-96.png`, `apple-touch-icon.png`).
6. Verify production redirects (apex to `www`, HTTP to HTTPS, `/index.html` 308/301 to `/`), `Content-Type: application/javascript; charset=utf-8` on `/analytics-transport.js`, Open Graph/Twitter metadata and `Cache-Control` headers on `/` and `/privacy.html`.
7. Run production Lighthouse performance tests across mobile and desktop viewports.
8. Review commercial Vercel hosting plan suitability for production business traffic.
