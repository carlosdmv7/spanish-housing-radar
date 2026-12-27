"use client";
import { discounted, worthOf, type BuyingPlan, type Discount } from "@/lib/finance";
import { useLang } from "./Shell";

interface Props { loan: number; plan: BuyingPlan; change: (patch: Partial<BuyingPlan>) => void }

/** Banks show the cut in the rate; this also counts what they charge for it. */
export function Discounts({ loan, plan, change }: Props) {
  const { lang, t, f } = useLang();
  const d = t.discounts;
  const two = new Intl.NumberFormat(lang === "es" ? "es-ES" : "en-GB", { maximumFractionDigits: 2 });
  const percent = (n: number) => `${two.format(n)}${lang === "es" ? " %" : "%"}`;
  const set = (kind: Discount["kind"], patch: Partial<Discount>) =>
    change({ discounts: plan.discounts.map((x) => (x.kind === kind ? { ...x, ...patch } : x)) });
  const o = discounted(loan, plan, plan.discounts.filter((x) => x.on));
  const net = Math.round(o.net);
  // A free product must not hide what a paid one loses.
  const each = Object.fromEntries(plan.discounts.map((x) => [x.kind, Math.round(worthOf(x, loan, plan, plan.discounts))]));
  const keep = discounted(loan, plan, plan.discounts.filter((x) => x.on && each[x.kind]! >= 0));
  const figure = (x: Discount, key: "cut" | "cost", label: string, step: number) => (
    // Uncontrolled: writing the number back while someone types "0." would undo it.
    <input type="number" inputMode="decimal" min={0} step={step} defaultValue={x[key]} aria-label={`${d.kind[x.kind]}: ${label}`}
      onChange={(e) => set(x.kind, { [key]: Math.max(0, Number(e.target.value)) })} />
  );
  return (
    <details className="discounts">
      <summary>{d.title}</summary>
      <div>
      <p className="fine">{d.lead(percent(plan.rate))}</p>
      <table>
        <thead><tr><td /><th scope="col">{d.cut}</th><th scope="col">{d.cost}</th></tr></thead>
        <tbody>{plan.discounts.map((x) => (
          <tr key={x.kind} className={x.on ? "" : "off"}>
            <th scope="row"><label className="check"><input type="checkbox" checked={x.on}
              onChange={(e) => set(x.kind, { on: e.target.checked })} /><span>{d.kind[x.kind]}
                <small>{each[x.kind]! < 0 ? d.loses(f.eur(-each[x.kind]!)) : d.gains(f.eur(each[x.kind]!))}</small></span></label></th>
            <td>{figure(x, "cut", d.cut, 0.05)}</td><td>{figure(x, "cost", d.cost, 10)}</td>
          </tr>
        ))}</tbody>
      </table>
      <dl className="pair">
        <div><dt>{d.rate}</dt><dd>{percent(o.rate)}</dd></div>
        <div><dt>{d.saves}</dt><dd>{f.eur(o.saves)}<small>{t.perMonth}</small></dd></div>
        <div><dt>{d.costs}</dt><dd>{f.eur(o.costs)}<small>{t.perMonth}</small></dd></div>
      </dl>
      <p className={net > 0 && Math.round(keep.net) <= net ? "notice good" : "notice"} aria-live="polite">
        {net === 0 ? d.even : net > 0 ? d.worth(f.eur(net)) : d.notWorth(f.eur(-net))}
        {Math.round(keep.net) > net && ` ${d.better(f.eur(keep.net))}`}</p>
      <p className="fine">{d.note}</p>
      </div>
    </details>
  );
}
