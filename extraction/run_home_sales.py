"""
Homes-sold ingestion CLI. Free, keyless, one 6 MB workbook.

  python -m extraction.run_home_sales             # fetch + load
  python -m extraction.run_home_sales --dry-run   # fetch + validate, no writes
"""
from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path
import sys

import typer

sys.path.insert(0, str(Path(__file__).parent.parent))

from extraction.loaders.motherduck_loader import MotherDuckLoader
from extraction.sources.home_sales import fetch_home_sales
from shared.aux_logger import configure_logger, get_logger

configure_logger()
logger = get_logger("run_home_sales")

app = typer.Typer(pretty_exceptions_enable=False, add_completion=False)


@app.command()
def main(
    dry_run: bool = typer.Option(
        False, "--dry-run", help="Fetch and validate, but do NOT write to MotherDuck."
    ),
) -> None:
    """Fetch the ministry's homes sold per town → validate → load into raw.mivau_home_sales."""
    records = fetch_home_sales()
    if not records:
        logger.warning("No home sales records parsed — nothing to load.")
        raise typer.Exit(1)
    run_id = datetime.now(tz=UTC).strftime("%Y-%m-%d_%H:%M:%S")
    with MotherDuckLoader(run_id=run_id, dry_run=dry_run) as loader:
        rows = loader.load_home_sales(records)
    logger.info("DONE — %d home sales rows written.", rows)


if __name__ == "__main__":
    app()
