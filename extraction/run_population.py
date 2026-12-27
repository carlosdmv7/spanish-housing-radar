"""
Town-population ingestion CLI. Free, keyless, one 0.9 MB CSV.

  python -m extraction.run_population             # fetch + load
  python -m extraction.run_population --dry-run   # fetch + validate, no writes
"""
from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path
import sys

import typer

sys.path.insert(0, str(Path(__file__).parent.parent))

from extraction.loaders.motherduck_loader import MotherDuckLoader
from extraction.sources.ine_population import fetch_population
from shared.aux_logger import configure_logger, get_logger

configure_logger()
logger = get_logger("run_population")

app = typer.Typer(pretty_exceptions_enable=False, add_completion=False)


@app.command()
def main(
    dry_run: bool = typer.Option(
        False, "--dry-run", help="Fetch and validate, but do NOT write to MotherDuck."
    ),
) -> None:
    """Fetch INE's residents per town → validate → load into raw.ine_population."""
    records = fetch_population()
    if not records:
        logger.warning("No population records parsed — nothing to load.")
        raise typer.Exit(1)
    run_id = datetime.now(tz=UTC).strftime("%Y-%m-%d_%H:%M:%S")
    with MotherDuckLoader(run_id=run_id, dry_run=dry_run) as loader:
        rows = loader.load_population(records)
    logger.info("DONE — %d population rows written.", rows)


if __name__ == "__main__":
    app()
