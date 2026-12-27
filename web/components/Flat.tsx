"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { budget, costOfBuying, depositFor, taxOn, UPKEEP, type BuyingPlan } from "@/lib/finance";
import { daysBetween, RECENT_DAYS } from "@/lib/filters";
import { placeName } from "@/lib/format";
import { list } from "@/lib/nav";
import { usePlan } from "@/lib/plan";
import type { Listing, SiteData } from "@/lib/types";
import { useSaved } from "@/lib/saved";
import { comparables, expectedPrice, peers, rentEstimate, rentFromPrice, steps, tooCheap } from "@/lib/verdict";
import { floorTo1000, MoneyFields } from "./Budget";
import { BuyOrRent } from "./BuyOrRent";
import { Discounts } from "./Discounts";
import { facts, Flags, gapText, Gauge, Price, SaveButton, scopeName, verdictOf, where } from "./Home";
import { Histogram } from "./Histogram";
import { Icon } from "./Icon";
import { NotesForm } from "./Saved";
import { ShareButton } from "./ShareButton";
import { Footer, useLang, WithData } from "./Shell";
import { Slider } from "./Slider";

export function Flat() {
  return <WithData>{(d) => <Detail data={d} />}</WithData>;
}

function Detail({ data }: { data: SiteData }) {
  const { lang, t } = useLang();
  // Not location.search: "similar homes" links change ?id= without leaving the page,
  // and the address only updates after the render.
  const id = useSearchParams().get("id");
  const home = data.listings.find((l) => l.id === id);
  // Straight from the list, the browser's own "back" also restores the scroll. After
  // moving on to a similar home, or from a shared link, go to the list by address.
  const [first] = useState({ id, fromList: list.justLeft });
  useEffect(() => { list.justLeft = false; }, []);
  const canGoBack = first.fromList && first.id === id;
  useEffect(() => {
    if (home) document.title = `${where(home)} · ${t.title}`;
  }, [home, t]);
  return (
    <div className="page flat">
      <Link className="link back" href={`/${lang}/${list.search}`} onClick={(e) => {
        if (canGoBack) { e.preventDefault(); history.back(); }
      }}><Icon name="back" /> {t.flat.back}</Link>
      {home ? <Body l={home} data={data} key={home.id} />
        : <div className="state"><h1>{t.flat.missing}</h1><p>{t.flat.missingHint}</p></div>}
      <Footer />
    </div>
  );
}

