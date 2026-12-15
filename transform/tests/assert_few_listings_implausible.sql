-- Warns when more than 3% of a city's listings for one operation are set aside
-- as implausible (int_listings_screened), counted only where there are 30+
-- listings AND at least 3 of them are implausible. The screen is already per
-- municipality, so the towns around València are screened against their own
-- median; but a town with 34 listings trips 3% on two portal typos (Bétera,
-- 2026-11: a EUR 5.9M flat of 120 m2 and a 164 m2 flat at EUR 99k), which is
-- not a parser fault. A parser fault floods; it does not add up to two.
--
-- One typo in a few hundred listings is the portal's data; one in twenty is our
-- parser. A change in Idealista's card markup that shifts the size into the
-- price, or drops a digit, would not fail a single range test — every value
-- would still be a positive number — but it would flood the screen, and the
-- app would quietly lose listings without anyone being told. This is the alarm.
{{ config(severity='warn') }}

select
    municipality,
    operation_type,
    count(*)                                                        as listings,
    count(*) filter (where dq_issue = 'implausible_price_per_sqm')  as implausible
from {{ ref('int_listings_screened') }}
group by 1, 2
having count(*) >= 30
   and count(*) filter (where dq_issue = 'implausible_price_per_sqm') > 0.03 * count(*)
   and count(*) filter (where dq_issue = 'implausible_price_per_sqm') >= 3
