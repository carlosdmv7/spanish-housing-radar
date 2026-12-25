-- gold/rpt_town_profile.sql
-- One row per town the pipeline covers (València city included): what homes ask
-- there, against what residents earn, what valuers say, how far the train is and
-- how much of the town sits in a mapped flood zone (ADR-0017).
--
-- Every town is kept even with no listing today: "nothing for sale" is an answer
-- to someone choosing where to look. Counts travel with every median, because
-- most towns hold fewer than 20 listings.
{{ config(materialized='table', schema='gold') }}

with towns as (
    select * from {{ ref('town_context') }}
),

prices as (
    select
        municipality,
        count(*) filter (where operation_type = 'sale')                 as sale_listings,
        count(*) filter (where operation_type = 'sale'
                           and days_since_seen <= {{ var('recent_listing_days') }})
                                                                        as sale_listings_recent,
        count(*) filter (where operation_type = 'sale' and property_type = 'apartment')
                                                                        as flats,
        median(price_per_sqm) filter (where operation_type = 'sale' and property_type = 'apartment')
                                                                        as flat_median_ppsqm,
        median(price_eur) filter (where operation_type = 'sale' and property_type = 'apartment')
                                                                        as flat_median_price_eur,
        count(*) filter (where operation_type = 'sale' and property_type = 'house')
                                                                        as houses,
        median(price_per_sqm) filter (where operation_type = 'sale' and property_type = 'house')
                                                                        as house_median_ppsqm,
        median(price_eur) filter (where operation_type = 'sale' and property_type = 'house')
                                                                        as house_median_price_eur
    from {{ ref('int_listings_valid') }}
    -- Encumbered listings are not market prices (ADR-0014).
    where encumbrance is null
    group by 1
),

-- Municipal totals are stored as district "00" (extraction/sources/ine_income.py).
income as (
    select
        municipality_code,
        max(year)                                                       as income_year,
        max_by(value, year)                                             as net_income_per_household
    from {{ ref('stg_ine__income') }}
    where district_code = municipality_code || '00'
      and metric = 'net_income_per_household'
    group by 1
),

-- max_by, not `qualify row_number() = 1`: DuckDB 1.5.2 rewrites that over a view
-- into a lookup on the raw table and loses the view's own lower(), so the join
-- below matched nothing without an error (ADR-0017).
appraisals as (
    select
        municipality,
        max(period_date)                                                as period_date,
        max_by(value_total, period_date)                                as value_total,
        max_by(appraisals, period_date)                                 as appraisals
    from {{ ref('stg_mivau__appraisals') }}
    where province = 'valencia'
    group by 1
)

select
    t.municipality,
    t.comarca,
    t.lat,
    t.lon,
    t.km_to_valencia,
    t.rail_station,
    t.rail_network,
    t.rail_km_from_centre,
    t.rail_minutes,
    t.rail_per_hour,
    t.flood_share,
    t.flood_share_severe,
    t.flood_share_geomorphological,

    coalesce(p.sale_listings, 0)                                        as sale_listings,
    coalesce(p.sale_listings_recent, 0)                                 as sale_listings_recent,
    coalesce(p.flats, 0)                                                as flats,
    round(p.flat_median_ppsqm)                                          as flat_median_ppsqm,
    round(p.flat_median_price_eur)                                      as flat_median_price_eur,
    coalesce(p.houses, 0)                                               as houses,
    round(p.house_median_ppsqm)                                         as house_median_ppsqm,
    round(p.house_median_price_eur)                                     as house_median_price_eur,
    coalesce(p.flats, 0) < {{ var('min_listings_for_area_stat') }}      as low_sample_flag,

    i.income_year,
    round(i.net_income_per_household)                                   as net_income_per_household,
    round(p.flat_median_price_eur / nullif(i.net_income_per_household, 0), 1)
                                                                        as years_of_household_income,

    a.period_date                                                       as appraisal_period,
    round(a.value_total)                                                as appraised_ppsqm,
    a.appraisals                                                        as appraisal_count,
    -- Asking over appraised, percent. Different homes and different months, so
    -- this shows a gap's direction and rough size, not a discount to demand.
    round((p.flat_median_ppsqm / nullif(a.value_total, 0) - 1) * 100, 1)
                                                                        as asking_over_appraised_pct
from towns t
left join prices p using (municipality)
left join income i on i.municipality_code = t.ine_code
left join appraisals a using (municipality)
