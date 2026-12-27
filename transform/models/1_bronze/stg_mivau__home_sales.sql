-- bronze/stg_mivau__home_sales.sql
-- Homes sold per covered town and quarter. The INE code was matched from the
-- ministry's town name at extraction (extraction/sources/home_sales.py), so
-- everything downstream joins on the code, not on a spelling.
{{ config(materialized='view', schema='bronze') }}

select
    ine_code,
    lower(trim(municipality))                                       as municipality,
    period_date,
    homes_sold,
    is_provisional,
    _loaded_at,
    _run_id
from {{ source('raw', 'mivau_home_sales') }}
