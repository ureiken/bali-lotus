# Restaurant Bali-Lotus — bali-lotus.com

Bilingual (FR/EN) website for Restaurant Bali-Lotus, a Cambodian, Vietnamese
and Thai restaurant at 3185, chemin Sainte-Foy, Québec (Sainte-Foy).
Phone: 418 656-6667. French first, English toggle.

## Stack

- **Site:** static HTML/CSS/JS in this repo (root), published with GitHub Pages
  from the `main` branch. Domain at GoDaddy, DNS/proxy on Cloudflare.
- **Reservations / admin:** Cloudflare Worker `bali-lotus-reservations` +
  Cloudflare D1 `bali-lotus-prod-db`. Team admin at `/admin`
  (reservations only). Turnstile protects the booking form.
- **Email alerts:** Cloudflare Email Sending on `notify.bali-lotus.com`
  (sender `reservations@notify.bali-lotus.com`).
- **Analytics:** GA4 with opt-in cookie consent (Quebec Law 25).
- **Staging:** https://bali-lotus.apps.grok.bot (Grok Build environment;
  no external deploy — branches are handed to Grok Bot for staging sync).

## Editing workflow

1. Edit on a branch, open a PR against `main`.
2. Hand the branch/PR to Grok Bot (webhook) to sync staging for preview.
3. Merge to `main` only with Van's OK, then purge the Cloudflare cache.
4. When updating JS/CSS, bump the cache-busting query string in `index.html`.

## Guardrails

- Never touch Microsoft 365 email DNS records, the `notify.bali-lotus.com`
  DNS records, Domain Lock, or Privacy settings. Do not enable apex
  Email Routing.
- Worker deploys must preserve all existing bindings
  (`DB`, `EMAIL`, `BALI_STAFF_KEY`, `CHALLENGE_SECRET`, `TURNSTILE_SECRET`).
  Secrets live in Cloudflare Worker settings — never in this repo.
- Keep intact: Turnstile, the 1-month public reservation cap,
  `takeoutEnabled=false` (site-config.js), and the Souper Gastronomique
  pink border.
- Content: French-first (English keeps dish names in French), single
  Sainte-Foy location, no invented founding year, original lotus logo
  uncropped. Confirmed hours: Mon/Tue closed; Wed/Thu/Sun 17h–21h;
  Fri/Sat 17h–22h. Gift certificates (25 $ / 50 $ / 100 $) sold in person.
- Online reservations: 1–4 guests, up to 2 months ahead. Manual `/admin`
  reservations: 1–30 guests.
- Rollback: `git revert` for the site; Cloudflare Worker version rollback
  for the backend.

## Key files

- `index.html` — the one-pager (story, cuisines, menu, table d'hôte,
  hours, reservations, gift certificates, visit)
- `site-config.js` — easy-to-edit settings (hours, holiday notice, takeout)
- `menu-data.js` — menu content
- `reservation.js` / `reservation.css` — booking form
- `admin.html` / `admin.js` / `admin.css` — team reservations admin
- `consent.js` / `consent.css` — cookie consent
- `takeout.js` / `takeout.css` — takeout ordering (currently disabled)
