"""
MotherDuck loader — upserts validated RawListing objects into Bronze raw tables.

Each source portal has its own table (raw.idealista_listings, raw.fotocasa_listings)
with identical schemas, so dbt can UNION ALL them cleanly in the Silver layer.

INSERT OR REPLACE makes every run fully idempotent — safe to re-run anytime.
"""
from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC, datetime
import logging

import duckdb
import pandas as pd
from pydantic import BaseModel

from extraction.config import (
    APPRAISALS_RAW_TABLE,
    HOME_SALES_RAW_TABLE,
    INE_HPI_RAW_TABLE,
    INE_INCOME_RAW_TABLE,
    MOTHERDUCK_DSN,
    POPULATION_RAW_TABLE,
    RAW_TABLE_MAP,
)
from extraction.schemas.appraisal_records import AppraisalRecord
from extraction.schemas.ine_records import IneHpiRecord, IneIncomeRecord
from extraction.schemas.raw_listings import RawListing
from extraction.schemas.town_records import HomeSalesRecord, PopulationRecord

logger = logging.getLogger(__name__)

_CREATE_SCHEMA_SQL = "CREATE SCHEMA IF NOT EXISTS raw;"

_CREATE_TABLE_SQL = """
CREATE TABLE IF NOT EXISTS {table} (
    source_id           VARCHAR        NOT NULL,
    source_name         VARCHAR        NOT NULL,
    raw_url             VARCHAR,
    raw_price_eur       DOUBLE         NOT NULL,
    raw_operation_type  VARCHAR        NOT NULL,
    raw_size_sqm        DOUBLE         NOT NULL,
    raw_rooms           INTEGER,
    raw_bathrooms       INTEGER,
    raw_property_type   VARCHAR        NOT NULL,
    raw_lat             DOUBLE,
    raw_lon             DOUBLE,
    raw_municipality    VARCHAR        NOT NULL,
    raw_district        VARCHAR,
    raw_neighborhood    VARCHAR,
    -- The listing title exactly as the portal wrote it. The municipality /
    -- district / neighborhood columns above are the output of a text heuristic,
    -- and a heuristic that discards its own input cannot be corrected: when the
    -- parser was found to be putting street names and house numbers in
    -- raw_neighborhood, there was no way to re-derive the 646 existing rows
    -- short of re-scraping them. Keeping the source text makes the parse
    -- reproducible and every future parser fix retroactive.
    raw_title           VARCHAR,
    _loaded_at          TIMESTAMPTZ    NOT NULL,
    _run_id             VARCHAR        NOT NULL,
    PRIMARY KEY (source_name, source_id)
);
"""

# Columns added after the table first existed, in the order they were added.
# Card attributes as the advertiser states them (ADR-0012); NULL = unstated.
_ADDED_COLUMNS: tuple[tuple[str, str], ...] = (
    ("raw_title",              "VARCHAR"),
    ("raw_floor",              "INTEGER"),
    ("raw_floor_text",         "VARCHAR"),
    ("raw_is_exterior",        "BOOLEAN"),
    ("raw_has_lift",           "BOOLEAN"),
    ("raw_garage",             "VARCHAR"),
    ("raw_garage_price_eur",   "DOUBLE"),
    ("raw_garage_text",        "VARCHAR"),
    ("raw_previous_price_eur", "DOUBLE"),
    ("raw_price_drop_pct",     "DOUBLE"),
    ("raw_description",        "VARCHAR"),
    ("raw_tags",               "VARCHAR"),
    ("raw_details",            "VARCHAR"),
)

# CREATE TABLE IF NOT EXISTS is a no-op against a table that already exists, so
# it cannot introduce a new column -- raw.idealista_listings was created before
# raw_title and would have kept its old shape while the insert below started
# supplying one more value than it had columns. Stating the migration explicitly
# is the whole fix; ADD COLUMN IF NOT EXISTS makes it safe to run on every load.
# A fresh table gets these columns the same way, from the same list, so the
# CREATE above never has to be kept in step with it. Rows loaded before a column
# existed keep NULL in it, which is exactly "the card was not read for this".
_MIGRATE_TABLE_SQL = "\n".join(
    f"ALTER TABLE {{table}} ADD COLUMN IF NOT EXISTS {name} {dtype};"
    for name, dtype in _ADDED_COLUMNS
)

