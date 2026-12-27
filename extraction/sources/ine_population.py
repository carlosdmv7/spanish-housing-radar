"""
Residents per town and year, from INE's municipal register (Padrón).

Why this exists: 251 homes sold means one thing in Paterna and another in a
village, so sales need a head count under them. Whether a town grows or empties
is also something a buyer wants to know and no advert says.

One CSV per province, every town and year since 1996. Figures use "." for
thousands, so a naive float() would read 77.165 as seventy-seven people.

Reference: INE, table 2903 (Valencia/València: población por municipios y sexo).
"""
from __future__ import annotations

import csv
import io
import logging

import requests

from extraction.config import INE_TIMEOUT_SECONDS, covered_towns
from extraction.schemas.town_records import PopulationRecord

logger = logging.getLogger(__name__)

POPULATION_URL = "https://www.ine.es/jaxiT3/files/t/es/csv_bdsc/2903.csv"
COLUMNS = {"Municipios", "Sexo", "Periodo", "Total"}


def parse_population(text: str, codes: set[str]) -> list[PopulationRecord]:
    """
    The covered towns' totals for both sexes. A year with no figure, or a zero, is
    skipped. The load replaces the whole table, so a file without the latest year
    for every town (a cut-off download) raises and the last load stays.
    """
    reader = csv.DictReader(io.StringIO(text), delimiter=";")
    if not set(reader.fieldnames or []) >= COLUMNS:
        raise ValueError(f"Unrecognised population columns: {reader.fieldnames}")
    out: list[PopulationRecord] = []
    for r in reader:
        code, _, name = r["Municipios"].partition(" ")
        figure = r["Total"].replace(".", "").strip()
        if code in codes and r["Sexo"] == "Total" and figure.isdigit() and int(figure):
            out.append(PopulationRecord(ine_code=code, municipality=name.strip(),
                                        year=int(r["Periodo"]), population=int(figure)))
    latest = max((r.year for r in out), default=0)
    if missing := sorted(codes - {r.ine_code for r in out if r.year == latest}):
        raise ValueError(f"Population: no {latest or 'recent'} figure for: {', '.join(missing)}")
    return out


def fetch_population(
    *, url: str = POPULATION_URL, timeout: int = INE_TIMEOUT_SECONDS
) -> list[PopulationRecord]:
    response = requests.get(url, timeout=timeout)
    response.raise_for_status()
    records = parse_population(response.content.decode("utf-8-sig"), set(covered_towns()))
    if records:
        logger.info("[population] %d rows, latest year %d",
                    len(records), max(r.year for r in records))
    return records
