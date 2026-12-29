"use client";
import { AGENCY, agencyFee, budget, costOfBuying, depositFor, FEES, monthlyPayment, taxOn, type BuyingPlan } from "@/lib/finance";
import { floorTo1000, MoneyFields } from "./Budget";
import { Discounts } from "./Discounts";
import { useLang } from "./Shell";
import { Slider } from "./Slider";

/** Where to look up the value the tax may be charged on. */
const REFERENCE_VALUE = "https://www1.sedecatastro.gob.es/Accesos/SECAccvr.aspx";

interface Props {
  price: number;
  plan: BuyingPlan;
  change: (patch: Partial<BuyingPlan>) => void;
  upkeep: number;
  setUpkeep: (v: number) => void;
  setAgency: (pct: number) => void;
  /** What similar homes ask, when we know. The tax may be charged on it. */
  similar?: number;
  /** Renting one this size nearby, a month, and where that comes from. */
  rental?: { monthly: number; homes: number; where: string };
}

export function Costs({ price, plan, change, upkeep, setUpkeep, setAgency, similar, rental }: Props) {
  const { lang, t, f } = useLang();
  const percent = lang === "es" ? " %" : "%";
  const least = 100 - plan.bankPct;
  const c = costOfBuying(price, plan);
  const eur = (n: number) => f.eur(Math.round(n));
  const limit = budget(plan);
  // The rounded figure is the one shown and the one the list filters by.
  const most = limit && floorTo1000(limit.price);
  // Only worth a figure when the official value could plausibly be above the price.
  const mayCostMore = similar !== undefined && similar > price * 1.1;
  return (
    <section className="panel costs">
      <h2>{t.flat.cost}</h2>
      {limit && most !== undefined && (price <= most
        ? <p className="notice good">{t.budget.within(f.eur(most), f.pct(Math.ceil(depositFor(price, plan, limit)) / 100))}</p>
        : <p className="notice">{t.budget.over(f.eur(price - most), f.eur(most))} {t.budget.limit[limit.limit]}</p>)}
      <dl className="figures">
        <div className="lead"><dt>{t.flat.monthly}</dt><dd>{eur(c.monthly)}</dd>
          <dd className="fine">{t.flat.upkeepNote(f.eur(upkeep), f.eur(Math.round(c.monthly) + upkeep))}</dd></div>
        <div className="lead"><dt>{t.flat.cash}</dt><dd>{eur(c.cash)}</dd>
          <dd className="fine">{t.flat.cashNote(f.eur(c.deposit), f.eur(c.tax), f.num(c.taxRate), f.eur(c.fees), c.agency ? f.eur(c.agency) : undefined)}</dd></div>
        <div><dt>{t.flat.income}</dt><dd>{f.eur(Math.round(c.incomeNeeded / 10) * 10)}</dd>
          <dd className="fine">{t.flat.incomeNote}</dd></div>
        {rental && <div><dt>{t.flat.rentInstead(rental.homes, rental.where)}</dt>
          <dd>{f.eur(Math.round(rental.monthly / 10) * 10)}<small>{t.perMonth}</small></dd></div>}
      </dl>
      {plan.agencyPct ? <Slider label={t.flat.agency} value={plan.agencyPct} range={[0, 6, 0.5]}
          shown={t.flat.agencyShown(`${f.one(plan.agencyPct)}${percent}`, eur(c.agency))} onChange={setAgency} />
        : <p className="notice">{t.flat.agencyAsk(`${AGENCY.usual}${percent}`, eur(agencyFee(price, AGENCY.usual)))}{" "}
          <button className="link inline" onClick={() => setAgency(AGENCY.usual)}>{t.flat.agencyAdd}</button></p>}
      {c.loan > 0 && <p className="fine">{t.flat.interest(f.eur(c.interest < 10_000 ? Math.round(c.interest / 100) * 100 : Math.round(c.interest / 1000) * 1000), f.num(plan.years))} {t.flat.stress(
        `${f.one(plan.rate + 1)}${percent}`, eur(monthlyPayment(c.loan, plan.rate + 1, plan.years)))}</p>}
      <details>
        <summary>{t.flat.change}</summary>
        <div className="stack">
          <Slider label={t.flat.deposit} value={plan.depositPct} range={[least, 100, 5]} shown={`${f.num(plan.depositPct)}${percent}`} onChange={(depositPct) => change({ depositPct })} />
          <Slider label={t.flat.years} value={plan.years} range={[5, 30, 1]} shown={f.num(plan.years)} onChange={(years) => change({ years })} />
          <Slider label={t.flat.rate} value={plan.rate} range={[1, 6, 0.1]} shown={`${f.one(plan.rate)}${percent}`} onChange={(rate) => change({ rate })} />
          <Slider label={t.flat.upkeep} value={upkeep} range={[0, 600, 10]} shown={f.eur(upkeep) + t.perMonth} onChange={setUpkeep} />
          <p className="fine">{t.flat.upkeepHint}</p>
        </div>
      </details>
      <details>
        <summary>{t.flat.feesTitle(f.eur(c.fees))}</summary>
        <table><tbody>{(Object.keys(FEES) as (keyof typeof FEES)[]).map((k) => (
          <tr key={k}><th scope="row">{t.flat.fee[k]}</th><td>{f.eur(FEES[k])}</td></tr>
        ))}</tbody></table>
        <p className="fine">{t.flat.feesNote}</p>
      </details>
      <details>
        <summary>{t.budget.set}</summary>
        <MoneyFields plan={plan} change={change} />
      </details>
      {c.loan > 0 && <Discounts loan={c.loan} plan={plan} change={change} />}
      <label className="check"><input type="checkbox" checked={plan.young}
        onChange={(e) => change({ young: e.target.checked })} />
        <span>{t.flat.young}<br /><small className="fine">{t.flat.youngNote}</small></span></label>
      <p className={mayCostMore ? "notice" : "fine"}>{t.flat.reference}{" "}
        {mayCostMore && <>{t.flat.referenceIf(f.eur(similar), f.eur(taxOn(similar, plan.young)))} </>}
        <a href={REFERENCE_VALUE} target="_blank" rel="noreferrer">{t.flat.referenceLink}</a></p>
      <p className="fine">{t.flat.costNote}</p>
    </section>
  );
}
