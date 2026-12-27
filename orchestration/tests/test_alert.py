"""The weekly alert: same homes as the web app, and nothing private in the logs."""
from datetime import date
import json
from pathlib import Path

import pytest
import requests

from orchestration import alert

SHARED = json.loads(
    (Path(__file__).parents[2] / "web" / "lib" / "filters.cases.json").read_text(encoding="utf-8"))
SITE = "https://example.test/radar/app/es/"
LATEST = date.fromisoformat(SHARED["last_seen"])


def home(**over) -> dict:
    base = {
        "listing_pk": "idealista__1", "url": "https://example.test/ad/1?a=1&b=2", "town": "paterna",
        "barrio": None, "op": "sale", "type": "apartment", "price": 200_000.0, "sqm": 80.0,
        "rooms": 3, "lift": None, "condition": None, "encumbrance": None, "ppsqm": 2500.0,
        "expected_ppsqm": 3125.0, "few_comps": False, "level": "municipality",
        "floor": None, "exterior": None, "adjusted": True,
        "first_seen": LATEST, "last_seen": LATEST,
    }
    return base | over


@pytest.mark.parametrize("case", SHARED["cases"], ids=lambda c: c["search"] or "everything")
def test_a_link_picks_the_same_homes_as_the_web_app(case):
    search = alert.Search.from_link(SITE + case["search"])
    picked = []
    for raw in SHARED["homes"]:
        over = {k: v for k, v in raw.items() if k != "id"}
        if "last_seen" in over:
            over["last_seen"] = date.fromisoformat(over["last_seen"])
        if search.matches(home(**over), LATEST):
            picked.append(raw["id"])
    assert picked == case["ids"]


def test_only_homes_first_seen_in_the_latest_scrape_are_new():
    homes = [home(listing_pk="old", first_seen=date(2026, 12, 14)), home(listing_pk="new"),
             home(listing_pk="better", ppsqm=2300.0),
             home(listing_pk="guess", ppsqm=2200.0, few_comps=True),
             home(listing_pk="odd", ppsqm=1500.0),
             home(listing_pk="studio", ppsqm=2210.0, type="other", adjusted=False),
             home(listing_pk="wide", ppsqm=2220.0, level="comarca")]
    found = alert.new_matches(homes, alert.Search.from_link(SITE))
    assert [h["listing_pk"] for h in found] == ["better", "new", "guess", "studio", "wide", "odd"]


def test_message_links_to_the_site_and_escapes_html():
    link = SITE + "?in=paterna&max=250000"
    text = alert.message([home()], alert.Search.from_link(link), link)
    assert 'href="https://example.test/radar/app/es/flat/?id=1"' in text
    assert "20 % menos que similares" in text
    assert "200.000 €" in text
    assert "a=1&amp;b=2" in text and "a=1&b=2" not in text


def test_a_home_too_cheap_to_believe_says_so():
    search = alert.Search.from_link(SITE)
    assert "pregunta por qué" in alert.message([home(ppsqm=1500.0)], search, SITE)
    assert "pregunta por qué" not in alert.message([home()], search, SITE)


def test_the_percentage_is_rounded_as_the_web_app_rounds_it():
    assert alert.gap_pct(home(ppsqm=755.0, expected_ppsqm=1000.0)) == -25
    assert alert.gap_pct(home(ppsqm=1125.0, expected_ppsqm=1000.0)) == 13


def test_long_weeks_are_cut_and_quiet_weeks_say_so():
    search = alert.Search.from_link(SITE.replace("/es/", "/en/"))
    many = alert.message([home()] * 14, search, SITE)
    assert many.count("advert") == alert.MAX_HOMES and "and 4 more" in many
    assert "Nothing new" in alert.message([], search, SITE)


def test_a_failed_send_never_prints_the_token(monkeypatch):
    def boom(url, **_):
        raise requests.ConnectionError(f"cannot reach {url}")

    monkeypatch.setattr(alert.requests, "post", boom)
    with pytest.raises(SystemExit) as e:
        alert.send("hi", "SECRET-TOKEN", "1")
    assert "SECRET-TOKEN" not in str(e.value)
    assert e.value.__suppress_context__


@pytest.mark.parametrize("latest, sent", [(date.today(), True), (date(2026, 1, 1), False)])
def test_real_run_logs_nothing_personal_and_skips_stale_data(monkeypatch, capsys, latest, sent):
    monkeypatch.setenv("ALERT_SEARCH", SITE + "?in=paterna&max=250000")
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "t")
    monkeypatch.setenv("TELEGRAM_CHAT_ID", "c")
    monkeypatch.setattr("sys.argv", ["alert"])
    monkeypatch.setattr(alert, "load_homes", lambda: [home(first_seen=latest, last_seen=latest)])
    calls = []
    monkeypatch.setattr(alert, "send", lambda *a: calls.append(a))
    alert.main()
    out = capsys.readouterr().out
    assert bool(calls) is sent
    assert "paterna" not in out.lower() and "200" not in out and "1" not in out