function Body({ l, data }: { l: Listing; data: SiteData }) {
  const { lang, t, f } = useLang();
  const saved = useSaved()[l.id];
  const rent = l.op === "rent";
  const scope = scopeName(l, t);
  const near = useMemo(() => comparables(l, data.listings), [l, data]);
  const spread = useMemo(() => peers(l, data.listings).map((o) => o.ppsqm), [l, data]);
  const town = data.towns.find((x) => x.municipality === l.town);
  // The costs and the buy-or-rent panels answer for the same loan and the same home.
  const [stored, change] = usePlan();
  const plan = { ...stored, depositPct: Math.max(stored.depositPct, 100 - stored.bankPct) };
  // Community fees belong to the building, so this one is not remembered.
  const [upkeep, setUpkeep] = useState(l.type === "house" ? UPKEEP.house : UPKEEP.flat);
  const rental = useMemo(() => rentEstimate(l, data.listings), [l, data]);
  const rough = useMemo(() => (rental ? undefined : rentFromPrice(l, data.listings)), [rental, l, data]);
  const stale = daysBetween(l.last_seen, data.meta.last_seen) > RECENT_DAYS;

  return (
    <>
      <header className="flat-head">
        <div>
          <p className="eyebrow">{t.type[l.type]} · {where(l)}</p>
          <h1><Price l={l} /></h1>
          <p className="facts">{facts(l, t, f).join(" · ")} · {f.ppsqm(l.ppsqm, rent)}</p>
          <p className="flags"><Flags l={l} /></p>
        </div>
        <div className="actions">
          <a className="btn primary" href={l.url} target="_blank" rel="noreferrer">{t.flat.original} <Icon name="out" /></a>
          <SaveButton l={l} /><ShareButton />
        </div>
      </header>

      <section className="panel verdict-panel">
        {l.encumbrance ? (
          <p className="notice">{t.flat.encumbered(t.encumbrance[l.encumbrance] ?? l.encumbrance)}</p>
        ) : (
          <>
            <h2 className={verdictOf(l, t).tone}>{verdictOf(l, t).label}</h2>
            <p className="big">{gapText(l, t, f)}</p>
            <Gauge l={l} large />
          </>
        )}
        <dl className="pair">
          <div><dt>{t.flat.asks}</dt><dd><Price l={l} /></dd></div>
          <div><dt>{t.flat.expected}</dt><dd>{f.eur(Math.round(expectedPrice(l) / (rent ? 10 : 1000)) * (rent ? 10 : 1000))}{rent && <small>{t.perMonth}</small>}</dd></div>
        </dl>
        {tooCheap(l) && <p className="notice">{t.flat.tooCheap}</p>}
        {l.condition === "needs_work" && <p className="notice">{t.flat.needsWork}</p>}
        {l.few_comps && <p className="notice">{t.flat.fewComps}</p>}
      </section>

      <div className="cols">
        <section className="panel">
          <h2>{t.flat.why}</h2>
          <p>{l.adjusted ? t.flat.whyLead : t.flat.notAdjusted}</p>
          <table className="steps"><tbody>
            <tr><th scope="row">{t.flat.areaPrice(scope, l.comps)}</th><td>{f.ppsqm(l.area_ppsqm, rent)}</td></tr>
            {l.adjusted && steps(l).map((s) => (
              <tr key={s.key}><th scope="row">{t.flat.step[s.key](l)}</th><td>{f.signedEur(s.eur)}</td></tr>
            ))}
            {l.adjusted && <tr className="sum"><th scope="row">{t.flat.result}</th><td>{f.ppsqm(l.expected_ppsqm, rent)}</td></tr>}
            <tr className="sum this"><th scope="row">{t.flat.thisHome}</th><td>{f.ppsqm(l.ppsqm, rent)}</td></tr>
          </tbody></table>
          {spread.length >= 8 && <Histogram values={spread} mark={l.ppsqm} rent={rent} label={t.flat.spread(spread.length, scope)} />}
          <p className="fine">{t.flat.limits}</p>
        </section>
        {!rent && <Costs {...{ l, plan, change, upkeep, setUpkeep, rental }} />}
        {saved && <section className="panel"><h2>{t.flat.yourNotes}</h2><NotesForm id={l.id} saved={saved} /></section>}
      </div>
      {!rent && !l.encumbrance && <BuyOrRent price={l.price} plan={plan} change={change} upkeep={upkeep} suggested={(rental ?? rough)?.monthly} rough={rough?.yearly} />}

      <section className="panel">
        <h2>{t.flat.nearby}</h2>
        {near.length === 0 ? <p>{t.flat.nearbyNone}</p> : (
          <ul className="rows">
            {near.map((o) => (
              <li key={o.id}><Link href={`/${lang}/flat/?id=${o.id}`}>
                <strong><Price l={o} /></strong>
                <span>{facts(o, t, f).slice(0, 4).join(" · ")}</span>
                <span className="num">{f.ppsqm(o.ppsqm, rent)}</span>
              </Link></li>
            ))}
          </ul>
        )}
      </section>

      {town && l.town !== "valència" && (
        <p><Link className="btn" href={`/${lang}/areas/?t=${encodeURIComponent(l.town)}`}><Icon name="areas" /> {t.flat.town}: {placeName(l.town)}</Link></p>
      )}
      <p className={stale ? "notice" : "fine"}>{l.first_seen && t.flat.dates(f.date(l.first_seen), f.date(l.last_seen))}</p>
    </>
  );
}

/** Where to look up the value the tax may be charged on. */
const REFERENCE_VALUE = "https://www1.sedecatastro.gob.es/Accesos/SECAccvr.aspx";

