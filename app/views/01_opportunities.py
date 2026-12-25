"""
Deals — which flats are cheap for their area.

Built to be read at a glance: a row of controls, four numbers, one colour band
that is both the tier legend and the distribution, then a ranked table where the
tier is a coloured label and the score a bar. Pick a row and its card shows the
arithmetic. Everything the old page said in paragraphs is either in a tooltip,
in the card for the one listing you are looking at, or on How it works.

ADR-0005 still holds on every row: the "Scored vs" column says which grain
scored it, so a score never appears without the benchmark behind it.
"""
from pathlib import Path
import sys
from urllib.parse import urlencode

sys.path.insert(0, str(Path(__file__).parent.parent))

from brand.streamlit import altair_chart
from brand.tokens import TEAL_700
from chrome import page_header
from components.charts import (
    bar_flat_vs_area,
    scatter_size_vs_price,
    strip_deal_tiers,
    tier_legend,
)
from components.filters import city_picker, load_municipalities
from components.listing_facts import (
    HIDDEN_ENCUMBRANCES,
    condition_line,
    encumbrance_warning,
    facts_line,
    portal_drop_line,
    short_description,
)
from components.map_view import listings_map
from components.provenance import GRAIN_WORDING, OWN_AREA_LEVELS, SCORED_VS, confidence_note
from config import DEAL_TIER_COLORS, DEAL_TIER_LABELS, PROPERTY_TYPE_LABELS, RECENT_DAYS
from connection import query
import pandas as pd
import streamlit as st

page_header(
    "Which flats are cheap for their area?",
    "Every listing scored 0–100 against comparable flats nearby.",
)

try:
    munis = load_municipalities()
except Exception as exc:
    st.error(
        "**Can't reach the warehouse.** Locally that needs `MOTHERDUCK_TOKEN` in "
        "`.env`; on Streamlit Cloud it comes from the app's Secrets."
    )
    st.caption(f"Underlying error: {exc}")
    st.stop()

# ── Controls, inline ──────────────────────────────────────────────────────────
MAX_PRICE = {
    "sale": [None, 200_000, 300_000, 400_000, 600_000, 1_000_000],
    "rent": [None, 1_000, 1_500, 2_000, 3_000],
}
# The city column exists only when there is a city to choose; an empty one left
# a hole in the middle of the row.
many_cities = len(munis) > 1
cols = st.columns([1.2, 1.4, 1.4, 1.4, 1] if many_cities else [1.2, 1.4, 1.4, 1],
                  vertical_alignment="bottom")
c_op, c_type, c_price, c_more = (cols[0], *cols[-3:])
with c_op:
    op = st.segmented_control(
        "Looking to", ["sale", "rent"], default="sale", required=True,
        format_func=lambda k: {"sale": "Buy", "rent": "Rent"}[k],
    )
if many_cities:
    with cols[1]:
        muni = city_picker(munis)
else:
    muni = city_picker(munis)
with c_type:
    prop = st.selectbox(
        "Type", ["all", *PROPERTY_TYPE_LABELS],
        format_func=lambda k: "Any" if k == "all" else PROPERTY_TYPE_LABELS[k],
    )
with c_price:
    per = "/mo" if op == "rent" else ""
    max_price = st.selectbox(
        "Max price", MAX_PRICE[op],
        format_func=lambda v: "Any" if v is None else f"€{v:,.0f}{per}",
    )
more = c_more.popover("More filters", width="stretch")
with more:
    min_score = st.slider("Minimum score", 0, 100, 0, step=5)
    own_barrio_only = st.toggle(
        "Only scored mostly on their own barrio or town",
        help="The strongest comparison. Off by default so nothing is hidden.",
    )
    recent_only = st.toggle(
        f"Only seen in the last {RECENT_DAYS} days", value=True,
        help="Older listings may have sold. They still count in the benchmarks.",
    )
    motivated_only = st.toggle(
        "Only motivated sellers",
        help="Long on the market, or the price has already been cut.",
    )
    min_rooms = st.number_input("Minimum rooms", 0, 10, 0, step=1)
    min_sqm = st.number_input("Minimum m²", 0, 500, 0, step=10)
    lift_only = st.toggle("Has a lift")
    exterior_only = st.toggle("Exterior only")
    hide_encumbered = st.toggle(
        "Hide occupied, bare-ownership and auction listings",
        value=True,
        help="Cheap because of a legal encumbrance, not because they are good "
             "deals. Left out of every benchmark either way.",
    )
    not_ground = st.toggle(
        "Not ground floor",
        help="Listings that don't state this attribute are hidden while a toggle "
             "is on, because not stated is not the same as no.",
    )

