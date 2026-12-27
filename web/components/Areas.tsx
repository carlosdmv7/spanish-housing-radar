"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULTS, RECENT_DAYS, search } from "@/lib/filters";
import { placeName, type Format } from "@/lib/format";
import type { Dict } from "@/lib/i18n";
import { useQuery } from "@/lib/nav";
import { quantileColour, RAMP } from "@/lib/scale";
import type { District, Meta, SiteData, Town, TrendPoint } from "@/lib/types";
import type { Paint } from "./AreaMap";
import { Icon } from "./Icon";
import { Lines } from "./Lines";
import { Footer, useLang, WithData } from "./Shell";

const AreaMap = dynamic(() => import("./AreaMap"), { ssr: false });
const FLOOD_MAP = "https://visor.gva.es/visor/";
const MAX = 3;

type Kind = "towns" | "districts";
type Metric = keyof Dict["areas"]["metric"];
const METRICS: Record<Kind, Metric[]> = {
  towns: ["price", "years", "train", "flood"],
  districts: ["price", "years", "rent", "rentShare"],
};

interface Row {
  id: string;
  name: string;
  few: boolean;
  value: Partial<Record<Metric, number>>;
  /** Label and value pairs for the comparison table; undefined = no data. */
  detail: [string, string | undefined, string?][];
}

const townRow = (x: Town, homes: number, t: Dict, f: Format): Row => {
  const r = t.areas.row;
  return {
    id: x.municipality, name: placeName(x.municipality), few: x.low_sample_flag,
    value: { price: x.flat_median_ppsqm, years: x.years_of_household_income, train: x.rail_minutes, flood: x.flood_share },
    detail: [
      [r.homes, f.num(homes), t.filters.seenNote[RECENT_DAYS]],
      [r.flat, x.flat_median_price_eur && f.eur(x.flat_median_price_eur), x.flats ? t.mapCount(x.flats) : undefined],
      [r.ppsqm, x.flat_median_ppsqm && f.ppsqm(x.flat_median_ppsqm)],
      [r.house, x.house_median_price_eur && f.eur(x.house_median_price_eur), x.houses ? t.mapCount(x.houses) : undefined],
      [r.appraised, x.appraised_ppsqm && f.ppsqm(x.appraised_ppsqm),
        x.asking_over_appraised_pct ? t.areas.asking(f.pct(x.asking_over_appraised_pct / 100)) : undefined],
      [r.income, x.net_income_per_household && f.eur(x.net_income_per_household), x.income_year?.toString()],
      [r.years, x.years_of_household_income && t.areas.yearsUnit(f.one(x.years_of_household_income))],
      [r.train, x.municipality === "valència" ? "–" : x.rail_minutes ? t.areas.minutes(f.num(x.rail_minutes)) : t.areas.noTrain,
        x.rail_station && t.areas.trainEvery(x.rail_station, f.num(x.rail_per_hour ?? 0))],
      [r.km, x.municipality === "valència" ? "–" : `${f.one(x.km_to_valencia)} km`],
      [r.flood, f.pct(x.flood_share), `${f.pct(x.flood_share_severe)} ${r.severe}`],
    ].map(([a, b, c]) => [a, b || undefined, c || undefined] as Row["detail"][number]),
  };
};

const districtRow = (x: District, t: Dict, f: Format): Row => {
  const r = t.areas.row;
  return {
    id: x.district, name: placeName(x.district), few: x.low_sample_flag,
    value: { price: x.flat_median_ppsqm, years: x.years_of_household_income,
             rent: x.rent_median_ppsqm, rentShare: x.rent_pct_of_household_income && x.rent_pct_of_household_income / 100 },
    detail: [
      [r.flat, x.flat_median_price_eur && f.eur(x.flat_median_price_eur), x.flats ? t.mapCount(x.flats) : undefined],
      [r.ppsqm, x.flat_median_ppsqm && f.ppsqm(x.flat_median_ppsqm)],
      [r.income, x.net_income_per_household && f.eur(x.net_income_per_household), x.income_year?.toString()],
      [r.years, x.years_of_household_income && t.areas.yearsUnit(f.one(x.years_of_household_income))],
      [r.rent, x.rent_median_eur && f.eur(x.rent_median_eur) + t.perMonth, x.rent_median_ppsqm ? f.ppsqm(x.rent_median_ppsqm, true) : undefined],
      [r.rentShare, x.rent_pct_of_household_income && f.pct(x.rent_pct_of_household_income / 100)],
    ].map(([a, b, c]) => [a, b || undefined, c || undefined] as Row["detail"][number]),
  };
};

