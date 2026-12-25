# ADR 0015 — What may be called a current deal: homes only, seen recently, condition said out loud

**Status:** accepted, with the 30 days now 14 ([ADR 0020](0020-fresh-adverts-suspicious-prices-and-a-budget.md)) · extends [ADR 0009](0009-screen-implausible-and-stale-listings.md) and [ADR 0014](0014-encumbered-listings-out-of-the-benchmark.md)

## Context
Measured on production on 2026-12-25 (1,065 sale listings):

- The 2nd and 12th highest-scoring sale listings were **shops** in Paterna, filed
  by the agent as "Estudio". The 8th was a **development site** offered to
  builders, filed as a detached house with 18 rooms. Their €/m² is low because
  they are not homes.
- **31 of 59 "great deals" had not been seen for over 30 days**, under a heading
  that said "right now". They have not necessarily sold: scraping newest first
  (ADR-0010) rarely sees a listing twice. The claim was still unsupported.
- Homes whose description asks for renovation were "great deals" **20%** of the
  time, against 5% for the rest. The app never said so.

## Decision
1. **Not a home → set aside.** `listing_not_a_home` reads the description and
   gives `dq_issue = 'not_a_home'`, so shops, plots and whole buildings leave the
   benchmark, the score and every page at once, and How it works counts them.
   Most patterns must appear near the start of the text, where the advertiser
   says what is for sale; "surrounded by shops" is not a shop.
2. **Condition is shown, not scored here.** `condition` is `needs_work`,
   `renovated` or NULL. [ADR 0016](0016-attribute-adjusted-benchmark.md) uses it
   in the comparison.
3. **"Current" means seen in the last 30 days.** `days_since_seen` counts from the
   warehouse's latest scrape. Deals hides older listings by default and Overview
   never leads with one. They stay in the benchmark up to the 60 days of ADR-0009:
   last month's asking price is still evidence of what an area asks.

## Consequences
- 9 listings set aside, each read by hand: no false positive. Recall is unknown;
  a shop whose text never says so is not caught.
- Rows scraped before 2026-11-16 have no description, so neither rule can judge
  them. They age out by mid-January 2027.
- The rules are pinned on real wordings in `assert_listing_text_rules`.

## Alternatives rejected
- **Drop the "studio" type.** It would lose 100+ real studios to remove two shops.
- **Lower `max_listing_age_days` to 30.** It would halve the comparables to fix a
  wording problem.
- **An LLM classifier.** Better recall, but a paid dependency inside a dbt build
  for a handful of rows a month, and not reproducible.
