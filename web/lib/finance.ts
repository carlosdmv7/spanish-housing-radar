/**
 * What buying in the Comunitat Valenciana costs. finance.cases.json and
 * rent.cases.json hold answers worked out by a separate Python version, now retired
 * (ADR-0021), so the tests do not check this code against itself.
 */
export const DEFAULT_RATE = 3.0;
export const MAX_INCOME_SHARE = 0.35;

/** Art. 13, Ley 13/1997 of the Generalitat, read in the BOE's text on 2026-12-25. */
const GENERAL = 9;
const UPPER = { rate: 11, above: 1_000_000 };
/** First home, under 35, taxable income within €30,000 (€47,000 in a joint return). */
const YOUNG = { rate: 6, upTo: 180_000, rateAbove: 8 };

/** Midpoints of the ranges published for 2026, in euros: notary 600–1,200, registry 400–650, agency 300–400, appraisal 250–600. */
export const FEES = { notary: 900, registry: 525, agency: 350, appraisal: 425 };
const FEES_TOTAL = Object.values(FEES).reduce((a, b) => a + b, 0);

/** What an agency usually asks a buyer it charges, in % of the price, and the VAT on it (read 2026-12-29). */
export const AGENCY = { usual: 3, vat: 21 };
/** Its fee with VAT. It is not in the asking price, and the tax is not charged on it. */
export const agencyFee = (price: number, pct: number) => (price * pct * (1 + AGENCY.vat / 100)) / 100;

/**
 * Euros a month an owner pays on top of the loan. Rough national averages from
 * Idealista's and Fotocasa's cost guides (read 2026-12-25): community €105, property
 * tax €48, insurance €20, and repairs of €800 a year in a flat, €1,500 in a house.
 */
export const UPKEEP = { flat: 240, house: 190 };

/**
 * What selling takes off the price, in %: an agency asks 3–5% plus VAT (Idealista's
 * guide, read 2026-12-27). Taxes on the gain depend on the seller, so they are left out.
 */
export const SELLING = 5;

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
  /** How many years you expect to live there. */
  stay: number;
  /** Yearly return on savings that do not go into a home, in %. */
  investPct: number;
  /** Yearly growth of house prices, rents and upkeep, in %. */
  growthPct: number;
  discounts: Discount[];
  /** What this home's agency charges the buyer, in % before VAT. Never remembered: it is not the same in the next one. */
  agencyPct?: number;
}

/** A cut in the interest rate in exchange for a product the bank sells you. */
export interface Discount {
  kind: "salary" | "home" | "life" | "pension" | "card";
  on: boolean;
  /** Percentage points off the rate. */
  cut: number;
  /** Euros a year the product costs. */
  cost: number;
}

/** Examples to be replaced with the bank's offer; only the free ones start ticked. */
export const DEFAULT_DISCOUNTS: Discount[] = [
  { kind: "salary", on: true, cut: 0.3, cost: 0 },
  { kind: "home", on: false, cut: 0.1, cost: 250 },
  { kind: "life", on: false, cut: 0.2, cost: 350 },
  { kind: "pension", on: false, cut: 0.1, cost: 0 },
  { kind: "card", on: true, cut: 0.05, cost: 0 },
];

export const DEFAULT_PLAN: BuyingPlan = {
  depositPct: 20, years: 30, rate: DEFAULT_RATE, young: false, bankPct: 80,
  stay: 10, investPct: 7, growthPct: 2, discounts: DEFAULT_DISCOUNTS,
};

type Terms = Pick<BuyingPlan, "depositPct" | "years" | "rate" | "young" | "agencyPct">;

export function costOfBuying(price: number, plan: Terms) {
  const taxRate = transferTaxRate(price, plan.young);
  const tax = (price * taxRate) / 100;
  const deposit = (price * plan.depositPct) / 100;
  const loan = price - deposit;
  const monthly = monthlyPayment(loan, plan.rate, plan.years);
  const agency = agencyFee(price, plan.agencyPct ?? 0);
  return {
    taxRate, tax, fees: FEES_TOTAL, agency, deposit, loan, monthly,
    cash: deposit + tax + FEES_TOTAL + agency,
    interest: monthly * plan.years * 12 - loan,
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
 * The dearest home you can buy: savings must cover tax, every fee and what the bank does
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
    // Tax and the agency's fee both grow with the price.
    const extra = transferTaxRate(Math.min(to, UPPER.above + 1), plan.young) / 100 + agencyFee(1, plan.agencyPct ?? 0);
    const bySavings = cash / (1 - plan.bankPct / 100 + extra);
    const byIncome = (cash + loan) / (1 + extra);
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

/** Years compared: the longest loan the sliders allow. */
export const HORIZON = 30;

export interface Outlook {
  /** Euros a month: the rent of a similar home, and what owning costs besides the loan. */
  rent: number;
  upkeep: number;
  investPct: number;
  growthPct: number;
  /** Taken off the home's value, as if it were sold that year. */
  sellPct?: number;
}

/** First and last year, both included. */
export type Stretch = [from: number, to: number];

/**
 * What you would have at the end of each year if you bought, or if you rented and
 * invested the deposit, tax and fees instead. Both spend the same every month: whoever
 * has the cheaper month invests what is left over. Tax and fees are gone for the buyer,
 * so they count once, as money the renter still has.
 */
export function buyOrRent(price: number, plan: Terms, o: Outlook) {
  const c = costOfBuying(price, plan);
  const r = plan.rate / 100 / 12;
  const gain = 1 + o.investPct / 100 / 12;
  const growth = 1 + o.growthPct / 100;
  let debt = c.loan, buyer = 0, renter = c.cash, rent = o.rent, upkeep = o.upkeep, value = price;
  const years = Array.from({ length: HORIZON }, (_, y) => {
    const payment = y < plan.years ? c.monthly : 0;
    for (let m = 0; m < 12; m++) {
      debt = Math.max(0, debt * (1 + r) - payment);
      const extra = payment + upkeep - rent;
      buyer = buyer * gain + Math.max(0, -extra);
      renter = renter * gain + Math.max(0, extra);
    }
    value *= growth;
    rent *= growth;
    upkeep *= growth;
    return { buy: value * (1 - (o.sellPct ?? 0) / 100) - debt + buyer, rent: renter };
  });
  // The last stretch in which buying is ahead. It can end: savings that grow faster
  // than prices may overtake again after many years.
  const to = years.findLastIndex((x) => x.buy >= x.rent);
  const before = years.slice(0, to + 1).findLastIndex((x) => x.buy < x.rent);
  return { years, wins: to < 0 ? undefined : [before + 2, to + 1] as Stretch };
}

/** What one product changes a month, given the others you have ticked. */
export function worthOf(d: Discount, loan: number, plan: Pick<Terms, "rate" | "years">, all: Discount[]) {
  const others = all.filter((x) => x.on && x.kind !== d.kind);
  return discounted(loan, plan, [...others, d]).net - discounted(loan, plan, others).net;
}

/** What the bank's discounts take off the payment each month, less what they cost. */
export function discounted(loan: number, plan: Pick<Terms, "rate" | "years">, chosen: Pick<Discount, "cut" | "cost">[]) {
  const rate = Math.max(0, plan.rate - chosen.reduce((a, d) => a + d.cut, 0));
  const saves = monthlyPayment(loan, plan.rate, plan.years) - monthlyPayment(loan, rate, plan.years);
  const costs = chosen.reduce((a, d) => a + d.cost, 0) / 12;
  return { rate, saves, costs, net: saves - costs };
}
