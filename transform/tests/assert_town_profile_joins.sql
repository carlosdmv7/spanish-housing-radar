-- transform/tests/assert_town_profile_joins.sql
-- A left join that matches nothing looks exactly like missing data. València has
-- an income, an appraisal and homes for sale on any day this pipeline is healthy.
select 'valència must have income, appraisal and prices' as problem
where not exists (
    select 1 from {{ ref('rpt_town_profile') }}
    where municipality = 'valència'
      and net_income_per_household is not null
      and appraised_ppsqm is not null
      and flat_median_ppsqm is not null
)

union all

-- These three cover every town, so one that is missing is a name or a code that
-- stopped matching. The rent year is checked and not the rent itself: villages
-- have too few rented flats for the ministry to publish one.
select municipality || ' has no ' || missing
from (
    select municipality, unnest([
        case when population is null         then 'population' end,
        case when homes_sold_12m is null     then 'homes sold' end,
        case when official_rent_year is null then 'official rents' end
    ]) as missing
    from {{ ref('rpt_town_profile') }}
)
where missing is not null

union all

-- All 19 districts of València have an official rent.
select distinct district || ' has no official rent'
from {{ ref('rpt_district_affordability') }}
where municipality = 'valència' and official_rent_flat_ppsqm is null
