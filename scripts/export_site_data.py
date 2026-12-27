"""
Write the JSON the web app reads, from the gold layer.

    uv run python scripts/export_site_data.py            # → web/public/data/

The site is static: about 1,600 rows fit in one small file, so there is no API to
run, secure or pay for, and the warehouse token never leaves CI (ADR-0018).

What is public is a decision, not a side effect of `select *`. Each file is built
from an explicit column list: derived facts and a link to the original advert.
The advertiser's words (title, description, tags) and photos never leave the
warehouse, and the output is git-ignored so the repo is not a copy of the listings.
"""
from __future__ import annotations

import argparse
from datetime import UTC, date, datetime
import json
import math
import os
from pathlib import Path
import re
import shutil

from dotenv import load_dotenv
import duckdb

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "public" / "data"
BARRIOS = ROOT / "geo" / "valencia_barrios.geojson"
TOWNS = ROOT / "geo" / "towns.geojson"
STATUS = ROOT / "docs" / "status.json"
CITY = "valència"
# Below this many rows something upstream broke; keep the site's last good data.
MIN_LISTINGS = 300

LISTINGS_SQL = """
    select o.listing_pk, o.url, o.municipality as town, o.district, o.neighborhood as barrio,
           t.comarca, o.operation_type as op, o.property_type as type,
           o.price_eur as price, o.size_sqm as sqm, o.rooms,
           o.floor, o.is_exterior as exterior, o.has_lift as lift, o.garage,
           o.garage_price_eur as garage_price, o.condition, o.encumbrance,
           o.price_per_sqm as ppsqm, f.benchmark_median_ppsqm as area_ppsqm,
           o.expected_ppsqm, o.benchmark_level as level, o.benchmark_comp_count as comps,
           o.low_confidence_flag as few_comps, o.is_attribute_adjusted as adjusted,
           o.size_effect, o.condition_effect, o.lift_effect, o.garage_effect,
           o.first_seen_date as first_seen, o.last_seen_date as last_seen,
           o.portal_previous_price_eur as previous_price
    from main_gold.rpt_opportunities o
    join main_gold.fct_listings_scored f using (listing_pk)
    left join main_silver.town_context t on t.municipality = o.municipality
    order by o.listing_pk
"""

TOWNS_SQL = "select * from main_gold.rpt_town_profile order by municipality"

DISTRICTS_SQL = """
    select district,
           max(listings)      filter (where operation_type = 'sale')  as flats,
           max(median_ppsqm)  filter (where operation_type = 'sale')  as flat_median_ppsqm,
           max(median_price_eur) filter (where operation_type = 'sale') as flat_median_price_eur,
           max(years_of_household_income) filter (where operation_type = 'sale')
                                                                      as years_of_household_income,
           max(median_ppsqm)  filter (where operation_type = 'rent')  as rent_median_ppsqm,
           max(median_price_eur) filter (where operation_type = 'rent') as rent_median_eur,
           max(rent_pct_of_household_income) filter (where operation_type = 'rent')
                                                                      as rent_pct_of_household_income,
           max(net_income_per_household)                              as net_income_per_household,
           max(income_reference_year)                                 as income_year,
           coalesce(bool_or(low_sample_flag) filter (where operation_type = 'sale'), true)
                                                                      as low_sample_flag,
           max(official_rent_year)                                    as official_rent_year,
           max(official_rent_flats)                                   as official_rent_flats,
           max(official_rent_flat_ppsqm)                              as official_rent_flat_ppsqm,
           max(official_rent_flat_ppsqm_p25)                          as official_rent_flat_ppsqm_p25,
           max(official_rent_flat_ppsqm_p75)                          as official_rent_flat_ppsqm_p75,
           max(official_rent_flat_eur)                                as official_rent_flat_eur
    from main_gold.rpt_district_affordability
    where municipality = 'valència' and property_type = 'apartment' and district is not null
    group by district order by district
"""

# The region's official index is the same for every town, so one series is enough.
TREND_SQL = """
    select period_date as period, hpi_index as index
    from main_gold.rpt_market_trend
    where municipality = 'valència' and housing_type = 'second_hand' and hpi_index is not null
    order by period_date
"""


def tidy(v: object) -> object:
    if isinstance(v, date):
        return v.isoformat()[:10]
    if isinstance(v, float):
        return int(v) if v == int(v) else round(v, 4)
    return v


