/**
 * What buying in the Comunitat Valenciana costs. A port of
 * app/components/purchase_costs.py and mortgage.py; lib/finance.cases.json holds
 * answers that both the Python and the TypeScript tests must reproduce.
 */
export const RATES_CHECKED_ON = "2026-12-25";
export const DEFAULT_RATE = 3.0;
export const MAX_INCOME_SHARE = 0.35;

const GENERAL = 9;
const UPPER = { rate: 11, above: 1_000_000 };
/** First home, under 35, up to this price. Income limits also apply. */
export const YOUNG = { rate: 6, upTo: 180_000 };

/** Midpoints of the bands in purchase_costs.py. */
export const FEES = { notary: 900, registry: 525, agency: 350, appraisal: 425 };
const FEES_TOTAL = Object.values(FEES).reduce((a, b) => a + b, 0);

export function transferTaxRate(price: number, young: boolean): number {
  if (young && price <= YOUNG.upTo) return YOUNG.rate;
  return price > UPPER.above ? UPPER.rate : GENERAL;
}

export function monthlyPayment(loan: number, annualRate: number, years: number): number {
  const n = years * 12;
  const r = annualRate / 100 / 12;
  if (loan <= 0 || n <= 0) return 0;
  return r === 0 ? loan / n : (loan * r * (1 + r) ** n) / ((1 + r) ** n - 1);
}

export interface BuyingPlan {
  depositPct: number;
  years: number;
  rate: number;
  young: boolean;
}

export const DEFAULT_PLAN: BuyingPlan = {
  depositPct: 20, years: 30, rate: DEFAULT_RATE, young: false,
};

export function costOfBuying(price: number, plan: BuyingPlan) {
  const taxRate = transferTaxRate(price, plan.young);
  const tax = (price * taxRate) / 100;
  const deposit = (price * plan.depositPct) / 100;
  const loan = price - deposit;
  const monthly = monthlyPayment(loan, plan.rate, plan.years);
  return {
    taxRate, tax, fees: FEES_TOTAL, deposit, loan, monthly,
    cash: deposit + tax + FEES_TOTAL,
    interest: Math.max(0, monthly * plan.years * 12 - loan),
    incomeNeeded: monthly / MAX_INCOME_SHARE,
  };
}