function show(m: Metric, v: number | undefined, t: Dict, f: Format): string {
  if (v === undefined) return m === "train" ? t.areas.noTrain : t.areas.noData;
  switch (m) {
    case "price": return f.ppsqm(v);
    case "rent": return f.ppsqm(v, true);
    case "years": return t.areas.yearsUnit(f.one(v));
    case "train": return t.areas.minutes(f.num(v));
    default: return v > 0 && v < 0.01 ? `<${f.pct(0.01)}` : f.pct(v);
  }
}

interface View { kind: Kind; metric: Metric; picked: string[] }

function read(query: string): View {
  const p = new URLSearchParams(query);
  const kind: Kind = p.get("v") === "districts" ? "districts" : "towns";
  const m = p.get("m") as Metric;
  return { kind, metric: METRICS[kind].includes(m) ? m : "price", picked: p.getAll("t").slice(0, MAX) };
}

export function Areas() {
  return <WithData>{(d) => <Compare data={d} />}</WithData>;
}

function Compare({ data }: { data: SiteData }) {
  const { lang, t, f } = useLang();
  const [query, setQuery] = useQuery();
  const { kind, metric, picked } = useMemo(() => read(query), [query]);
  const set = useCallback((change: (old: View) => View) => {
    const next = change(read(location.search));
    const p = new URLSearchParams();
    if (next.kind !== "towns") p.set("v", next.kind);
    if (next.metric !== "price") p.set("m", next.metric);
    for (const x of next.picked) p.append("t", x);
    setQuery(p.size ? `?${p}` : "");
  }, [setQuery]);

  // The count "See homes" will show, not the warehouse's, which goes back further.
  const homesIn = useMemo(() => {
    const { homes } = search(data.listings, DEFAULTS, data.meta.last_seen);
    return (town: string) => homes.filter((l) => l.town === town).length;
  }, [data]);
  const rows = useMemo(() => {
    const all = kind === "towns" ? data.towns.map((x) => townRow(x, homesIn(x.municipality), t, f)) : data.districts.map((x) => districtRow(x, t, f));
    // València has no train time to itself; it is the destination.
    return all.filter((r) => !(metric === "train" && r.id === "valència"))
      .sort((a, b) => (a.value[metric] ?? Infinity) - (b.value[metric] ?? Infinity) || a.name.localeCompare(b.name, "ca"));
  }, [data, kind, metric, homesIn, t, f]);
  const known = rows.flatMap((r) => r.value[metric] ?? []);
  const max = Math.max(...known, 0.0001);
  const colour = useMemo(() => quantileColour(known), [known.join()]); // eslint-disable-line
  const paint = useMemo(() => Object.fromEntries(rows.map((r): [string, Paint] => {
    const v = r.value[metric];
    return [r.id, { color: v === undefined ? "rgba(0,0,0,0)" : colour(v), tip: `${r.name}: ${show(metric, v, t, f)}` }];
  })), [rows, metric, colour, t, f]);

  const pick = useCallback((id: string) => set((s) => ({
    ...s, picked: s.picked.includes(id) ? s.picked.filter((x) => x !== id) : [...s.picked, id].slice(-MAX),
  })), [set]);
  const chosen = picked.flatMap((id) => rows.find((r) => r.id === id)
    ?? (kind === "towns" ? data.towns.filter((x) => x.municipality === id).map((x) => townRow(x, homesIn(x.municipality), t, f)) : []));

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
            <button key={k} aria-pressed={kind === k} onClick={() => set(() => ({ kind: k, metric: "price", picked: [] }))}>{t.areas[k]}</button>
          ))}
        </div>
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

      <p className="fine">{t.areas.metricHint[metric]} {metric === "flood" && <a href={FLOOD_MAP} target="_blank" rel="noreferrer">{t.areas.floodMap}</a>}</p>
      <div className={kind === "towns" ? "area-split" : ""}>
        <ol className="ranking">
          {rows.map((r) => {
            const v = r.value[metric];
            return (
              <li key={r.id}><button aria-pressed={picked.includes(r.id)} onClick={() => pick(r.id)}>
                <span>{r.name}{r.few && (metric === "price" || metric === "years") && v !== undefined && <small> {t.areas.few}</small>}</span>
                <span className="num">{show(metric, v, t, f)}</span>
                <i style={{ width: `${v === undefined ? 0 : (v / max) * 100}%` }} />
              </button></li>
            );
          })}
        </ol>
        {kind === "towns" && (
          <div className="area-map">
            <AreaMap shapes="towns" paint={paint} selected={picked} onPick={pick} label={t.areas.mapLabel} />
            <p className="ramp"><span>{t.areas.less}</span>{RAMP.map((c) => <i key={c} style={{ background: c }} />)}<span>{t.areas.more}</span></p>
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
