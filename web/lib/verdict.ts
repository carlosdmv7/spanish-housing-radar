import type { Listing, Tier, Town } from "./types";

/** Asking price against similar homes: −0.12 = 12% less. */
export const gap = (l: Listing) => l.ppsqm / l.expected_ppsqm - 1;

/** The gap as shown, in whole %. Halves go away from zero, or −24.5 reads 25 and counts as 24. */
export const gapPct = (l: Listing) => Math.sign(gap(l)) * Math.round(Math.abs(gap(l) * 100));

/** Everything that reads "35% less", so the figure and the group agree. */
export const TOO_CHEAP = -35;
/**
 * So far below similar homes that the advert is probably leaving something out. About
 * one sale in twenty; kept apart from the ranking instead of leading it (ADR-0020).
 */
export const tooCheap = (l: Listing) => !l.encumbrance && gapPct(l) <= TOO_CHEAP;

/** Compared with a whole city or comarca: a cheap area then looks like a bargain. */
export const isWide = (l: Listing) => l.level === "city" || l.level === "comarca";

/** From these percentages off similar homes on, in either direction (ADR-0022). */
export const BANDS = { some: 8, much: 25 };

/**
 * The words for the gap, from the same rounded figure shown beside them: two homes
 * "32% less" never get different labels. A wide comparison never earns "very".
 */
export function tierOf(l: Listing): Tier {
  const pct = gapPct(l);
  const much = Math.abs(pct) >= BANDS.much && !isWide(l);
  if (Math.abs(pct) < BANDS.some) return "fair";
  if (pct < 0) return much ? "great_deal" : "good_deal";
  return much ? "very_overpriced" : "overpriced";
}

export const expectedPrice = (l: Listing) => l.expected_ppsqm * l.sqm;

export interface Step {
  key: "size" | "condition" | "lift" | "garage" | "rest";
  /** Euros per m² this attribute adds to or takes from the area's price. */
  eur: number;
}

/**
 * From the area's €/m² to this home's, one attribute at a time. The effects are
 * logs and multiply, so each step is taken on the price so far; "rest" is what the
 * warehouse's cap (ADR-0016) trimmed, so the steps always end on expected_ppsqm.
 */
export function steps(l: Listing): Step[] {
  let level = l.area_ppsqm;
  const out: Step[] = [];
  for (const key of ["size", "condition", "lift", "garage"] as const) {
    const effect = l[`${key}_effect`] ?? 0;
    const next = level * Math.exp(effect);
    // Under 1 €/m² is the "not renovated, no garage" centring, not information.
    if (Math.abs(next - level) >= 1) out.push({ key, eur: next - level });
    level = next;
  }
  const rest = l.expected_ppsqm - level;
  if (Math.abs(rest) >= 5) out.push({ key: "rest", eur: rest });
  return out;
}

function sameArea(a: Listing, b: Listing): boolean {
  switch (a.level) {
    case "neighbourhood": return a.town === b.town && a.barrio === b.barrio;
    case "district": return a.town === b.town && a.district === b.district;
    case "comarca": return a.comarca === b.comarca;
    default: return a.town === b.town;
  }
}

/** The homes the comparison area is made of, this one left out. */
export function peers(l: Listing, all: Listing[]): Listing[] {
  return all.filter((o) =>
    o.id !== l.id && o.op === l.op && o.type === l.type && !o.encumbrance && sameArea(l, o));
}

/** Peers closest in size first; beyond ±35% a home is not a useful comparison. */
export function comparables(l: Listing, all: Listing[], n = 6): Listing[] {
  const distance = (o: Listing) => Math.abs(Math.log(o.sqm / l.sqm));
  return peers(l, all)
    .filter((o) => distance(o) <= Math.log(1.35))
    .sort((a, b) => distance(a) - distance(b))
    .slice(0, n);
}

export function median(values: number[]): number | undefined {
  if (!values.length) return undefined;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1]! + s[mid]!) / 2;
}

/** What each area usually asks per m²: the same figure a home's page starts from. */
export function areaPrices(all: Listing[], op: Listing["op"], type: Listing["type"]) {
  const found = new Map<string, number[]>();
  for (const l of all) {
    if (l.op === op && l.type === type) found.set(l.area, [...(found.get(l.area) ?? []), l.area_ppsqm]);
  }
  return new Map([...found].map(([area, v]) => [area, median(v)!]));
}

/** What renting something this size costs nearby; undefined without enough data. */
export function rentEstimate(l: Listing, all: Listing[], min = 8) {
  const rents = all.filter((o) => o.op === "rent" && o.type === l.type && o.town === l.town);
  const near = rents.filter((o) => o.district && o.district === l.district);
  const pool = near.length >= min ? near : rents;
  if (pool.length < min) return undefined;
  return { monthly: median(pool.map((o) => o.ppsqm))! * l.sqm, homes: pool.length,
           scope: pool === near ? "district" as const : "city" as const };
}

/**
 * A rough rent for a flat in a town, where no rentals are read: what similar flats ask
 * there, times the yearly rent València's flats bring for each euro they cost. Houses
 * are left out, as too few are for rent to know their ratio.
 */
export function rentFromPrice(l: Listing, all: Listing[], min = 8) {
  if (l.type !== "apartment") return undefined;
  const flats = (op: Listing["op"]) => all.filter((o) => o.op === op && o.type === "apartment" && o.town === "valència" && !o.encumbrance).map((o) => o.ppsqm);
  const rents = flats("rent"), prices = flats("sale");
  if (rents.length < min || prices.length < min) return undefined;
  const yearly = (median(rents)! * 12) / median(prices)!;
  return { monthly: (expectedPrice(l) * yearly) / 12, yearly };
}

/** What tenants in a town already pay for a home this size: median and middle half. */
export function officialRent(l: Pick<Listing, "type" | "sqm">, place?: Partial<Town>) {
  if (!place || l.type === "other") return undefined;
  const k = l.type === "house" ? "house" : "flat";
  const monthly = (v?: number) => v && Math.round((v * l.sqm) / 10) * 10;
  const mid = monthly(place[`official_rent_${k}_ppsqm`]);
  const low = monthly(place[`official_rent_${k}_ppsqm_p25`]), high = monthly(place[`official_rent_${k}_ppsqm_p75`]);
  return mid && low && high && place.official_rent_year ? { mid, low, high, year: place.official_rent_year } : undefined;
}
