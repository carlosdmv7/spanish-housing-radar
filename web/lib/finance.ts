/**
 * What buying in the Comunitat Valenciana costs. A port of
 * app/components/purchase_costs.py and mortgage.py; lib/finance.cases.json holds
 * answers that both the Python and the TypeScript tests must reproduce.
 */
export const DEFAULT_RATE = 3.0;
export const MAX_INCOME_SHARE = 0.35;

/** Art. 13, Ley 13/1997 of the Generalitat, read in the BOE's text on 2026-12-25. */
const GENERAL = 9;
const UPPER = { rate: 11, above: 1_000_000 };
/** First home, under 35, taxable income within €30,000 (€47,000 in a joint return). */
const YOUNG = { rate: 6, upTo: 180_000, rateAbove: 8 };

/** Midpoints of the bands in purchase_costs.py. */
export const FEES = { notary: 900, registry: 525, agency: 350, appraisal: 425 };
const FEES_TOTAL = Object.values(FEES).reduce((a, b) => a + b, 0);

/**
 * Euros a month an owner pays on top of the loan. Rough national averages from
 * Idealista's and Fotocasa's cost guides (read 2026-12-25): community €105, property
 * tax €48, insurance €20, and repairs of €800 a year in a flat, €1,500 in a house.
 */
export const UPKEEP = { flat: 240, house: 190 };

export function transferTaxRate(value: number, young: boolean): number {
  if (value > UPPER.above) return UPPER.rate;
  if (young) return value <= YOUNG.upTo ? YOUNG.rate : YOUNG.rateAbove;
  return GENERAL;
}

/** What each euro a month pays off over the whole loan. */
const loanPerEuro = (annualRate: number, years: number) => {
  const n = years * 12;
  const r = annualRate / 100 / 12;
  return r === 0 ? n : (1 - (1 + r) ** -n) / r;
};

export function monthlyPayment(loan: number, annualRate: number, years: number): number {
  return loan <= 0 || years <= 0 ? 0 : loan / loanPerEuro(annualRate, years);
}

export interface BuyingPlan {
  depositPct: number;
  years: number;
  rate: number;
  young: boolean;
  /** Your own figures: kept in this browser, never in a link. */
  savings?: number;
  income?: number;
  debts?: number;
  /** Most of the price the bank will lend, in %. */
  bankPct: number;
}

export const DEFAULT_PLAN: BuyingPlan = {
  depositPct: 20, years: 30, rate: DEFAULT_RATE, young: false, bankPct: 80,
};

type Terms = Pick<BuyingPlan, "depositPct" | "years" | "rate" | "young">;

export function costOfBuying(price: number, plan: Terms) {
  const taxRate = transferTaxRate(price, plan.young);
  const tax = (price * taxRate) / 100;
  const deposit = (price * plan.depositPct) / 100;
  const loan = price - deposit;
  const monthly = monthlyPayment(loan, plan.rate, plan.years);
  return {
    taxRate, tax, fees: FEES_TOTAL, deposit, loan, monthly,
    cash: deposit + tax + FEES_TOTAL,
    incomeNeeded: monthly / MAX_INCOME_SHARE,
  };
}

/** The tax when the state's reference value, not the price, is the higher of the two. */
export const taxOn = (value: number, young: boolean) => (value * transferTaxRate(value, young)) / 100;

export interface Budget {
  price: number;
  /** What to improve to go higher. */
  limit: "savings" | "income";
  /** The largest loan your income supports. */
  loan: number;
}

/**
 * The dearest home you can buy: savings must cover tax, fees and what the bank does
 * not lend, and the payment plus your other loans must stay under 35% of income.
 * The tax rate depends on the price, so each band is solved apart and the highest reached wins.
 */
export function budget(plan: BuyingPlan): Budget | undefined {
  const { savings, income, debts = 0 } = plan;
  if (!savings || !income) return undefined;
  const loan = Math.max(0, income * MAX_INCOME_SHARE - debts) * loanPerEuro(plan.rate, plan.years);
  const cash = savings - FEES_TOTAL;
  let best: Budget = { price: 0, limit: "savings", loan };
  for (const [from, to] of [[0, YOUNG.upTo], [YOUNG.upTo, UPPER.above], [UPPER.above, Infinity]] as const) {
    const tax = transferTaxRate(Math.min(to, UPPER.above + 1), plan.young) / 100;
    const bySavings = cash / (1 - plan.bankPct / 100 + tax);
    const byIncome = (cash + loan) / (1 + tax);
    const price = Math.min(bySavings, byIncome, to);
    const limit = bySavings <= byIncome ? "savings" as const : "income" as const;
    if (price > from) best = { price, limit, loan };
    // Stuck at the last band's edge: what counts is what falls short past it.
    else if (best.price === from) best = { ...best, limit };
  }
  return best;
}

/** Share of the price to put down so that both the bank and your income allow the loan. */
export const depositFor = (price: number, plan: BuyingPlan, b: Budget) =>
  Math.max(100 - plan.bankPct, ((price - b.loan) / price) * 100);
