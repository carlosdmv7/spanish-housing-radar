"""The ministry's sheet: provinces as headings, towns by name only, "(*)" = provisional."""
from __future__ import annotations

from datetime import date

import pytest

from extraction.config import covered_towns
from extraction.sources.home_sales import name_keys, parse_home_sales

TOWNS = {"46190": "paterna", "46199": "la pobla de farnals", "46117": "emperador"}
HEADER = [
    ["", "Tabla 2.", "", "", "", "", "", ""],
    ["", "", "", "Año 2025", "", "Año 2026", "", ""],
    ["", "", "", " (trimestre)", "", " (trimestre)", "", ""],
    ["", "", "", "3º", "4º ", "1º ", "2º", "3º (*)"],
]
HEADING = [""] * 6


def sheet(*rows: list[object]) -> list[list[object]]:
    return [*HEADER, *rows]


def test_only_the_valencia_province_counts():
    rows = sheet(["", "Sevilla", *HEADING],
                 ["", "Paterna", "", 1.0, 1.0, 1.0, 1.0, 1.0],
                 ["", "Valencia/València", *HEADING],
                 ["", "Paterna", "", 251.0, 242.0, 204.0, 217.0, 184.0],
                 ["", "EXTREMADURA", *HEADING],
                 ["", "Paterna", "", 9.0, 9.0, 9.0, 9.0, 9.0])
    got = parse_home_sales(rows, {"46190": "paterna"})
    assert [r.homes_sold for r in got] == [251, 242, 204, 217, 184]
    assert [r.period_date for r in got][:2] == [date(2025, 9, 30), date(2025, 12, 31)]
    assert [r.is_provisional for r in got] == [False] * 4 + [True]


def test_an_empty_cell_is_missing_and_a_zero_is_not():
    rows = sheet(["", "Valencia/València", *HEADING],
                 ["", "Pobla de Farnals (la)", "", "", 5.0, 0.0, 7.0, 8.0])
    got = parse_home_sales(rows, {"46199": "la pobla de farnals"})
    assert [(r.ine_code, r.homes_sold) for r in got] == [
        ("46199", 5), ("46199", 0), ("46199", 7), ("46199", 8)]


FARNALS = ["", "Pobla de Farnals (la)", "", 1.0, 5.0, 0.0, 7.0, 8.0]
PATERNA = ["", "Paterna", "", 251.0, 242.0, 204.0, 217.0, 184.0]
EMPERADOR = ["", "Emperador", "", 0.0, 1.0, 0.0, 2.0, 0.0]


# The table is replaced whole, so anything short of complete keeps the last load.
@pytest.mark.parametrize(("rows", "named"), [
    ([EMPERADOR, PATERNA], "la pobla de farnals"),
    ([EMPERADOR, FARNALS, [*PATERNA[:-1], ""]], "paterna"),
    ([EMPERADOR, FARNALS, PATERNA, PATERNA], "paterna"),
    # A town with no figures at all reads as a heading and ends the province.
    ([EMPERADOR, ["", "Ador", *HEADING], FARNALS, PATERNA], "la pobla de farnals, paterna"),
])
def test_an_incomplete_sheet_is_refused(rows, named):
    with pytest.raises(ValueError, match=f"for: {named}$"):
        parse_home_sales(sheet(["", "Valencia/València", *HEADING], *rows), TOWNS)


def test_fewer_than_four_quarters_are_refused():
    rows = [r[:6] for r in sheet(["", "Valencia/València", *HEADING], EMPERADOR)]
    with pytest.raises(ValueError, match="only 3 quarters"):
        parse_home_sales(rows, {"46117": "emperador"})


@pytest.mark.parametrize(("theirs", "ours"), [
    ("Alboraya", "alboraia"), ("Eliana (l')", "l'eliana"), ("Puig", "el puig de santa maria"),
    ("Pobla de Vallbona (la)", "la pobla de vallbona"), ("Valencia", "valència"),
    ("Rafelbuñol/Rafelbunyol", "rafelbunyol"), ("Riba-roja de Túria", "riba-roja de túria"),
])
def test_the_ministrys_spellings_reach_our_towns(theirs, ours):
    assert ours in covered_towns().values()
    assert name_keys(theirs) & name_keys(ours)


def test_a_changed_layout_fails_loudly():
    with pytest.raises(ValueError, match="no year header"):
        parse_home_sales([["", "Paterna", "", 1.0]], TOWNS)
    gap = [*HEADER[:3], ["", "", "", "3º", "4º", "2º", "3º", "4º"]]
    with pytest.raises(ValueError, match="not consecutive"):
        parse_home_sales(gap, TOWNS)
