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
