"""SERPAVI's workbook: a block of columns per year, and empty cells that mean "too few"."""
from pathlib import Path
import sys

import pytest

sys.path.insert(0, str(Path(__file__).parent))

import fetch_official_rents as rents  # noqa: E402

HEADER = ("CPRO", "CUMUN", *(f"{c}_{y}" for y in (23, 24) for c in rents.COLUMNS.values()))
FLATS = (3328, 6.61764, 5.23946, 8.41584, 600)
HOUSES = (532, 8.2874, 5.914, 10.824, 867.375)


def test_one_record_per_year_for_the_towns_we_cover():
    rows = [HEADER, ("46", "46190", *FLATS, *HOUSES, *FLATS, *HOUSES),
            ("46", "46999", *FLATS, *HOUSES, *FLATS, *HOUSES)]
    got = list(rents.parse_sheet(rows, "CUMUN", {"46190"}))
    assert [(r["ine_code"], r["year"]) for r in got] == [("46190", 2023), ("46190", 2024)]
    assert got[1]["flats"] == 3328 and got[1]["flat_ppsqm"] == 6.6176
    assert got[1]["house_eur"] == 867.375


def test_unpublished_is_empty_never_zero():
    rows = [HEADER, ("46", "46902", 0, *[None] * 4, 2, *[""] * 4, *[None] * 10)]
    got = list(rents.parse_sheet(rows, "CUMUN", {"46902"}))
    # 2024 holds nothing at all, so it is not a row.
    assert [r["year"] for r in got] == [2023]
    # No rented flat is a count of zero; a rent of zero does not exist.
    assert got[0]["flats"] == 0 and got[0]["houses"] == 2
    assert got[0]["flat_ppsqm"] is None and got[0]["house_ppsqm"] is None
    assert rents.value(0, "flat_eur") is None


def test_a_renamed_column_fails_loudly():
    broken = tuple(c for c in HEADER if c != "ALQTBID12_M_VU_24")
    with pytest.raises(ValueError, match="ALQTBID12_M_VU_24"):
        list(rents.parse_sheet([broken], "CUMUN", {"46190"}))
