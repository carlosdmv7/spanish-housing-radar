"""The ministry's workbook: one header block, province written once, 'n.r' = not published."""
from __future__ import annotations

from datetime import date

import pytest

from extraction.sources.appraisals import parse_sheet, read_row

HEADER = [
    ["", "Provincia", "Municipio", "Valor tasado de vivienda", "", "", "", "Número de tasaciones", "", ""],
    ["", "", "", "Hasta cinco años", "Con más de cinco años", "Total", "",
     "Hasta cinco años", "Con más de cinco años", "Total"],
    ["", "", "", "de antigüedad", "de antigüedad", "", "", "de antigüedad", "de antigüedad", ""],
]
Q2 = date(2026, 6, 30)


def test_province_carries_down_and_unpublished_is_none():
    rows = [["", "Tabla 4.", *[""] * 8], *HEADER,
            ["", "Valencia", "Alaquàs", "n.r", 1679.8, 1679.2, "", 7.0, 110.0, 117.0],
            ["", "", "Paterna", "n.r", 2292.9, 2294.8, "", 19.0, 266.0, 285.0],
            ["", "", "", "", "", "", "", "", "", ""]]
    first, second = parse_sheet(rows, Q2)
    assert (second.province, second.municipality) == ("Valencia", "Paterna")
    assert (second.value_new, second.value_total, second.appraisals) == (None, 2294.8, 285)
    assert first.period_date == Q2


def test_a_changed_layout_fails_loudly():
    with pytest.raises(ValueError, match="Unrecognised"):
        parse_sheet([["", "Provincia", "Municipio"], ["", "", "Media"]], Q2)


def test_an_excel_error_cell_is_missing_not_fifteen():
    from types import SimpleNamespace

    import xlrd

    sheet = SimpleNamespace(row=lambda _i: [
        SimpleNamespace(ctype=xlrd.XL_CELL_ERROR, value=15),
        SimpleNamespace(ctype=xlrd.XL_CELL_NUMBER, value=2294.8)])
    assert read_row(sheet, 0) == [None, 2294.8]
