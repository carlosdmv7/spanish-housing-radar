"""
The refresh pipeline: extract → dbt build, orchestrated with Prefect.

Run once, ad hoc:
    python -m orchestration.flows.pipeline

Run on a schedule:
    It is the `spanish-housing-radar-daily/refresh` deployment in Prefect Cloud,
    which owns the schedule (Mondays 05:00 UTC), the parameters and the run
    history. An hourly GitHub Actions job serves it for one pass —
    see orchestration/gha_runner.py for why the machine is borrowed.

This module is deliberately NOT named after its cadence. It was
`daily_pipeline.py` while the cron ran weekly, which is how a filename ends up
asserting something the repository contradicts — and the cadence is expected to
move again (back to daily once listing scraping resumes, per the workflow). The
schedule owns the cadence; the flow is just the flow.
"""
from __future__ import annotations

from datetime import UTC, datetime
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from typing import TypeVar

from dotenv import load_dotenv
from prefect import flow, get_run_logger, task

from orchestration.dbt_packages import ensure_packages
from orchestration.status import SCRAPE_SUMMARY_PATH
from shared.scrape_plan import (
    CREDITS_PER_PAGE,
    DEFAULT_SCRAPE_TARGETS,
    ScrapeTarget,
    parse_scrape_targets,
    total_pages,
)

T = TypeVar("T")

PROJECT_ROOT = Path(__file__).resolve().parents[2]
TRANSFORM_DIR = PROJECT_ROOT / "transform"
PYTHON = sys.executable
DBT = str(Path(sys.executable).parent / "dbt")

SUMMARY_PREFIX = "SCRAPE_SUMMARY "

load_dotenv(PROJECT_ROOT / ".env")


# Prefect Cloud rejects any single log message over 25 000 characters with a 422,
# and a full `dbt build` writes far more than that — so shipping stdout whole meant
# the API silently dropped the entire message and the run's history in the Cloud UI
# was empty for exactly the task worth reading. The tail is what matters anyway:
# dbt puts the failures and the PASS/ERROR summary at the end.
_MAX_LOG_CHARS = 20_000


def _tail(text: str, limit: int = _MAX_LOG_CHARS) -> str:
    if len(text) <= limit:
        return text
    dropped = len(text) - limit
    return f"[… {dropped:,} earlier characters omitted …]\n{text[-limit:]}"


def _run(cmd: list[str], cwd: Path, extra_env: dict[str, str] | None = None) -> str:
    logger = get_run_logger()
    logger.info("$ %s", " ".join(cmd))

    env = {**os.environ, **(extra_env or {})}
    result = subprocess.run(cmd, cwd=cwd, env=env, capture_output=True, text=True, check=False)

    if result.stdout:
        logger.info(_tail(result.stdout))
    if result.returncode != 0:
        logger.error(_tail(result.stderr))
        raise RuntimeError(f"Command failed (exit {result.returncode}): {' '.join(cmd)}")
    return result.stdout or ""


def parse_scrape_summary(stdout: str) -> list[dict]:
    """The SCRAPE_SUMMARY JSON lines run_extraction.py prints."""
    out = []
    for line in stdout.splitlines():
        if line.startswith(SUMMARY_PREFIX):
            try:
                out.append(json.loads(line[len(SUMMARY_PREFIX):]))
            except json.JSONDecodeError:
                continue
    return out


def rotated_operations(operations: list[T], iso_week: int) -> list[T]:
    """
    Rotate the scrape order by ISO week. After about a dozen pages the portal
    blocks the next request, so whichever target goes last starves; a fixed
    order starved the same one every week. Deterministic: a week is reproducible.
    Named for what it first rotated; it now rotates scrape targets.
    """
    if not operations:
        return []
    k = iso_week % len(operations)
    return operations[k:] + operations[:k]


@task(name="ingest-ine", retries=2, retry_delay_seconds=[15, 45], log_prints=True)
def ingest_ine() -> None:
    """Fetch the official INE house-price index into raw.ine_hpi (free, no credits)."""
    _run(
        [PYTHON, "-m", "extraction.run_ine"],
        cwd=PROJECT_ROOT,
    )


@task(name="ingest-appraisals", retries=1, retry_delay_seconds=15, log_prints=True)
def ingest_appraisals() -> None:
    """Fetch the ministry's quarterly appraisal values into raw.mivau_appraisals (free)."""
    _run([PYTHON, "-m", "extraction.run_appraisals"], cwd=PROJECT_ROOT)


@task(name="ingest-home-sales", retries=1, retry_delay_seconds=15, log_prints=True)
def ingest_home_sales() -> None:
    """Fetch the ministry's homes sold per town into raw.mivau_home_sales (free)."""
    _run([PYTHON, "-m", "extraction.run_home_sales"], cwd=PROJECT_ROOT)


@task(name="ingest-population", retries=1, retry_delay_seconds=15, log_prints=True)
def ingest_population() -> None:
    """Fetch INE's residents per town into raw.ine_population (free)."""
    _run([PYTHON, "-m", "extraction.run_population"], cwd=PROJECT_ROOT)


