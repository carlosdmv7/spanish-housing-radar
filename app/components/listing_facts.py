"""
The facts a listing card states, worded so that missing never reads as "no".

A NULL here means the portal did not say, not that the flat lacks it, so every
helper omits what is not stated instead of printing a negative. The one
exception is the lift: "ground floor, no lift" matters to a buyer, and the
portal only ever states a lift when it has one or says it has none.
"""
from __future__ import annotations

import pandas as pd


def _known(value: object) -> bool:
    return value is not None and not pd.isna(value)


def _ordinal(n: int) -> str:
    suffix = "th" if 10 <= n % 100 <= 20 else {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
    return f"{n}{suffix}"


def floor_label(floor: object, floor_text: object = None) -> str | None:
    if _known(floor):
        n = int(floor)
        if n < 0:
            return "Basement"
        if n == 0:
            return "Ground floor"
        return f"{_ordinal(n)} floor"
    if _known(floor_text) and str(floor_text).strip():
        return str(floor_text).strip().capitalize()
    return None


def facts_line(row: dict) -> str | None:
    """'3rd floor · exterior · lift · garage included', or None if nothing is stated."""
    parts: list[str] = []
    floor = floor_label(row.get("floor"), row.get("floor_text"))
    lift = row.get("has_lift")
    if floor:
        parts.append(floor + (", no lift" if _known(lift) and not lift else ""))
    if _known(row.get("is_exterior")):
        parts.append("exterior" if row["is_exterior"] else "interior")
    if _known(lift) and lift:
        parts.append("lift")
    elif _known(lift) and not floor:
        parts.append("no lift")
    garage = row.get("garage")
    if _known(garage):
        price = row.get("garage_price_eur")
        if garage == "included":
            parts.append("garage included")
        elif _known(price):
            parts.append(f"garage optional (€{float(price):,.0f})")
        else:
            parts.append("garage optional")
    return " · ".join(parts) if parts else None


def portal_drop_line(row: dict) -> str | None:
    before, pct = row.get("portal_previous_price_eur"), row.get("portal_price_drop_pct")
    if not _known(before) or not _known(pct) or float(pct) == 0:
        return None
    return f"Portal shows a drop of {abs(float(pct)):.0f}% (was €{float(before):,.0f})"


def short_description(text: object, limit: int = 200) -> str | None:
    if not _known(text) or not str(text).strip():
        return None
    s = " ".join(str(text).split())
    return s if len(s) <= limit else s[:limit].rsplit(" ", 1)[0] + "…"


# What an encumbrance means for the buyer (ADR-0014). The first three change what
# you can do with the flat; "tenanted" only changes when you can.
ENCUMBRANCE_WARNINGS = {
    "occupied": ":material/warning: Occupied — the price reflects legal risk",
    "bare_ownership": ":material/warning: Bare ownership — the price reflects "
                      "that someone else keeps the right to live there",
    "auction": ":material/gavel: Auction — the price reflects legal risk",
    "tenanted": ":material/key: Sold with a tenant — not a price for a vacant flat",
}
# Hidden by default on Deals; "tenanted" stays visible, since an investor may want it.
HIDDEN_ENCUMBRANCES = ("occupied", "bare_ownership", "auction")


def encumbrance_warning(row: dict) -> str | None:
    value = row.get("encumbrance")
    return ENCUMBRANCE_WARNINGS.get(str(value)) if _known(value) else None


def condition_line(row: dict) -> str | None:
    """What the description says about its state (ADR-0015), or None if nothing."""
    value = row.get("condition")
    return {
        "needs_work": ":material/construction: Needs work — likely part of why it is cheap",
        "renovated": ":material/auto_awesome: Described as renovated or new",
    }.get(str(value)) if _known(value) else None
