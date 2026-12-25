# 🏘️ Spanish Housing Radar

### Is this flat expensive? No portal will tell you. This does.

Spanish property portals show you a price. They never show you whether it is a **good** price.
"€225,000 for 120 m² in Patraix" is a number with nothing to compare it against — and the only
answer that means anything is *what are the other flats in Patraix asking per square metre?*
No portal shows you that, because no portal is in the business of telling you a flat is overpriced.

**Spanish Housing Radar builds that comparison and scores every flat 0–100 against its own
neighbourhood** — so the question stops being "can I afford this?" and becomes "is this a deal?"

---

### What that actually looks like

> In August 2026, among the flats on the market in València, the pipeline surfaced this one:
>
> **120 m² in Patraix — €225,000.**
> That is **€1,875/m²**, against a **€2,865/m²** median for the other flats in the same barrio.
> **34.6% below its own neighbourhood**, measured against 9 comparable listings.
> **Score: 80 / 100.**
>
> On a portal, that flat is "€225,000" — indistinguishable from an overpriced one two streets away.
> Here it is the highest-scoring flat in the city among those measured against their own barrio,
> and you can see the arithmetic that says so.

<p align="center">
  <a href="https://carlosdmv7.github.io/spanish-housing-radar/app/"><b>▶ Try it live</b></a>
  &nbsp;·&nbsp;
  <a href="https://spanish-housing-radar-carlosdmv7.streamlit.app/">Analyst version</a>
  &nbsp;·&nbsp;
  <a href="https://carlosdmv7.github.io/spanish-housing-radar/">Data lineage &amp; tests</a>
</p>

<p align="center">
  <img alt="listings scored" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fcarlosdmv7%2Fspanish-housing-radar%2Fmain%2Fdocs%2Fstatus.json&query=%24.rows_in_warehouse&label=listings%20scored&color=274C56">
  <img alt="data tests"      src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fcarlosdmv7%2Fspanish-housing-radar%2Fmain%2Fdocs%2Fstatus.json&query=%24.dbt_tests_total&label=data%20quality%20tests&color=2E6B5E">
  <img alt="pipeline"        src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fcarlosdmv7%2Fspanish-housing-radar%2Fmain%2Fdocs%2Fstatus.json&query=%24.last_run_conclusion&label=last%20pipeline%20run&color=A8501F">
  <a href="https://github.com/carlosdmv7/spanish-housing-radar/actions/workflows/ci.yml">
    <img alt="CI" src="https://github.com/carlosdmv7/spanish-housing-radar/actions/workflows/ci.yml/badge.svg"></a>
</p>

<p align="center"><sub>Those three numbers are read live from
<a href="docs/status.json"><code>docs/status.json</code></a>, which the pipeline rewrites on every
run — the same file the app itself reads. They cannot go stale without this README saying so.</sub></p>

![Homes for sale with a verdict on each price, beside a map of areas](docs/img/web_homes.png)

---

## What you can ask it