# Scrapfly bills a flat 25 credits per search page, so `--all` — every source ×
# every city × sale and rent — is 40 requests and 1 000 credits, the entire free
# monthly allowance, in a single run. On a weekly cron that overspends the budget
# four times over, and the first evidence would be a scraper that silently returns
# nothing for three weeks out of four.
#
# So the scheduled scrape is an explicit plan, target by target, each with its
# own page count (shared/scrape_plan.py has the format and the credit maths).
# The default spends most of the pages on the towns around València the owner is
# buying in — one area search over l'Horta Nord + Camp de Túria — and keeps
# València city ticking over with one page of sale and one of rent.
SCRAPE_SOURCE = os.getenv("SCRAPE_SOURCE", "idealista")
SCRAPE_TARGETS = parse_scrape_targets(os.getenv("SCRAPE_TARGETS") or DEFAULT_SCRAPE_TARGETS)


@task(name="extract-listings", retries=2, retry_delay_seconds=[15, 45], log_prints=True)
def extract_listings(targets: list[ScrapeTarget] | None = None) -> list[dict]:
    """Scrape each planned target into raw.*, one process per target."""
    summaries: list[dict] = []
    week = datetime.now(tz=UTC).isocalendar().week
    for t in rotated_operations(targets if targets is not None else SCRAPE_TARGETS, week):
        stdout = _run(
            [
                PYTHON, "extraction/run_extraction.py",
                "--source", SCRAPE_SOURCE,
                "--cities", t.target,
                "--operation", t.operation,
                "--max-pages", str(t.pages),
            ],
            cwd=PROJECT_ROOT,
        )
        summaries.extend(parse_scrape_summary(stdout))
    return summaries


@task(name="dbt-packages", log_prints=True)
def dbt_packages() -> None:
    """First of all, so a broken download stops the run before it spends credits."""
    ensure_packages()


@task(name="dbt-build", retries=1, retry_delay_seconds=10, log_prints=True)
def dbt_build(target: str = "prod") -> None:
    """Run the medallion build (bronze → silver → gold) + dbt tests."""
    # --project-dir from the repo root, never cwd=transform. dbt stores seed
    # paths in transform/target/partial_parse.msgpack relative to the invocation
    # directory, so mixing the two forms makes a cache written by one break the
    # other — and it breaks seeds only, which means the build reports success for
    # every model and fails at the three CSVs. Same form as the Makefile and CI.
    # The flow prepares its own dbt environment, so a fresh checkout — the
    # GitHub Actions runner that serves the deployment — needs no setup steps.
    # profiles.yml is gitignored (it is the working copy); the committed
    # template reads the token through env_var(), so materialising it is the
    # same step `make install` performs locally. An existing one is left alone.
    profile = TRANSFORM_DIR / "profiles.yml"
    if not profile.exists():
        shutil.copy(TRANSFORM_DIR / "profiles.yml.example", profile)
    dbt_env = {"DBT_PROFILES_DIR": str(TRANSFORM_DIR)}
    _run(
        [DBT, "build", "--project-dir", str(TRANSFORM_DIR), "--target", target],
        cwd=PROJECT_ROOT,
        extra_env=dbt_env,
    )


# The Prefect Cloud flow name keeps the word "daily" on purpose: it is the key
# this flow's whole run history is filed under in the Cloud UI, and renaming it
# starts an empty flow beside the old one rather than moving anything. A stale
# word in an external identifier costs less than throwing away the run history
# that identifier exists to accumulate.
@flow(name="spanish-housing-radar-daily")
def run_pipeline(dbt_target: str = "prod", scrape: bool | None = None) -> None:
    """
    Refresh pipeline: ingest official market data (always, free), scrape fresh
    listings (only when Scrapfly credits are available), then rebuild the medallion.

    `scrape` defaults to the SCRAPFLY_ENABLED env var. This is what un-parks the
    project: even with the listing scraper switched off, the free INE feed + dbt
    build keep the warehouse and the live app fresh instead of frozen.
    """
    logger = get_run_logger()
    dbt_packages()

    # INE is a nice-to-have context feed — never let it block the rebuild.
    try:
        ingest_ine()
    except Exception as exc:
        logger.warning("INE ingestion failed (continuing to dbt build): %s", exc)

    # Same rule: yardsticks, not dependencies. Each table keeps its last load.
    for name, ingest in (("Appraisal", ingest_appraisals),
                         ("Home sales", ingest_home_sales),
                         ("Population", ingest_population)):
        try:
            ingest()
        except Exception as exc:
            logger.warning("%s ingestion failed (continuing to dbt build): %s", name, exc)

    if scrape is None:
        scrape = os.getenv("SCRAPFLY_ENABLED", "false").lower() == "true"

    if scrape:
        pages = total_pages(SCRAPE_TARGETS)
        logger.info(
            "Scraping %s: %s — %d search pages, ≈%d credits at %d a page.",
            SCRAPE_SOURCE, ", ".join(f"{t.label}×{t.pages}" for t in SCRAPE_TARGETS),
            pages, pages * CREDITS_PER_PAGE, CREDITS_PER_PAGE,
        )
        SCRAPE_SUMMARY_PATH.unlink(missing_ok=True)  # never report a previous run's scrape
        summaries = extract_listings()
        for rec in summaries:
            logger.info("Scrape coverage: %s", json.dumps(rec))
        # Visibility, not failure: a half-empty scrape still gets its dbt build.
        SCRAPE_SUMMARY_PATH.write_text(json.dumps(summaries) + "\n")
    else:
        SCRAPE_SUMMARY_PATH.unlink(missing_ok=True)
        logger.info(
            "Scrapfly disabled (SCRAPFLY_ENABLED != true) — skipping listing scrape. "
            "Refreshing INE market context + rebuilding dbt only."
        )

    dbt_build(target=dbt_target)


if __name__ == "__main__":
    run_pipeline()
