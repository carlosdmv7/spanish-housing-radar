import type { Listing } from "./types";

/** Asking price against similar homes: −0.12 = 12% less. */
export const gap = (l: Listing) => l.ppsqm / l.expected_ppsqm - 1;

/** Everything that reads "35% less" once rounded, so the figure and the group agree. */
export const TOO_CHEAP = -0.345;
/**
 * So far below similar homes that the advert is probably leaving something out. About
 * one sale in twenty; kept apart from the ranking instead of leading it (ADR-0020).
 */
export const tooCheap = (l: Listing) => !l.encumbrance && gap(l) < TOO_CHEAP;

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
