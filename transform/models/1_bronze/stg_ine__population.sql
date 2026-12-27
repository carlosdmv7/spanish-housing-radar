-- bronze/stg_ine__population.sql
-- Residents per covered town on 1 January of each year, joined on the INE code.
{{ config(materialized='view', schema='bronze') }}

select
    ine_code,
    lower(trim(municipality))                                       as municipality,
    year,
    population,
    _loaded_at,
    _run_id
from {{ source('raw', 'ine_population') }}
