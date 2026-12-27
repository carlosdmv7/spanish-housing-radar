-- gold/rpt_town_profile.sql
-- One row per town the pipeline covers (València city included): what homes ask
-- there, against what residents earn, what valuers say, how far the train is and
-- how much of the town sits in a mapped flood zone (ADR-0017), plus what tenants
-- pay, how many people live there and how many homes are sold (ADR-0023).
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
        quantile_cont(price_per_sqm, 0.25) filter (where operation_type = 'sale' and property_type = 'apartment')
                                                                        as flat_p25_ppsqm,
        quantile_cont(price_per_sqm, 0.75) filter (where operation_type = 'sale' and property_type = 'apartment')
                                                                        as flat_p75_ppsqm,
        median(price_eur) filter (where operation_type = 'sale' and property_type = 'apartment')
                                                                        as flat_median_price_eur,
        count(*) filter (where operation_type = 'sale' and property_type = 'house')
                                                                        as houses,
        median(price_per_sqm) filter (where operation_type = 'sale' and property_type = 'house')
                                                                        as house_median_ppsqm,
        quantile_cont(price_per_sqm, 0.25) filter (where operation_type = 'sale' and property_type = 'house')
                                                                        as house_p25_ppsqm,
        quantile_cont(price_per_sqm, 0.75) filter (where operation_type = 'sale' and property_type = 'house')
                                                                        as house_p75_ppsqm,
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
),

-- The latest edition for every town, so no town shows an older year than its
-- neighbours without saying so.
official_rents as (
    select * from {{ ref('official_rents') }}
    where year = (select max(year) from {{ ref('official_rents') }})
),

population as (
    select
        now.ine_code,
        now.year                                                        as population_year,
        now.population,
        (now.population / nullif(before.population, 0) - 1) * 100       as population_change_5y_pct
    from {{ ref('stg_ine__population') }} now
    left join {{ ref('stg_ine__population') }} before
        on before.ine_code = now.ine_code and before.year = now.year - 5
    where now.year = (select max(year) from {{ ref('stg_ine__population') }})
),

-- The last four published quarters, provisional one included. A town with one of
-- them missing gets nothing: three quarters would read as a quiet year.
home_sales as (
    select
        ine_code,
        max(period_date)                                                as homes_sold_period,
        sum(homes_sold)::integer                                        as homes_sold_12m
    from {{ ref('stg_mivau__home_sales') }}
    where period_date > (select max(period_date) from {{ ref('stg_mivau__home_sales') }})
                        - interval 12 months
    group by 1
    having count(*) = 4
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
    -- A quartile of three adverts is one of the adverts, so these wait for enough.
    case when p.flats >= {{ var('min_listings_for_area_stat') }}
         then round(p.flat_p25_ppsqm) end                               as flat_p25_ppsqm,
    case when p.flats >= {{ var('min_listings_for_area_stat') }}
         then round(p.flat_p75_ppsqm) end                               as flat_p75_ppsqm,
    coalesce(p.houses, 0)                                               as houses,
    round(p.house_median_ppsqm)                                         as house_median_ppsqm,
    round(p.house_median_price_eur)                                     as house_median_price_eur,
    case when p.houses >= {{ var('min_listings_for_area_stat') }}
         then round(p.house_p25_ppsqm) end                              as house_p25_ppsqm,
    case when p.houses >= {{ var('min_listings_for_area_stat') }}
         then round(p.house_p75_ppsqm) end                              as house_p75_ppsqm,
    coalesce(p.flats, 0) < {{ var('min_listings_for_area_stat') }}      as low_sample_flag,
    coalesce(p.houses, 0) < {{ var('min_listings_for_area_stat') }}     as house_low_sample_flag,

    i.income_year,
    round(i.net_income_per_household)                                   as net_income_per_household,
    round(p.flat_median_price_eur / nullif(i.net_income_per_household, 0), 1)
                                                                        as years_of_household_income,
    round(p.house_median_price_eur / nullif(i.net_income_per_household, 0), 1)
                                                                        as house_years_of_household_income,

    a.period_date                                                       as appraisal_period,
    round(a.value_total)                                                as appraised_ppsqm,
    a.appraisals                                                        as appraisal_count,
    -- Asking over appraised, percent. Different homes and different months, so
    -- this shows a gap's direction and rough size, not a discount to demand.
    round((p.flat_median_ppsqm / nullif(a.value_total, 0) - 1) * 100, 1)
                                                                        as asking_over_appraised_pct,

    -- Contracts in force, some signed years ago: what tenants pay, well below what
    -- a new one is asked. Never the rent to expect from a flat bought today.
    r.year                                                              as official_rent_year,
    r.flats                                                             as official_rent_flats,
    round(r.flat_ppsqm, 1)                                              as official_rent_flat_ppsqm,
    round(r.flat_ppsqm_p25, 1)                                          as official_rent_flat_ppsqm_p25,
    round(r.flat_ppsqm_p75, 1)                                          as official_rent_flat_ppsqm_p75,
    round(r.flat_eur)                                                   as official_rent_flat_eur,
    r.houses                                                            as official_rent_houses,
    round(r.house_ppsqm, 1)                                             as official_rent_house_ppsqm,
    round(r.house_ppsqm_p25, 1)                                         as official_rent_house_ppsqm_p25,
    round(r.house_ppsqm_p75, 1)                                         as official_rent_house_ppsqm_p75,
    round(r.house_eur)                                                  as official_rent_house_eur,

    n.population,
    n.population_year,
    round(n.population_change_5y_pct, 1)                                as population_change_5y_pct,
    s.homes_sold_12m,
    s.homes_sold_period,
    round(s.homes_sold_12m * 1000.0 / n.population, 1)                  as homes_sold_per_1000
from towns t
left join prices p using (municipality)
left join income i on i.municipality_code = t.ine_code
left join appraisals a using (municipality)
left join official_rents r on r.ine_code = t.ine_code
left join population n on n.ine_code = t.ine_code
left join home_sales s on s.ine_code = t.ine_code
