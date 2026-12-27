"""INE's population CSV: "." for thousands, one line per town, sex and year."""
from __future__ import annotations

import pytest

from extraction.sources.ine_population import parse_population

CSV = """Municipios;Sexo;Periodo;Total
46190 Paterna;Total;2026;77.165
46190 Paterna;Total;2025;
46190 Paterna;Total;1995;0
46190 Paterna;Hombres;2026;38.000
46199 Pobla de Farnals, la;Total;2026;9.012
46001 Ademuz;Total;2026;1.018
"""


def test_keeps_covered_totals_and_reads_thousands():
    got = parse_population(CSV, {"46190", "46199"})
    assert [(r.ine_code, r.municipality, r.year, r.population) for r in got] == [
        ("46190", "Paterna", 2026, 77165), ("46199", "Pobla de Farnals, la", 2026, 9012)]


def test_a_cut_off_file_is_refused():
    with pytest.raises(ValueError, match="no 2026 figure for: 46250"):
        parse_population(CSV, {"46190", "46250"})


def test_changed_columns_fail_loudly():
    with pytest.raises(ValueError, match="Unrecognised population columns"):
        parse_population("Municipio,Total\nPaterna,1\n", {"46190"})
