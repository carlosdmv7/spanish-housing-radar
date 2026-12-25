"""
Appraisal-value ingestion CLI. Free, keyless, one 4 MB workbook.

  python -m extraction.run_appraisals             # fetch + load
  python -m extraction.run_appraisals --dry-run   # fetch + validate, no writes
"""
from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path
import sys

import typer

sys.path.insert(0, str(Path(__file__).parent.parent))

from extraction.loaders.motherduck_loader import MotherDuckLoader
from extraction.sources.appraisals import fetch_appraisals
from shared.aux_logger import configure_logger, get_logger

configure_logger()
logger = get_logger("run_appraisals")

app = typer.Typer(pretty_exceptions_enable=False, add_completion=False)


@app.command()
def main(
    dry_run: bool = typer.Option(
        False, "--dry-run", help="Fetch and validate, but do NOT write to MotherDuck."
    ),
) -> None:
    """Fetch the ministry's appraisal values → validate → load into raw.mivau_appraisals."""
    records = fetch_appraisals()
    if not records:
        logger.warning("No appraisal records parsed — nothing to load.")
        raise typer.Exit(1)
    run_id = datetime.now(tz=UTC).strftime("%Y-%m-%d_%H:%M:%S")
    with MotherDuckLoader(run_id=run_id, dry_run=dry_run) as loader:
        rows = loader.load_appraisals(records)
    logger.info("DONE — %d appraisal rows written.", rows)


if __name__ == "__main__":
    app()
