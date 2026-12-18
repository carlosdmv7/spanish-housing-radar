# ADR 0014 — Occupied, bare-ownership and auction listings: scored, flagged, kept out of the benchmark

**Status:** accepted · extends [ADR 0009](0009-screen-implausible-and-stale-listings.md) and [ADR 0011](0011-empirical-bayes-barrio-benchmark.md)

## Context
On 2026-12-15, 23 of the 958 sale listings in `rpt_opportunities` had a
description mentioning okupa/ocupado, nuda propiedad, subasta, cesión de
remate, sin posesión or usufructo, and 8 of them were `great_deal`. They are
cheap because of a legal encumbrance, not because they are good deals. They
also sit in the sample the benchmark is computed from, so they lower the median
and widen the spread that every neighbouring listing is scored against.

## Decision
`int_listings_screened.encumbrance` is derived from the description by the
macro `listing_encumbrance` (patterns and reasons are commented there):
`occupied` > `bare_ownership` > `auction` > `tenanted`, first match wins, NULL
when the description says nothing. Only sale listings are flagged; NULL
descriptions (rows scraped before 2026-11-16) are NULL.

- The text is lower-cased and accent-stripped, then **negated mentions are
  removed** ("no es subasta", "libre de ocupantes", "sin inquilinos") and words
  are matched with a leading `\b`, so "desocupada" (vacant) never matches.
- A flagged listing is **still scored** and shown, with `encumbrance` carried to
  `fct_listings_scored` and `rpt_opportunities` (accepted_values test).
- It is **not a comparable**: every median, stddev and shrinkage-k input in
  `fct_listings_scored` reads `benchmark_listings`, the rows with no flag. Rows
  with no flag in an area with no flagged listing score exactly as before.
- It is not a `dq_issue`: the listing is real, only its price means something
  else. `tenanted` is the mildest flag (an investor may want it) but is also
  not a market price for a vacant flat, so it is excluded from comparables too.

## Consequences
- Measured on a non-prod build (2026-12-18, 1 546 current listings): 33 flagged
  (17 tenanted, 10 occupied, 5 auction, 1 bare ownership). 611 unflagged
  listings in areas with no flagged listing have identical scores; elsewhere
  scores move (a median and a spread shift) — 665 unflagged listings by more
  than 0.05 points, 28 of them changing tier.
- Free text is fallible. A listing that hides its situation is not caught, and
  a description that mentions an occupied *neighbour* could be. Inspection of
  the flagged rows found no false positive; recall is unknown.
- The app hides flagged listings by default and warns on the card.
