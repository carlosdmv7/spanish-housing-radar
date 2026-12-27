# /// script
# requires-python = ">=3.12"
# dependencies = ["openpyxl>=3.1"]
# ///
"""
What tenants actually pay, by town and by València district, 2011 onwards.

    uv run scripts/fetch_official_rents.py [--workbook FILE] [--url URL]

Writes transform/seeds/official_rents.csv, a committed seed (ADR-0023). The source
is SERPAVI, the housing ministry's rent statistics, built from the rents landlords
declare in their income tax. It comes out once a year as one 68 MB workbook whose
URL changes with every edition, so it is fetched by hand, not by the weekly run:
find the new link at https://serpavi.mivau.gob.es, pass it as --url and review
the diff.

One row per area and year. An area is a town (5-digit INE code) or a district
(7 digits). Flats are the workbook's "vivienda colectiva", houses its "vivienda
unifamiliar o rural". An empty cell means too few homes to publish, never zero.
"""
from __future__ import annotations

import argparse
from collections.abc import Iterable, Iterator
import csv
import io
from pathlib import Path
import re
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
TOWNS = ROOT / "transform" / "seeds" / "town_context.csv"
OUT = ROOT / "transform" / "seeds" / "official_rents.csv"
URL = ("https://cdn.mivau.gob.es/portal-web-mivau/vivienda/serpavi/"
       "2026-03_09_bd_SERPAVI_2011-2024%20-%20DEFINITIVO%20WEB_v2.xlsx")
CITY_CODE = "46250"
CITY_DISTRICTS = 19

# Our column → the workbook's, which adds the year as "_24".
COLUMNS = {
    "flats": "BI_ALVHEPCO_TVC",
    "flat_ppsqm": "ALQM2_LV_M_VC",
    "flat_ppsqm_p25": "ALQM2_LV_25_VC",
    "flat_ppsqm_p75": "ALQM2_LV_75_VC",
    "flat_eur": "ALQTBID12_M_VC",
    "houses": "BI_ALVHEPCO_TVU",
    "house_ppsqm": "ALQM2_LV_M_VU",
    "house_ppsqm_p25": "ALQM2_LV_25_VU",
    "house_ppsqm_p75": "ALQM2_LV_75_VU",
    "house_eur": "ALQTBID12_M_VU",
}
COUNTS = {"flats", "houses"}


def value(cell: object, column: str) -> float | int | None:
    """A figure, or None. "Not published" is an empty cell in most years, "" in 2022."""
    if isinstance(cell, bool) or not isinstance(cell, int | float):
        return None
    if column in COUNTS:
        return int(cell)
    return round(cell, 4) if cell > 0 else None  # nobody rents for nothing


def parse_sheet(rows: Iterable[tuple], key: str, wanted: set[str]) -> Iterator[dict]:
    """Turn a sheet's block of columns per year into one record per area and year."""
    it = iter(rows)
    position = {str(name): i for i, name in enumerate(next(it)) if name}
    years = sorted(int(m[1]) for name in position
                   if (m := re.fullmatch(rf"{COLUMNS['flat_ppsqm']}_(\d\d)", name)))
    absent = {f"{c}_{y}" for c in COLUMNS.values() for y in years} - position.keys()
    if key not in position or not years or absent:
        raise ValueError(f"Unrecognised SERPAVI layout; missing: {sorted(absent) or key}")
    for r in it:
        code = str(r[position[key]])
        if code not in wanted:
            continue
        for y in years:
            record = {ours: value(r[position[f"{theirs}_{y}"]], ours)
                      for ours, theirs in COLUMNS.items()}
            if any(v is not None for v in record.values()):
                yield {"ine_code": code, "year": 2000 + y, **record}


def main() -> None:
    import openpyxl  # only this script needs it, so it is not a project dependency

    ap = argparse.ArgumentParser(description=__doc__.splitlines()[1])
    ap.add_argument("--workbook", type=Path, help="Use this copy instead of downloading.")
    ap.add_argument("--url", default=URL)
    args = ap.parse_args()
    if args.workbook:
        body = args.workbook.read_bytes()
    else:
        with urllib.request.urlopen(args.url, timeout=300) as r:  # noqa: S310 - https link
            body = r.read()
    book = openpyxl.load_workbook(io.BytesIO(body), read_only=True)

    with TOWNS.open(encoding="utf-8") as fh:
        towns = {r["ine_code"] for r in csv.DictReader(fh)}
    districts = {f"{CITY_CODE}{n:02d}" for n in range(1, CITY_DISTRICTS + 1)}
    records = [
        *parse_sheet(book["Municipios"].iter_rows(values_only=True), "CUMUN", towns),
        *parse_sheet(book["Distritos"].iter_rows(values_only=True), "CUDIS", districts),
    ]
    if missing := (towns | districts) - {r["ine_code"] for r in records}:
        raise SystemExit(f"Not in the workbook: {', '.join(sorted(missing))}")
    records.sort(key=lambda r: (len(r["ine_code"]), r["ine_code"], r["year"]))
    with OUT.open("w", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=list(records[0]), lineterminator="\n")
        w.writeheader()
        w.writerows(records)
    print(f"{len(records)} rows, latest year {max(r['year'] for r in records)} "
          f"→ {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
