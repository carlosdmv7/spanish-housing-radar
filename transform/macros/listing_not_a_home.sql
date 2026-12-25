-- transform/macros/listing_not_a_home.sql
--
-- TRUE when the description says the listing is not a home someone could move
-- into (ADR-0015). Idealista lets an agent file a shop as "Estudio" and a
-- building plot as "Casa o chalet independiente", so the title and the property
-- type cannot tell; the first lines of the description usually do.
--
-- Position matters more than vocabulary. "Local de 152 m² con doble
-- posibilidad…" opens by saying what is for sale; "…rodeado de locales
-- comerciales" describes the street. So most patterns must appear near the
-- start, and only wording that can mean one thing is matched anywhere.
--
--   commercial  opens with "local/bajo comercial", "local de N m²",
--               "posibilidad de cambio de uso"; or "registrado como local"
--   land        "solar urbano/edificable" near the start, or an offer
--               addressed to developers ("para/a promotores")
--   building    "edificio completo/entero/con N viviendas", "conjunto de N
--               inmuebles" near the start
--
-- A country house on a big plot ("parcela rústica de 1.000 m²") is still a home
-- and is not matched.
{% macro listing_not_a_home(description) %}
    {%- set clean -%}
        regexp_replace(strip_accents(lower({{ description }})), '\s+', ' ', 'g')
    {%- endset -%}
    coalesce(
        regexp_matches({{ clean }},
            '^.{0,60}\b(local|bajo) (comercial|diafano|de \d+ ?m)|'
            '^.{0,100}\bposibilidad de cambio de uso\b|'
            '\bregistrado como local\b|'
            '^.{0,160}\bsolar (urbano|edificable)\b|'
            '^.{0,160}\b(a|para) promotores\b|'
            '^.{0,80}\bedificio (completo|entero|con (dos|tres|cuatro|cinco|\d+) viviendas)\b|'
            '^.{0,60}\bconjunto de \d+ inmuebles\b'),
        false)
{% endmacro %}
