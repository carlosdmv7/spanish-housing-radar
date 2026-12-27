"use client";
import Link from "next/link";
import { useRef } from "react";
import { budget, type BuyingPlan } from "@/lib/finance";
import { usePlan } from "@/lib/plan";
import { Icon } from "./Icon";
import { useLang } from "./Shell";

type Change = (patch: Partial<BuyingPlan>) => void;

/** Down, so the figure shown is never one you cannot reach. */
export const floorTo1000 = (n: number) => Math.floor(n / 1000) * 1000;

/** Your own figures. They stay in this browser: they are never part of a link. */
export function MoneyFields({ plan, change }: { plan: BuyingPlan; change: Change }) {
  const { lang, t } = useLang();
  const euros = (key: "savings" | "income" | "debts", label: string, step: number) => (
    <label className="field">
      <small>{label}</small>
      <input type="number" inputMode="numeric" placeholder="€" min={0} step={step} value={plan[key] ?? ""}
        onChange={(e) => change({ [key]: e.target.value === "" ? undefined : Math.max(0, Number(e.target.value)) })} />
    </label>
  );
  return (
    <div className="money">
      {euros("savings", t.budget.savings, 1000)}
      {euros("income", t.budget.income, 50)}
      {euros("debts", t.budget.debts, 50)}
      <label className="field">
        <small>{t.budget.bank}</small>
        <select value={plan.bankPct} onChange={(e) => change({ bankPct: Number(e.target.value) })}>
          {[70, 80, 90, 95].map((n) => <option key={n} value={n}>{n}{lang === "es" ? " %" : "%"}</option>)}
        </select>
      </label>
      <p className="fine">{t.budget.private}</p>
    </div>
  );
}

/** Savings and income in, a maximum price out. */
export function Budget({ onApply }: { onApply?: (maxPrice: number) => void }) {
  const { lang, t, f } = useLang();
  const dialog = useRef<HTMLDialogElement>(null);
  const [plan, change] = usePlan();
  const b = budget(plan);
  const price = b ? floorTo1000(b.price) : 0;
  return (
    <>
      <button className="btn afford" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>{t.budget.button}</button>
      <dialog ref={dialog} className="sheet" aria-label={t.budget.title}
        onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}>
        <div className="sheet-head">
          <h2>{t.budget.title}</h2>
          <button className="btn compact" aria-label={t.budget.close} onClick={() => dialog.current?.close()}><Icon name="close" /></button>
        </div>
        <div className="sheet-body budget">
          <MoneyFields plan={plan} change={change} />
          <label className="check"><input type="checkbox" checked={plan.young}
            onChange={(e) => change({ young: e.target.checked })} />
            <span>{t.flat.young}<br /><small className="fine">{t.flat.youngNote}</small></span></label>
          <div aria-live="polite" className="budget-result">
            {!b ? <p className="fine">{t.budget.hint}</p>
              : price === 0 ? <p className="notice">{t.budget.none}</p>
              : <><p className="budget-price">{t.budget.upTo(f.eur(price))}</p>
                  <p>{b.loan === 0 ? t.budget.noIncome : t.budget.limit[b.limit]}</p>
                  <p className="fine">{t.budget.terms(plan.years, f.one(plan.rate))}</p></>}
          </div>
          <p><Link href={`/${lang}/costs/`}>{t.budget.anyHome}</Link></p>
        </div>
        <div className="sheet-foot">
          <button className="btn" onClick={() => dialog.current?.close()}>{t.budget.close}</button>
          {onApply && <button className="btn primary" disabled={price === 0} onClick={() => { onApply(price); dialog.current?.close(); }}>{t.budget.apply}</button>}
        </div>
      </dialog>
    </>
  );
}
