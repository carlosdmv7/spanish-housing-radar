# ADR 0020 — Two weeks is current, too cheap is a question, and the budget stays in the browser

**Status:** accepted · narrows [ADR 0015](0015-what-may-be-called-a-current-deal.md) (30 days → 14) · extends [ADR 0018](0018-static-web-app.md)

## Context
Measured on the published data on 2026-12-25 (543 homes for sale, seen in 30 days):

- Only **4 of the 10 best-ranked homes** had been seen in the last two weeks.
- **8 of those 10** asked at least 35% less than similar homes. A gap that size is
  more often a wrong size, a big job or a legal problem than a bargain, and the site
  led with them under "Very good price".
- The map's colour was the number of homes, so it mostly showed which towns are big.
- A buyer under 35 was charged 9% above €180,000. The law says **8%** (art. 13.Dos.2,
  Ley 13/1997), €2,490 on a €249,000 flat. The rent comparison ignored what owning
  costs every month, and nothing answered "what can I afford?".

## Decision
1. **Current means seen in the last 14 days**, with 7, 30 and 60 to choose from. The
   number is shown next to the count. Older adverts still feed the comparison.
2. **35% below similar homes is a question, not a verdict.** Those homes leave the
   ranking for a group of their own above it, closed, with the reason. Their label
   says "Unusually cheap: ask why". The score does not change.
3. **The map is coloured by the area's usual €/m²**, the figure each home's page
   starts from. The number on it is still how many homes match.
4. **The budget is solved, not searched.** Savings must cover tax, fees and what the
   bank does not lend; the payment plus other loans must stay under 35% of income.
   Tax jumps at €180,000 and €1,000,000, so each band has its own closed-form answer
   and the best one wins. Tests check that the answer is affordable and €500 more is not.
5. **Savings and income live in localStorage and never in the address.** Links here
   are made to be shared; only the resulting maximum price goes into them.
6. **The reference value is a warning, not an input.** The tax is charged on the
   Catastro's value when it is above the price, but looking it up needs the exact
   address and an identity check. When similar homes ask over 10% more, the page shows
   what the tax would be if the official value were that high.

## Consequences
- 240 homes for sale by default instead of 543. That is what the scrape can vouch for.
- An honest bargain more than 35% down needs one more click to find.
- Costs of owning (€240 a month for a flat, €190 for a house) are rough national
  averages from Idealista's and Fotocasa's guides. The slider is there to replace them.
- Photos stay on the portal (its terms); each card links to them.
- The 14 days and the 35% exist in Python and TypeScript. The shared cases tie the
  first; a test on each side covers the second.

## Alternatives rejected
- **Seven days.** One failed Monday would empty the page.
- **Hiding the too-cheap homes.** Some are real, and hiding them would be a silent claim.
- **Lowering their score.** The score says how far the price is from similar homes, and
  that is true. What it means is a separate statement.
