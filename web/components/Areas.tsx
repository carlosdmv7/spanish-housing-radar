"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CITY, DEFAULTS, RECENT_DAYS, search } from "@/lib/filters";
import { budget } from "@/lib/finance";
import { placeName, type Format } from "@/lib/format";
import type { Dict } from "@/lib/i18n";
import { useQuery } from "@/lib/nav";
import { usePlan } from "@/lib/plan";
import { quantileColour, RAMP } from "@/lib/scale";
import type { District, Meta, SiteData, Town, TrendPoint } from "@/lib/types";
import type { Paint } from "./AreaMap";
import { Icon } from "./Icon";
import { Budget, floorTo1000 } from "./Budget";
import { Lines } from "./Lines";
import { Footer, useLang, WithData } from "./Shell";
import { FLOOD_MAP } from "./TownStrip";

const AreaMap = dynamic(() => import("./AreaMap"), { ssr: false });
const MAX = 3;

type Kind = "towns" | "districts";
type Metric = keyof Dict["areas"]["metric"];
type HomeKind = "flat" | "house";
const METRICS: Record<Kind, Metric[]> = {
  towns: ["price", "years", "rent", "train", "flood", "growth", "sold", "budget"],
  districts: ["price", "years", "rent", "rentShare"],
};
/** For these, more is better or at least comes first. */
const DOWN = new Set<Metric>(["growth", "sold", "budget"]);

interface Row {
  id: string;
  name: string;
  /** Homes its prices rest on, and whether they are too few to rank it by. */
  n: number;
  few: boolean;
  /** Why there is no price: what the area has instead. */
  instead?: string;
  value: Partial<Record<Metric, number>>;
  /** Label and value pairs for the comparison table; undefined = no data. */
  detail: [string, string | undefined, string?][];
}

const tidy = (rows: (string | number | undefined | false)[][]) =>
  rows.map(([a, b, c]) => [a, b || undefined, c || undefined] as Row["detail"][number]);

const range = (low: number | undefined, high: number | undefined, t: Dict, f: Format) =>
  low && high && low < high ? t.areas.middleHalf(f.num(low), f.num(high)) : undefined;

const townRow = (x: Town, home: HomeKind, homes: number, inBudget: number | undefined, t: Dict, f: Format): Row => {
  const r = t.areas.row, city = x.municipality === CITY, flat = home === "flat";
  const n = flat ? x.flats : x.houses, other = flat ? x.houses : x.flats;
  return {
    id: x.municipality, name: placeName(x.municipality), n,
    few: flat ? x.low_sample_flag : x.house_low_sample_flag ?? x.houses < 8,
    instead: n === 0 && other > 0 ? t.areas.instead(home, f.num(other)) : undefined,
    value: {
      price: flat ? x.flat_median_ppsqm : x.house_median_ppsqm,
      years: flat ? x.years_of_household_income : x.house_years_of_household_income,
      rent: flat ? x.official_rent_flat_ppsqm : x.official_rent_house_ppsqm,
      train: x.rail_minutes, flood: x.flood_share, growth: x.population_change_5y_pct,
      sold: x.homes_sold_per_1000, budget: inBudget,
    },
    detail: tidy([
      [r.homes, f.num(homes), t.filters.seenNote[RECENT_DAYS]],
      inBudget === undefined ? [] : [r.budget, f.num(inBudget)],
      [r.flat, x.flat_median_price_eur && f.eur(x.flat_median_price_eur), x.flats && t.mapCount(x.flats)],
      [r.ppsqm, x.flat_median_ppsqm && f.ppsqm(x.flat_median_ppsqm), range(x.flat_p25_ppsqm, x.flat_p75_ppsqm, t, f)],
      [r.house, x.house_median_price_eur && f.eur(x.house_median_price_eur), x.houses && t.mapCount(x.houses)],
      [r.housePpsqm, x.house_median_ppsqm && f.ppsqm(x.house_median_ppsqm), range(x.house_p25_ppsqm, x.house_p75_ppsqm, t, f)],
      [r.appraised, x.appraised_ppsqm && f.ppsqm(x.appraised_ppsqm),
        x.asking_over_appraised_pct && t.areas.asking(f.pct(x.asking_over_appraised_pct / 100))],
      [r.officialRent, x.official_rent_flat_eur && f.eur(x.official_rent_flat_eur) + t.perMonth,
        x.official_rent_flat_ppsqm && x.official_rent_year && `${f.ppsqm(x.official_rent_flat_ppsqm, true)}, ${x.official_rent_year}`],
      [r.income, x.net_income_per_household && f.eur(x.net_income_per_household), x.income_year?.toString()],
      [r.years, x.years_of_household_income && t.areas.yearsUnit(f.one(x.years_of_household_income))],
      [r.people, x.population && f.num(x.population),
        x.population_change_5y_pct !== undefined && t.strip.growth(f.signedOne(x.population_change_5y_pct))],
      [r.sold, x.homes_sold_12m !== undefined && f.num(x.homes_sold_12m),
        x.homes_sold_per_1000 !== undefined && t.areas.per1000(f.one(x.homes_sold_per_1000))],
      [r.train, city ? "–" : x.rail_minutes ? t.areas.minutes(f.num(x.rail_minutes)) : t.areas.noTrain,
        x.rail_station && t.areas.trainEvery(x.rail_station, f.num(x.rail_per_hour ?? 0))],
      [r.km, city ? "–" : `${f.one(x.km_to_valencia)} km`],
      [r.flood, f.share(x.flood_share), `${f.share(x.flood_share_severe)} ${r.severe}`],
    ].filter((row) => row.length > 0)),
  };
};

