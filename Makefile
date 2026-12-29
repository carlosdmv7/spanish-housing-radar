# Spanish Housing Radar — Makefile
# Dependencies are managed with uv (https://docs.astral.sh/uv/).
# `make install` runs `uv sync`, which creates .venv from uv.lock.

# Use absolute paths so `cd transform && $(DBT)` works correctly
# $(CURDIR) = project root, evaluated once at parse time. uv sync populates .venv.
PYTHON    := $(CURDIR)/.venv/bin/python
DBT       := $(CURDIR)/.venv/bin/dbt

ifneq (,$(wildcard .env))
include .env
export MOTHERDUCK_TOKEN SCRAPFLY_API_KEY
endif

.DEFAULT_GOAL := help

# ── Setup ──────────────────────────────────────────────────────────────────────
.PHONY: install
install: ## Sync the uv-managed venv (from uv.lock) + copy config templates
	uv sync
	@if [ ! -f .env ]; then cp .env.example .env; echo "  created .env"; fi
	@if [ ! -f transform/profiles.yml ]; then \
		cp transform/profiles.yml.example transform/profiles.yml; \
		echo "  created transform/profiles.yml"; \
	fi
	@echo ""
	@echo "✅  Done! Next steps:"
	@echo "   1. Edit .env → add MOTHERDUCK_TOKEN and SCRAPFLY_API_KEY"
	@echo "   2. make dbt-deps"
	@echo ""
	@echo "   (No uv yet?  curl -LsSf https://astral.sh/uv/install.sh | sh)"

.PHONY: dbt-deps
dbt-deps: ## Install dbt packages (run once after install)
	$(PYTHON) -m orchestration.dbt_packages

# ── Extraction ─────────────────────────────────────────────────────────────────

.PHONY: extract-dry
extract-dry: ## Dry-run: idealista madrid sale — validate without writing to MotherDuck
	$(PYTHON) extraction/run_extraction.py \
		--source idealista --city madrid --operation sale --dry-run

.PHONY: extract
extract: ## Single city (make extract CITY=valencia SOURCE=idealista OP=sale/rent)
	$(PYTHON) extraction/run_extraction.py \
		--source    $(or $(SOURCE),idealista) \
		--city      $(or $(CITY),madrid) \
		--operation $(or $(OP),sale)

.PHONY: extract-all-cities
extract-all-cities: ## One source, all cities (make extract-all-cities SOURCE=fotocasa)
	$(PYTHON) extraction/run_extraction.py \
		--source $(or $(SOURCE),idealista) \
		--all-cities

.PHONY: extract-all
extract-all: ## Full run: all sources × all cities × sale + rent
	$(PYTHON) extraction/run_extraction.py --all

.PHONY: ingest-ine
ingest-ine: ## Fetch the official INE house-price index → raw.ine_hpi (free, no credits)
	$(PYTHON) -m extraction.run_ine

.PHONY: ingest-ine-dry
ingest-ine-dry: ## Dry-run the INE feed — fetch + validate, no MotherDuck writes
	$(PYTHON) -m extraction.run_ine --dry-run

.PHONY: ingest-appraisals
ingest-appraisals: ## Fetch the ministry's appraisal values → raw.mivau_appraisals (free, quarterly)
	$(PYTHON) -m extraction.run_appraisals

.PHONY: ingest-home-sales
ingest-home-sales: ## Fetch homes sold per town → raw.mivau_home_sales (free, quarterly)
	$(PYTHON) -m extraction.run_home_sales

.PHONY: ingest-population
ingest-population: ## Fetch INE town population → raw.ine_population (free, annual)
	$(PYTHON) -m extraction.run_population

# Annual data, so this is not part of the scheduled pipeline and is run by hand
# when INE publishes a new reference year. It had no target at all, which meant
# the only way to load it was to remember the module path.
.PHONY: ingest-ine-income
ingest-ine-income: ## Fetch INE district household income → raw.ine_income (free, annual)
	$(PYTHON) -m extraction.run_ine_income

# ── dbt ────────────────────────────────────────────────────────────────────────
# Always invoked from the repo root with --project-dir, never `cd transform`, and
# that is not a style preference.
#
# dbt caches its parse in transform/target/partial_parse.msgpack, and the seed
# paths it stores there are relative to the *invocation* directory. Mixing the two
# forms means a cache written by one breaks the other: after any root-level run,
# `cd transform && dbt build` looks for transform/seeds/*.csv from inside
# transform/ and fails all three seeds with "No files found that match". It fails
# on seeds only, so `make transform` still passes and the breakage surfaces at
# deploy time.
#
# CI has always used --project-dir (see .github/workflows/ci.yml), so this also
# makes the local command and the one that gates merges the same command.
DBT_RUN := DBT_PROFILES_DIR=transform $(DBT)