**[The web app](https://carlosdmv7.github.io/spanish-housing-radar/app/)** is for someone looking for a home. It works on a phone, in Spanish and
English, needs no account, and every search is a link you can share.

| Page | Question | What you get |
|---|---|---|
| **Homes** | What is well priced for what it is? | A list and a map that filter together. Each home says how far it is from *similar* homes, in words; the ones too cheap to believe are set apart. Your savings and income give a maximum price, without leaving your browser. |
| **A home** | Where does that verdict come from? | The area's price, then what size, condition, lift and garage add or take away; similar homes; monthly payment, running costs, tax and savings needed. |
| **Areas** | Where should I look? | València and 39 towns compared on price, income, direct train and flood risk. |
| **Saved** | What did I think of that one? | Your shortlist with status, notes and price changes, kept only in your browser. |

![A home: the verdict, how it was worked out, and what buying it would cost](docs/img/web_home.png)
![Areas: towns compared by flood risk](docs/img/web_areas.png)

**[The analyst version](https://spanish-housing-radar-carlosdmv7.streamlit.app/)** (Streamlit) keeps
the distributions, the official price index and the buy-or-rent model:

| Page | Question | What you get |
|---|---|---|
| **Overview** | What's on the market right now? | The headline numbers, a map of what a m² costs barrio by barrio, and today's best deals. |
| **Deals** | Which flats are cheap for their area? | Every listing scored 0–100, its verdict in colour, ranked and on a map. Pick one to see the arithmetic behind its score. |
| **Neighbourhoods** | What does a m² cost, barrio by barrio? | Each barrio's median and the spread around it, next to the official INE index of what homes actually sold for. |
| **Value check** | Is the area itself overpriced? | Price against what flats there rent for, and against what the people who live there earn. |
| **Budget** | What will buying really cost me? | The cash to sign, the monthly payment, the most you could buy, and the year buying starts to beat renting. |
| **How it works** | Where do the numbers come from? | The pipeline and the score as diagrams, every source, and what the data cannot tell you. |

<details>
<summary>📸 Analyst version screenshots</summary>

![Deals](docs/img/opportunities.png)
![Overview](docs/img/home.png)
![Neighbourhoods — each barrio's median and spread, beside the official INE trend](docs/img/market.png)
![Value check — price against rents and against local income](docs/img/affordability.png)
![Budget — cash to sign, monthly payment, and when buying beats renting](docs/img/mortgage.png)
![How it works — the pipeline and the score, drawn](docs/img/how_it_works.png)

</details>

---

## What it refuses to pretend

Most of the engineering here went into *not* overclaiming, because a housing tool that sounds
confident is easy and a housing tool you can trust is not.

- **These are asking prices, not sale prices.** What a seller wants is not what a flat is worth.
  The official INE transaction index sits on the Neighbourhoods page as the counterweight,
  labelled with the quarter it describes, so an old figure can never read as today's.
- **A score is only as good as what it was compared against.** A flat measured against 9 neighbours
  and a flat measured against the whole city are not the same claim, so **every** score on every
  screen shows which one it got and how many comparables backed it.
- **Thin data is shown, flagged — never quietly dropped.** Dropping sparse neighbourhoods would make
  the coverage look complete while lying about it.
- **It tells you a price is unusual for its market. Nothing more.** It reads the size, lift, garage and
  condition the advert states, and explains about a quarter of what is left. It has never seen the
  light, the noise or the building. That is where a search should *start*, not end.

---

---

# How it's built

Everything above is the product. Everything below is the engineering, for whoever wants it — a
deliberate showcase of a **modern, governed data stack**: the same problems I solve professionally
(reliable ELT, trusted metrics, a single source of truth), built in the open and reproducible from
a clean clone in three commands.

<p align="center">
  <img alt="Python"     src="https://img.shields.io/badge/Python-3.12%20%7C%203.13-3776AB?logo=python&logoColor=white">
  <img alt="uv"         src="https://img.shields.io/badge/deps-uv-DE5FE9?logo=uv&logoColor=white">
  <img alt="dbt"        src="https://img.shields.io/badge/dbt-1.9-FF694B?logo=dbt&logoColor=white">
  <img alt="DuckDB"     src="https://img.shields.io/badge/MotherDuck-DuckDB-FFF000?logo=duckdb&logoColor=black">
  <img alt="Streamlit"  src="https://img.shields.io/badge/Streamlit-1.60-FF4B4B?logo=streamlit&logoColor=white">
  <img alt="Next.js"    src="https://img.shields.io/badge/Next.js-static-000000?logo=nextdotjs&logoColor=white">
  <img alt="Prefect"    src="https://img.shields.io/badge/Prefect-orchestration-024DFD?logo=prefect&logoColor=white">
  <img alt="Docker"     src="https://img.shields.io/badge/Docker-pipeline-2496ED?logo=docker&logoColor=white">
  <img alt="License"    src="https://img.shields.io/badge/license-MIT-green">
</p>

## Architecture

```mermaid
flowchart LR
    subgraph SRC["Sources"]
        I["Idealista"]
        N["INE: price index, income<br/>Ministry: appraisals"]
        O["Trains, flood zones,<br/>town outlines"]
    end

    subgraph EXTRACT["Extraction · Python"]
        SC["Scrapfly<br/>anti-bot proxy"]
        PY["Typer CLI scrapers<br/>Pydantic validation"]
        NE["Official feeds<br/>(free · no credits)"]
        SEED["Reviewed seeds<br/>(refreshed by hand)"]
    end

    subgraph WH["MotherDuck · DuckDB (cloud)"]
        RAW["raw.*<br/><b>Bronze source</b>"]
        BRONZE["staging<br/>(1_bronze)"]
        SILVER["intermediate + dims<br/>(2_silver)"]
        GOLD["facts + reports<br/>(3_gold)"]
    end

    WEB["Web app<br/>Next.js, static"]
    APP["Streamlit<br/>analyst version"]

    I --> SC --> PY
    N --> NE
    O --> SEED --> SILVER
    PY -->|"INSERT OR REPLACE<br/>(idempotent upsert)"| RAW
    NE -->|"idempotent upsert"| RAW
    RAW --> BRONZE --> SILVER --> GOLD --> APP
    GOLD -->|"JSON export in CI"| WEB

    ORCH["⏱️ Prefect<br/>scheduled + retries"]
    CI["🧪 GitHub Actions<br/>lint + tests + dbt build"]
    ORCH -.orchestrates.-> PY
    ORCH -.orchestrates.-> GOLD
    CI -.validates.-> GOLD
```

**Legend:** solid = core data flow · dashed = orchestration/validation layers wrapping it.

| Layer | Tech | Role |
|---|---|---|
| **Ingestion** | Python · BeautifulSoup · Scrapfly · Pydantic · Typer | Robust scraping behind an anti-bot proxy; schema-validated; idempotent loads |
| **Market context** | INE Tempus3 JSON API | Free, keyless feed of the official house-price index (IPV) — grounds asking prices against transaction-based reality; runs even while scraping is parked |
| **Warehouse** | MotherDuck (DuckDB in the cloud) | Cheap, serverless, zero-ops analytical store |
| **Transformation** | dbt Core (Medallion: bronze → silver → gold) | Tested, documented, lineage-tracked SQL models |
| **Orchestration** | Prefect Cloud | `extract → dbt build` flow with task-level retries, deployed as `spanish-housing-radar-daily/refresh`: Prefect owns the weekly schedule, parameters and run history. The free tier has no hybrid work pools, so an hourly GitHub Actions job serves the deployment for one pass ([`gha_runner.py`](orchestration/gha_runner.py)) |
| **CI/CD** | GitHub Actions | Ruff + pytest + `dbt build` against an isolated `ci_*` schema on every PR (`.github/workflows/ci.yml`) |
| **Web app** | Next.js · TypeScript · MapLibre | Static site rebuilt with fresh data after every pipeline run; no server, no database (`web/`, [ADR-0018](docs/adr/0018-static-web-app.md)) |
| **Analyst app** | Streamlit · Altair · pydeck | 6-page interactive analytical app; charts inherit one brand theme, no CSS injection |

---

## The Opportunity Score

**In one sentence:** a flat's price per m² is compared against what comparable flats in the same
area are asking, and the further below that it sits, the higher it scores. 50 means "exactly
average for the area". 100 means "far cheaper than anything comparable".

The reason it is a z-score and not simply "% below the median" is that a 10% discount means
something very different in a uniform barrio than in one where prices are all over the place.
Dividing by the spread makes two neighbourhoods comparable. In algebra:

```text
z_score   = (price_per_sqm − benchmark_median_ppsqm) / benchmark_stddev_ppsqm
z_clamped = clamp(z_score, −3, +3)
score     = clamp(50 − z_clamped × (50/3), 0, 100)
```

| Score | Meaning | Deal tier |
|---|---|---|
| **100** | far below market | `great_deal` (≥75) |
| **50** | exactly at the median | `good_deal` (≥55) · `fair` (≥45) |
| **0** | far above market | `overpriced` (≥25) · `very_overpriced` |

### How a listing actually gets its score

```mermaid
flowchart TD
    L["<b>A listing</b><br/>€225,000 · 120 m² · Patraix"] --> P["Its price per m²<br/><b>€1,875</b>"]
    P --> Q{"Does its district hold<br/>≥ 8 comparable flats?<br/><i>same operation, same property type</i>"}

    Q -->|"yes — 19 in Patraix district"| D["Parent: <b>the district</b><br/>median €3,000/m²"]
    Q -->|no| C["Parent: <b>the whole city</b>"]
    C -.->|"only if even the city holds &lt; 8"| W["⚠ <b>low_confidence_flag</b>"]

    D --> B["The barrio pulls it its way<br/>9 listings, median €2,865/m²<br/>weight = 9 / (9 + k) = <b>60%</b><br/><i>k = 5.9, measured on this build</i>"]
    C --> B

    B --> S["Benchmark <b>€2,918/m²</b> → 35.8% below<br/>z-score → <b>74 / 100</b> · good deal<br/><code>benchmark_level = neighbourhood</code>"]

    S --> U["Shown with the area that carried it,<br/>and the number of comparables behind it —<br/><i>always, on every screen</i>"]
```

The last box is the point. A score measured against 9 flats in the same barrio and a score
measured against the whole city are not the same claim, so the app never shows one without the
other. That rule comes from [ADR-0004](docs/adr/0004-hierarchical-benchmark-grain.md) and it is the
reason `benchmark_level` is a column in the gold contract rather than an implementation detail.

**A barrio is trusted as far as its data earns** ([ADR-0011](docs/adr/0011-empirical-bayes-barrio-benchmark.md)).
The score starts from the district — or the whole city, when the district has fewer than
`min_comps_for_benchmark` (8) comparables — and the barrio pulls that median towards its own by an
**empirical-Bayes weight**, n / (n + k). k is estimated in SQL on every build as the within-barrio
variance over the between-barrio variance within districts. It replaced a hard switch (8 listings
and the barrio counted in full, 7 and not at all) after measuring it: for València sales k ≈ 6, so a
barrio of 8 deserves ~57% weight, not 100%; for rents, barrios of one district did not differ beyond
noise, so rents are scored against their district. Only rows whose parent is a thin city grain are
flagged `low_confidence` and **surfaced with a warning rather than dropped**.

**Implausible and stale listings are set aside, visibly.** Before anything is scored,
`int_listings_screened` checks each listing's €/m² against its city: under a quarter of the median, or
over four times it, is a typo in the price or the size, not a flat. A 707 m² one-bedroom rent in
Russafa at €1.84/m² was once València's top "great deal". Listings unseen for 60 days before the
city's latest scrape are set aside too. Benchmarks and scores read `int_listings_valid`, and How it
works lists what was removed and why ([ADR-0009](docs/adr/0009-screen-implausible-and-stale-listings.md)).
A warn-level test fires if more than 3% of a city's listings trip the check, which would mean the parser broke.

---

## dbt models (lineage)

```
1_bronze   stg_idealista__listings · stg_fotocasa__listings        (sources + light typing)
           stg_ine__hpi · stg_ine__income · stg_mivau__appraisals  (the official feeds)
2_silver   int_listings_unioned → int_listings_current             (latest snapshot per listing)
                                 → int_listings_screened → _valid   (implausible / stale set aside)
                                 → int_listings_history             (every snapshot, kept)
           int_neighborhood_stats · dim_neighborhoods              (benchmarks + dimension)
           int_listing_lifecycle                                   (days-on-market, price cuts)
           int_market_context · int_district_income                (INE, resolved to joinable grains)
3_gold     fct_listings_scored                                     (the scoring fact table)
           rpt_opportunities                                       (consumption view for the app)
           rpt_market_context · rpt_market_trend                   (INE: latest quarter + series)
           rpt_district_affordability                              (prices against local income)
           rpt_town_profile                                        (one row per town: price, income, train, flood)
```

Every model carries a **grain declaration**, column descriptions, and tests
(`unique`, `not_null`, `accepted_values`, `dbt_utils.accepted_range`) so the warehouse fails
loudly when an assumption breaks. See [`transform/models/`](transform/models/).

---

## The analyst app

Six pages, listed at the top of this README, all laid out the same way: a question as the title,
four numbers, one or two charts, and the detail in an expander rather than in paragraphs.

Overview and How it works carry a **freshness strip** — last ingest, row counts and the share of
scores computed at barrio grain, queried live, plus dbt test results from the same
`docs/status.json` as the badges above. Colour comes only from native theme keys and a registered Altair theme; there is no CSS
injection anywhere, so a Streamlit upgrade can't silently break the look.

---

## Key engineering decisions & trade-offs

- **MotherDuck/DuckDB as the warehouse.** A pragmatic call for the project's scale, not a technical
  moat: at thousands-of-rows volume, a serverless DuckDB warehouse is free, zero-ops and fast, while
  Snowflake/BigQuery/Redshift would add cost and operational overhead for no analytical benefit here.
  Crucially the dbt project is **warehouse-agnostic** — it's the same `ref()`/`source()` SQL I'd run
  on Snowflake at work, portable with just a profile swap, so the modelling skills transfer 1:1.
- **Idempotent upserts (`INSERT OR REPLACE`, PK `(source_name, source_id)`).** Re-running an
  extraction never duplicates rows, so the pipeline is safe to retry — a prerequisite for scheduled
  orchestration.
- **Search-card scraping over detail-page scraping.** 25 Scrapfly credits buy ~30 listings from a search page, against one listing from a detail page — ~30× cheaper per listing. (An earlier version of this claimed ~1 credit per search page; that was never measured and is wrong — Idealista requires Scrapfly's anti-bot protection, billed flat at 25.) Detail pages cost 25–29 with
  JS rendering. The trade-off: no per-listing coordinates (see limitations). For a benchmark engine,
  breadth of comparables matters more than per-listing depth.
- **Low-confidence data is shown, not hidden.** Dropping sparse neighbourhoods would make the app
  look complete while quietly lying about coverage. Flagging is the honest default.
- **A benchmark with no dispersion scores neutral, not extreme.** When a cell holds a single
  comparable the standard deviation is 0, and letting the clamp absorb that would snap the z-score
  to −3 → **score 100 → "great deal"** — the pipeline's most confident verdict from its least
  evidence. The z-score is coalesced to 0 (score 50) instead.
- **Snapshot history as a first-class table.** `int_listings_history` keeps every observation so
  days on market and price cuts are real (accumulated one scrape at a time) rather than
  reconstructed.
- **Scraped history is not a price trend.** A per-barrio line drawn from a few weekly snapshots
  mostly traced *which* flats happened to be listed that week. The trend the app draws is the
  official INE series (`rpt_market_trend`); the scraped snapshots feed only the per-listing
  signals they can actually support.
- **Per-table source freshness, not one global threshold.** The INE feed is production-critical and
  fails CI after 10 days of staleness; the metered listings table warns without failing, because its
  staleness is a recorded decision rather than a fault. One global threshold would have forced a
  choice between a permanently red build and no freshness gate at all.
- **Load freshness and data freshness are different questions, so they are different checks.**
  `dbt source freshness` measures `_loaded_at`, and the INE loader rewrites every row each week —
  so that gate returns a green PASS however old the index inside the table is, and it did, for a
  year. It catches a cron that died and nothing else. `assert_ine_hpi_period_is_current` watches
  `period_date` instead and **warns** when the newest quarter falls further behind than a
  publication gap explains. The first time it fired, the fault was ours: INE had rebased the IPV to
  2025 = 100 under a new table, and the loader was still reading the frozen base-2015 one. Fixing
  that turned up a second bug: every quarter was labelled one quarter early. INE timestamps a
  quarter at local midnight on its first day, which in UTC is the last day of the previous quarter,
  so dates now come from INE's own period codes. The load also replaces the whole table, because
  a rebase changes every series code.

### Key decisions (ADRs)

Each of these is written up as an **[Architecture Decision Record](docs/adr/)** — the context, the
call, the consequences I now have to live with (including the ones that constrain the app's UI),
and the alternatives I rejected and why.

| ADR | Decision | The cost I accepted |
|---|---|---|
| [0001](docs/adr/0001-search-card-scraping.md) | Scrape **search cards**, not detail pages | ~30 listings per 25-credit request instead of one — but **no per-listing coordinates**, so the map plots barrio centroids |
| [0002](docs/adr/0002-warehouse-motherduck-medallion.md) | MotherDuck (DuckDB) warehouse with a dbt medallion | Free and zero-ops at this scale; free-tier limits are a real ceiling |
| [0003](docs/adr/0003-idempotent-upserts.md) | Idempotent upserts keyed on `(source_name, source_id)` | Retry-safe, but a re-scrape overwrites the prior observation — history has to live in silver |
| [0004](docs/adr/0004-hierarchical-benchmark-grain.md) | Hierarchical benchmark grain: neighbourhood → district → city, `min_comps_for_benchmark = 8` (the barrio step refined by 0011) | Grain is **per row**, so `benchmark_level` is a visible gold column the app must always show — a score without its grain isn't interpretable |
| [0005](docs/adr/0005-show-low-confidence-rows.md) | Show low-confidence rows, flagged, rather than dropping them | Some visible scores are genuinely weak; disclosure becomes a presentation responsibility |
| [0006](docs/adr/0006-zero-dispersion-neutral-zscore.md) | Zero dispersion → **neutral z-score (0)**, not a ±3 snap | A one-comparable benchmark would otherwise fabricate a `great_deal`; the cost is that a score of 50 is ambiguous without its comparable count |
| [0007](docs/adr/0007-repair-location-in-silver-not-extraction.md) | Repair scraped locations **in silver**, with the seed outranking the pattern | Makes every parser fix retroactive and stops streets becoming benchmarks; the cost is that the seed is now load-bearing while covering only five cities |
| [0008](docs/adr/0008-district-income-as-the-missing-denominator.md) | Ground prices in **district income** from INE's ADRH, via bulk CSV | Answers *is this area cheap?* rather than only *is this cheap for the area?*; the cost is a ~2-year lag and València-only district coverage |
| [0009](docs/adr/0009-screen-implausible-and-stale-listings.md) | **Set aside** listings whose €/m² is under ¼ or over 4× their city, or unseen for 60 days, and list them on How it works | A real outlier beyond 4× is set aside with the typos; it is shown, not lost |
| [0010](docs/adr/0010-scrape-newest-first.md) | Scrape search pages **newest first** | Each week's credits buy new listings instead of re-reading the same ones; a listing is rarely seen twice, so days-on-market signals are rarer |
| [0011](docs/adr/0011-empirical-bayes-barrio-benchmark.md) | **Empirical-Bayes** barrio weight, n / (n + k), with k estimated on every build | Fewer extreme scores, and rents scored against their district, because that is what the data supports |
| [0012](docs/adr/0012-card-attributes-as-stated.md) | Keep the card's **floor, lift, exterior, garage and price-drop marker**, as the advertiser states them; NULL = unstated | History starts at the next scrape; every earlier snapshot is NULL, and the score does not use them yet |
| [0013](docs/adr/0013-towns-benchmarked-within-their-comarca.md) | Towns of **l'Horta Nord + Camp de Túria** from one polygon search; each benchmarked against its **comarca**, pulled towards its own median by n / (n + k) | Towns are scoreable from week one; València's scores are unchanged; the area URL is verified on the first scheduled run |
| [0014](docs/adr/0014-encumbered-listings-out-of-the-benchmark.md) | **Occupied, bare-ownership, auction and tenanted** sale listings are flagged from their description, kept out of every benchmark statistic, still scored, and hidden from Deals by default |
| [0015](docs/adr/0015-what-may-be-called-a-current-deal.md) | Shops, plots and whole buildings are set aside; "current" means **seen recently** (30 days then, 14 since ADR-0020) | A shop whose text never says so is still missed |
| [0016](docs/adr/0016-attribute-adjusted-benchmark.md) | A second, **like-for-like score**: size, condition, lift and garage effects fitted offline, kept only if they help out of sample, applied from a reviewed seed | Two scores to explain; it accounts for a quarter of what the area does not |
| [0017](docs/adr/0017-town-context-from-open-data.md) | **Town profiles** from open data: direct trains, flood zones, income, appraisals. Fotocasa declined on its terms | Town averages, trains only, and a flood plan older than October 2024 |
| [0018](docs/adr/0018-static-web-app.md) | A **static web app** fed by a JSON export, next to Streamlit | Some logic exists in two languages, tied by shared test cases; the shortlist stays on one device |
| [0019](docs/adr/0019-weekly-alert-from-a-search-link.md) | A **weekly Telegram alert** whose search is a web app link kept as a secret | One buyer, not a subscription service; the filters exist in two languages |
| [0020](docs/adr/0020-fresh-adverts-suspicious-prices-and-a-budget.md) | "Current" is now **14 days**, homes 35% under similar ones leave the ranking, and a **budget** computed in the browser | An honest big bargain takes one more click; running costs are rough averages |

---

## Run it locally

Dependencies are managed with [**uv**](https://docs.astral.sh/uv/) (`pyproject.toml` +
`uv.lock`). Install it once with `curl -LsSf https://astral.sh/uv/install.sh | sh`, then:

```bash
make install        # uv sync (creates .venv from the lockfile) + config templates
# edit .env  → MOTHERDUCK_TOKEN, SCRAPFLY_API_KEY
make dbt-deps        # install dbt packages (once)

make extract CITY=valencia OP=sale     # 25 Scrapfly credits per page of ~30 listings
make ingest-ine                         # free: official INE house-price index → raw.ine_hpi
make ingest-ine-income                  # free: official INE district household income (annual)
make transform                          # dbt run: bronze → silver → gold
make dbt-test                           # data-quality tests
make app                                # Streamlit on :8501
make web                                # web app on :3000, with data exported from gold

make pipeline-prefect                   # same extract → dbt build, run as a Prefect flow
```

**Or with Docker** (no local Python needed):

```bash
make docker-build                       # build the pipeline image
make docker-run                         # extract → dbt build inside the container
```

Full command list: `make help`.

Branching, commit conventions and how data changes reach production:
**[CONTRIBUTING.md](CONTRIBUTING.md)**.

### What a scheduled run costs

Worth stating plainly, because it is the constraint that shapes the whole project. Scrapfly bills
**30 credits per search page** (25 until late 2026; measured again on 2026-11-14) — Idealista requires
its anti-bot protection — so the free allowance of 1,000 credits a month is about **33 pages**.

That arithmetic is why the scheduled scrape is an explicit plan rather than a city list. The default
spends five pages on one area search over l'Horta Nord + Camp de Túria (the towns around València,
newest first) and one page each of València sale and rent: 7 pages, ~210 credits a run, ~840 a month
(ADR-0013). Per-town searches across ~40 towns would cost the month in a single run.

| Repo variable | Default | What it does |
|---|---|---|
| `SCRAPFLY_ENABLED` | `false` | Listing scrape runs only when `true`. With it off, the weekly run still refreshes the free INE feeds and rebuilds dbt, so the warehouse and the app stay live at zero cost. |
| `SCRAPE_TARGETS` | `horta-nord-camp-turia:sale:5,valencia:sale:1,valencia:rent:1` | `target:operation:pages`, comma-separated. A target is a city slug or a zone in `extraction/config.py` (`IDEALISTA_ZONES`). Each target is its own scraper process. |
| `SCRAPFLY_CREDIT_BUDGET` | `150` | Hard ceiling **per process**, so a misconfiguration stops itself rather than emptying the month. |

---

## Roadmap

- [x] **Prefect Cloud** deployment of the `extract → dbt build` flow: schedule, parameters, run history and task-level retries, served by an hourly GitHub Actions job
- [x] **GitHub Actions** CI: lint + `pytest` + `dbt build` on every PR; the machine the Prefect deployment runs on
- [x] `pytest` unit tests for the `_parse_location()` heuristic, orchestration flow, and mortgage math
- [x] **Hierarchical opportunity score** (district → city parent, barrio weighted in by
      empirical Bayes) so the score is meaningful even where a barrio is sparse
- [x] **Offline geocoding** of Valencia barrios (seed of canonical names + centroids) → the map works
- [x] **Barrio map** of València on the Overview, from the city's official outlines
      (`scripts/fetch_barrio_shapes.py`, committed so the app never depends on the Geoportal)
- [x] `int_listings_unioned` as the multi-source spine with cross-source dedup wired in
- [x] **Dockerised** pipeline (`make docker-build && make docker-run`) — image build verified in CI
- [x] **`dbt docs` on GitHub Pages** — lineage graph, column docs and tests, auto-published on merge
- [x] **dbt contract** enforced on `rpt_opportunities` (the app's de-facto API) + **exposure** for the Streamlit dashboard
- [x] Barrio centroids for **Valencia, Madrid, Barcelona, Sevilla, Málaga** (~170 canonical barrios + aliases)
- [x] **Behavioural deal signals** — `int_listing_lifecycle` derives days-on-market,
      price-cut count and cumulative price change from the snapshot history, surfaced as a
      "motivated seller" filter/badge (a stronger negotiability signal than €/m² alone)
- [x] **Official market context** — free INE house-price-index (IPV) feed (`raw.ine_hpi` →
      `int_market_context` → `rpt_market_context` · `rpt_market_trend`), grounding scraped asking
      prices against transaction-based reality and keeping the app fresh with zero scraping credits
- [x] **Data-trust surface** — freshness strip on Overview and How it works, per-listing score
      provenance (benchmark grain + comparable count shown wherever a score is), a How it works
      page, and `dbt source freshness` gating CI per source table
- [x] **Card attributes** — floor, lift, exterior, garage and the portal's price drop, kept as the
      advertiser states them (ADR-0012), shown on Deals with buyer filters
- [x] **Towns around València** — l'Horta Nord + Camp de Túria from one drawn-area search,
      benchmarked against their comarca (ADR-0013)
- [x] **Encumbered listings** — occupied / bare-ownership / auction flagged and kept out of the
      benchmark (ADR-0014)
- [x] **Scrape coverage and credits per target** in `docs/status.json`; a credit guard that checks
      *before* buying a page; a keep-alive that actually wakes the app
- [x] **Attribute-adjusted score** — size, condition, lift and garage (ADR-0016)
- [x] **Town profiles** — trains, flood zones, income and appraisals (ADR-0017)
- [x] **Web app for buyers** — static, phone-first, Spanish and English (ADR-0018)
- [x] **Weekly alert** on Telegram for new homes that match a search (ADR-0019)
- [x] **What can I afford** — a maximum price from savings and income; two-week-old adverts and
      suspicious prices out of the ranking (ADR-0020)

What comes next: [ROADMAP.md](ROADMAP.md).

## Known limitations

1. **Coverage is narrow on purpose.** On the free 1,000-credit month, a search page costs 30–75
   credits, so each week buys about two pages of l'Horta Nord + Camp de Túria (~60 listings) and one
   page each of València sale and rent. Most towns hold fewer than 20 listings, so they lean on their
   comarca (ADR-0013); València's barrio share falls as its pool thins. Seven other cities were
   scraped once, in June 2026, and have aged out of scoring
   ([ADR-0009](docs/adr/0009-screen-implausible-and-stale-listings.md)).
2. **Geocoding is barrio-centroid level** (Valencia, Madrid, Barcelona, Sevilla, Málaga) — listings
   plot at their neighbourhood's centroid, not their exact address (search-card scraping doesn't
   expose per-listing coordinates).
3. **One listing source.** A Fotocasa scraper and staging model exist, but its terms forbid reusing its
   adverts on another site, so it is not fed (ADR-0017).
4. **Behavioural signals** (`int_listing_lifecycle`: days-on-market, price cuts) need several
   accumulated snapshots to be meaningful. The models are correct from
   day one — a listing seen once reads as "no signal yet" (0), not a fabricated one — and light
   up as the weekly pipeline runs.
5. **INE context is autonomous-community grain**, not per-listing. The IPV is an official
   *regional* transaction-price index, published quarterly about ten weeks after each quarter
   ends, so it grounds *market direction* honestly; it is deliberately not presented as a
   per-flat "fair price" (that would be an AVM — future work).
6. **Household income lags two years.** INE's atlas is the only official income at district grain,
   and its newest year is 2024, so today's asking prices are set against 2024 incomes.
   Its ratios show which way things point, not an exact multiple.
7. **Encumbrance is read from free text.** The flag catches what the advertiser writes; a listing
   that hides an occupant or an auction in its photos or a phone call is not caught (ADR-0014).
8. **Floor was not read from 16-Nov to 15-Dec 2026**: live cards say "4ª planta", the parser knew
   "Planta 4ª". Those weeks cannot be repaired; the whole detail line is stored since, so the next
   parser fix can be.

---

<sub>Built by <a href="https://www.linkedin.com/in/carlos-de-manuel">Carlos De Manuel</a> ·
Analytics / Data Engineering portfolio · MIT License</sub>