_LISTING_COLUMNS: tuple[str, ...] = (
    "source_id", "source_name", "raw_url",
    "raw_price_eur", "raw_operation_type",
    "raw_size_sqm", "raw_rooms", "raw_bathrooms",
    "raw_property_type", "raw_lat", "raw_lon",
    "raw_municipality", "raw_district", "raw_neighborhood",
    *(name for name, _ in _ADDED_COLUMNS),
    "_loaded_at", "_run_id",
)

# The target columns are named rather than relying on positional order. The
# alternative silently maps the wrong value into the wrong column the moment the
# CREATE and the INSERT drift apart, which is exactly what adding raw_title in
# the middle of the definition would have done.
#
# The added columns are cast explicitly. A batch in which no card states, say,
# a lift arrives as an object column of nothing but None and a nullable int as
# float64; DuckDB coerces both today (verified), but the cast states the target
# type at the one place it is written instead of relying on inference.
_ADDED_TYPES = dict(_ADDED_COLUMNS)
_UPSERT_SQL = (
    "INSERT OR REPLACE INTO {table} ("
    + ", ".join(_LISTING_COLUMNS)
    + ")\n    SELECT "
    + ", ".join(
        f"CAST({c} AS {_ADDED_TYPES[c]}) AS {c}" if c in _ADDED_TYPES else c
        for c in _LISTING_COLUMNS
    )
    + "\n    FROM df;"
)


