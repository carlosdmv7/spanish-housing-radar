"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { DEFAULTS, parse, search, serialise, SORTS, type Filters, type Sort } from "@/lib/filters";
import { list, useQuery } from "@/lib/nav";
import type { HomeType, SiteData } from "@/lib/types";
import { quantileColour } from "@/lib/scale";
import type { Paint } from "./AreaMap";
import { areaName, HomeCard } from "./Home";
import { Icon } from "./Icon";
import { PlacePicker } from "./PlacePicker";
import { Footer, useLang, WithData } from "./Shell";

const AreaMap = dynamic(() => import("./AreaMap"), { ssr: false });
const PAGE = 24;
const PRICES = { sale: [100, 150, 200, 250, 300, 400, 500, 750].map((k) => k * 1000),
                 rent: [700, 900, 1100, 1300, 1500, 2000, 2500] };
const SIZES = [40, 60, 80, 100, 120, 150];

export function Explore() {
  return <WithData>{(d) => <Homes data={d} />}</WithData>;
}

/** The address bar is the only copy of the filters, so no link can disagree with it. */
function Homes({ data }: { data: SiteData }) {
  const { t, f } = useLang();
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

  const paint = useMemo(() => {
    const count = new Map<string, number>();
    for (const l of homes) count.set(l.area, (count.get(l.area) ?? 0) + 1);
    const colour = quantileColour([...count.values()]);
    const out: Record<string, Paint> = {};
    for (const [a, n] of count) out[a] = { color: colour(n), label: String(n), tip: `${areaName(a)}: ${t.mapCount(n)}` };
    return out;
  }, [homes, t]);

  const pick = useCallback((area: string) => {
    const { areas } = parse(location.search);
    // Picking a barrio while the whole city is on narrows to that barrio.
    const rest = areas.filter((a) => a !== area && !(area.startsWith("valència/") && a === "valència"));
    change({ areas: areas.includes(area) ? rest : [...rest, area] });
  }, [change]);

  const extra = [filters.minSqm, filters.type, filters.lift, filters.ready, filters.older].filter(Boolean).length;
  const dirty = serialise({ ...filters, sort: "value", op: "sale" }) !== "";
  const select = (label: string, value: string, set: (v: string) => void, options: [string, string][]) => (
    <label className={`field${value ? " set" : ""}`}>
      <small>{label}</small>
      <select value={value} onChange={(e) => set(e.target.value)}>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </label>
  );
  const check = (key: "lift" | "ready" | "older", label: string) => (
    <label className="check"><input type="checkbox" checked={filters[key]}
      onChange={(e) => change({ [key]: e.target.checked })} /><span>{label}</span></label>
  );
  const any: [string, string] = ["", t.filters.any];
  const count = t.results(f.num(results.length), results.length !== 1);

  return (
    <div className="explore">
      <h1 className="sr">{t.tagline}</h1>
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
            {check("lift", t.filters.lift)}
            {check("ready", t.filters.ready)}
            {check("older", t.filters.older)}
          </div>
        )}
      </section>

      <div className="bar">
        <strong aria-live="polite">{count}</strong>
        {filters.areas.map((a) => (
          <button key={a} className="chip" onClick={() => change({ areas: filters.areas.filter((x) => x !== a) })}>
            {areaName(a)} <Icon name="close" />
          </button>
        ))}
        {dirty && <button className="link" onClick={() => change({ ...DEFAULTS, op: filters.op, sort: filters.sort, maxPrice: undefined, minRooms: undefined, minSqm: undefined, type: undefined })}>{t.filters.clear}</button>}
        <label className="sort"><span>{t.filters.sort}</span>
          <select value={filters.sort} onChange={(e) => change({ sort: e.target.value as Sort })}>
            {SORTS.map((s) => <option key={s} value={s}>{t.filters.sorts[s]}</option>)}
          </select>
        </label>
      </div>

      <div className={`split show-${view}`}>
        <section className="list" aria-label={t.list}>
          {results.slice(0, shown).map((l) => <HomeCard key={l.id} l={l} />)}
          {results.length === 0 && <div className="state"><p><strong>{t.none}</strong></p><p>{t.noneHint}</p></div>}
          {results.length > shown && (
            <button className="btn wide" onClick={() => setShown(shown + PAGE)}>{t.showMore}</button>
          )}
          <Footer />
        </section>
        <section className="map-pane" aria-label={t.map}>
          {(wide || view === "map") && (
            <AreaMap shapes="homes" paint={paint} selected={filters.areas} onPick={pick} label={t.mapLabel} />
          )}
          <p className="map-hint">{t.mapHint}</p>
        </section>
      </div>
      <button className="btn primary toggle" onClick={() => setView(view === "list" ? "map" : "list")}>
        <Icon name={view === "list" ? "areas" : "list"} />
        {view === "list" ? t.map : `${t.list} · ${results.length}`}
      </button>
    </div>
  );
}

