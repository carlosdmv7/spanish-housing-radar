# ADR 0024 — One home, looked up from the reader's browser

**Status:** accepted · extends [ADR 0017](0017-town-context-from-open-data.md)

## Context
The adverts say what the seller says. Four public registers can check it: the year
and size of every home in a building, its energy certificates, and whether the plot
floods. None can join the pipeline, for two reasons:

- **An advert has no address.** It gives a street at best, often only a barrio.
- **The Catastro forbids bulk and automatic use** of its free service. Looking up
  hundreds of buildings a week is exactly what it does not allow.

The buyer does learn the address, usually when they arrange the visit.

## Decision
"Check this home", on every home for sale and in the calculator. The reader types a
street and number, or a cadastral reference, and **their browser asks the registers**:

| What | Register |
|---|---|
| Street, number, year, floor, door and m² of each home | Dirección General del Catastro |
| Energy letter and expiry of each home | Generalitat Valenciana, certificates since 2011 |
| Flood hazard at the plot | Generalitat Valenciana, PATRICOVA |

- **No server of ours.** All of them accept calls from other sites (open CORS), so the
  site stays static and free, and the address never reaches us, the link or storage.
- **One lookup per click.** Nothing is asked while typing or on opening a page.
- **The building is the answer.** If the energy or flood register is down, its box says
  so and the rest is shown. If the Catastro is down, there is no answer.
- **The advert's size is compared, not corrected.** Registered m² include a share of
  stairs and hallways, so a difference of up to 15% counts as normal.
- **Facts, no mark.** The home gets no overall score out of this.

The same page now lists the **questions to ask before paying**, with a copy button in
Spanish, and warns that some agencies charge the buyer too (often 3% plus VAT). That
fee starts at zero and is never remembered: it belongs to one home, not to the reader.

## Consequences
- These services can change or go down without our CI noticing: browser tests use
  invented answers in the same shapes, so they never depend on a public server.
- The reader's address is seen by those public bodies, which the page says.
- PATRICOVA predates the floods of October 2024. "Not in a zone" is not "never flooded",
  so the page says that, links the official map, and lists the question to ask.
- Nothing found here feeds the price comparison. If adverts ever carried references,
  that would need the Catastro's bulk download, not this service.