const districtRow = (x: District, t: Dict, f: Format): Row => {
  const r = t.areas.row;
  return {
    id: x.district, name: placeName(x.district), n: x.flats ?? 0, few: x.low_sample_flag,
    value: { price: x.flat_median_ppsqm, years: x.years_of_household_income,
             rent: x.rent_median_ppsqm, rentShare: x.rent_pct_of_household_income && x.rent_pct_of_household_income / 100 },
    detail: tidy([
      [r.flat, x.flat_median_price_eur && f.eur(x.flat_median_price_eur), x.flats && t.mapCount(x.flats)],
      [r.ppsqm, x.flat_median_ppsqm && f.ppsqm(x.flat_median_ppsqm)],
      [r.income, x.net_income_per_household && f.eur(x.net_income_per_household), x.income_year?.toString()],
      [r.years, x.years_of_household_income && t.areas.yearsUnit(f.one(x.years_of_household_income))],
      [r.rent, x.rent_median_eur && f.eur(x.rent_median_eur) + t.perMonth, x.rent_median_ppsqm && f.ppsqm(x.rent_median_ppsqm, true)],
      [r.officialRent, x.official_rent_flat_eur && f.eur(x.official_rent_flat_eur) + t.perMonth,
        x.official_rent_flat_ppsqm && x.official_rent_year && `${f.ppsqm(x.official_rent_flat_ppsqm, true)}, ${x.official_rent_year}`],
      [r.rentShare, x.rent_pct_of_household_income && f.pct(x.rent_pct_of_household_income / 100)],
    ]),
  };
};

function show(m: Metric, v: number | undefined, t: Dict, f: Format): string {
  if (v === undefined) return m === "train" ? t.areas.noTrain : t.areas.noData;
  switch (m) {
    case "price": return f.ppsqm(v);
    case "rent": return f.ppsqm(v, true);
    case "years": return t.areas.yearsUnit(f.one(v));
    case "train": return t.areas.minutes(f.num(v));
    case "growth": return f.signedOne(v);
    case "sold": return f.one(v);
    case "budget": return t.mapCount(v);
    default: return f.share(v);
  }
}

interface View { kind: Kind; metric: Metric; home: HomeKind; picked: string[] }

function read(query: string): View {
  const p = new URLSearchParams(query);
  const kind: Kind = p.get("v") === "districts" ? "districts" : "towns";
  const m = p.get("m") as Metric;
  return { kind, metric: METRICS[kind].includes(m) ? m : "price", home: p.get("h") === "house" ? "house" : "flat",
           picked: p.getAll("t").slice(0, MAX) };
}

export function Areas() {
  return <WithData>{(d) => <Compare data={d} />}</WithData>;
}