# ── Data ──────────────────────────────────────────────────────────────────────
SQL = (Path(__file__).parent.parent / "queries" / "opportunities.sql").read_text()


@st.cache_data(ttl=600, show_spinner="Loading listings…")
def load(op: str, prop: str, muni: str) -> pd.DataFrame:
    return query(SQL, operation_type=op, property_type=prop, municipality=muni,
                 min_price=0, max_price=10**12)


try:
    everything = load(op, prop, muni)
except Exception as exc:
    st.error("**The listings query failed.**")
    st.caption(f"Underlying error: {exc}")
    st.stop()

df = everything
if max_price is not None:
    df = df[df["price_eur"] <= max_price]
df = df[df["opportunity_score"] >= min_score]
if own_barrio_only:
    df = df[df["benchmark_level"].isin(OWN_AREA_LEVELS)]
if hide_encumbered:
    df = df[~df["encumbrance"].isin(HIDDEN_ENCUMBRANCES)]
if recent_only:
    df = df[df["days_since_seen"] <= RECENT_DAYS]
if motivated_only:
    df = df[df["seller_motivation"].isin(["medium", "high"])]

if min_rooms:
    df = df[df["rooms"] >= min_rooms]
if min_sqm:
    df = df[df["size_sqm"] >= min_sqm]
# Only rows that state the attribute positively pass: NaN comparisons are False.
if lift_only:
    df = df[df["has_lift"].eq(True)]
if exterior_only:
    df = df[df["is_exterior"].eq(True)]
if not_ground:
    df = df[df["floor"] >= 1]


def area_label(d: pd.DataFrame) -> pd.Series:
    """The place a row is filed under: what the table's Barrio column shows."""
    return (d["neighborhood"].fillna(d["district"])
            .fillna(d["municipality"]).str.title())


# Offered the areas that are in the result so far, so every choice returns rows.
with more:
    areas = st.multiselect(
        "Barrio or town", sorted(area_label(df).unique()),
        placeholder="All",
        help="Empty shows every area in the result.",
    )
if areas:
    df = df[area_label(df).isin(areas)]

if everything.empty:
    st.info(f"No {'rentals' if op == 'rent' else 'listings'} for this city and type yet.")
    st.stop()
if df.empty:
    st.warning(f"{len(everything):,} listings match, but none pass your filters.")
    st.stop()

# ── Four numbers ──────────────────────────────────────────────────────────────
m1, m2, m3, m4 = st.columns(4)
m1.metric("Listings", f"{len(df):,}")
m2.metric("Great deals", f"{int((df['deal_tier'] == 'great_deal').sum()):,}",
          help="Score 75+: well below what comparable flats ask.")
m3.metric("Typical price", f"€{df['price_per_sqm'].median():,.0f}/m²"
          + ("/mo" if op == "rent" else ""))
m4.metric("Scored mostly on their barrio or town",
          f"{df['benchmark_level'].isin(OWN_AREA_LEVELS).mean():.0%}",
          help="The barrio's own median carries at least half of the benchmark. The "
               "rest lean on their district or the city: the barrio has too few "
               "listings, or differs too little from its district, to carry it. "
               "For a town around València, read town for barrio and comarca for "
               "district.")

altair_chart(strip_deal_tiers(df))
st.markdown(f":small[{tier_legend(df)}]")

# ── Ranked / map / size ───────────────────────────────────────────────────────
tab_rank, tab_map, tab_size = st.tabs(
    [":material/format_list_numbered: Ranked", ":material/map: Map",
     ":material/scatter_plot: Size vs price"]
)

