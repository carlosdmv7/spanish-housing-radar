-- transform/models/gold/fct_listings_scored.sql
-- Opportunity score against a benchmark that trusts a barrio as far as its
-- data earns, and no further.
--
-- Each listing is compared with the median €/m² around it, always within the
-- same operation_type + property_type. The *parent* area is the district when
-- it has `min_comps_for_benchmark` comparables, else the whole city (ADR-0004).
-- The barrio then moves the benchmark away from its parent by an
-- empirical-Bayes weight (ADR-0011):
--
--     benchmark = w · barrio median + (1 − w) · parent median,  w = n / (n + k)
--
-- n is the barrio's listing count; k is estimated from the data on every build,
-- per city × operation × property type, as the within-barrio variance over the
-- between-barrio variance within districts. A large k means barrios barely
-- differ from their district beyond noise, so it takes many listings before a
-- barrio's own median is believed.
--
-- This replaced a hard switch — 8 listings and the barrio median counted in
-- full, 7 and it counted not at all. Measured on València (2026-09-25), k was
-- about 6 for sales: a barrio of 8 deserves ~57% weight, not 100%, and one of 5
-- deserves ~45%, not 0. For rents the barrio effect within a district was not
-- distinguishable from noise at all, so rents are scored against their district.
--
-- `benchmark_level` names the area that carries most of the weight, and
-- `barrio_weight` records the exact blend, so the app can say what a score was
-- measured against.
--
-- Towns (ADR-0013). A municipality the ccaa_by_municipality seed puts in a
-- comarca has no barrio seed and a handful of listings, so it gets the same
-- rule one level up:
--
--     benchmark = w · municipality median + (1 − w) · comarca median,  w = n / (n + k)
--
-- with k estimated the same way — within-town variance over between-town
-- variance within comarcas — per operation × property type, pooled across the
-- comarcas. `parent_level` is then 'comarca', `benchmark_level` 'municipality'
-- or 'comarca', and the barrio_* columns hold the municipality's own figures.
-- Rows outside a comarca (València city and the other cities) take exactly the
-- path they took before; every town expression is guarded by `town_comarca`.
{{ config(materialized='table', schema='gold') }}

{% set min_comps = var('min_comps_for_benchmark', 8) %}
{% set min_barrio = var('min_listings_for_barrio_weight', 3) %}
{% set min_barrios = var('min_barrios_for_shrinkage', 5) %}

with listings as (
    select * from {{ ref('int_listings_valid') }}
),

-- What the benchmark is measured on (ADR-0014). A listing that is occupied, in
-- bare ownership, at auction or sold with a tenant is cheap for that reason, so
-- it is still scored below but is not one of the comparables — otherwise it
-- lowers the median and widens the spread that every neighbour is scored on.
benchmark_listings as (
    select * from listings where encumbrance is null
),

-- ── Benchmark grains ──────────────────────────────────────────────────────────
-- `neighborhood_is_benchmarkable` gates this grain, and only this grain. Until
-- now any string sitting in `neighborhood` was a valid grouping key -- including
-- the street names and portal numbers the extraction heuristic produced, so the
-- warehouse could and did build "benchmarks" for places called "34". A benchmark
-- is a claim about a place, and a name that is demonstrably not a place is not
-- evidence for anything.
--
-- The flag is deliberately weaker than `neighborhood_is_canonical`: see
-- int_listings_unioned for why seed-confirmed and seed-unknown are not the same
-- thing. Unverified names still reach the app (ADR-0005) -- they simply cannot
-- become the denominator of anyone's score.
nbhd_stats as (
    select
        municipality, operation_type, property_type, neighborhood,
        count(*)                          as n,
        median(price_per_sqm)             as median_ppsqm,
        stddev_pop(price_per_sqm)         as stddev_ppsqm
    from benchmark_listings
    where neighborhood is not null
      and neighborhood_is_benchmarkable
    group by 1, 2, 3, 4
),

district_stats as (
    select
        municipality, operation_type, property_type, district,
        count(*)                          as n,
        median(price_per_sqm)             as median_ppsqm,
        stddev_pop(price_per_sqm)         as stddev_ppsqm
    from benchmark_listings
    where district is not null
    group by 1, 2, 3, 4
),

city_stats as (
    select
        municipality, operation_type, property_type,
        count(*)                          as n,
        median(price_per_sqm)             as median_ppsqm,
        stddev_pop(price_per_sqm)         as stddev_ppsqm
    from benchmark_listings
    group by 1, 2, 3
),

