"""
The web app recomputes buying costs in TypeScript (web/lib/finance.ts). Both sides
must give the answers in web/lib/finance.cases.json, so a tax change made in one
language and forgotten in the other fails here or in `npm test`.
"""
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).parent.parent))

from components.mortgage import compute_mortgage  # noqa: E402
from components.purchase_costs import purchase_costs  # noqa: E402
import pytest  # noqa: E402

CASES = json.loads(
    (Path(__file__).parents[2] / "web" / "lib" / "finance.cases.json").read_text())


@pytest.mark.parametrize("case", CASES, ids=lambda c: f"{c['price']}-{c['rate']}-{c['young']}")
def test_python_matches_the_shared_cases(case):
    ltv = 100 - case["depositPct"]
    costs = purchase_costs(case["price"], ltv_pct=ltv, ine_region="comunitat valenciana",
                           young_first_home=case["young"])
    loan = compute_mortgage(case["price"] * ltv / 100, case["rate"], case["years"])
    want = case["expect"]
    assert costs.itp_rate == want["taxRate"]
    assert costs.itp == pytest.approx(want["tax"])
    assert costs.fees == pytest.approx(want["fees"])
    assert costs.cash_needed == pytest.approx(want["cash"])
    assert loan.monthly_payment == pytest.approx(want["monthly"], abs=0.01)