with tab_rank:
    tiers = list(DEAL_TIER_LABELS.values())
    table = df.reset_index(drop=True).assign(
        area=area_label,
        # A one-item list, because MultiselectColumn is the one native column that
        # renders a value as a coloured label — which is the whole point here.
        tier=lambda d: d["deal_tier"].map(DEAL_TIER_LABELS).map(lambda t: [t]),
        # Rounded here, once: the column's "%d" truncates, so 88.7 read 88 in the
        # table and 89 on the card beside it.
        opportunity_score=lambda d: d["opportunity_score"].round(),
        vs_area=lambda d: (d["price_per_sqm"] / d["neighborhood_median_ppsqm"] - 1) * 100,
        compared=lambda d: d["benchmark_level"].map(SCORED_VS),
    )
    left, right = st.columns([3, 2], gap="large")
    with left:
        event = st.dataframe(
            # No link column: the card beside the table has "Open the listing",
            # and the link was the column that pushed "Scored vs" off the edge.
            table[["area", "tier", "opportunity_score", "vs_area", "price_eur",
                   "size_sqm", "compared"]],
            hide_index=True,
            height=520,
            on_select="rerun",
            selection_mode="single-row",
            selection_default={"selection": {"rows": [0], "columns": []}},
            key=f"deals-{op}-{muni}-{prop}",
            column_config={
                "area": st.column_config.TextColumn("Barrio", pinned=True, width=150),
                "tier": st.column_config.MultiselectColumn(
                    "Verdict", options=tiers,
                    color=[DEAL_TIER_COLORS[k] for k in DEAL_TIER_LABELS],
                ),
                "opportunity_score": st.column_config.ProgressColumn(
                    "Score", min_value=0, max_value=100, format="%d", color=TEAL_700,
                    width=110,
                    help="50 = exactly the price of comparable flats. Higher is cheaper.",
                ),
                "vs_area": st.column_config.NumberColumn(
                    "vs area", format="%+.0f%%",
                    help="Price per m² against the flats it was compared with."),
                "price_eur": st.column_config.NumberColumn(
                    "Price", format=f"€%,d{per}", width=100),
                "size_sqm": st.column_config.NumberColumn("m²", format="%d"),
                "compared": st.column_config.TextColumn(
                    "Scored vs", width="small",
                    help="The area that carried most of the benchmark. Its district "
                         "(or the city, if the district has under 8 flats), pulled "
                         "towards its barrio by how many flats the barrio has."),
            },
        )
        st.caption("Pick a row to see why it scored what it did.")

    rows = event.selection.rows if event and event.selection else []
    pick = table.iloc[rows[0] if rows else 0]

    with right, st.container(border=True):
        tier_key = str(pick["deal_tier"])
        badge_color = {"great_deal": "green", "good_deal": "green", "fair": "orange",
                       "overpriced": "red", "very_overpriced": "red"}.get(tier_key, "gray")
        st.badge(DEAL_TIER_LABELS.get(tier_key, tier_key), color=badge_color)
        beds = f"{int(pick['rooms'])} bed · " if pd.notna(pick["rooms"]) else ""
        st.markdown(f"### €{pick['price_eur']:,.0f}{per}")
        st.markdown(f"{beds}{pick['size_sqm']:.0f} m² · **{pick['area']}**")

        warning = encumbrance_warning(pick.to_dict())
        if warning:
            st.markdown(f"**{warning}**")

        condition = condition_line(pick.to_dict())
        if condition:
            st.markdown(condition)

        facts = facts_line(pick.to_dict())
        if facts:
            st.markdown(f":material/apartment: {facts}")
        else:
            st.caption("Floor, lift and garage: not stated in the listing.")
        drop = portal_drop_line(pick.to_dict())
        if drop:
            st.markdown(f":material/trending_down: {drop}")
        blurb = short_description(pick.get("description"))
        if blurb:
            st.caption(blurb)

        k1, k2 = st.columns(2)
        k1.metric("Score", f"{pick['opportunity_score']:.0f}/100")
        k2.metric("vs area", f"{pick['vs_area']:+.0f}%")

        bench_label = GRAIN_WORDING.get(str(pick["benchmark_level"]),
                                        ("", "Benchmark"))[1]
        if pd.notna(pick["neighborhood_median_ppsqm"]):
            altair_chart(bar_flat_vs_area(float(pick["price_per_sqm"]),
                                          float(pick["neighborhood_median_ppsqm"]),
                                          bench_label))
        st.caption(f"€/m² · compared with {int(pick['benchmark_comp_count'] or 0)} "
                   f"comparable flats · last seen {pd.Timestamp(pick['scraped_date']):%-d %b}.")

        note = confidence_note(pick.to_dict())
        if note:
            st.caption(note)
        if pick.get("seller_motivation") in ("medium", "high"):
            cut = pick.get("price_change_pct")
            st.caption(
                ":material/trending_down: Price already cut "
                f"{abs(cut):.0f}%" if pd.notna(cut) and cut < 0
                else ":material/schedule: Long on the market"
            )
        st.link_button("Open the listing", str(pick["url"]),
                       icon=":material/open_in_new:", width="stretch")
        if op == "sale":
            st.link_button(
                "What would this flat cost me?",
                "budget?" + urlencode({"price": int(pick["price_eur"]),
                                       "city": str(pick["municipality"])}),
                icon=":material/calculate:", width="stretch")

with tab_map:
    listings_map(df)

with tab_size:
    altair_chart(scatter_size_vs_price(df))
    st.caption("Each dot is a listing. Cheap for its size sits below the cloud.")
