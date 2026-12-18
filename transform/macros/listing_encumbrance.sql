-- transform/macros/listing_encumbrance.sql
--
-- The legal encumbrance a sale listing's description admits to, or NULL: one of
-- 'occupied' | 'bare_ownership' | 'auction' | 'tenanted' (ADR-0014). These
-- listings are cheap because of what comes with them, not because they are good
-- deals, so the benchmark must not learn from them and the app must say so.
--
-- The text is lower-cased and accent-stripped first, so "Okupado", "ocupada" and
-- "OCUPADA" are one thing and "cesión" is "cesion". Then negated mentions are
-- removed, because the same words that flag a listing also describe its absence:
-- "no es subasta", "libre de ocupantes", "sin inquilinos", "sin usufructo".
-- Words are matched on a leading \b, which is what keeps "desocupada" (vacant,
-- good news) from matching "ocupada".
--
-- First match wins, most severe first:
--   occupied        okup*                  squatted ("okupa", "okupado")
--                   ocupad[oa]s?           lived in by someone else
--                   sin posesion           sold without vacant possession
--   bare_ownership  nuda propiedad         the seller keeps the right to live there
--                   usufructo/usufructuari*  someone else holds that right
--   auction         subasta(s)             judicial / notarial auction, or a firm
--                   cesion de remate       selling the auction process
--   tenanted        con inquilino(s)       sold with a sitting tenant
--                   alquilad[oa], arrendad[oa]
--                   contrato de alquiler|arrendamiento vigente
--
-- Rent listings are never flagged: "alquilado" means nothing there.
{% macro listing_encumbrance(description, operation_type) %}
    {%- set clean -%}
        regexp_replace(strip_accents(lower({{ description }})),
            '\b(no|ni|sin|libre\s+de|nada\s+de)\s+(es\s+|esta\s+|hay\s+|se\s+trata\s+de\s+)?'
            '(una\s+|la\s+|de\s+|ningun\w*\s+)?'
            '(okup|ocupad|ocupant|subasta|alquilad|arrendad|inquilin|usufruct|nuda)\w*',
            ' ', 'g')
    {%- endset -%}
    case
        when {{ operation_type }} <> 'sale' or {{ description }} is null then null
        when regexp_matches({{ clean }}, '\b(okup\w*|ocupad[oa]s?)\b|\bsin\s+posesion\b')
            then 'occupied'
        when regexp_matches({{ clean }}, '\bnuda\s+propiedad\b|\busufructo\b|\busufructuari[oa]s?\b')
            then 'bare_ownership'
        when regexp_matches({{ clean }}, '\bsubastas?\b|\bcesion\s+de\s+remate\b')
            then 'auction'
        when regexp_matches({{ clean }},
                '\bcon\s+inquilinos?\b|\b(alquilad|arrendad)[oa]s?\b|'
                '\bcontrato\s+de\s+(alquiler|arrendamiento)\s+vigente\b')
            then 'tenanted'
    end
{% endmacro %}
