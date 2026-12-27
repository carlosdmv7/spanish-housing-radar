-- transform/tests/assert_city_barrios_are_mapped.sql
-- Names the portal uses for a barrio that the barrios_es seed does not know, in a
-- city whose districts we do know. Each listing here is scored against the whole
-- city instead of its district. The fix is one alias row in the seed.
--
-- A warning, not an error: a new spelling can arrive in any weekly scrape, and
-- int_listings_unioned already keeps it from passing as a district. Not caught: a
-- barrio whose name looks like a street ("Camí Fondo"), scrubbed before this point.
{{ config(severity='warn') }}

select neighborhood, municipality, count(*) as listings
from {{ ref('int_listings_current') }}
where municipality in (select municipality from {{ ref('ine_districts') }})
  and district is null
  and neighborhood is not null
group by 1, 2
