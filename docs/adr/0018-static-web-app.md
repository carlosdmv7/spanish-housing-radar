# ADR 0018 — A static web app for buyers, next to the Streamlit one

**Status:** accepted · refines [ADR 0002](0002-warehouse-motherduck-medallion.md) · point 8 superseded by [ADR 0021](0021-one-app.md)

## Context
Streamlit got the analysis in front of people quickly, but it caps the product. On a
phone, checked on 2026-12-25, no listing fits on the first screen of Deals and the
menu hides behind a chevron. The free host puts the app to sleep, a search cannot be
shared as a link, and there is nowhere to keep a shortlist.

The data is small and slow: about 1,600 current listings, refreshed once a week.

## Decision
1. **A static site** (Next.js export, TypeScript, MapLibre) in `web/`. The browser
   downloads the listings once (about 85 KB compressed) and filters them locally.
   There is no server, API or database to run, secure, wake up or pay for.
2. **Data is a build input.** `scripts/export_site_data.py` writes JSON from gold in
   CI. The pipeline starts the site build after each good run. The warehouse token
   never leaves CI, and the export refuses to publish fewer than 300 listings.
3. **Only derived facts are public.** Each file comes from an explicit column list:
   price, size, area, score and a link to the original. Titles, descriptions and
   photos stay in the warehouse. The JSON is git-ignored.
4. **The address bar is the state.** Every search, comparison and home is a link.
5. **The shortlist lives in the browser.** Saved homes, notes and status stay in
   `localStorage`: private by construction, with no account and no personal data to
   protect. The cost is that they do not follow the user to another device.
6. **Map areas, not pins.** Search cards carry no coordinates, so a pin would invent
   an address. The map colours barrios and towns, and picking one filters the list.
7. **GitHub Pages now, Cloudflare when wanted.** The same build runs on both; only
   `BASE_PATH` differs. The Cloudflare step is off until the repo variable
   `CLOUDFLARE_ENABLED` and its two secrets exist.
8. **Streamlit stays** as the analyst view: distributions, INE trends, buy or rent.

## Consequences
- Logic now exists twice where the browser needs it. Buying costs are the risky part,
  so `web/lib/finance.cases.json` holds answers that both the Python and the
  TypeScript tests must reproduce. Scores are never recomputed: they come from dbt.
- Anyone can download the JSON. That is the point of rule 3.
- The site is as old as its last build, and shows the date it was read.
- Browser tests run in CI with invented homes, on a phone and a desktop profile, under
  the sub-folder the site is published in.
- The basemap (OpenFreeMap) is a free public service with no guarantee. Without it the
  area outlines still draw, and a test covers that.

## Alternatives rejected
- **An API over MotherDuck** (a Worker or FastAPI). A token to guard, cold starts and a
  quota, to serve a file that changes once a week.
- **DuckDB-Wasm in the browser.** Several megabytes to filter 1,600 rows.
- **Improving Streamlit further.** Its layout, state and hosting are the limits.
- **Terraform for the hosting.** With one static bundle and no domain there is no
  infrastructure to describe. It becomes worth it with a custom domain or an access
  rule.
- **Accounts for the shortlist.** Sign-in, storage and data-protection duties for a
  feature one browser can hold.