function Compare({ data }: { data: SiteData }) {
  const { lang, t, f } = useLang();
  const [query, setQuery] = useQuery();
  const { kind, metric, home, picked } = useMemo(() => read(query), [query]);
  const set = useCallback((change: (old: View) => View) => {
    const next = change(read(location.search));
    const p = new URLSearchParams();
    if (next.kind !== "towns") p.set("v", next.kind);
    if (next.metric !== "price") p.set("m", next.metric);
    if (next.home !== "flat") p.set("h", next.home);
    for (const x of next.picked) p.append("t", x);
    setQuery(p.size ? `?${p}` : "");
  }, [setQuery]);

  // The count "See homes" will show, not the warehouse's, which goes back further.
  const forSale = useMemo(() => search(data.listings, DEFAULTS, data.meta.last_seen).homes, [data]);
  const [plan] = usePlan();
  const limit = budget(plan);
  const most = limit && floorTo1000(limit.price);
  const build = useCallback((x: Town) => {
    const here = forSale.filter((l) => l.town === x.municipality);
    return townRow(x, home, here.length, most === undefined ? undefined : here.filter((l) => l.price <= most).length, t, f);
  }, [forSale, home, most, t, f]);
  // Prices of a handful of homes are shown, but after the ones that can be compared.
  const byPrice = metric === "price" || metric === "years";
  const rows = useMemo(() => {
    const all = kind === "towns" ? data.towns.map(build) : data.districts.map((x) => districtRow(x, t, f));
    const last = (r: Row) => (r.value[metric] === undefined ? 2 : byPrice && r.few ? 1 : 0);
    const order = (r: Row) => (r.value[metric] ?? 0) * (DOWN.has(metric) ? -1 : 1);
    // València has no train time to itself; it is the destination.
    return all.filter((r) => !(metric === "train" && r.id === CITY))
      .sort((a, b) => last(a) - last(b) || order(a) - order(b) || a.name.localeCompare(b.name, "ca"));
  }, [data, kind, metric, byPrice, build, t, f]);
  const known = rows.flatMap((r) => r.value[metric] ?? []);
  const max = Math.max(...known);
  const colour = useMemo(() => quantileColour(known), [known.join()]); // eslint-disable-line
  const paint = useMemo(() => Object.fromEntries(rows.map((r): [string, Paint] => {
    const v = r.value[metric];
    return [r.id, { color: v === undefined ? "rgba(0,0,0,0)" : colour(v), tip: `${r.name}: ${v === undefined && byPrice && r.instead ? r.instead : show(metric, v, t, f)}` }];
  })), [rows, metric, byPrice, colour, t, f]);

  const pick = useCallback((id: string) => set((s) => ({
    ...s, picked: s.picked.includes(id) ? s.picked.filter((x) => x !== id) : [...s.picked, id].slice(-MAX),
  })), [set]);
  const chosen = picked.flatMap((id) => rows.find((r) => r.id === id)
    ?? (kind === "towns" ? data.towns.filter((x) => x.municipality === id).map(build) : []));

  const burden = data.districts.flatMap((x) => (x.rent_pct_of_household_income ? x.rent_pct_of_household_income / 100 : []));

  // The comparison opens above the list; when it is off screen, offer the way to it.
  const panel = useRef<HTMLElement>(null);
  const [hidden, setHidden] = useState(false);
  const any = chosen.length > 0;
  useEffect(() => {
    if (!any || !panel.current) return setHidden(false);
    const seen = new IntersectionObserver(([e]) => setHidden(!e!.isIntersecting));
    seen.observe(panel.current);
    return () => seen.disconnect();
  }, [any]);

  return (
    <div className="page areas">
      <h1>{t.areas.title}</h1>
      <p>{kind === "towns" ? t.areas.lead : t.areas.leadDistricts} {t.areas.pick}</p>
      <div className="controls">
        <div className="seg" role="group">
          {(["towns", "districts"] as const).map((k) => (
            <button key={k} aria-pressed={kind === k} onClick={() => set((s) => ({ ...s, kind: k, metric: "price", picked: [] }))}>{t.areas[k]}</button>
          ))}
        </div>
        {kind === "towns" && (byPrice || metric === "rent") && <div className="seg" role="group">
          {(["flat", "house"] as const).map((h) => (
            <button key={h} aria-pressed={home === h} onClick={() => set((s) => ({ ...s, home: h }))}>{t.types[h === "flat" ? "apartment" : "house"]}</button>
          ))}
        </div>}
        <div className="seg wrap" role="group" aria-label={t.areas.colourBy}>
          {METRICS[kind].map((m) => (
            <button key={m} aria-pressed={metric === m} onClick={() => set((s) => ({ ...s, metric: m }))}>{t.areas.metric[m]}</button>
          ))}
        </div>
      </div>

      {chosen.length > 0 && (
        <section className="panel compare" ref={panel}>
          <div className="scroll"><table>
            <thead><tr><td />{chosen.map((r) => (
              <th key={r.id} scope="col">{r.name}
                <button className="btn compact" aria-label={`${t.areas.clear}: ${r.name}`} onClick={() => pick(r.id)}><Icon name="close" /></button></th>
            ))}</tr></thead>
            <tbody>{chosen[0]!.detail.map(([label], i) => (
              <tr key={label}><th scope="row">{label}</th>
                {chosen.map((r) => <td key={r.id}>{r.detail[i]![1] ?? <span className="quiet">{t.areas.noData}</span>}
                  {r.detail[i]![2] && <small>{r.detail[i]![2]}</small>}</td>)}</tr>
            ))}</tbody>
            {kind === "towns" && <tfoot><tr><td />{chosen.map((r) => (
              <td key={r.id}><Link className="btn primary" href={`/${lang}/?in=${encodeURIComponent(r.id)}`}>{t.areas.see}</Link></td>
            ))}</tr></tfoot>}
          </table></div>
        </section>
      )}

      <p className="fine">{metric === "rent" && kind === "towns" ? t.areas.officialHint(data.towns.find((x) => x.official_rent_year)?.official_rent_year) : t.areas.metricHint[metric]} {metric === "flood" && <a href={FLOOD_MAP} target="_blank" rel="noreferrer">{t.areas.floodMap}</a>}</p>
      {metric === "budget" && <div className="need-budget"><p>{most === undefined ? t.areas.needBudget : t.budget.upTo(f.eur(most))}</p><Budget /></div>}
      {kind === "districts" && burden.length > 0 && <p>{t.areas.burden(burden.filter((v) => v > 0.3).length, burden.length)}</p>}
      <div className={kind === "towns" ? "area-split" : ""}>
        <ol className="ranking">
          {rows.map((r) => {
            const v = r.value[metric];
            return (
              <li key={r.id}><button aria-pressed={picked.includes(r.id)} onClick={() => pick(r.id)}>
                <span>{r.name}{byPrice && v !== undefined && <small> {t.areas.basis(kind === "districts" ? "flat" : home, r.n, r.few)}</small>}</span>
                <span className="num">{v === undefined && byPrice && r.instead ? <small>{r.instead}</small> : show(metric, v, t, f)}</span>
                <i style={{ width: `${v === undefined || max <= 0 ? 0 : Math.max(0, v / max) * 100}%` }} />
              </button></li>
            );
          })}
        </ol>
        {kind === "towns" && (
          <div className="area-map">
            <AreaMap shapes="towns" paint={paint} selected={picked} onPick={pick} label={t.areas.mapLabel} />
            {known.length > 0 && <p className="ramp"><span>{show(metric, Math.min(...known), t, f)}</span>{RAMP.map((c) => <i key={c} style={{ background: c }} />)}<span>{show(metric, max, t, f)}</span></p>}
          </div>
        )}
      </div>
      {data.trend && data.trend.length > 4 && <Trend points={data.trend} market={data.meta.market} />}
      {hidden && <button className="btn primary toggle" onClick={() => panel.current?.scrollIntoView({ behavior: "smooth" })}>
        {t.areas.compare(chosen.length)}</button>}
      <Footer />
    </div>
  );
}

