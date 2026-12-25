-- transform/tests/assert_typical_home_is_fair.sql
-- The like-for-like score compares a home with similar ones, so half of each type
-- should ask more than expected and half less. A median gap beyond 5% means the
-- effects have drifted from the market: refit them (ADR-0016).
{{ config(severity='warn') }}

select
    property_type,
    count(*)                                              as listings,
    median(price_per_sqm / expected_ppsqm) - 1            as median_gap
from {{ ref('fct_listings_scored') }}
where operation_type = 'sale' and is_attribute_adjusted and encumbrance is null
group by 1
having count(*) >= 100 and abs(median(price_per_sqm / expected_ppsqm) - 1) > 0.05
