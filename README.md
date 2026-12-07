# I Junction Salons & Spa

A static website built with HTML, CSS and JavaScript for Serio Social.

## Local preview

From the repository root, start Python’s static server.

```powershell
python -m http.server 8000 --bind 127.0.0.1
```

Open [the local website](http://127.0.0.1:8000/). It uses the same local image assets as the production build.

## Production files

Publish only `index.html` and `assets/`. Stage an allowlisted copy from the repository root in a new `dist/` directory.

```powershell
python -c "from pathlib import Path; from shutil import copy2, copytree; out = Path('dist'); out.mkdir(); copy2('index.html', out); copytree('assets', out / 'assets')"
```

Use `dist/` as the static host’s publish directory. The command stops if `dist/` already exists so it cannot publish stale files from a previous build. Both `dist/` and `references/` are Git-ignored. The site has no build dependencies.

## Client verification before publication

- Confirm the formatted street address. The supplied [Google Maps listing](https://maps.app.goo.gl/EUfuM6dwssaGWNzF6) resolves to I Junction Saloon & Spa at Garuda Arcade, Bengaluru 560059. The map embed uses that listing and the Get Directions button opens the supplied link.
- Confirm that **+91 96061 80997** is the active business number for calls and WhatsApp. Update the visible number and the `tel:` and `wa.me` links in `index.html` together. The enquiry form takes its recipient from the WhatsApp link in the mobile action bar.
- Confirm the daily **9 AM–9 PM** hours, then update the displayed hours, the enquiry time limits and the time hint together if needed. The enquiry uses Bengaluru time regardless of the visitor’s timezone and opens WhatsApp for the visitor to send the draft.
- Confirm the service menu and the three provisional price ranges from the design reference. Deep Tissue Massage is ₹499–₹3,599, Swedish Massage is ₹900–₹2,599, and Dry Thai Massage is ₹999–₹2,999. Other services direct visitors to enquire for pricing.
- Supply the production domain and verified business details before adding a canonical URL, share URL or local-business structured data.
- The salon owner confirmed use of the gallery photographs. The magicpin listing is the source of the copies in this repository. Keep any credit wording required by the applicable image permission with the production site. [Magicpin’s terms of use](https://samara-prod.gc.magicpin.in/partner/store/terms/)

### Hero image

`assets/images/hero-salon.webp` is the optimized illustrative salon photo used in the hero. It loads eagerly with high priority and descriptive alternative text; the discreet caption identifies it as illustrative. The responsive image keeps the existing desktop transition and visit card, and appears above the visit card on mobile.

### Gallery and About photo sources

The site serves these locally as WebP files from `assets/images/`.

| Asset | Placement | Source |
| --- | --- | --- |
| `salon-styling.webp` | Gallery | [Magicpin image 5](https://img.magicpin.com/7863771_store_images_5.jpg) |
| `salon-entrance.webp` | Gallery and About | [Magicpin image 2](https://img.magicpin.com/7863771_store_images_2.jpg) |
| `salon-products.webp` | Gallery | [Magicpin image 4](https://img.magicpin.com/7863771_store_images_4.jpg) |
| `salon-exterior.webp` | Gallery | Client-supplied photo of the Garuda Arcade storefront |