.PHONY: transform
transform: ## Full dbt run: bronze → silver → gold
	$(DBT_RUN) run --project-dir transform

.PHONY: transform-bronze
transform-bronze: ## Bronze models only
	$(DBT_RUN) run --project-dir transform --select bronze

.PHONY: dbt-test
dbt-test: ## Run all dbt tests
	$(DBT_RUN) test --project-dir transform

.PHONY: transform-test
transform-test: transform dbt-test ## dbt run + dbt test

# Rebuilds every incremental from scratch EXCEPT bronze stg_idealista__listings,
# which is marked full_refresh=false: it holds the only snapshot history (raw
# upserts in place, ADR-0003). Rarely needed: the silver listing models are plain
# tables, so a normal build already applies a new seed row or repair rule.
# Default target is dev, which writes the same main_* tables the site is built from.
.PHONY: transform-full-refresh
transform-full-refresh: ## Rebuild silver + gold from bronze (bronze history is protected)
	$(DBT_RUN) build --project-dir transform --full-refresh

.PHONY: deploy-prod
deploy-prod: ## Full dbt BUILD (seed+run+test) to PROD — rebuilds the main_* tables the site is built from
	$(DBT_RUN) build --project-dir transform --target prod

.PHONY: validate-ci
validate-ci: ## Full dbt BUILD to the isolated ci_* sandbox (safe; DROP SCHEMA ci_* after)
	$(DBT_RUN) build --project-dir transform --target ci

# ── Web app ────────────────────────────────────────────────────────────────────
.PHONY: web
web: ## Launch the web app on :3000 with data exported from gold
	uv run python scripts/export_site_data.py
	cd web && npm install --no-fund --no-audit && npm run dev

# ── Full pipeline ──────────────────────────────────────────────────────────────
.PHONY: pipeline
pipeline: extract-all transform dbt-test ## Full local run: extract + transform + test
	@echo "✅  Pipeline complete."

.PHONY: pipeline-prefect
pipeline-prefect: ## Same pipeline via Prefect (retries + structured logging)
	$(PYTHON) -m orchestration.flows.pipeline

# ── Utilities ──────────────────────────────────────────────────────────────────
.PHONY: check-db
check-db: ## Show row counts for all raw tables in MotherDuck
	$(PYTHON) -c "\
import duckdb, os; \
from dotenv import load_dotenv; load_dotenv(); \
conn = duckdb.connect('md:spanish_housing_radar?motherduck_token=' + os.environ['MOTHERDUCK_TOKEN']); \
rows = conn.execute(\"SELECT schema_name, table_name FROM duckdb_tables() WHERE database_name = current_database() AND schema_name = 'raw' ORDER BY table_name\").fetchall(); \
[print(f'  raw.{r[1]:35s} → {conn.execute(f\"SELECT COUNT(*) FROM raw.{r[1]}\").fetchone()[0]:>6} rows') for r in rows] if rows else print('  No tables in raw schema yet — run make extract first')"

# `.` and not a list of packages, to match `ruff check .` in CI exactly. Naming
# two directories here made the local gate laxer than the one that blocks a
# merge: orchestration/, shared/ and scripts/ were never linted locally, so the
# first sign of a problem in them was a red PR.
.PHONY: lint
lint: ## Lint with ruff (same command CI runs)
	$(CURDIR)/.venv/bin/ruff check .

# Same tool that lints, over the same paths `ruff check .` covers. It used to be
# black over four hand-listed directories: two formatters with separate opinions,
# and a path list that silently excluded scripts/ and transform/ from formatting
# while CI linted them.
.PHONY: format
format: ## Format with ruff (same tool that lints)
	$(CURDIR)/.venv/bin/ruff format .

# One invocation over the whole repo, same as CI and same as the bare `pytest`
# CONTRIBUTING tells you to run. It used to be two because the packages named
# `tests` collided under pytest's default import mode; pyproject now sets
# --import-mode=importlib, so the split is no longer needed and the local gate,
# the documented gate and the merge gate are finally the same command.
.PHONY: pytest
pytest: ## Run Python unit tests
	$(CURDIR)/.venv/bin/pytest -v

.PHONY: docker-build
docker-build: ## Build the pipeline Docker image
	docker build -t housing-radar .

.PHONY: docker-run
docker-run: ## Run the full pipeline in Docker (needs .env)
	docker run --rm --env-file .env housing-radar

# ── Help ───────────────────────────────────────────────────────────────────────
.PHONY: help
help:
	@echo "Spanish Housing Radar — available commands:"
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) \
		| awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-22s\033[0m %s\n", $$1, $$2}'
