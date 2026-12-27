import type { HomeType, Listing, Op } from "./types";
import { gap, isWide, tooCheap } from "./verdict";

export const SORTS = ["value", "price", "ppsqm", "newest"] as const;
export type Sort = (typeof SORTS)[number];

export interface Filters {
  op: Op;
  areas: string[];
  maxPrice?: number;
  minRooms?: number;
  minSqm?: number;
  type?: HomeType;
  lift: boolean;
  /** Hide homes that need work. */
  ready: boolean;
  exterior: boolean;
  /** Hide flats that say they are on the ground floor or below. */
  upper: boolean;
  /** Seen in the last this many days. */
  seen: Seen;
  sort: Sort;
}

/** One, two, four scrapes; and 60, all the warehouse keeps (ADR-0009). */
export const SEEN = [7, 14, 30, 60] as const;
export type Seen = (typeof SEEN)[number];
/** config.py's RECENT_DAYS and alert.py's default are the same number (ADR-0020). */
export const RECENT_DAYS: Seen = 14;
export const DEFAULTS: Filters = {
  op: "sale", areas: [], lift: false, ready: false, exterior: false, upper: false, seen: RECENT_DAYS, sort: "value",
};
/** Not a normal purchase: someone lives there, or it is not the whole ownership. */
const HIDDEN = new Set(["occupied", "bare_ownership", "auction"]);

const positive = (v: string | null) => {
  const n = Number(v);
  return v && Number.isFinite(n) && n > 0 ? n : undefined;
};

/** The address bar is the state, so any search can be shared or bookmarked. */
export function parse(search: string): Filters {
  const p = new URLSearchParams(search);
  const type = p.get("type");
  const sort = p.get("sort") as Sort;
  const seen = Number(p.get("seen")) as Seen;
  return {
    op: p.get("op") === "rent" ? "rent" : "sale",
    areas: p.getAll("in"),
    maxPrice: positive(p.get("max")),
    minRooms: positive(p.get("rooms")),
    minSqm: positive(p.get("sqm")),
    type: type === "apartment" || type === "house" || type === "other" ? type : undefined,
    lift: p.has("lift"),
    ready: p.has("ready"),
    exterior: p.has("ext"),
    upper: p.has("upper"),
    // "older" is how links made before December 2026 asked for everything.
    seen: SEEN.includes(seen) ? seen : p.has("older") ? 60 : RECENT_DAYS,
    sort: SORTS.includes(sort) ? sort : "value",
  };
}

export function serialise(f: Filters): string {
  const p = new URLSearchParams();
  if (f.op !== "sale") p.set("op", f.op);
  for (const a of f.areas) p.append("in", a);
  if (f.maxPrice) p.set("max", String(f.maxPrice));
  if (f.minRooms) p.set("rooms", String(f.minRooms));
  if (f.minSqm) p.set("sqm", String(f.minSqm));
  if (f.type) p.set("type", f.type);
  if (f.lift) p.set("lift", "1");
  if (f.ready) p.set("ready", "1");
  if (f.exterior) p.set("ext", "1");
  if (f.upper) p.set("upper", "1");
  if (f.seen !== RECENT_DAYS) p.set("seen", String(f.seen));
  if (f.sort !== "value") p.set("sort", f.sort);
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** Adds or removes a place. A narrower pick replaces the wider one that held it. */
export function togglePlace(chosen: string[], area: string): string[] {
  if (chosen.includes(area)) return chosen.filter((a) => a !== area);
  const inCity = (a: string) => a === CITY || a.startsWith(`${CITY}/`);
  const rest = chosen.filter((a) => area === TOWNS ? inCity(a)
    : area === CITY ? !inCity(a) : inCity(area) ? a !== CITY : a !== TOWNS);
  return [...rest, area];
}

export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** Every town, without the city: where most of the budget-minded search. */
export const TOWNS = "towns";
export const CITY = "valència";
/** "valència" stands for the whole city, "valència/russafa" for one barrio. */
export const inArea = (l: Listing, area: string) =>
  l.area === area || l.town === area || (area === TOWNS && l.town !== CITY);

/** Everything except the area, so the map can still count the areas not chosen. */
export function matchesHome(l: Listing, f: Filters, lastSeen: string): boolean {
  return l.op === f.op
    && !(l.encumbrance && HIDDEN.has(l.encumbrance))
    && (!f.maxPrice || l.price <= f.maxPrice)
    && (!f.minRooms || (l.rooms ?? 0) >= f.minRooms)
    && (!f.minSqm || l.sqm >= f.minSqm)
    && (!f.type || l.type === f.type)
    && (!f.lift || l.lift === true)
    && (!f.ready || l.condition !== "needs_work")
    && (!f.exterior || l.exterior === true)
    && (!f.upper || l.floor === undefined || l.floor > 0)
    && daysBetween(l.last_seen, lastSeen) <= f.seen;
}

/**
 * Verdicts that must not lead the list: few comparables, or a whole city or comarca of
 * them, a sale with someone inside, and studios for sale, which are not adjusted.
 */
export const shaky = (l: Listing) =>
  !!l.few_comps || isWide(l) || !!l.encumbrance || (l.op === "sale" && !l.adjusted);

/** Sound verdicts, then shaky ones, then those too cheap to be the whole story. */
const trust = (l: Listing) => (tooCheap(l) ? 2 : shaky(l) ? 1 : 0);

const ORDER: Record<Sort, (a: Listing, b: Listing) => number> = {
  value: (a, b) => trust(a) - trust(b) || gap(a) - gap(b),
  price: (a, b) => a.price - b.price,
  ppsqm: (a, b) => a.ppsqm - b.ppsqm,
  newest: (a, b) => (b.first_seen ?? "").localeCompare(a.first_seen ?? "") || gap(a) - gap(b),
};

export function search(all: Listing[], f: Filters, lastSeen: string) {
  const homes = all.filter((l) => matchesHome(l, f, lastSeen));
  const chosen = f.areas.length
    ? homes.filter((l) => f.areas.some((a) => inArea(l, a)))
    : homes;
  return { homes, results: chosen.sort(ORDER[f.sort]) };
}