/** The INE's index, as the change since its first quarter here. */
function Trend({ points, market }: { points: TrendPoint[]; market: Meta["market"] }) {
  const { lang, t, f } = useLang();
  const change = points.map((p) => p.index / points[0]!.index - 1);
  const signed = (v: number) => {
    const whole = Math.round(v * 100);
    return `${whole < 0 ? "−" : whole > 0 ? "+" : ""}${f.pct(v)}`;
  };
  // First quarters only: twenty quarters do not fit under the axis.
  const ticks = Object.fromEntries(points.flatMap((p, i) => (p.period.slice(5, 7) === "03" ? [[i, p.period.slice(0, 4)]] : [])));
  return (
    <section className="panel trend">
      <h2>{t.areas.trend}</h2>
      {market.hpi_yoy_second_hand !== undefined && market.latest_period && (
        <p>{t.areas.market(`${f.one(market.hpi_yoy_second_hand)}${lang === "es" ? " %" : "%"}`, f.month(market.latest_period))}</p>
      )}
      <Lines label={t.areas.trendSince(f.month(points[0]!.period))} at={points.length - 1} table={t.flat.spreadTable}
        format={signed} name={(i) => f.month(points[i]!.period)} ticks={ticks}
        series={[{ name: "INE", tone: "one", values: change }]} />
      <p className="fine">{t.areas.trendNote}</p>
    </section>
  );
}
