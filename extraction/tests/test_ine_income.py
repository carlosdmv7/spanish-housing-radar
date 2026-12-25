"""Municipal totals are kept only for the towns asked for, under a code INE never uses."""
from __future__ import annotations

from extraction.sources import ine_income

CSV = "\ufeff" + "\n".join([
    "Municipios;Distritos;Secciones;Indicadores de renta media;Periodo;Total",
    "46190 Paterna;;;Renta neta media por hogar;2024;41.250",
    "46190 Paterna;4619001 Paterna distrito 01;;Renta neta media por hogar;2024;39.000",
    "46250 València;;;Renta neta media por hogar;2024;38.000",
    "46250 València;4625001 València distrito 01;;Renta neta media por hogar;2024;55.100",
    "46250 València;4625001 València distrito 01;4625001001 sección;Renta neta media por hogar;2024;60.000",
    "46190 Paterna;;;Renta neta media por persona;2024;.",
])


class FakeResponse:
    def raise_for_status(self):
        pass

    def iter_lines(self, chunk_size):
        return iter(CSV.encode().split(b"\n"))


def test_districts_for_cities_and_totals_for_towns(monkeypatch):
    monkeypatch.setattr(ine_income.requests, "get", lambda *_a, **_k: FakeResponse())
    got = ine_income.fetch_ine_income({"46250"}, town_codes={"46190"})
    assert [(r.district_code, r.value) for r in got] == [("4619000", 41250.0), ("4625001", 55100.0)]
