from components.listing_facts import facts_line, floor_label, portal_drop_line, short_description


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