-- ── How far to trust a barrio: the shrinkage constant k ─────────────────────
-- Method of moments over barrios with at least `min_barrio` listings:
--   within  = pooled variance of listings around their barrio's mean
--   between = variance of barrio means around their district's mean, minus the
--             part of it that sampling noise alone would produce
-- k = within / between. No k (so no barrio weight) when fewer than
-- `min_barrios` barrios inform it or when `between` is not positive — the data
-- cannot tell barrios in a district apart.
barrio_moments as (
    select
        municipality, operation_type, property_type, district, neighborhood,
        count(*)                          as n,
        avg(price_per_sqm)                as mean_ppsqm,
        var_samp(price_per_sqm)           as var_ppsqm
    from benchmark_listings
    where neighborhood is not null
      and neighborhood_is_benchmarkable
      and district is not null
    group by 1, 2, 3, 4, 5
    having count(*) >= {{ min_barrio }}
),

district_means as (
    select municipality, operation_type, property_type, district,
           avg(price_per_sqm) as mean_ppsqm
    from benchmark_listings
    where district is not null
    group by 1, 2, 3, 4
),

shrinkage as (
    select
        b.municipality, b.operation_type, b.property_type,
        count(*)                                                    as n_barrios,
        sum((b.n - 1) * b.var_ppsqm) / nullif(sum(b.n - 1), 0)      as within_var,
        avg(power(b.mean_ppsqm - d.mean_ppsqm, 2))
            - avg(b.var_ppsqm / b.n)                                as between_var
    from barrio_moments b
    join district_means d
      on b.municipality = d.municipality and b.operation_type = d.operation_type
     and b.property_type = d.property_type and b.district = d.district
    group by 1, 2, 3
),

shrinkage_k as (
    select
        municipality, operation_type, property_type,
        case when n_barrios >= {{ min_barrios }} and between_var > 0
             then within_var / between_var end                      as shrinkage_k
    from shrinkage
),

-- ── Towns: the municipality inside its comarca (ADR-0013) ────────────────────
town_comarcas as (
    select municipality, comarca
    from {{ ref('ccaa_by_municipality') }}
    where comarca is not null
),

town_listings as (
    select l.*, c.comarca
    from benchmark_listings l
    join town_comarcas c on l.municipality = c.municipality
),

comarca_stats as (
    select
        comarca, operation_type, property_type,
        count(*)                          as n,
        median(price_per_sqm)             as median_ppsqm,
        stddev_pop(price_per_sqm)         as stddev_ppsqm
    from town_listings
    group by 1, 2, 3
),

-- The town's own figures; the same numbers city_stats holds for it, named for
-- what they are here.
town_stats as (
    select
        municipality, operation_type, property_type,
        count(*)                          as n,
        median(price_per_sqm)             as median_ppsqm,
        stddev_pop(price_per_sqm)         as stddev_ppsqm
    from town_listings
    group by 1, 2, 3
),

-- k by the same method of moments as barrios in districts: towns with at least
-- `min_barrio` listings, against their comarca's mean.
town_moments as (
    select
        comarca, municipality, operation_type, property_type,
        count(*)                          as n,
        avg(price_per_sqm)                as mean_ppsqm,
        var_samp(price_per_sqm)           as var_ppsqm
    from town_listings
    group by 1, 2, 3, 4
    having count(*) >= {{ min_barrio }}
),

comarca_means as (
    select comarca, operation_type, property_type, avg(price_per_sqm) as mean_ppsqm
    from town_listings
    group by 1, 2, 3
),

town_shrinkage as (
    select
        t.operation_type, t.property_type,
        count(*)                                                    as n_towns,
        sum((t.n - 1) * t.var_ppsqm) / nullif(sum(t.n - 1), 0)      as within_var,
        avg(power(t.mean_ppsqm - c.mean_ppsqm, 2))
            - avg(t.var_ppsqm / t.n)                                as between_var
    from town_moments t
    join comarca_means c
      on t.comarca = c.comarca and t.operation_type = c.operation_type
     and t.property_type = c.property_type
    group by 1, 2
),

town_k as (
    select
        operation_type, property_type,
        case when n_towns >= {{ min_barrios }} and between_var > 0
             then within_var / between_var end                      as shrinkage_k
    from town_shrinkage
),

