"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CITY, DEFAULTS, parse, RECENT_DAYS, search, SEEN, serialise, SORTS, togglePlace, TOWNS, type Filters, type Seen, type Sort } from "@/lib/filters";
import { list, useQuery } from "@/lib/nav";
import type { HomeType, SiteData } from "@/lib/types";
import { quantileColour, RAMP } from "@/lib/scale";
import { areaPrices, tooCheap } from "@/lib/verdict";
import type { Paint } from "./AreaMap";
import { Budget } from "./Budget";
import { areaName, HomeCard } from "./Home";
import { Icon } from "./Icon";
import { PlacePicker, placeLabel } from "./PlacePicker";
import { Footer, useLang, WithData } from "./Shell";

const AreaMap = dynamic(() => import("./AreaMap"), { ssr: false });
const PAGE = 24;
const PRICES = { sale: [100, 150, 200, 250, 300, 400, 500, 750].map((k) => k * 1000),
                 rent: [700, 900, 1100, 1300, 1500, 2000, 2500] };
/** An area with homes but none of the kind the colours stand for. */
const NO_PRICE = "#E9DFCB";
const SIZES = [40, 60, 80, 100, 120, 150];

export function Explore() {
  return <WithData>{(d) => <Homes data={d} />}</WithData>;
}

