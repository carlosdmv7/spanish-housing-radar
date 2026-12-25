"""
How much a lift, a renovation or fifty extra m² moves the asking €/m² — fitted.

    uv run python scripts/fit_attribute_effects.py            # report, then write the seed
    uv run python scripts/fit_attribute_effects.py --dry-run  # report only

Reads fct_listings_scored and writes transform/seeds/attribute_effects.csv, which
dbt applies to every listing (ADR-0016). The fit runs here and not inside dbt so
that a coefficient only changes in a reviewed commit: a score must not move
because this week's scrape was odd. Refit every couple of months.

Method. For sale listings with a description, regress ln(€/m² ÷ area benchmark)
on what the advert states. The area is already in the benchmark, so what is left
is what the home itself explains. A light ridge penalty steadies the small
groups; a feature stays only if its effect is over twice its standard error; and
the result is judged on listings the fit never saw (10-fold, 5 repeats). If that
is not better than no adjustment at all, nothing is written.
"""
from __future__ import annotations

import argparse
import csv
from datetime import UTC, datetime
import os
from pathlib import Path

from dotenv import load_dotenv
import duckdb
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "transform" / "seeds" / "attribute_effects.csv"
FEATURES = ["ln_size", "needs_work", "renovated", "no_lift", "garage_included",
            "ground_floor", "high_floor", "interior"]
# Beyond this size €/m² stops falling: the largest flats are prime stock. Capping
# there beat no cap and every nearby value out of sample; houses need none.
SIZE_CAP_SQM = {"apartment": 160.0}
RIDGE = 2.0
MIN_T = 2.0
MIN_CV_R2 = 0.05


def load(schema: str) -> pd.DataFrame:
    load_dotenv(ROOT / ".env")
    con = duckdb.connect(
        f"md:spanish_housing_radar?motherduck_token={os.environ['MOTHERDUCK_TOKEN']}")
    return con.execute(f"""
        select property_type,
               ln(price_per_sqm / benchmark_median_ppsqm)                as y,
               ln(size_sqm)                                              as ln_size,
               coalesce(condition = 'needs_work', false)::double         as needs_work,
               coalesce(condition = 'renovated', false)::double          as renovated,
               coalesce(not has_lift, false)::double                     as no_lift,
               coalesce(garage = 'included', false)::double              as garage_included,
               coalesce(floor <= 0, false)::double                       as ground_floor,
               coalesce(floor >= 4, false)::double                       as high_floor,
               coalesce(not is_exterior, false)::double                  as interior
        from {schema}.fct_listings_scored
        where operation_type = 'sale' and encumbrance is null and description is not null
          and property_type in ('apartment', 'house') and benchmark_median_ppsqm > 0
    """).df()  # noqa: S608 - schema is one of two constants


def solve(x: np.ndarray, y: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    a = np.column_stack([np.ones(len(y)), x])
    penalty = np.eye(a.shape[1]) * RIDGE
    penalty[0, 0] = 0
    inv = np.linalg.inv(a.T @ a + penalty)
    b = inv @ a.T @ y
    s2 = ((y - a @ b) ** 2).sum() / (len(y) - a.shape[1])
    return b, np.sqrt(np.diag(inv) * s2)


def cv_r2(x: np.ndarray, y: np.ndarray, *, folds: int = 10, repeats: int = 5) -> float:
    rng = np.random.default_rng(0)
    scores = []
    for _ in range(repeats):
        fold = rng.permutation(len(y)) % folds
        pred = np.empty(len(y))
        for k in range(folds):
            b, _ = solve(x[fold != k], y[fold != k])
            pred[fold == k] = b[0] + x[fold == k] @ b[1:]
        scores.append(1 - ((y - pred) ** 2).sum() / ((y - y.mean()) ** 2).sum())
    return float(np.mean(scores))


def fit(g: pd.DataFrame, cap: float | None = None) -> tuple[list[dict], float]:
    """Backward elimination to |t| ≥ MIN_T, then the cross-validated R²."""
    # A feature almost nobody states cannot be estimated, only guessed.
    feats = [f for f in FEATURES if f == "ln_size" or g[f].sum() >= 10]
    g = g.assign(ln_size=g["ln_size"].clip(upper=np.log(cap or np.inf)))
    y = g["y"].to_numpy()
    while feats:
        x = (g[feats] - g[feats].mean()).to_numpy()
        b, se = solve(x, y)
        t = np.abs(b[1:] / se[1:])
        if t.min() >= MIN_T:
            break
        feats.pop(int(t.argmin()))
    if "ln_size" not in feats:
        return [], 0.0
    # The benchmark is a median, so the typical home must come out at its area's
    # price: a zero gap in the middle, or a whole type would read as cheap. What is
    # left over moves the reference size, because every advert states a size.
    centre = g[feats].mean()
    centre["ln_size"] -= float(np.median(y - x @ b[1:])) / float(b[1 + feats.index("ln_size")])
    rows = [{"feature": f, "effect": round(float(b[i + 1]), 4),
             "std_error": round(float(se[i + 1]), 4),
             "centre": round(float(centre[f]), 4),
             "listings": len(g), "listings_with_feature":
                 len(g) if f == "ln_size" else int(g[f].sum())}
            for i, f in enumerate(feats)]
    return rows, cv_r2(x, y)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--schema", default="main_gold", choices=["main_gold", "ci_gold"])
    args = ap.parse_args()

    data, out = load(args.schema), []
    for kind, g in data.groupby("property_type"):
        rows, r2 = fit(g, SIZE_CAP_SQM.get(kind))
        print(f"{kind}: n={len(g)}  out-of-sample R²={r2:.3f}")
        for r in rows:
            print(f"   {r['feature']:<16}{r['effect']:+.3f} ± {r['std_error']:.3f}"
                  f"   ({r['listings_with_feature']} listings)")
        if r2 < MIN_CV_R2:
            print(f"   not written: below {MIN_CV_R2}")
            continue
        out += [{"property_type": kind, **r, "size_cap_sqm": SIZE_CAP_SQM.get(kind),
                 "cv_r2": round(r2, 3),
                 "fitted_on": datetime.now(tz=UTC).date().isoformat()}
                for r in rows]
    if args.dry_run or not out:
        return
    with OUT.open("w", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=list(out[0]), lineterminator="\n")
        w.writeheader()
        w.writerows(out)
    print(f"→ {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