-- ── Parent area, then the barrio's pull on it ────────────────────────────────
parented_base as (
    select
        l.*,
        case when di.n >= {{ min_comps }} then 'district' else 'city' end  as parent_level,
        case when di.n >= {{ min_comps }} then di.median_ppsqm else ci.median_ppsqm end
                                                                            as parent_median_ppsqm,
        case when di.n >= {{ min_comps }} then di.stddev_ppsqm else ci.stddev_ppsqm end
                                                                            as parent_stddev_ppsqm,
        case when di.n >= {{ min_comps }} then di.n else ci.n end          as parent_n,
        nb.n                                                                as barrio_n,
        nb.median_ppsqm                                                     as barrio_median_ppsqm,
        nb.stddev_ppsqm                                                     as barrio_stddev_ppsqm,
        k.shrinkage_k,
        case
            when nb.n >= {{ min_barrio }} and k.shrinkage_k is not null
                then nb.n / (nb.n + k.shrinkage_k)
            else 0
        end                                                                 as barrio_weight
    from listings l
    left join nbhd_stats nb
        on l.municipality = nb.municipality and l.operation_type = nb.operation_type
       and l.property_type = nb.property_type and l.neighborhood = nb.neighborhood
       -- Belt and braces: nbhd_stats is already filtered, so this cannot change
       -- the result today. It states the invariant at the join, where a future
       -- edit to either side would otherwise break it silently.
       and l.neighborhood_is_benchmarkable
    left join district_stats di
        on l.municipality = di.municipality and l.operation_type = di.operation_type
       and l.property_type = di.property_type and l.district = di.district
    left join city_stats ci
        on l.municipality = ci.municipality and l.operation_type = ci.operation_type
       and l.property_type = ci.property_type
    left join shrinkage_k k
        on l.municipality = k.municipality and l.operation_type = k.operation_type
       and l.property_type = k.property_type
),

-- Towns swap in comarca as the parent and the municipality as the child. A row
-- outside a comarca has town_comarca null and keeps every value from above.
parented as (
    select
        p.* replace (
            case when tc.comarca is null then p.parent_level else 'comarca' end
                                                                    as parent_level,
            case when tc.comarca is null then p.parent_median_ppsqm else cs.median_ppsqm end
                                                                    as parent_median_ppsqm,
            case when tc.comarca is null then p.parent_stddev_ppsqm else cs.stddev_ppsqm end
                                                                    as parent_stddev_ppsqm,
            case when tc.comarca is null then p.parent_n else cs.n end
                                                                    as parent_n,
            case when tc.comarca is null then p.barrio_n else ts.n end
                                                                    as barrio_n,
            case when tc.comarca is null then p.barrio_median_ppsqm else ts.median_ppsqm end
                                                                    as barrio_median_ppsqm,
            case when tc.comarca is null then p.barrio_stddev_ppsqm else ts.stddev_ppsqm end
                                                                    as barrio_stddev_ppsqm,
            case when tc.comarca is null then p.shrinkage_k else tk.shrinkage_k end
                                                                    as shrinkage_k,
            case
                when tc.comarca is null then p.barrio_weight
                when ts.n >= {{ min_barrio }} and tk.shrinkage_k is not null
                    then ts.n / (ts.n + tk.shrinkage_k)
                else 0
            end                                                     as barrio_weight
        ),
        tc.comarca                                                  as town_comarca
    from parented_base p
    left join town_comarcas tc on p.municipality = tc.municipality
    left join comarca_stats cs
        on tc.comarca = cs.comarca and p.operation_type = cs.operation_type
       and p.property_type = cs.property_type
    left join town_stats ts
        on p.municipality = ts.municipality and p.operation_type = ts.operation_type
       and p.property_type = ts.property_type
    left join town_k tk
        on tc.comarca is not null and p.operation_type = tk.operation_type
       and p.property_type = tk.property_type
),

benched as (
    select
        * exclude (barrio_weight),
        round(barrio_weight, 3)                                             as barrio_weight,
        -- Named after the area carrying most of the weight. For a town the
        -- child area is the municipality, not a barrio.
        case
            when barrio_weight >= 0.5 and town_comarca is not null then 'municipality'
            when barrio_weight >= 0.5 then 'neighbourhood'
            else parent_level
        end                                                                 as benchmark_level,
        barrio_weight * coalesce(barrio_median_ppsqm, 0)
            + (1 - barrio_weight) * parent_median_ppsqm                     as benchmark_median_ppsqm,
        -- The spread blends the same way, as variances.
        sqrt(barrio_weight * power(coalesce(barrio_stddev_ppsqm, 0), 2)
             + (1 - barrio_weight) * power(parent_stddev_ppsqm, 2))         as benchmark_stddev_ppsqm,
        case when barrio_weight >= 0.5 then barrio_n else parent_n end     as benchmark_comp_count
    from parented
),

