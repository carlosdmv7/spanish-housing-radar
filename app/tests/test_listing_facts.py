from components.listing_facts import (
    HIDDEN_ENCUMBRANCES,
    condition_line,
    encumbrance_warning,
    facts_line,
    floor_label,
    portal_drop_line,
    short_description,
)


def test_nothing_stated_is_none() -> None:
    assert facts_line({"floor": None, "has_lift": None, "is_exterior": None, "garage": None}) is None


def test_ground_floor_no_lift() -> None:
    assert facts_line({"floor": 0, "has_lift": False}) == "Ground floor, no lift"


def test_full_line() -> None:
    row = {"floor": 3, "is_exterior": True, "has_lift": True, "garage": "included"}
    assert facts_line(row) == "3rd floor · exterior · lift · garage included"


def test_floor_labels() -> None:
    assert floor_label(-1) == "Basement" and floor_label(12) == "12th floor"
    assert floor_label(None, "entreplanta") == "Entreplanta"


def test_drop_and_description() -> None:
    assert portal_drop_line({"portal_previous_price_eur": 200000, "portal_price_drop_pct": -5.0})
    assert portal_drop_line({"portal_previous_price_eur": None, "portal_price_drop_pct": None}) is None
    assert len(short_description("palabra " * 100)) <= 201


def test_encumbrance_warning() -> None:
    assert "Auction" in encumbrance_warning({"encumbrance": "auction"})
    assert encumbrance_warning({"encumbrance": None}) is None
    assert encumbrance_warning({}) is None
    assert encumbrance_warning({"encumbrance": float("nan")}) is None


def test_every_hidden_encumbrance_has_a_warning() -> None:
    assert all(encumbrance_warning({"encumbrance": k}) for k in HIDDEN_ENCUMBRANCES)


def test_condition_line() -> None:
    assert "Needs work" in condition_line({"condition": "needs_work"})
    assert condition_line({"condition": None}) is None
    assert condition_line({}) is None