def clean(row: dict) -> dict:
    """Drop what is missing, shorten floats, and make dates ISO strings."""
    return {k: tidy(v) for k, v in row.items()
            if v is not None and not (isinstance(v, float) and math.isnan(v))}


def listing_id(listing_pk: str) -> str:
    """'idealista__113008675' → '113008675', short enough for a shared link."""
    return re.sub(r"^idealista__", "", listing_pk)


def area_id(town: str, barrio: str | None, outlined: set[str]) -> str:
    """The map area a listing falls in: a València barrio, or the whole town."""
    return f"{CITY}/{barrio}" if town == CITY and barrio in outlined else town


def listing_record(row: dict, outlined: set[str]) -> dict:
    rec = clean(row)
    pk = rec.pop("listing_pk")
    # False is the common case for these; absent means the same and costs nothing.
    for flag in ("few_comps", "adjusted"):
        if not rec.get(flag):
            rec.pop(flag, None)
    for effect in ("size_effect", "condition_effect", "lift_effect", "garage_effect"):
        if not rec.get(effect):
            rec.pop(effect, None)
    return {"id": listing_id(pk), "area": area_id(row["town"], row["barrio"], outlined), **rec}


def rows(con: duckdb.DuckDBPyConnection, sql: str) -> list[dict]:
    cur = con.execute(sql)
    names = [d[0] for d in cur.description]
    return [dict(zip(names, r, strict=True)) for r in cur.fetchall()]


def checks() -> dict | None:
    """What the last weekly run said about its own dbt tests (docs/status.json)."""
    s = json.loads(STATUS.read_text(encoding="utf-8"))
    if not s.get("dbt_tests_total"):
        return None
    return {"passed": s["dbt_tests_passed"], "total": s["dbt_tests_total"], "run": s["generated_at"][:10]}


def build(con: duckdb.DuckDBPyConnection) -> dict[str, object]:
    outlined = {f["properties"]["name"]
                for f in json.loads(BARRIOS.read_text(encoding="utf-8"))["features"]}
    listings = [listing_record(r, outlined) for r in rows(con, LISTINGS_SQL)]
    if len(listings) < MIN_LISTINGS:
        raise SystemExit(f"Only {len(listings)} listings in gold: refusing to publish.")
    screened = dict(con.execute("""
        select dq_issue, count(*) from main_silver.int_listings_screened
        where dq_issue is not null group by 1""").fetchall())
    market = rows(con, """
        select latest_period, hpi_yoy_general, hpi_yoy_second_hand
        from main_gold.rpt_market_context where municipality = 'valència'""")
    effects = rows(con, """
        select property_type, feature, effect, listings, listings_with_feature, cv_r2, fitted_on
        from main_silver.attribute_effects order by 1, 2""")
    return {
        "listings": listings,
        "areas": {"towns": [clean(r) for r in rows(con, TOWNS_SQL)],
                  "districts": [clean(r) for r in rows(con, DISTRICTS_SQL)],
                  "trend": [clean(r) for r in rows(con, TREND_SQL)]},
        "meta": {
            "generated_at": datetime.now(tz=UTC).isoformat(timespec="seconds"),
            "last_seen": max(r["last_seen"] for r in listings),
            "listings": len(listings),
            "screened": screened,
            "market": clean(market[0]) if market else {},
            "effects": [clean(r) for r in effects],
            "checks": checks(),
        },
    }


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[1])
    ap.add_argument("--out", type=Path, default=OUT)
    out = ap.parse_args().out
    load_dotenv(ROOT / ".env")
    with duckdb.connect(
        f"md:spanish_housing_radar?motherduck_token={os.environ['MOTHERDUCK_TOKEN']}"
    ) as con:
        payload = build(con)
    out.mkdir(parents=True, exist_ok=True)
    for name, body in payload.items():
        path = out / f"{name}.json"
        path.write_text(json.dumps(body, ensure_ascii=False, separators=(",", ":")),
                        encoding="utf-8")
        print(f"{path.name}: {path.stat().st_size / 1024:.0f} KB")
    shutil.copy(BARRIOS, out / "barrios.geojson")
    shutil.copy(TOWNS, out / "towns.geojson")


if __name__ == "__main__":
    main()
