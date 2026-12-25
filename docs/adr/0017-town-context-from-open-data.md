# ADR 0017 — Judging a town, not only a flat: trains, floods, incomes and appraisals

**Status:** accepted · extends [ADR 0008](0008-district-income-as-the-missing-denominator.md) and [ADR 0013](0013-towns-benchmarked-within-their-comarca.md)

## Context
Since ADR-0013 the pipeline covers 40 municipalities, but a buyer choosing *where*
to look got only asking prices. Three questions decide a town around València: how
long the commute is, whether the home floods, and whether asking prices are
anywhere near what homes are worth.

## Decision
`rpt_town_profile`, one row per town, joins the listings to official open data:

| Question | Source | Refresh |
|---|---|---|
| Commute | Metrovalencia and Renfe Cercanías GTFS: median **direct** ride, weekday 07:00–09:30, from the station nearest the centre | by hand, committed seed |
| Flood exposure | PATRICOVA hazard levels 1–6 over **residential** land (OpenStreetMap), not over the whole municipality | by hand, committed seed |
| Income | INE household income (ADRH), town totals | every pipeline run |
| Value | Housing ministry appraised €/m², towns over 25,000 people | every pipeline run |

Outlines, trains and flood zones change about once a year, so
`scripts/fetch_town_context.py` writes a reviewed CSV instead of adding five
downloads to every run. A failed income or appraisal download never fails the
pipeline.

## Consequences
- **It is a town average.** A 1% flood share does not clear a given street; the
  pages link to the official map.
- Flood share uses the 2015 plan. It predates the October 2024 floods, which went
  beyond its zones in places.
- Trains only: a town with no direct train reads "none", not "far". Buses and
  driving times are not covered.
- Only València, Paterna and Burjassot are large enough for an appraisal.
- Asking prices are 7–32% above appraisals. Different homes and dates, so this is a
  rough gap, not a discount to ask for.
- **DuckDB trap.** `qualify row_number() = 1` over a view returned the raw table's
  column instead of the view's expression (DuckDB 1.5.2, reproduced in memory with
  three rows), so the appraisal join matched nothing and raised no error. The model
  uses `max_by`, `assert_town_profile_joins` guards the result, and the two older
  models with the pattern were checked row by row: unaffected.

## Alternatives rejected
- **Fotocasa as a second listing source.** Its terms forbid reusing its adverts on
  another site, so the scraper and staging model written earlier stay unused.
- **Real sale prices from the notaries' portal.** The best answer to "what do homes
  really sell for", but it has no documented API to rely on.
- **A routing API for driving times.** A key, a quota and a traffic assumption, for
  a number any map app gives.
