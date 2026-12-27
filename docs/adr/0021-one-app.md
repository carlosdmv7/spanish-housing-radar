# ADR 0021 — One app: the Streamlit version is retired

**Status:** accepted · supersedes point 8 of [ADR 0018](0018-static-web-app.md)

## Context
ADR 0018 kept Streamlit as the analyst view. Two days of living with both showed the cost:

- Two links to the same data, and no clear answer to "which one do I use?".
- Each buying formula existed twice. The wrong transfer tax for under-35s (ADR 0020)
  was wrong in both, because one was a copy of the other.
- Streamlit needed its own warehouse token, a job every six hours to keep it awake, and
  15 of the 163 locked Python packages.

What it still had alone: buy or rent, bank discounts, the official price index as a
series, the loan table year by year, and price distributions per barrio in València.

## Decision
1. **Move the first three, drop the last two.** Nobody chooses a home from an
   amortisation table, and Areas already compares districts.
2. **Port the model against its own answers.** Before the Python was deleted it wrote
   `web/lib/rent.cases.json`: 7 scenarios of buying against renting and 5 of discounts.
   The TypeScript must match the gap between both paths and the break-even year.
3. **Fix what the port showed.** Community fees, property tax and repairs count against
   buying. And both paths spend the same each month: whoever has the cheaper one invests
   the difference. Before, a renter paying more than the owner sank below zero (€503,635
   in one case). The gap is the same; the figures now mean something. Buying can also
   win only for a while (years 10 to 23 of a €350,000 flat renting at €1,310), which
   the old page called "renting stays ahead"; the verdict gives both ends. And each bank
   product is judged on its own, so free ones do not hide an insurance that loses money.
4. **Estimate rents where none are read, and say so.** All rentals are in València. A
   flat in a town starts from similar homes' price there times València's rent-to-price
   ratio (6.3% a year in December 2026). Houses start empty: five rentals are not a ratio.
5. **Replace the page tests with an export test.** CI used to render the Streamlit pages
   against production. Now it builds the site's files from it, read-only.

## Consequences
- One link, one language for the formulas, and no app that sleeps.
- `finance.cases.json` and `rent.cases.json` are frozen answers. A tax change means
  working out new ones by hand, not copying what the code says.
- The verdict depends on two unknowable numbers, the return on savings and the rise in
  prices. Both are sliders, and the page also says what one point more or less would do.
  Not counted: selling costs, which flatters buying, and taxes on gains, which
  flatters renting.
- Exploring the data freely now means SQL on MotherDuck, not a page.
- The code is in the history: `git show 30a5071:app/`.

## Alternatives rejected
- **Keep Streamlit, unlinked.** It would rot, and still hold a token.
- **A Python API for the formulas.** A server to run for arithmetic a browser does at once.