class MotherDuckLoader:
    """
    Context-manager loader. Opens one MotherDuck connection for the
    whole extraction run and closes it on exit.

    Usage:
        with MotherDuckLoader(run_id="20260510T060000Z") as loader:
            loader.load(idealista_listings, source_name="idealista")
            loader.load(fotocasa_listings,  source_name="fotocasa")
    """

    def __init__(self, run_id: str = "manual", dry_run: bool = False) -> None:
        self.run_id = run_id
        self.dry_run = dry_run
        self._conn: duckdb.DuckDBPyConnection | None = None

    def __enter__(self) -> MotherDuckLoader:
        if not self.dry_run:
            logger.info("Connecting to MotherDuck…")
            self._conn = duckdb.connect(MOTHERDUCK_DSN)
            self._conn.execute(_CREATE_SCHEMA_SQL)
            logger.info("Connected. Schema 'raw' ensured.")
        return self

    def __exit__(self, *_) -> None:
        if self._conn:
            self._conn.close()
            logger.info("MotherDuck connection closed.")

    def load(self, listings: list[RawListing], source_name: str) -> int:
        """
        Upsert listings into the correct raw table.
        Returns rows written (0 in dry-run mode).
        """
        if not listings:
            logger.warning("[loader] No listings for source=%s — nothing to write.", source_name)
            return 0

        table = RAW_TABLE_MAP.get(source_name)
        if not table:
            raise ValueError(
                f"Unknown source {source_name!r}. Add it to RAW_TABLE_MAP in config.py."
            )

        df = self._to_dataframe(listings)

        if self.dry_run:
            logger.info("[loader][DRY RUN] Would write %d rows → %s", len(df), table)
            print(df.head(5).to_string(index=False))
            return 0

        if self._conn is None:
            raise RuntimeError("Loader not initialised — use as a context manager.")

        self._conn.register("df", df)
        self._conn.execute(_CREATE_TABLE_SQL.format(table=table))
        self._conn.execute(_MIGRATE_TABLE_SQL.format(table=table))
        self._conn.execute(_UPSERT_SQL.format(table=table))
        self._conn.unregister("df")

        logger.info("[loader] ✓  %d rows → %s", len(df), table)
        return len(df)

    # ── INE house-price index ─────────────────────────────────────────────────

    _CREATE_INE_TABLE_SQL = """
    CREATE TABLE IF NOT EXISTS {table} (
        series_cod   VARCHAR      NOT NULL,
        region       VARCHAR      NOT NULL,
        housing_type VARCHAR      NOT NULL,
        metric       VARCHAR      NOT NULL,
        period_date  DATE         NOT NULL,
        year         INTEGER      NOT NULL,
        value        DOUBLE       NOT NULL,
        _loaded_at   TIMESTAMPTZ  NOT NULL,
        _run_id      VARCHAR      NOT NULL,
        PRIMARY KEY (series_cod, period_date)
    );
    """

    # A full snapshot, not an upsert. The IPV is re-fetched whole on every run,
    # and INE revises past quarters and occasionally rebases the whole index — in
    # 2026 it moved to base 2025 under new series codes. Upserting on
    # (series_cod, period_date) kept every base-2015 row beside the new ones, so
    # one region's line would have mixed two bases that differ by ~80 points.
    _REPLACE_INE_SQL = """
    DELETE FROM {table};
    INSERT INTO {table}
        SELECT series_cod, region, housing_type, metric,
               period_date, year, value, _loaded_at, _run_id
        FROM df;
    """

    def load_ine_hpi(self, records: list[IneHpiRecord]) -> int:
        """Replace raw.ine_hpi with this fetch, in one transaction. Idempotent."""
        if not records:
            logger.warning("[loader] No INE records — nothing to write.")
            return 0

        now = datetime.now(tz=UTC)
        df = pd.DataFrame([
            {**r.model_dump(), "_loaded_at": now, "_run_id": self.run_id}
            for r in records
        ])

        if self.dry_run:
            logger.info("[loader][DRY RUN] Would write %d rows → %s", len(df), INE_HPI_RAW_TABLE)
            print(df.head(5).to_string(index=False))
            return 0

        if self._conn is None:
            raise RuntimeError("Loader not initialised — use as a context manager.")

        self._conn.register("df", df)
        self._conn.execute(self._CREATE_INE_TABLE_SQL.format(table=INE_HPI_RAW_TABLE))
        self._conn.execute("BEGIN TRANSACTION")
        try:
            self._conn.execute(self._REPLACE_INE_SQL.format(table=INE_HPI_RAW_TABLE))
            self._conn.execute("COMMIT")
        except Exception:
            self._conn.execute("ROLLBACK")
            raise
        finally:
            self._conn.unregister("df")

        logger.info("[loader] ✓  %d rows → %s", len(df), INE_HPI_RAW_TABLE)
        return len(df)

    _CREATE_INE_INCOME_SQL = """
    CREATE TABLE IF NOT EXISTS {table} (
        municipality_code VARCHAR      NOT NULL,
        municipality_name VARCHAR      NOT NULL,
        district_code     VARCHAR      NOT NULL,
        district_name     VARCHAR      NOT NULL,
        metric            VARCHAR      NOT NULL,
        year              INTEGER      NOT NULL,
        value             DOUBLE       NOT NULL,
        _loaded_at        TIMESTAMPTZ  NOT NULL,
        _run_id           VARCHAR      NOT NULL,
        -- One figure per district, metric and year. Re-running the annual fetch
        -- must correct a district in place, not append a second opinion.
        PRIMARY KEY (district_code, metric, year)
    );
    """

    _UPSERT_INE_INCOME_SQL = """
    INSERT OR REPLACE INTO {table} (
        municipality_code, municipality_name, district_code, district_name,
        metric, year, value, _loaded_at, _run_id
    )
        SELECT municipality_code, municipality_name, district_code, district_name,
               metric, year, value, _loaded_at, _run_id
        FROM df;
    """

    def load_ine_income(self, records: list[IneIncomeRecord]) -> int:
        """Upsert ADRH district income into raw.ine_income. Idempotent per year."""
        if not records:
            logger.warning("[loader] No INE income records — nothing to write.")
            return 0

        now = datetime.now(tz=UTC)
        df = pd.DataFrame([
            {**r.model_dump(), "_loaded_at": now, "_run_id": self.run_id}
            for r in records
        ])

        if self.dry_run:
            logger.info("[loader][DRY RUN] Would write %d rows → %s", len(df), INE_INCOME_RAW_TABLE)
            print(df.head(5).to_string(index=False))
            return 0

        if self._conn is None:
            raise RuntimeError("Loader not initialised — use as a context manager.")

        self._conn.register("df", df)
        self._conn.execute(self._CREATE_INE_INCOME_SQL.format(table=INE_INCOME_RAW_TABLE))
        self._conn.execute(self._UPSERT_INE_INCOME_SQL.format(table=INE_INCOME_RAW_TABLE))
        self._conn.unregister("df")

        logger.info("[loader] ✓  %d rows → %s", len(df), INE_INCOME_RAW_TABLE)
        return len(df)

    # ── Official tables published whole ───────────────────────────────────────

    def _replace_table(self, table: str, records: Sequence[BaseModel],
                       types: dict[str, str]) -> int:
        """
        Replace a raw table with this fetch, in one statement. For feeds that are
        published whole and revise past periods, so there is nothing to merge.
        """
        if not records:
            logger.warning("[loader] No records for %s — nothing to write.", table)
            return 0
        now = datetime.now(tz=UTC)
        df = pd.DataFrame([
            {**r.model_dump(), "_loaded_at": now, "_run_id": self.run_id} for r in records
        ])
        if self.dry_run:
            logger.info("[loader][DRY RUN] Would write %d rows → %s", len(df), table)
            print(df.tail(5).to_string(index=False))
            return 0
        if self._conn is None:
            raise RuntimeError("Loader not initialised — use as a context manager.")
        columns = {**types, "_loaded_at": "TIMESTAMPTZ", "_run_id": "VARCHAR"}
        self._conn.register("df", df)
        self._conn.execute(
            f"CREATE OR REPLACE TABLE {table} AS SELECT "  # noqa: S608 - names are constants
            + ", ".join(f"{c}::{dtype} AS {c}" for c, dtype in columns.items())
            + " FROM df"
        )
        self._conn.unregister("df")
        logger.info("[loader] ✓  %d rows → %s", len(df), table)
        return len(df)

    def load_appraisals(self, records: list[AppraisalRecord]) -> int:
        """Replace raw.mivau_appraisals: the ministry's quarterly appraised €/m²."""
        return self._replace_table(APPRAISALS_RAW_TABLE, records, {
            "province": "VARCHAR", "municipality": "VARCHAR", "period_date": "DATE",
            "value_new": "DOUBLE", "value_used": "DOUBLE", "value_total": "DOUBLE",
            "appraisals": "INTEGER",
        })

    def load_home_sales(self, records: list[HomeSalesRecord]) -> int:
        """Replace raw.mivau_home_sales: homes sold per covered town and quarter."""
        return self._replace_table(HOME_SALES_RAW_TABLE, records, {
            "ine_code": "VARCHAR", "municipality": "VARCHAR", "period_date": "DATE",
            "homes_sold": "INTEGER", "is_provisional": "BOOLEAN",
        })

    def load_population(self, records: list[PopulationRecord]) -> int:
        """Replace raw.ine_population: residents per covered town and year."""
        return self._replace_table(POPULATION_RAW_TABLE, records, {
            "ine_code": "VARCHAR", "municipality": "VARCHAR", "year": "INTEGER",
            "population": "INTEGER",
        })

    def _to_dataframe(self, listings: list[RawListing]) -> pd.DataFrame:
        # Built from the same column list the upsert names, so a field added to
        # the table cannot be forgotten here.
        now = datetime.now(tz=UTC)
        rows = [
            {
                **{c: getattr(listing, c) for c in _LISTING_COLUMNS if not c.startswith("_")},
                "_loaded_at": now,
                "_run_id":    self.run_id,
            }
            for listing in listings
        ]
        return pd.DataFrame(rows, columns=list(_LISTING_COLUMNS))