/** The address bar is the only copy of the filters, so no link can disagree with it. */
function Homes({ data }: { data: SiteData }) {
  const { lang, t, f } = useLang();
  const [query, setQuery] = useQuery();
  const filters = useMemo(() => parse(query), [query]);
  const [view, setView] = useState<"list" | "map">("list");
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(() => (list.search === serialise(filters) && list.shown) || PAGE);
  const [wide, setWide] = useState(false);

  useEffect(() => {
    const q = matchMedia("(min-width: 1000px)");
    const on = () => setWide(q.matches);
    on();
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);

  // Read the address at the moment of the click: two quick changes both count.
  const change = useCallback((patch: Partial<Filters>) => {
    setQuery(serialise({ ...parse(location.search), ...patch }));
    setShown(PAGE);
  }, [setQuery]);
  useEffect(() => {
    list.search = serialise(filters);
    list.shown = shown;
  }, [filters, shown]);
  useEffect(() => () => { list.justLeft = true; }, []);

  const { homes, results } = useMemo(
    () => search(data.listings, filters, data.meta.last_seen), [data, filters]);

  const priced = filters.type ?? "apartment";
  const paint = useMemo(() => {
    const count = new Map<string, number>();
    for (const l of homes) count.set(l.area, (count.get(l.area) ?? 0) + 1);
    // Usual prices come from every advert, so the colours hold still while you filter.
    const usual = areaPrices(data.listings, filters.op, priced);
    const known = [...count.keys()].flatMap((a) => usual.get(a) ?? []);
    const colour = quantileColour(known);
    const areas: Record<string, Paint> = {};
    for (const [a, n] of count) {
      const v = usual.get(a);
      areas[a] = { color: v === undefined ? NO_PRICE : colour(v), label: String(n),
                   tip: [`${areaName(a)}: ${t.mapCount(n)}`, v && f.ppsqm(v, filters.op === "rent")].filter(Boolean).join(" · ") };
    }
    return { areas, range: known.length > 1 ? [Math.min(...known), Math.max(...known)] as const : undefined };
  }, [homes, data, filters.op, priced, t, f]);

  const selected = useMemo(() => (filters.areas.includes(TOWNS)
    ? [...filters.areas, ...data.towns.map((x) => x.municipality).filter((x) => x !== CITY)] : filters.areas), [filters.areas, data]);

  // Ordered by value, the ones too cheap to believe come last: show them apart, first.
  const odd = useMemo(() => (filters.sort === "value" ? results.filter(tooCheap) : []), [results, filters.sort]);
  const ranked = results.slice(0, results.length - odd.length);
  const [oddOpen, setOddOpen] = useState(list.search === serialise(filters) && list.odd);
  useEffect(() => { list.odd = oddOpen; }, [oddOpen]);

  const pick = useCallback((area: string) => {
    change({ areas: togglePlace(parse(location.search).areas, area) });
  }, [change]);

  const extra = [filters.minSqm, filters.type, filters.lift, filters.ready, filters.exterior, filters.upper, filters.seen !== RECENT_DAYS].filter(Boolean).length;
  const dirty = serialise({ ...filters, sort: "value", op: "sale" }) !== "";
  const select = (label: string, value: string, set: (v: string) => void, options: [string, string][]) => (
    <label className={`field${value ? " set" : ""}`}>
      <small>{label}</small>
      <select value={value} onChange={(e) => set(e.target.value)}>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </label>
  );
  const check = (key: "lift" | "ready" | "exterior" | "upper", label: string) => (
    <label className="check"><input type="checkbox" checked={filters[key]}
      onChange={(e) => change({ [key]: e.target.checked })} /><span>{label}</span></label>
  );
  const any: [string, string] = ["", t.filters.any];
  const count = t.results(f.num(results.length), results.length !== 1);

  return (
    <div className="explore">
      <header className="intro">
        <h1>{t.intro.title}</h1>
        <p>{t.intro.lead} <Link href={`/${lang}/how/`}>{t.intro.how}</Link> <span className="quiet">{t.intro.updated(f.day(data.meta.last_seen))}</span></p>
      </header>
      <section className="filters" aria-label={t.filters.more}>
        <div className="seg" role="group">
          {(["sale", "rent"] as const).map((op) => (
            <button key={op} aria-pressed={filters.op === op}
              onClick={() => change({ op, maxPrice: undefined })}>
              {op === "sale" ? t.filters.buy : t.filters.rent}
            </button>
          ))}
        </div>
        <PlacePicker homes={homes} chosen={filters.areas} onChange={(areas) => change({ areas })} />
        {select(t.filters.maxPrice, filters.maxPrice ? String(filters.maxPrice) : "",
          (v) => change({ maxPrice: Number(v) || undefined }),
          [any, ...[...new Set([...PRICES[filters.op], ...(filters.maxPrice ? [filters.maxPrice] : [])])]
            .sort((a, b) => a - b).map((p): [string, string] => [String(p), f.eur(p)])])}
        {select(t.filters.rooms, filters.minRooms ? String(filters.minRooms) : "",
          (v) => change({ minRooms: Number(v) || undefined }),
          [any, ...[1, 2, 3, 4].map((n): [string, string] => [String(n), t.filters.roomsMin(n)])])}
        <button className={`btn more${extra ? " set" : ""}`} aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon name="filter" /><span>{t.filters.more}</span>{extra > 0 && <b className="count">{extra}</b>}
        </button>
        {open && (
          <div className="extra">
            {select(t.filters.type, filters.type ?? "", (v) => change({ type: (v || undefined) as HomeType | undefined }),
              [any, ...(["apartment", "house", "other"] as const).map((k): [string, string] => [k, t.types[k]])])}
            {select(t.filters.size, filters.minSqm ? String(filters.minSqm) : "",
              (v) => change({ minSqm: Number(v) || undefined }),
              [any, ...SIZES.map((n): [string, string] => [String(n), `${n} m²`])])}
            <label className={`field${filters.seen !== RECENT_DAYS ? " set" : ""}`}>
              <small>{t.filters.seen}</small>
              <select value={filters.seen} onChange={(e) => change({ seen: Number(e.target.value) as Seen })}>
                {SEEN.map((n) => <option key={n} value={n}>{t.filters.seenIn[n]}</option>)}
              </select>
            </label>
            {check("lift", t.filters.lift)}
            {check("exterior", t.filters.exterior)}
            {check("upper", t.filters.upper)}
            {check("ready", t.filters.ready)}
          </div>
        )}
      </section>

      <div className="bar">
        <strong aria-live="polite">{count}</strong>
        <span className="quiet seen">{t.filters.seenNote[filters.seen]}</span>
        {filters.areas.map((a) => (
          <button key={a} className="chip" onClick={() => change({ areas: filters.areas.filter((x) => x !== a) })}>
            {placeLabel(a, t)} <Icon name="close" />
          </button>
        ))}
        {filters.areas.length === 0 && homes.some((l) => l.town !== CITY) && <button className="chip plain" onClick={() => pick(TOWNS)}>{t.filters.onlyTowns}</button>}
        {dirty && <button className="link" onClick={() => change({ ...DEFAULTS, op: filters.op, sort: filters.sort, maxPrice: undefined, minRooms: undefined, minSqm: undefined, type: undefined })}>{t.filters.clear}</button>}
        {filters.op === "sale" && <Budget onApply={(maxPrice) => change({ maxPrice })} />}
        <label className="sort"><span>{t.filters.sort}</span>
          <select value={filters.sort} onChange={(e) => change({ sort: e.target.value as Sort })}>
            {SORTS.map((s) => <option key={s} value={s}>{t.filters.sorts[s]}</option>)}
          </select>
        </label>
      </div>

      <div className={`split show-${view}`}>
        <section className="list" aria-label={t.list}>
          {odd.length > 0 && (
            <details className="odd-homes" open={oddOpen || ranked.length === 0}>
              {/* Not onToggle: it also fires when the group opens by itself. */}
              <summary onClick={(e) => { e.preventDefault(); setOddOpen(!oddOpen); }}>{t.odd(odd.length)}</summary>
              <p className="fine">{t.oddHint}</p>
              <div className="odd-list">{odd.map((l) => <HomeCard key={l.id} l={l} />)}</div>
            </details>
          )}
          {ranked.slice(0, shown).map((l) => <HomeCard key={l.id} l={l} />)}
          {results.length === 0 && <div className="state"><p><strong>{t.none}</strong></p><p>{t.noneHint}</p></div>}
          {ranked.length > shown && (
            <button className="btn wide" onClick={() => setShown(shown + PAGE)}>{t.showMore}</button>
          )}
          <Footer />
        </section>
        <section className="map-pane" aria-label={t.map}>
          {(wide || view === "map") && (
            <AreaMap shapes="homes" paint={paint.areas} selected={selected} onPick={pick} label={t.mapLabel} />
          )}
          <div className="map-hint">
            <p>{t.mapHint}</p>
            {paint.range && (
              <>
                <p><strong>{t.mapPrice(t.types[priced], filters.op === "rent")}</strong></p>
                <p className="ramp"><span>{f.ppsqm(paint.range[0], filters.op === "rent")}</span>
                  {RAMP.map((c) => <i key={c} style={{ background: c }} />)}
                  <span>{f.ppsqm(paint.range[1], filters.op === "rent")}</span></p>
              </>
            )}
          </div>
        </section>
      </div>
      <button className="btn primary toggle" onClick={() => setView(view === "list" ? "map" : "list")}>
        <Icon name={view === "list" ? "areas" : "list"} />
        {view === "list" ? t.map : `${t.list} · ${results.length}`}
      </button>
    </div>
  );
}

