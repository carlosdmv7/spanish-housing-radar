# ADR 0022 — The label follows the percentage beside it, and a wide comparison says so

**Status:** accepted · changes what the web app shows of [ADR 0016](0016-attribute-adjusted-benchmark.md) · extends [ADR 0020](0020-fresh-adverts-suspicious-prices-and-a-budget.md)

## Context
Two independent reviews of the site (Opus and Gemini, 2026-12-27) named the same faults,
and the published data confirmed them on the 240 homes the list opens with:

- **Same figure, different words.** A flat in Russafa and one in Puçol both read "32%
  less than similar homes"; the first was a "Very good price", the second a "Good
  price". The label came from a score that divides by how much prices vary locally,
  and nothing on the page said so.
- **"Similar homes" was sometimes a whole city or comarca.** 38 of the 240 leaned mostly
  on one. A cheap barrio then looks like a cheap home. The page promised to say when
  there was little to compare with, but the flag only fired when the *city* was thin.
- "Best price" ordered by the score, so 34% could rank below 32%.

## Decision
1. **The label is a band of the rounded percentage**: under 8% either way is a normal
   price, 8–24% a good or slightly high one, 25% or more very good or expensive. The
   order uses the same percentage. Each home's page and *How it works* state the bands.
2. **A comparison is wide when a city or comarca carries most of the weight.** It is
   flagged on the card, the text names the place ("29% less than València as a whole"),
   it never earns the strongest labels, and it ranks after local ones.
3. The web app no longer publishes the score or its tier. They stay in the warehouse,
   where the spread is documented and tested. The weekly alert ranks as the site does.

## Consequences
- The bands ignore local spread. In a barrio where prices vary a lot, 25% less is less
  remarkable than in a uniform one. The histogram on each home's page shows that spread.
- Leaving out the ones too cheap to believe, 52 of 1,019 homes for sale now read "Very
  good price". Before it was 6.
- The bands live in `web/lib/verdict.ts`; the alert shows the percentage, not the label.

## Alternatives rejected
- **Keep the score's label and explain it.** The reader sees one number and one word;
  a footnote does not make them agree.
- **Hide wide comparisons.** They are one home in six of the list, and a rough figure
  that says it is rough still helps decide what to look at.
- **Show the score instead of the percentage.** "68 out of 100" answers no question a
  buyer asks.
