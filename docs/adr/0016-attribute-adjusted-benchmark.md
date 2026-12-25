# ADR 0016 — A second score that compares like with like

**Status:** accepted · builds on [ADR 0004](0004-hierarchical-benchmark-grain.md), [ADR 0012](0012-card-attributes-as-stated.md) and [ADR 0015](0015-what-may-be-called-a-current-deal.md)

## Context
`opportunity_score` compares a home's €/m² with its area. It does not know that a
flat needing a full renovation *should* be cheaper, or that €/m² falls with size.
On 2026-12-25, homes needing work were "great deals" 20% of the time against 5.5%
for homes whose text says nothing, and the smallest quarter of flats averaged 44
points against 54 for the largest. Part of the ranking was a size-and-condition
ranking.

## Decision
1. **Fit what the home itself explains**, on ln(€/m² ÷ area benchmark), separately
   for flats and houses. The area is already in the benchmark, so the regression
   only has to explain what is left.
2. **Keep only effects the data can support**: over twice the standard error, at
   least 10 listings stating them, and an out-of-sample R² above 0.05 or nothing is
   written.

   | Effect on €/m² | Flats (429) | Houses (226) |
   |---|---|---|
   | 10% larger | −3.1% | −2.0% |
   | Needs work | −15% | −27% |
   | Renovated | +12% | +18% |
   | No lift | −14% | – |
   | Garage in the price | +12% | +12% |
   | **Out-of-sample R²** | **0.25** | **0.16** |

   Ground floor, high floor and interior-facing were tried and dropped.
3. **The typical home is fair by construction.** The benchmark is a median, so the
   effects are centred to leave the median home of each type at a zero gap. Centring
   on plain averages had made the median house look 4% cheap.
   `assert_typical_home_is_fair` warns when the market drifts more than 5% away.
4. **The coefficients are a reviewed seed**, `attribute_effects`, applied in SQL.
   `scripts/fit_attribute_effects.py` refits them by hand, every couple of months.
5. **Both scores are published.** `like_for_like_score` sits next to
   `opportunity_score`, on the same scale, with the contribution of each attribute,
   so a reader can see why they differ.

## Consequences
- Great deals among homes needing work fall from 20% to 4%, in line with the rest.
- **Unstated is neutral.** An attribute the advert does not mention moves nothing.
  Rows from before 2026-11-16 have no description, so only their size and lift
  count. Large flats usually have a garage and those rows cannot say so, which
  leaves the largest quarter averaging 44 rather than 50 until they age out in
  January 2027.
- The model explains a quarter of the remaining variation. It is a fairer
  comparison, not a valuation, and the pages must say so.
- Needs-work rests on 13 flats and 12 houses: right direction, soft size.
- Rents and studios get no adjustment and carry `is_attribute_adjusted = false`.

## Alternatives rejected
- **Replace `opportunity_score`.** Its history, tests and the Streamlit app rest on
  it, and "against the area" stays the easier claim to check by hand.
- **Gradient boosting on everything.** 655 rows, and no way to tell a buyer which
  part of the number came from the missing lift.
- **Refit in every dbt build.** Scores would move when nothing about the home did.
- **A curve for size.** A squared term did worse out of sample than one cap at
  160 m² for flats; a cap did not help houses.
