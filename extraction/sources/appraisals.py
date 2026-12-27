"""
Ministry of Housing appraisal values (valor tasado) — €/m² by municipality.

Why this exists: every price in the warehouse is an *asking* price. Mortgage
appraisals are what a bank's valuer said homes were worth, published each quarter
for municipalities over 25,000 people. In the area covered here that is València,
Paterna and Burjassot: few, but the only official €/m² level at town grain, where
INE's index gives only a regional direction.

An appraisal is not a sale price either. It is made for a loan, on the homes that
changed hands or were refinanced that quarter, and lags today's asking prices by
several months. It is a yardstick for the gap, never a fair price for one flat.

One workbook holds every quarter since 2005, one sheet each ("T2A2026"). The
layout has been the same since 2010; earlier sheets differ and are skipped.

Reference: Boletín Estadístico, table 35103500 (Ministerio de Vivienda).
"""
from __future__ import annotations

from datetime import date
import logging
import re

import requests
import xlrd

from extraction.schemas.appraisal_records import AppraisalRecord

logger = logging.getLogger(__name__)

APPRAISALS_URL = "https://cdn.transportes.gob.es/estadistica/BoletinOnline2/35103500.xls"
FIRST_YEAR = 2010
_SHEET = re.compile(r"^T([1-4])A(\d{4})$")
QUARTER_END = {1: (3, 31), 2: (6, 30), 3: (9, 30), 4: (12, 31)}


def _number(cell: object) -> float | None:
    """A price, or None for "n.r" (too few appraisals to publish) and blanks."""
    return float(cell) if isinstance(cell, int | float) and cell > 0 else None


def read_row(sheet: xlrd.sheet.Sheet, i: int) -> list[object]:
    """
    One row, with Excel error cells as None. xlrd hands back an error's internal
    code instead — six "#VALUE!" cells in T2A2013 arrive as the number 15, which
    is a perfectly good float and a very cheap town.
    """
    return [None if c.ctype == xlrd.XL_CELL_ERROR else c.value for c in sheet.row(i)]


def parse_sheet(rows: list[list[object]], period: date) -> list[AppraisalRecord]:
    """One quarter's sheet. The province is written once, above its towns."""
    header = next((i for i, r in enumerate(rows) if str(r[1]).strip() == "Provincia"), None)
    if header is None or "Total" not in {str(c).strip() for c in rows[header + 1]}:
        raise ValueError(f"Unrecognised appraisal sheet layout for {period}")

    out: list[AppraisalRecord] = []
    province = ""
    for r in rows[header + 2:]:
        province = str(r[1]).strip() or province
        town, total = str(r[2]).strip(), _number(r[5])
        if not town or total is None:
            continue
        out.append(AppraisalRecord(
            province=province, municipality=town, period_date=period,
            value_new=_number(r[3]), value_used=_number(r[4]), value_total=total,
            appraisals=int(r[9]) if isinstance(r[9], int | float) else None,
        ))
    return out


def fetch_appraisals(*, url: str = APPRAISALS_URL, timeout: int = 60) -> list[AppraisalRecord]:
    response = requests.get(url, timeout=timeout)
    response.raise_for_status()
    book = xlrd.open_workbook(file_contents=response.content)
    records: list[AppraisalRecord] = []
    for sheet in book.sheets():
        m = _SHEET.match(sheet.name.strip())
        if not m or int(m[2]) < FIRST_YEAR:
            continue
        period = date(int(m[2]), *QUARTER_END[int(m[1])])
        records += parse_sheet([read_row(sheet, i) for i in range(sheet.nrows)], period)
    if records:
        logger.info("[appraisals] %d rows, latest quarter %s",
                    len(records), max(r.period_date for r in records))
    return records
