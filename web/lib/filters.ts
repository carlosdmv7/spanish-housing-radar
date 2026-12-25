import type { HomeType, Listing, Op } from "./types";
import { gap } from "./verdict";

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
  /** Include homes not seen for over RECENT_DAYS. */
  older: boolean;
  sort: Sort;
}

export const RECENT_DAYS = 30;
export const DEFAULTS: Filters = {
  op: "sale", areas: [], lift: false, ready: false, older: false, sort: "value",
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
  return {
    op: p.get("op") === "rent" ? "rent" : "sale",
    areas: p.getAll("in"),
    maxPrice: positive(p.get("max")),
    minRooms: positive(p.get("rooms")),
    minSqm: positive(p.get("sqm")),
    type: type === "apartment" || type === "house" || type === "other" ? type : undefined,
    lift: p.has("lift"),
    ready: p.has("ready"),
    older: p.has("older"),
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
  if (f.older) p.set("older", "1");
  if (f.sort !== "value") p.set("sort", f.sort);
  const s = p.toString();
  return s ? `?${s}` : "";
}

export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** "valència" stands for the whole city, "valència/russafa" for one barrio. */
export const inArea = (l: Listing, area: string) => l.area === area || l.town === area;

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
    && (f.older || daysBetween(l.last_seen, lastSeen) <= RECENT_DAYS);
}

/**
 * Verdicts that must not lead the list: few comparables, a sale with someone inside,
 * and studios for sale, which are compared with the area without any adjustment.
 */
export const shaky = (l: Listing) =>
  !!l.few_comps || !!l.encumbrance || (l.op === "sale" && !l.adjusted);

const ORDER: Record<Sort, (a: Listing, b: Listing) => number> = {
  value: (a, b) => Number(shaky(a)) - Number(shaky(b)) || b.score - a.score || gap(a) - gap(b),
  price: (a, b) => a.price - b.price,
  ppsqm: (a, b) => a.ppsqm - b.ppsqm,
  newest: (a, b) => (b.first_seen ?? "").localeCompare(a.first_seen ?? "") || b.score - a.score,
};

export function search(all: Listing[], f: Filters, lastSeen: string) {
  const homes = all.filter((l) => matchesHome(l, f, lastSeen));
  const chosen = f.areas.length
    ? homes.filter((l) => f.areas.some((a) => inArea(l, a)))
    : homes;
  return { homes, results: chosen.sort(ORDER[f.sort]) };
}
