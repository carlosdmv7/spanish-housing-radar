"""What the public site may carry: derived facts, never the advertiser's words."""
from datetime import date
import os
from pathlib import Path
import re
import sys

from dotenv import load_dotenv
import duckdb
import pytest

sys.path.insert(0, str(Path(__file__).parent))

import export_site_data as site  # noqa: E402

ROW = {
    "listing_pk": "idealista__123", "url": "https://example.test/123", "town": "valència",
    "district": "l'eixample", "barrio": "russafa", "comarca": None, "op": "sale",
    "price": 250000.0, "sqm": 80.0, "ppsqm": 3125.00004, "few_comps": False, "adjusted": True,
    "size_effect": 0.0421, "lift_effect": 0.0, "last_seen": date(2026, 12, 21),
    "floor": 0, "lift": False,
}


def test_no_advertiser_text_is_selected():
    for word in ("description", "title", "tags", "floor_text", "photo", "image"):
        assert not re.search(rf"\b{word}\b", site.LISTINGS_SQL), word
    assert "o.*" not in site.LISTINGS_SQL


def test_record_is_compact_and_keeps_meaningful_zeroes():
    rec = site.listing_record(ROW, {"russafa"})
    assert rec["id"] == "123"
    assert rec["area"] == "valència/russafa"
    assert rec["price"] == 250000 and isinstance(rec["price"], int)
    assert rec["last_seen"] == "2026-12-21"
    # Missing and "nothing to say" are dropped; ground floor and no lift are facts.
    assert not {"comarca", "few_comps", "lift_effect", "listing_pk"} & rec.keys()
    assert rec["floor"] == 0 and rec["lift"] is False and rec["adjusted"] is True


def test_barrio_without_an_outline_falls_back_to_the_town():
    assert site.area_id("valència", "somewhere new", {"russafa"}) == "valència"
    assert site.area_id("paterna", "russafa", {"russafa"}) == "paterna"


# Keys the areas page reads and shows only when present (ADR-0023). `towns` is a
# `select *`, so there the names come from the gold model itself.
RENTS = {"official_rent_year", *(f"official_rent_flat{s}" for s in
                                 ("s", "_ppsqm", "_ppsqm_p25", "_ppsqm_p75", "_eur"))}
TOWN_KEYS = RENTS | {k.replace("flat", "house") for k in RENTS} | {
    "population", "population_year", "population_change_5y_pct",
    "homes_sold_12m", "homes_sold_period", "homes_sold_per_1000",
    "flat_p25_ppsqm", "flat_p75_ppsqm", "house_p25_ppsqm", "house_p75_ppsqm",
    "house_low_sample_flag", "house_years_of_household_income"}


def test_the_town_and_district_keys_the_web_app_was_promised():
    gold = site.ROOT / "transform" / "models" / "3_gold" / "rpt_town_profile.sql"
    names = set(re.findall(r"(?:as |\.)(\w+)", gold.read_text(encoding="utf-8")))
    assert names >= TOWN_KEYS
    assert set(re.findall(r" as (\w+)", site.DISTRICTS_SQL)) >= RENTS


def test_an_unpublished_figure_leaves_no_key():
    row = {"municipality": "gátova", "official_rent_flats": 3, "official_rent_flat_eur": None,
           "homes_sold_period": date(2026, 9, 30), "house_low_sample_flag": True}
    assert site.clean(row) == {"municipality": "gátova", "official_rent_flats": 3,
                               "homes_sold_period": "2026-09-30", "house_low_sample_flag": True}


load_dotenv(site.ROOT / ".env")
TOKEN = os.environ.get("MOTHERDUCK_TOKEN", "")


@pytest.mark.skipif(len(TOKEN) < 40, reason="needs a real MotherDuck token")
def test_the_live_warehouse_still_builds_every_file():
    """Read-only. The site's types take these fields for granted."""
    with duckdb.connect(f"md:spanish_housing_radar?motherduck_token={TOKEN}") as con:
        out = site.build(con)
    needed = {"id", "area", "url", "town", "op", "type", "price", "sqm", "ppsqm", "area_ppsqm",
              "expected_ppsqm", "level", "comps", "score", "tier", "last_seen"}
    assert all(needed <= home.keys() for home in out["listings"])
    assert {home["op"] for home in out["listings"]} == {"sale", "rent"}
    assert len(out["areas"]["towns"]) > 20 and len(out["areas"]["districts"]) > 10
    assert all({"population", "homes_sold_12m", "official_rent_year"} <= town.keys()
               for town in out["areas"]["towns"])
    assert len(out["areas"]["districts"]) <= 19
    assert all(d.keys() >= RENTS for d in out["areas"]["districts"])
    trend = out["areas"]["trend"]
    assert len(trend) > 8 and trend == sorted(trend, key=lambda p: p["period"])
    assert out["meta"]["market"] and out["meta"]["effects"]
