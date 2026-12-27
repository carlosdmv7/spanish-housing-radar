"""
Homes sold per town and quarter, from the housing ministry (notaries' deeds).

Why this exists: a price says what sellers ask, not whether anybody buys. How many
homes change hands, against how many people live there, separates a town with a
market from one with a few adverts.

One sheet holds every quarter since 2004 in columns, and every town in Spain in
rows. Three things to know about it:

* The province is a heading row above its towns, and town names repeat between
  provinces, so only the rows under Valencia are read.
* It has no INE codes, and its names are not ours ("Alboraya", "Eliana (l')",
  "Rafelbuñol/Rafelbunyol"), so names are matched here.
* The last quarter is provisional, marked "(*)", and gets revised.

The load replaces the whole table, so a sheet without a full last year for every
covered town raises: old complete figures beat new partial ones.

Reference: Boletín Estadístico, table 34010210 (Ministerio de Vivienda).
"""
from __future__ import annotations

from collections import Counter
from datetime import date
import logging
import re
import unicodedata

import requests
import xlrd

from extraction.config import covered_towns
from extraction.schemas.town_records import HomeSalesRecord
from extraction.sources.appraisals import QUARTER_END, read_row

logger = logging.getLogger(__name__)

HOME_SALES_URL = "https://cdn.transportes.gob.es/estadistica/BoletinOnline2/34010210.xls"
PROVINCE = "Valencia/València"
_YEAR = re.compile(r"^Año (\d{4})$")
_QUARTER = re.compile(r"^([1-4])º\s*(\(\*\))?$")
_ARTICLE_LAST = re.compile(r"^(.+) \((.+)\)$")
# Names that differ by more than accents, article order or a second language.
ALIASES = {"alboraya": "alboraia", "puig": "el puig de santa maria"}


def name_keys(name: str) -> set[str]:
    """Every plain form of a town's name: "Pobla de Farnals (la)" → "la pobla de farnals"."""
    keys = set()
    for part in name.split("/"):
        plain = unicodedata.normalize("NFKD", part).encode("ascii", "ignore").decode()
        plain = " ".join(plain.lower().split())
        if m := _ARTICLE_LAST.match(plain):
            plain = f"{m[2]}{'' if m[2].endswith(chr(39)) else ' '}{m[1]}"
        keys.add(ALIASES.get(plain, plain))
    return keys


def _periods(rows: list[list[object]]) -> tuple[int, dict[int, tuple[date, bool]]]:
    """The header's last row, and column → (quarter end, provisional)."""
    top = next((i for i, r in enumerate(rows) if any(_YEAR.match(str(c).strip()) for c in r)), None)
    if top is None or top + 2 >= len(rows):
        raise ValueError("Unrecognised home sales layout: no year header")
    periods: dict[int, tuple[date, bool]] = {}
    year = 0
    for col, (y, q) in enumerate(zip(rows[top], rows[top + 2], strict=True)):
        if m := _YEAR.match(str(y).strip()):
            year = int(m[1])
        if m := _QUARTER.match(str(q).strip()):
            periods[col] = (date(year, *QUARTER_END[int(m[1])]), bool(m[2]))
    # A quarter read into the wrong year would still look like a number.
    index = [d.year * 4 + d.month // 3 for d, _ in periods.values()]
    if not index or index != list(range(index[0], index[0] + len(index))):
        raise ValueError("Unrecognised home sales layout: quarters are not consecutive")
    return top + 2, periods


def parse_home_sales(rows: list[list[object]], towns: dict[str, str]) -> list[HomeSalesRecord]:
    """The covered towns' rows. `towns` maps INE code to our name."""
    header, periods = _periods(rows)
    code_by_key = {key: code for code, name in towns.items() for key in name_keys(name)}
    out: list[HomeSalesRecord] = []
    seen: Counter[tuple[str, date]] = Counter()
    inside = False
    for r in rows[header + 1:]:
        name = str(r[1]).strip()
        numbers = {c: r[c] for c in periods if isinstance(r[c], int | float)}
        if not numbers:
            # Only headings carry no figures: a new province or region starts.
            if name:
                inside = name == PROVINCE
            continue
        code = next((code_by_key[k] for k in name_keys(name) if k in code_by_key), None)
        if not inside or code is None:
            continue
        seen.update((code, periods[c][0]) for c in numbers)
        out += [HomeSalesRecord(ine_code=code, municipality=name, period_date=periods[c][0],
                                homes_sold=int(n), is_provisional=periods[c][1])
                for c, n in numbers.items()]
    last_year = sorted(d for d, _ in periods.values())[-4:]
    if len(last_year) < 4:
        raise ValueError(f"Home sales: only {len(last_year)} quarters in the sheet")
    if bad := sorted(name for code, name in towns.items()
                     if any(seen[code, d] != 1 for d in last_year)):
        raise ValueError(f"Home sales: last four quarters not found once each for: {', '.join(bad)}")
    return out


def fetch_home_sales(*, url: str = HOME_SALES_URL, timeout: int = 60) -> list[HomeSalesRecord]:
    response = requests.get(url, timeout=timeout)
    response.raise_for_status()
    sheet = xlrd.open_workbook(file_contents=response.content).sheet_by_index(0)
    records = parse_home_sales([read_row(sheet, i) for i in range(sheet.nrows)], covered_towns())
    if records:
        logger.info("[home sales] %d rows, latest quarter %s",
                    len(records), max(r.period_date for r in records))
    return records