with_zscore as (
    select
        *,
        round(price_per_sqm - benchmark_median_ppsqm, 2) as ppsqm_vs_median,
        round(
            greatest(-3.0, least(3.0,
                -- neutral (0) when the benchmark has no price dispersion
                -- (single comparable → stddev 0/NULL), avoiding a false -/+3 snap.
                coalesce(
                    (price_per_sqm - benchmark_median_ppsqm)
                    / nullif(benchmark_stddev_ppsqm, 0),
                    0
                )
            )), 3
        ) as ppsqm_z_score
    from benched
),

scored as (
    select
        *,
        round(greatest(0, least(100, 50 - ppsqm_z_score * (50.0 / 3.0))), 1) as opportunity_score,
        -- only the very coarse, thin city (or comarca) grain is flagged unreliable
        (benchmark_level in ('city', 'comarca') and benchmark_comp_count < {{ min_comps }})
                                                                            as low_confidence_flag
    from with_zscore
),

-- ── Like for like: what the home itself explains (ADR-0016) ──────────────────
-- The benchmark above knows where a listing is and nothing about what it is. The
-- attribute_effects seed says how much each stated attribute moves ln(€/m²) away
-- from its area; applied here, they give the €/m² to expect from a home like this
-- one, there. Effects are centred so that the typical home lands on its area's
-- price, and an attribute the advert does not state contributes nothing.
effects as (
    select
        property_type,
        max(size_cap_sqm)                                             as size_cap,
        max(effect)       filter (where feature = 'ln_size')          as b_size,
        max(centre)       filter (where feature = 'ln_size')          as m_size,
        max(effect)       filter (where feature = 'needs_work')       as b_work,
        max(centre)       filter (where feature = 'needs_work')       as m_work,
        max(effect)       filter (where feature = 'renovated')        as b_reno,
        max(centre)       filter (where feature = 'renovated')        as m_reno,
        max(effect)       filter (where feature = 'no_lift')          as b_lift,
        max(centre)       filter (where feature = 'no_lift')          as m_lift,
        max(effect)       filter (where feature = 'garage_included')  as b_garage,
        max(centre)       filter (where feature = 'garage_included')  as m_garage
    from {{ ref('attribute_effects') }}
    group by 1
),

attribute_parts as (
    select
        s.*,
        coalesce(e.b_size * (ln(least(s.size_sqm, coalesce(e.size_cap, s.size_sqm))) - e.m_size), 0)           as size_effect,
        case when s.description is not null then
            coalesce(e.b_work * ((s.condition is not distinct from 'needs_work')::int - e.m_work), 0)
            + coalesce(e.b_reno * ((s.condition is not distinct from 'renovated')::int - e.m_reno), 0)
        else 0 end                                                    as condition_effect,
        case when s.has_lift is not null then
            coalesce(e.b_lift * ((not s.has_lift)::int - e.m_lift), 0)
        else 0 end                                                    as lift_effect,
        case when s.description is not null then
            coalesce(e.b_garage * ((s.garage is not distinct from 'included')::int - e.m_garage), 0)
        else 0 end                                                    as garage_effect,
        (e.property_type is not null)                                 as is_attribute_adjusted
    from scored s
    left join effects e
        on s.property_type = e.property_type and s.operation_type = 'sale'
),

like_for_like as (
    select
        *,
        -- Capped at ±40%: the fit saw ordinary homes, and a 900 m² estate must
        -- not have its expected price extrapolated from them.
        exp(greatest(-0.5, least(0.34,
            size_effect + condition_effect + lift_effect + garage_effect)))   as attribute_factor
    from attribute_parts
),

expected as (
    select
        * exclude (attribute_factor),
        round(attribute_factor, 4)                                    as attribute_factor,
        round(benchmark_median_ppsqm * attribute_factor, 2)           as expected_ppsqm,
        -- Same scale as opportunity_score, so the two can be read side by side.
        round(greatest(0, least(100, 50 - (50.0 / 3.0) * greatest(-3.0, least(3.0,
            coalesce((price_per_sqm - benchmark_median_ppsqm * attribute_factor)
                     / nullif(benchmark_stddev_ppsqm * attribute_factor, 0), 0)
        )))), 1)                                                      as like_for_like_score
    from like_for_like
),

final as (
    select
        *,
        {{ deal_tier('like_for_like_score') }} as like_for_like_tier,
        -- keep the neighbourhood-median column name the app already consumes
        benchmark_median_ppsqm as neighborhood_median_ppsqm,
        {{ deal_tier('opportunity_score') }} as deal_tier
    from expected
)

select * from final
