# Roadmap

Where the project stands on 2026-12-27 and what is worth doing next. Finished work is
in the [README](README.md#roadmap) and the [ADRs](docs/adr/); this file only looks
forward.

## Where it stands

| | |
|---|---|
| Data | ~1,560 current listings: València for sale and rent, 39 towns for sale. Refreshed on Mondays |
| Score | Against the area, and against similar homes (size, condition, lift, garage) |
| Towns | Price, income, appraisals, official rents, homes sold, population, direct train and flood exposure |
| Web app | Homes, a home, areas, shortlist. Static, phone-first, Spanish and English |
| Alert | Written and tested; off until its three secrets exist |

## Next, in order

| # | What | Why | Needs |
|---|---|---|---|
| 1 | **Refit the attribute effects** in late February 2027 | Descriptions and floors only exist since mid-November. More rows may bring floor back, and "needs work" rests on 13 flats | `scripts/fit_attribute_effects.py`, then a reviewed PR |
| 2 | **Notice when a home is gone or cheaper** | 95% of listings are seen once, because the scrape reads newest first. Price cuts are the best negotiating signal and are mostly missed | Spend part of the weekly credits re-reading a few homes; a credit decision |
| 3 | **Asking rents in the towns** | Official rents (ADR-0023) are contracts in force, about half of what a new tenant is asked, so buying against renting still needs an estimate there | About one page a week per area: 50–75 credits |
| 4 | **Buses and driving time** | A town without a train reads "none", which undersells Bétera or Nàquera | Open bus timetables exist for part of the area |
| 5 | **Listing-level flood zone** | A town average cannot clear a street | Impossible from search cards, which carry no address |
| 6 | **Pipeline health page** | Coverage, blocked pages and credits by week are in `docs/status.json` history, not on a page | – |

## Decided against

- **A second app for analysis:** two links confused people and every formula lived twice (ADR-0021).
- **Fotocasa:** its terms forbid reusing its adverts on another site (ADR-0017).
- **Accounts, or a shortlist that syncs:** personal data to protect, for one user (ADR-0018).
- **An API or a paid host:** the whole dataset is one 85 KB download (ADR-0018).

## Switches only the owner can turn

- **Cloudflare:** create an API token with *Workers Scripts: Edit*, save it as the
  secret `CLOUDFLARE_API_TOKEN` with `CLOUDFLARE_ACCOUNT_ID`, then set the repository
  variable `CLOUDFLARE_ENABLED` to `true` and run the *Site* workflow. A custom domain
  can be attached afterwards.
- **Alert:** create a bot with @BotFather, write to it once, then save
  `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` and `ALERT_SEARCH` (a link copied from the
  web app) as secrets.
- **Listings at scale:** Idealista has an official API by request. It would replace the
  scraping and its credit limit.
