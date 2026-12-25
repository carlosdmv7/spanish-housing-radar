-- transform/macros/listing_condition.sql
--
-- What the description says about the state of the home: 'needs_work',
-- 'renovated', or NULL when it says nothing (ADR-0015). The commonest honest
-- reason for a low €/m², so the app must be able to say it next to the score.
--
-- 'needs_work' is tested first: "necesita reforma integral" contains the words
-- that would otherwise read as renovated. Denials ("no necesita reforma", "sin
-- necesidad de reforma") are removed before matching.
{% macro listing_condition(description) %}
    {%- set clean -%}
        regexp_replace(
            regexp_replace(strip_accents(lower({{ description }})), '\s+', ' ', 'g'),
            '\b(no|ni|sin)\s+(necesita|requiere|precisa|necesidad\s+de)\s+(una\s+|ninguna\s+)?(reform\w*|actualiz\w*)',
            ' ', 'g')
    {%- endset -%}
    case
        when {{ description }} is null then null
        when regexp_matches({{ clean }},
                '\b(a|para|necesita|requiere|precisa|por)\s+(una\s+)?'
                '(reformar|reforma|rehabilitar|actualizar)\b')
            then 'needs_work'
        when regexp_matches({{ clean }},
                '\breformad[oa]s?\b|\breforma (integral|completa|total)\b|\ba estrenar\b|\bobra nueva\b')
            then 'renovated'
    end
{% endmacro %}
