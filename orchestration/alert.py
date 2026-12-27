"""
Tell me on Telegram which new homes match my search, after each weekly run.

    uv run python -m orchestration.alert --dry-run   # print the message instead

The search is a link copied from the web app: set the filters there, copy the
address, store it as the ALERT_SEARCH secret. One way to describe a search, and no
second form to keep in step (ADR-0019). Three settings, all repository secrets:

    ALERT_SEARCH         https://…/app/es/?in=paterna&max=250000&rooms=3
    TELEGRAM_BOT_TOKEN   from @BotFather
    TELEGRAM_CHAT_ID     the chat to write to

Without them it does nothing. The repo and its Actions logs are public, so this
prints neither the search, nor the homes, nor how many there were.
"""
from __future__ import annotations

import argparse
from dataclasses import dataclass, field
from datetime import UTC, date, datetime
import html
import math
import os
from pathlib import Path
from urllib.parse import parse_qs, quote, urlsplit

from dotenv import load_dotenv
import duckdb
import requests

MAX_HOMES = 10
# Older than this and the "new" homes are last week's: the scrape did not run.
MAX_SCRAPE_AGE_DAYS = 3
# The web app's own defaults and limits (web/lib/filters.ts, web/lib/verdict.ts).
RECENT_DAYS = 14
SEEN = {7, 14, 30, 60}
TOO_CHEAP = -35
HIDDEN = {"occupied", "bare_ownership", "auction"}
TOWNS, CITY = "towns", "valència"

SQL = """
    select listing_pk, url, municipality as town, neighborhood as barrio,
           operation_type as op, property_type as type, price_eur as price, size_sqm as sqm,
           rooms, has_lift as lift, condition, encumbrance, price_per_sqm as ppsqm,
           expected_ppsqm, is_attribute_adjusted as adjusted, low_confidence_flag as few_comps,
           benchmark_level as level, floor, is_exterior as exterior,
           first_seen_date as first_seen, last_seen_date as last_seen
    from main_gold.rpt_opportunities
"""

TEXT = {
    "es": {"title": "Viviendas nuevas que encajan contigo", "none": "Nada nuevo esta semana que encaje con tu búsqueda.",
           "more": "y {n} más", "all": "Ver todas", "less": "{p} % menos que similares", "over": "{p} % más que similares",
           "same": "igual que similares", "needs_work": "a reformar", "too_cheap": "demasiado barata: pregunta por qué", "ad": "anuncio", "rooms": "hab."},
    "en": {"title": "New homes that match your search", "none": "Nothing new this week that matches your search.",
           "more": "and {n} more", "all": "See all", "less": "{p}% less than similar homes", "over": "{p}% more than similar homes",
           "same": "same as similar homes", "needs_work": "needs work", "too_cheap": "unusually cheap: ask why", "ad": "advert", "rooms": "bed"},
}


@dataclass(frozen=True)
class Search:
    """The web app's filters, read from its address (web/lib/filters.ts)."""

    site: str
    lang: str = "es"
    op: str = "sale"
    areas: tuple[str, ...] = field(default=())
    max_price: float | None = None
    min_rooms: float | None = None
    min_sqm: float | None = None
    type: str | None = None
    lift: bool = False
    ready: bool = False
    exterior: bool = False
    upper: bool = False
    seen: int = RECENT_DAYS

    @classmethod
    def from_link(cls, link: str) -> Search:
        parts = urlsplit(link.strip())
        q = parse_qs(parts.query, keep_blank_values=True)

        def number(key: str) -> float | None:
            try:
                n = float(q[key][0])
            except (KeyError, ValueError):
                return None
            return n if n > 0 else None

        lang = "en" if "/en/" in parts.path else "es"
        root = parts.path.split(f"/{lang}/")[0].rstrip("/")
        kind = q.get("type", [None])[0]
        seen = number("seen")
        return cls(
            site=f"{parts.scheme}://{parts.netloc}{root}", lang=lang,
            op="rent" if q.get("op") == ["rent"] else "sale", areas=tuple(q.get("in", [])),
            max_price=number("max"), min_rooms=number("rooms"), min_sqm=number("sqm"),
            type=kind if kind in {"apartment", "house", "other"} else None,
            lift="lift" in q, ready="ready" in q, exterior="ext" in q, upper="upper" in q,
            seen=int(seen) if seen in SEEN else 60 if "older" in q else RECENT_DAYS,
        )

    def matches(self, h: dict, last_seen: date) -> bool:
        places = {h["town"], f"{h['town']}/{h['barrio']}"}
        if h["town"] != CITY:
            places.add(TOWNS)
        return (
            h["op"] == self.op
            and h["encumbrance"] not in HIDDEN
            and (not self.areas or bool(places & set(self.areas)))
            and (not self.max_price or h["price"] <= self.max_price)
            and (not self.min_rooms or (h["rooms"] or 0) >= self.min_rooms)
            and (not self.min_sqm or h["sqm"] >= self.min_sqm)
            and (not self.type or h["type"] == self.type)
            and (not self.lift or h["lift"] is True)
            and (not self.ready or h["condition"] != "needs_work")
            and (not self.exterior or h["exterior"] is True)
            and (not self.upper or h["floor"] is None or h["floor"] > 0)
            and (last_seen - h["last_seen"]).days <= self.seen
        )


