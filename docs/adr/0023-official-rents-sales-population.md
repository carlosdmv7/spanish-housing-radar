# ADR 0023 — What tenants pay, how many homes sell, and how many people live there

**Status:** accepted · extends [ADR 0017](0017-town-context-from-open-data.md)

## Context
The town profile says what sellers ask, and little about what happens next. Three
questions were open: what a home there rents for, whether anybody buys there, and
whether the town grows. We hold no rental adverts outside València, so the web app
guessed town rents from the city's rent-to-price ratio.

## Decision
Three free official sources, for the 40 covered towns:

| Question | Source | Refresh |
|---|---|---|
| Rents paid | SERPAVI (housing ministry, from landlords' tax returns), 2011–2024, towns and València's 19 districts | once a year by hand, committed seed |
| Homes sold | Ministry bulletin, table 34010210, quarterly since 2004 | every pipeline run |
| Residents | INE table 2903, yearly since 1996 | every pipeline run |

- **Rents are a seed.** The workbook is 68 MB, comes out once a year and changes
  address each time. `scripts/fetch_official_rents.py` turns it into 824 reviewed
  rows; a weekly run gains nothing by downloading it again.
- **Homes sold and residents follow the appraisals feed**, end to end. A failed
  download is a warning and the table keeps its last load.
- **Names become codes at extraction.** The sales sheet has no INE codes and its
  own spellings, and town names repeat between provinces. Names are matched inside
  the province of Valencia only, and every later join uses the code.
- **A town that stops matching fails the build.** `assert_town_profile_joins`
  requires residents, sales and a rent year for all 40 towns.

## Consequences
- **Official rents are contracts in force, not the rent of a new one.** Some were
  signed years ago. In València they sit at 8.2 €/m² a month against 17.4 €/m²
  asked in our adverts: about half. They show what tenants pay and how towns
  compare. They must never be used as the income to expect from a flat bought now.
- They are also two years old, and leave out homes let to relatives.
- Marines, Olocau and Gátova rent too few flats for a figure to be published. The
  value is null, never zero; the count is still shown.
- Sales are the last four published quarters. The newest is provisional and gets
  revised. All homes count, new and used, so one new development can lift a small
  town: Gátova's 55 sales per 1,000 residents are 26 homes.
- Asking-price quartiles appear only from `min_listings_for_area_stat` homes up.

## Alternatives rejected
- **SERPAVI in the weekly flow.** 68 MB a week for a yearly figure, from a link
  that breaks at every edition.
- **Scraping rents in the towns.** 50–75 credits a week per area out of a free
  1,000 a month. It is still the only way to learn what a *new* tenant is asked,
  and stays on the roadmap.
- **Scaling official rents up to asking level.** València's factor is about two,
  and nothing says it holds in a village. It would be a guess that looks official.
- **An older year for towns with no 2024 rent.** Neighbours would be compared
  across different years without a sign of it.
- **Matching sales by town name in dbt.** Another list of spellings in SQL, and a
  Paterna in another province would join as easily as ours.
- **INE's own sales statistic.** Free and monthly, but by province, not by town.
