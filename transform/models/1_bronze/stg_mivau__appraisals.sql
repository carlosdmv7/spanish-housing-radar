-- bronze/stg_mivau__appraisals.sql
-- Light typing over the ministry's quarterly appraisal values. Municipality
-- names are lower-cased to match listings; "sagunto/sagunt" keeps both forms.
{{ config(materialized='view', schema='bronze') }}

select
    lower(trim(province))                                           as province,
    case lower(trim(municipality))
        when 'valencia' then 'valència'
        else lower(trim(municipality))
    end                                                             as municipality,
    period_date,
    value_new,
    value_used,
    value_total,
    appraisals,
    _loaded_at,
    _run_id
from {{ source('raw', 'mivau_appraisals') }}