def new_matches(homes: list[dict], search: Search) -> list[dict]:
    """Homes first seen in the latest scrape, best price first."""
    latest = max(h["last_seen"] for h in homes)
    found = [h for h in homes if h["first_seen"] == latest and search.matches(h, latest)]
    return sorted(found, key=lambda h: (too_cheap(h), shaky(h), gap(h)))


def shaky(h: dict) -> bool:
    """Verdicts that must not lead the message; the same rule as web/lib/filters.ts."""
    return bool(h["few_comps"] or h["level"] in {"city", "comarca"} or h["encumbrance"] or (h["op"] == "sale" and not h["adjusted"]))


def gap(h: dict) -> float:
    return h["ppsqm"] / h["expected_ppsqm"] - 1


def gap_pct(h: dict) -> int:
    """Whole percent, halves away from zero, as the web app shows it (gapPct)."""
    return int(math.copysign(math.floor(abs(gap(h) * 100) + 0.5), gap(h)))


def too_cheap(h: dict) -> bool:
    """So far below similar homes that the advert probably leaves something out."""
    return not h["encumbrance"] and gap_pct(h) <= TOO_CHEAP


def money(n: float, lang: str) -> str:
    return f"{n:,.0f}".replace(",", ".") + " €" if lang == "es" else f"€{n:,.0f}"


def line(h: dict, search: Search) -> str:
    t = TEXT[search.lang]
    pct = gap_pct(h)
    verdict = t["same"] if pct == 0 else t["less" if pct < 0 else "over"].format(p=abs(pct))
    place = ", ".join(x.title() for x in (h["barrio"], h["town"]) if x)
    facts = [f"{h['rooms']} {t['rooms']}"] if h["rooms"] else []
    facts += [f"{h['sqm']:.0f} m²", place, verdict]
    if h["condition"] == "needs_work":
        facts.append(t["needs_work"])
    if too_cheap(h):
        facts.append(t["too_cheap"])
    home_id = quote(h["listing_pk"].removeprefix("idealista__"))
    page = f"{search.site}/{search.lang}/flat/?id={home_id}"
    return (f'<a href="{html.escape(page)}"><b>{money(h["price"], search.lang)}</b></a> · '
            f'{html.escape(" · ".join(facts))} · <a href="{html.escape(h["url"])}">{t["ad"]}</a>')


def message(found: list[dict], search: Search, link: str) -> str:
    t = TEXT[search.lang]
    if not found:
        return t["none"]
    parts = [f"<b>{t['title']}: {len(found)}</b>", *(line(h, search) for h in found[:MAX_HOMES])]
    if len(found) > MAX_HOMES:
        parts.append(t["more"].format(n=len(found) - MAX_HOMES))
    parts.append(f'<a href="{html.escape(link)}">{t["all"]}</a>')
    return "\n\n".join(parts)


def send(text: str, token: str, chat: str) -> None:
    # The token is part of the address, and requests puts addresses in its errors:
    # report only what kind of failure it was.
    try:
        r = requests.post(
            f"https://api.telegram.org/bot{token}/sendMessage", timeout=30,
            json={"chat_id": chat, "text": text, "parse_mode": "HTML",
                  "link_preview_options": {"is_disabled": True}})
    except requests.RequestException as e:
        raise SystemExit(f"Telegram could not be reached ({type(e).__name__}).") from None
    if not r.ok:
        raise SystemExit(f"Telegram refused the message (HTTP {r.status_code}).")


def load_homes() -> list[dict]:
    with duckdb.connect(
        f"md:spanish_housing_radar?motherduck_token={os.environ['MOTHERDUCK_TOKEN']}"
    ) as con:
        cur = con.execute(SQL)
        names = [d[0] for d in cur.description]
        return [dict(zip(names, r, strict=True)) for r in cur.fetchall()]


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[1])
    ap.add_argument("--dry-run", action="store_true",
                    help="Print the message here. For your own terminal, not for CI.")
    ap.add_argument("--search", help="A web app link, instead of ALERT_SEARCH.")
    args = ap.parse_args()
    load_dotenv(Path(__file__).resolve().parent.parent / ".env")

    link = args.search or os.environ.get("ALERT_SEARCH", "")
    token, chat = os.environ.get("TELEGRAM_BOT_TOKEN", ""), os.environ.get("TELEGRAM_CHAT_ID", "")
    if not link or not (args.dry_run or (token and chat)):
        print("Alerts are off: ALERT_SEARCH, TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are not all set.")
        return
    homes = load_homes()
    age = (datetime.now(tz=UTC).date() - max(h["last_seen"] for h in homes)).days
    if age > MAX_SCRAPE_AGE_DAYS and not args.dry_run:
        print("No fresh scrape, so no alert.")
        return
    search = Search.from_link(link)
    text = message(new_matches(homes, search), search, link)
    if args.dry_run:
        print(text)
        return
    send(text, token, chat)
    print("Alert sent.")


if __name__ == "__main__":
    main()
