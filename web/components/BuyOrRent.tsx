"use client";
import { useMemo, useState } from "react";
import { buyOrRent, HORIZON, SELLING, type BuyingPlan } from "@/lib/finance";
import { Lines } from "./Lines";
import { useLang } from "./Shell";
import { Slider } from "./Slider";

interface Props {
  price: number;
  /** With the deposit the costs panel shows, which the bank may have raised. */
  plan: BuyingPlan;
  change: (patch: Partial<BuyingPlan>) => void;
  upkeep: number;
  /** Euros a month for a home this size nearby, when there are enough adverts. */
  suggested?: number;
  /** Set when that figure comes from this share of the price and not from rentals. */
  rough?: number;
  /** Whether rentals were looked for: the calculator only knows a price. */
  noted?: boolean;
  /** What tenants in the area already pay for this size: median and middle half. */
  official?: { mid: number; low: number; high: number; year: number };
}

/** Is it better to buy this home, or to rent one like it and invest the savings? */
export function BuyOrRent({ price, plan, change, upkeep, suggested, rough, official, noted = true }: Props) {
  const { lang, t, f } = useLang();
  const r = t.rentOrBuy;
  const percent = (n: number) => `${f.one(n)}${lang === "es" ? " %" : "%"}`;
  const [rent, setRent] = useState(suggested && Math.round(suggested / 10) * 10);
  /** Still the figure we suggested, not one the reader chose. */
  const ours = suggested !== undefined && rent === Math.round(suggested / 10) * 10;
  const run = useMemo(() => (growthPct: number, monthly = rent ?? 0) =>
    buyOrRent(price, plan, { rent: monthly, upkeep, investPct: plan.investPct, growthPct, sellPct: SELLING }), [price, plan, rent, upkeep]);
  const { years, wins } = useMemo(() => run(plan.growthPct), [run, plan.growthPct]);
  const end = years[plan.stay - 1]!;
  const round = (n: number) => Math.round(n / 1000) * 1000;
  const eur = (n: number) => f.eur(round(n));
  // Of the rounded figures, so it adds up with the ones on the chart.
  const by = round(end.buy) - round(end.rent);

  return (
    <section className="panel rent-or-buy">
      <h2>{r.title}</h2>
      <div className="two">
        <div>
          {rent ? <div><p className="fine">{r.at(f.eur(rent))}</p><p className="big"><strong>{r.verdict(wins)}</strong></p></div>
            : <p className="notice">{noted && suggested === undefined && `${r.noRent} `}{r.typeRent}</p>}
          <label className="field">
            <small>{r.rent}</small>
            <input type="number" inputMode="numeric" placeholder="€" min={0} step={10} value={rent ?? ""}
              onChange={(e) => setRent(e.target.value === "" ? undefined : Math.max(0, Number(e.target.value)))} />
          </label>
          {ours && <p className="fine">{rough === undefined ? r.rentFrom : r.rentRough(f.one(rough * 100) + (lang === "es" ? " %" : "%"))}</p>}
          {official && <p className="fine">{r.official(f.eur(official.mid), f.eur(official.low), f.eur(official.high), official.year)}{" "}
            {rent !== official.mid && <button className="link inline" onClick={() => setRent(official.mid)}>{r.useOfficial(f.eur(official.mid))}</button>}</p>}
          {!!rent && <>
          <Slider label={r.stay} value={plan.stay} range={[1, HORIZON, 1]} shown={f.num(plan.stay)} onChange={(stay) => change({ stay })} />
          <Slider label={r.invest} value={plan.investPct} range={[0, 10, 0.5]} shown={percent(plan.investPct)} onChange={(investPct) => change({ investPct })} />
          <Slider label={r.growth} value={plan.growthPct} range={[-3, 8, 0.5]} shown={percent(plan.growthPct)} onChange={(growthPct) => change({ growthPct })} />
          </>}
        </div>
        {!!rent && <div>
          <p>{by === 0 ? r.same(plan.stay) : r.better(plan.stay, by > 0, f.eur(Math.abs(by)))}</p>
          <Lines label={r.chart} at={plan.stay - 1} table={t.flat.spreadTable} format={eur}
            name={(i) => `${r.year} ${i + 1}`} ticks={{ 0: "1", 9: "10", 19: "20", 29: "30" }}
            series={[{ name: r.buying, tone: "one", values: years.map((y) => y.buy) },
                     { name: r.renting, tone: "two", values: years.map((y) => y.rent) }]} />
          <ul className="fine">{official && rent !== official.mid && <li>{r.ifRent(f.eur(official.mid), run(plan.growthPct, official.mid).wins)}</li>}{[plan.growthPct - 1, plan.growthPct + 1].map((g) => (
            <li key={g}>{r.ifGrowth(percent(Math.abs(g)), Math.sign(g), run(g).wins)}</li>
          ))}</ul>
        </div>}
      </div>
      <p className="fine">{r.how} {r.limits(`${SELLING}${lang === "es" ? " %" : "%"}`)}</p>
    </section>
  );
}
