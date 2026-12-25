"""What the public site may carry: derived facts, never the advertiser's words."""
from datetime import date
from pathlib import Path
import re
import sys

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
