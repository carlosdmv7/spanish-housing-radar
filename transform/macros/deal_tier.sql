-- transform/macros/deal_tier.sql
-- The five verdicts, from a 0–100 score. One definition, because two scores use it.
{% macro deal_tier(score) %}
        case
            when {{ score }} >= 75 then 'great_deal'
            when {{ score }} >= 55 then 'good_deal'
            when {{ score }} >= 45 then 'fair'
            when {{ score }} >= 25 then 'overpriced'
            else 'very_overpriced'
        end
{% endmacro %}