interface CostsProps {
  l: Listing;
  plan: BuyingPlan;
  change: (patch: Partial<BuyingPlan>) => void;
  upkeep: number;
  setUpkeep: (v: number) => void;
  rental: ReturnType<typeof rentEstimate>;
}

function Costs({ l, plan, change, upkeep, setUpkeep, rental }: CostsProps) {
  const { lang, t, f } = useLang();
  const percent = lang === "es" ? " %" : "%";
  const least = 100 - plan.bankPct;
  const c = costOfBuying(l.price, plan);
  const limit = budget(plan);
  // The rounded figure is the one shown and the one the list filters by.
  const most = limit && floorTo1000(limit.price);
  // Only worth a figure when the official value could plausibly be above the price.
  const similar = Math.round(expectedPrice(l) / 1000) * 1000;
  const mayCostMore = !l.encumbrance && similar > l.price * 1.1;
  return (
    <section className="panel costs">
      <h2>{t.flat.cost}</h2>
      {limit && most !== undefined && (l.price <= most
        ? <p className="notice good">{t.budget.within(f.eur(most), f.pct(Math.ceil(depositFor(l.price, plan, limit)) / 100))}</p>
        : <p className="notice">{t.budget.over(f.eur(l.price - most), f.eur(most))} {t.budget.limit[limit.limit]}</p>)}
      <dl className="figures">
        <div className="lead"><dt>{t.flat.monthly}</dt><dd>{f.eur(Math.round(c.monthly))}</dd>
          <dd className="fine">{t.flat.upkeepNote(f.eur(upkeep), f.eur(Math.round(c.monthly) + upkeep))}</dd></div>
        <div className="lead"><dt>{t.flat.cash}</dt><dd>{f.eur(Math.round(c.cash))}</dd>
          <dd className="fine">{t.flat.cashNote(f.eur(c.deposit), f.eur(c.tax), f.num(c.taxRate), f.eur(c.fees))}</dd></div>
        <div><dt>{t.flat.income}</dt><dd>{f.eur(Math.round(c.incomeNeeded / 10) * 10)}</dd>
          <dd className="fine">{t.flat.incomeNote}</dd></div>
        {rental && <div><dt>{t.flat.rentInstead(rental.homes, placeName(rental.scope === "district" ? l.district! : l.town))}</dt>
          <dd>{f.eur(Math.round(rental.monthly / 10) * 10)}<small>{t.perMonth}</small></dd></div>}
      </dl>
      <Slider label={t.flat.deposit} value={plan.depositPct} range={[least, 100, 5]} shown={`${f.num(plan.depositPct)}${percent}`} onChange={(depositPct) => change({ depositPct })} />
      <Slider label={t.flat.years} value={plan.years} range={[5, 30, 1]} shown={f.num(plan.years)} onChange={(years) => change({ years })} />
      <Slider label={t.flat.rate} value={plan.rate} range={[1, 6, 0.1]} shown={`${f.one(plan.rate)}${percent}`} onChange={(rate) => change({ rate })} />
      <Slider label={t.flat.upkeep} value={upkeep} range={[0, 600, 10]} shown={f.eur(upkeep) + t.perMonth} onChange={setUpkeep} />
      <p className="fine">{t.flat.upkeepHint}</p>
      <label className="check"><input type="checkbox" checked={plan.young}
        onChange={(e) => change({ young: e.target.checked })} />
        <span>{t.flat.young}<br /><small className="fine">{t.flat.youngNote}</small></span></label>
      <details>
        <summary>{t.budget.set}</summary>
        <MoneyFields plan={plan} change={change} />
      </details>
      {c.loan > 0 && <Discounts loan={c.loan} plan={plan} change={change} />}
      <p className={mayCostMore ? "notice" : "fine"}>{t.flat.reference}{" "}
        {mayCostMore && <>{t.flat.referenceIf(f.eur(similar), f.eur(taxOn(similar, plan.young)))} </>}
        <a href={REFERENCE_VALUE} target="_blank" rel="noreferrer">{t.flat.referenceLink}</a></p>
      <p className="fine">{t.flat.costNote}</p>
    </section>
  );
}
