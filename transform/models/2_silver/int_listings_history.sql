-- transform/models/silver/int_listings_history.sql
-- All valid snapshots → time series of price. Reads from the unified spine so
-- the history shares the same cleaned barrios, geocoding and dq filtering as the
-- rest of silver (int_listings_unioned keeps every snapshot, so trends survive).
-- A full table like that spine, so the two always hold the same snapshots. What
-- must never be rebuilt is bronze, stg_idealista__listings.
{{ config(materialized='table', schema='silver') }}

select
    snapshot_pk,
    listing_pk,
    source_id,
    source_name,
    price_eur,
    price_per_sqm,
    size_sqm,
    property_type,
    operation_type,
    municipality,
    district,
    neighborhood,
    scraped_date,
    _loaded_at,
    _run_id
from {{ ref('int_listings_unioned') }}
