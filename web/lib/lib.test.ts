import { afterEach, describe, expect, test, vi } from "vitest";
import filterCases from "./filters.cases.json";
import cases from "./finance.cases.json";
import rentCases from "./rent.cases.json";
import { budget, buyOrRent, costOfBuying, DEFAULT_PLAN, depositFor, discounted, HORIZON, DEFAULT_DISCOUNTS, worthOf } from "./finance";
import { DEFAULTS, parse, search, serialise, togglePlace } from "./filters";
import { formatters, placeName } from "./format";
import { decode } from "./saved";
import { asReference, certificatesOf, findPlots, findStreets, floodAt, floorNumber, needsReport, sizeFits, streetName, unitsOf } from "./registers";
import { quantileColour, RAMP } from "./scale";
import type { Listing } from "./types";
import { areaPrices, comparables, gap, gapPct, officialRent, rentEstimate, rentFromPrice, steps, tierOf, tooCheap } from "./verdict";

const home = (over: Partial<Listing> = {}): Listing => ({
  id: "1", area: "valència/russafa", url: "https://example.test/1", town: "valència",
  district: "l'eixample", barrio: "russafa", op: "sale", type: "apartment", price: 270_000, sqm: 90,
  rooms: 3, ppsqm: 3000, area_ppsqm: 3400, expected_ppsqm: 3400, level: "neighbourhood", comps: 20,
  adjusted: true, last_seen: "2026-12-21", ...over,
});
const TODAY = "2026-12-21";

test.each(cases)("buying costs match the worked answers: $price at $rate%, young=$young", ({ expect: want, ...plan }) => {
  const got = costOfBuying(plan.price, plan);
  expect(got.taxRate).toBe(want.taxRate);
  for (const k of ["tax", "fees", "cash", "monthly"] as const) expect(got[k]).toBeCloseTo(want[k], 1);
});

// Answers of the Python model this one replaced, which had no upkeep and stopped when
// the loan did. It let the renter go into debt instead of the buyer saving the
// difference, so the two agree on the gap and on the year, not on each figure.
test.each(rentCases.buyOrRent)("buy or rent matches the first model: $price, rent $rent, $investPct% against $growthPct%", (c) => {
  const { years } = buyOrRent(c.price, c, { ...c, upkeep: 0 });
  expect(years).toHaveLength(HORIZON);
  for (const [year, gap] of c.expect.gap as [number, number][]) {
    const at = years[year - 1]!;
    expect(Math.abs(at.buy - at.rent - gap)).toBeLessThan(15);
  }
  const behind = years.slice(0, c.expect.within).findLastIndex((x) => x.buy < x.rent);
  expect(behind + 1 < c.expect.within ? behind + 2 : null).toBe(c.expect.from);
});
test("a town's rent is guessed from València's rents and prices, for flats only", () => {
  const all = Array.from({ length: 8 }, (_, i) => [home({ id: `s${i}`, ppsqm: 3000 }), home({ id: `r${i}`, op: "rent", ppsqm: 15 })]).flat();
  const flat = home({ town: "paterna", area: "paterna", sqm: 100, expected_ppsqm: 2000 });
  expect(rentFromPrice(flat, all)!.yearly).toBeCloseTo(0.06);
  expect(rentFromPrice(flat, all)!.monthly).toBeCloseTo(1000);
  expect(rentFromPrice({ ...flat, type: "house" }, all)).toBeUndefined();
  expect(rentFromPrice(flat, all.slice(2))).toBeUndefined();
});
test("owning's other costs push the year back, and nobody ends up below zero", () => {
  const o = { rent: 1100, investPct: 7, growthPct: 2 };
  const free = buyOrRent(250_000, DEFAULT_PLAN, { ...o, upkeep: 0 }), real = buyOrRent(250_000, DEFAULT_PLAN, { ...o, upkeep: 240 });
  expect(real.wins![0]).toBeGreaterThan(free.wins![0]);
  expect(Math.min(...real.years.flatMap((y) => [y.buy, y.rent]))).toBeGreaterThan(0);
  expect(buyOrRent(250_000, DEFAULT_PLAN, { ...o, upkeep: 240, growthPct: -3 }).wins).toBeUndefined();
});
test("selling costs come off what the home leaves, every year", () => {
  const o = { rent: 1100, upkeep: 240, investPct: 7, growthPct: 2 };
  const free = buyOrRent(250_000, DEFAULT_PLAN, o), sold = buyOrRent(250_000, DEFAULT_PLAN, { ...o, sellPct: 5 });
  expect(free.years[9]!.buy - sold.years[9]!.buy).toBeCloseTo(250_000 * 1.02 ** 10 * 0.05, 4);
  expect(sold.years[9]!.rent).toBe(free.years[9]!.rent);
  expect(sold.wins![0]).toBeGreaterThan(free.wins![0]);
});
test("when savings overtake again, the verdict gives both ends", () => {
  const { years, wins } = buyOrRent(350_000, DEFAULT_PLAN, { rent: 1310, upkeep: 240, investPct: 7, growthPct: 2 });
  expect(wins).toEqual([10, 23]);
  years.forEach((y, i) => expect(y.buy >= y.rent).toBe(i + 1 >= 10 && i + 1 <= 23));
});
test("a paid product is judged on its own, not behind the free ones", () => {
  const all = DEFAULT_DISCOUNTS.map((d) => ({ ...d, on: true }));
  const of = (kind: string) => worthOf(all.find((d) => d.kind === kind)!, 160_000, DEFAULT_PLAN, all);
  expect(of("salary")).toBeGreaterThan(20);
  expect(of("home")).toBeLessThan(-10);
  expect(of("life")).toBeLessThan(-10);
});
test("a change never reads as plus or minus zero", () => {
  const f = formatters("en");
  expect([f.signedOne(-0.04), f.signedOne(0), f.signedOne(-1.2), f.signedOne(8.1)]).toEqual(["0%", "0%", "−1.2%", "+8.1%"]);
});
test("money never reads as minus zero", () => {
  expect(formatters("en").eur(-0.4)).toBe("€0");
  expect(formatters("en").eur(-14_000)).toBe("-€14,000");
  expect(formatters("es").eur(-14_000)).toBe("-14.000 €");
});
test.each(rentCases.discounts)("bank discounts match the first model: $loan at $rate%", ({ loan, chosen, expect: want, ...plan }) => {
  const got = discounted(loan, plan, chosen);
  for (const k of ["rate", "saves", "costs", "net"] as const) expect(Math.abs(got[k] - want[k])).toBeLessThan(0.02);
});

// orchestration/alert.py reads the same links, so it must pick the same homes.
test.each(filterCases.cases)("a link picks the same homes as the weekly alert: '$search'", ({ search: link, ids }) => {
  const homes = filterCases.homes.map((h) => home({
    lift: undefined, barrio: undefined, area: h.barrio ? `${h.town}/${h.barrio}` : h.town, ...(h as Partial<Listing>),
  }));
  const { results } = search(homes, parse(link), filterCases.last_seen);
  expect(results.map((l) => l.id).sort()).toEqual([...ids].sort());
});

describe("filters", () => {
  test("survive a round trip through the address bar", () => {
    const f = { ...DEFAULTS, op: "rent" as const, areas: ["valència/russafa", "l'eliana"], maxPrice: 900,
                minRooms: 2, minSqm: 60, type: "house" as const, lift: true, ready: true, seen: 30 as const, sort: "price" as const };
    expect(parse(serialise(f))).toEqual(f);
    expect(serialise(DEFAULTS)).toBe("");
  });
  test("ignore nonsense in a hand-edited link", () => {
    expect(parse("?op=steal&max=abc&rooms=-3&type=castle&sort=luck")).toEqual(DEFAULTS);
  });
  test("hide occupied homes and stale adverts by default", () => {
    const all = [home(), home({ id: "2", encumbrance: "occupied" }), home({ id: "3", last_seen: "2026-11-01" })];
    expect(search(all, DEFAULTS, TODAY).results.map((l) => l.id)).toEqual(["1"]);
    expect(search(all, { ...DEFAULTS, seen: 60 }, TODAY).results.map((l) => l.id)).toEqual(["1", "3"]);
  });
  test("a town covers its barrios, a barrio only itself", () => {
    const all = [home(), home({ id: "2", area: "valència/benimaclet" }), home({ id: "3", area: "paterna", town: "paterna" })];
    const ids = (areas: string[]) => search(all, { ...DEFAULTS, areas }, TODAY).results.map((l) => l.id);
    expect(ids(["valència"])).toEqual(["1", "2"]);
    expect(ids(["valència/russafa", "paterna"])).toEqual(["1", "3"]);
    // The map still counts homes in the areas not chosen.
    expect(search(all, { ...DEFAULTS, areas: ["paterna"] }, TODAY).homes).toHaveLength(3);
  });
  test("a narrower place replaces the wider one that held it, and back", () => {
    expect(togglePlace([], "towns")).toEqual(["towns"]);
    expect(togglePlace(["towns"], "paterna")).toEqual(["paterna"]);
    expect(togglePlace(["paterna", "valència/russafa"], "towns")).toEqual(["valència/russafa", "towns"]);
    expect(togglePlace(["valència", "paterna"], "valència/russafa")).toEqual(["paterna", "valència/russafa"]);
    expect(togglePlace(["valència/russafa", "paterna"], "valència")).toEqual(["paterna", "valència"]);
    expect(togglePlace(["towns"], "valència")).toEqual(["towns", "valència"]);
    expect(togglePlace(["paterna"], "paterna")).toEqual([]);
  });
  test("weak verdicts never lead the list, however good they look", () => {
    const all = [
      home({ id: "few", ppsqm: 2400, few_comps: true }), home({ id: "tenant", ppsqm: 2410, encumbrance: "tenanted" }),
      home({ id: "wide", ppsqm: 2420, level: "city" }),
      home({ id: "studio", ppsqm: 2430, type: "other", adjusted: undefined }), home({ id: "solid" }),
      home({ id: "odd", ppsqm: 1500 }),
    ];
    const ids = search(all, DEFAULTS, TODAY).results.map((l) => l.id);
    expect(ids[0]).toBe("solid");
    // Explore.tsx cuts the list here: too cheap to believe must be the tail.
    expect(ids.at(-1)).toBe("odd");
  });
});

describe("budget", () => {
  const plan = { ...DEFAULT_PLAN, savings: 60_000, income: 2_400 };
  /** The rule itself: enough cash on the day, and a payment under 35% of income. */
  const canBuy = (price: number, p: typeof plan & { debts?: number }) => {
    const b = budget(p)!;
    const c = costOfBuying(price, { ...p, depositPct: depositFor(price, p, b) });
    return c.cash <= p.savings + 0.01 && c.monthly + (p.debts ?? 0) <= p.income * 0.35 + 0.01;
  };
  test.each([
    ["savings", plan], ["income", { ...plan, savings: 150_000 }], ["income", { ...plan, debts: 400 }],
    ["savings", { ...plan, savings: 30_000 }], ["savings", { ...plan, young: true }],
    ["income", { ...plan, savings: 60_000, bankPct: 95 }], ["income", { ...plan, savings: 900_000, income: 9_000 }],
  ])("is the most you can pay, limited by %s: %o", (limit, p) => {
    const b = budget(p)!;
    expect(b.limit).toBe(limit);
    expect(canBuy(b.price, p)).toBe(true);
    expect(canBuy(b.price + 500, p)).toBe(false);
  });
  test("stops where a euro more would jump to the next tax rate", () => {
    // Under 35: enough for €180,000 at 6%, not for €180,001 at 8%.
    const p = { ...plan, savings: 50_000, young: true };
    expect(budget(p)!.price).toBe(180_000);
    expect(canBuy(180_000, p)).toBe(true);
    expect(canBuy(180_001, p)).toBe(false);
    // Income binds below the edge, but only savings keep this buyer from crossing it.
    const q = { ...plan, savings: 51_200, income: 1_734, young: true };
    expect(budget(q)).toMatchObject({ price: 180_000, limit: "savings" });
    expect(budget({ ...q, income: 3_000 })!.price).toBe(180_000);
    expect(budget({ ...q, savings: 60_000 })!.price).toBeGreaterThan(180_000);
  });
  test("needs both figures, and says zero when the fees are out of reach", () => {
    expect(budget({ ...plan, income: undefined })).toBeUndefined();
    expect(budget({ ...plan, savings: 2_000 })).toMatchObject({ price: 0, limit: "savings" });
    // No room for a loan: what the savings buy outright.
    expect(budget({ ...plan, debts: 5_000 })!.price).toBeCloseTo((60_000 - 2_200) / 1.09, 6);
  });
});

describe("verdict", () => {
  const off = (pct: number, over: Partial<Listing> = {}) => home({ expected_ppsqm: 1000, ppsqm: 1000 + pct * 10, ...over });
  test.each([
    [-32, "great_deal"], [-25, "great_deal"], [-24.5, "great_deal"], [-24, "good_deal"], [-8, "good_deal"], [-7.4, "fair"], [0, "fair"],
    [7, "fair"], [8, "overpriced"], [24, "overpriced"], [25, "very_overpriced"],
  ])("%d% off similar homes always reads %s", (pct, tier) => expect(tierOf(off(pct))).toBe(tier));
  test("the sentence, the label and the group read the same figure", () => {
    const f = formatters("en");
    for (let ppsqm = 500; ppsqm <= 1500; ppsqm++) {
      const l = home({ ppsqm, expected_ppsqm: 1000 });
      const shown = Math.abs(gapPct(l));
      expect(f.pct(gapPct(l) / 100)).toBe(`${shown}%`);
      expect(tierOf(l) === "fair").toBe(shown < 8);
      expect(tooCheap(l)).toBe(ppsqm < 1000 && shown >= 35);
    }
  });
  test("a comparison with a whole city or comarca never earns the strong labels", () => {
    expect(tierOf(off(-32, { level: "city" }))).toBe("good_deal");
    expect(tierOf(off(40, { level: "comarca" }))).toBe("overpriced");
  });
  test("official rents scale with the home, and need all three figures", () => {
    const place = { official_rent_year: 2024, official_rent_flat_ppsqm: 6.6, official_rent_flat_ppsqm_p25: 5.2, official_rent_flat_ppsqm_p75: 8.4 };
    expect(officialRent({ type: "apartment", sqm: 90 }, place)).toEqual({ mid: 590, low: 470, high: 760, year: 2024 });
    expect(officialRent({ type: "house", sqm: 90 }, place)).toBeUndefined();
    expect(officialRent({ type: "apartment", sqm: 90 }, { official_rent_year: 2024, official_rent_flat_ppsqm: 6.6 })).toBeUndefined();
  });
  test("an area's usual price is per kind of home, and rentals stay out", () => {
    const all = [home(), home({ id: "2", type: "house", area_ppsqm: 900 }), home({ id: "3", op: "rent", area_ppsqm: 15 })];
    expect([...areaPrices(all, "sale", "apartment")]).toEqual([["valència/russafa", 3400]]);
  });
  test("the steps add up to the expected price", () => {
    const l = home({ size_effect: 0.05, lift_effect: -0.1, garage_effect: 0.09, expected_ppsqm: 3400 * Math.exp(0.04) });
    const total = l.area_ppsqm + steps(l).reduce((a, s) => a + s.eur, 0);
    expect(total).toBeCloseTo(l.expected_ppsqm, 6);
    expect(steps(l).map((s) => s.key)).toEqual(["size", "lift", "garage"]);
  });
  test("a capped adjustment is shown as its own step", () => {
    const l = home({ size_effect: -0.8, expected_ppsqm: 3400 * Math.exp(-0.5) });
    expect(steps(l).at(-1)!.key).toBe("rest");
    expect(l.area_ppsqm + steps(l).reduce((a, s) => a + s.eur, 0)).toBeCloseTo(l.expected_ppsqm, 6);
  });
  test("gap is negative when the home asks less", () => {
    expect(gap(home({ ppsqm: 3000, expected_ppsqm: 4000 }))).toBeCloseTo(-0.25);
  });
  test("comparables stay in the comparison area and near in size", () => {
    const all = [home(), home({ id: "near", sqm: 95 }), home({ id: "big", sqm: 200 }),
                 home({ id: "other barrio", barrio: "benimaclet" }), home({ id: "rent", op: "rent" })];
    expect(comparables(home(), all).map((l) => l.id)).toEqual(["near"]);
  });
  test("no rent figure without enough rentals", () => {
    const rents = Array.from({ length: 7 }, (_, i) => home({ id: `r${i}`, op: "rent", ppsqm: 15 }));
    expect(rentEstimate(home(), rents)).toBeUndefined();
    expect(rentEstimate(home(), [...rents, home({ id: "r8", op: "rent", ppsqm: 15 })])!.monthly).toBe(1350);
  });
});

test("place names keep Valencian articles and elisions", () => {
  expect(placeName("la pobla de vallbona")).toBe("La Pobla de Vallbona");
  expect(placeName("l'eliana")).toBe("L'Eliana");
  expect(placeName("platja de l'arenal")).toBe("Platja de l'Arenal");
});

test("money reads the way each language writes it", () => {
  expect(formatters("es").eur(1234567).replace(/\s/g, " ")).toBe("1.234.567 €");
  expect(formatters("en").eur(9500)).toBe("€9,500");
  expect(formatters("en").signedEur(-120)).toBe("−€120");
});

test("colour ranks values and survives one extreme", () => {
  const c = quantileColour([1, 2, 3, 4, 1000]);
  expect(c(1)).toBe(RAMP[0]);
  expect(c(1000)).toBe(RAMP.at(-1));
  expect(c(3)).toBe(RAMP[2]);
});

test("a corrupt watchlist reads as empty instead of breaking the page", () => {
  expect(decode("{oops")).toEqual({});
  expect(decode("[1,2]")).toEqual({});
  expect(decode(null)).toEqual({});
});

test("the agency's fee, with VAT, is money you need and not part of the loan or the tax", () => {
  const without = costOfBuying(200_000, DEFAULT_PLAN), paid = costOfBuying(200_000, { ...DEFAULT_PLAN, agencyPct: 3 });
  expect(paid.agency).toBeCloseTo(7_260);
  expect(paid.cash - without.cash).toBeCloseTo(7_260);
  expect([paid.tax, paid.loan, paid.monthly]).toEqual([without.tax, without.loan, without.monthly]);
});
test.each([{ savings: 60_000, income: 9_000 }, { savings: 150_000, income: 1_500 }])("a budget that pays the agency still adds up: %o", (mine) => {
  const plan = { ...DEFAULT_PLAN, ...mine, agencyPct: 4 };
  const b = budget(plan)!;
  expect(b.price).toBeLessThan(budget({ ...plan, agencyPct: 0 })!.price);
  const c = costOfBuying(b.price, { ...plan, depositPct: depositFor(b.price, plan, b) });
  expect(c.cash).toBeCloseTo(mine.savings, 0);
});

describe("public registers", () => {
  afterEach(() => vi.unstubAllGlobals());
  const answers = (...bodies: unknown[]) => {
    const asked: URL[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(new URL(url));
      const body = bodies.shift();
      return new Response(typeof body === "string" ? body : JSON.stringify(body));
    });
    return asked;
  };
  const rc = (car: string) => ({ pc1: "0000001", pc2: "YJ0000A", car, cc1: "A", cc2: "B" });
  const raw = (car: string, es: string, pt: string, pu: string, sfc: string) => ({
    rc: rc(car), dt: { locs: { lous: { lourb: { loint: { es, pt, pu } } } } }, debi: { luso: "Residencial", sfc, ant: "1970" },
  });

  test.each([["Calle Colón", "COLON"], ["C/ de la Paz", "PAZ"], ["Avda. del Puerto", "PUERTO"], ["Clavel", "CLAVEL"], ["Plata", "PLATA"], ["carrer d’Ausiàs March", "AUSIAS MARCH"], ["Carrer de l'Alcalde Reig", "ALCALDE REIG"], ["Avenida Blasco Ibáñez", "BLASCO IBAÑEZ"], ["Plaza de España", "ESPAÑA"], ["Camino", "CAMINO"]])(
    "%s is looked up as %s", (typed, want) => expect(streetName(typed)).toBe(want));
  test("a cadastral reference is told from a street", () => {
    expect(asReference("6843303 YJ2764D 0002 EP")).toBe("6843303YJ2764D0002EP");
    expect(asReference("6843303yj2764d")).toBe("6843303YJ2764D");
    expect(asReference("Calle Dolores Marqués")).toBeUndefined();
    expect(asReference("Constitucional")).toBeUndefined();
    expect(asReference("Calle 25 de Abril")).toBeUndefined();
  });
  test("a street typed without its ñ is still found", async () => {
    const none = { r: { lerr: { err: [{ cod: "10" }] } } };
    const asked = answers(none, { r: { callejero: { calle: ["ESPAÑA", "ESPADA", "COLONIA ESPAÑOLA"].map((nv) => ({ dir: { tv: "PZ", nv } })) } } });
    expect(await findStreets("valència", "Plaza Espana")).toEqual([{ type: "PZ", name: "ESPAÑA" }]);
    expect(asked.map((u) => u.searchParams.get("NomVia"))).toEqual(["ESPANA", "ESPA"]);
  });
  test("the exact street wins over the ones that contain its name", async () => {
    const calle = ["MAJOR", "MONTMAJOR"].map((nv) => ({ dir: { tv: "CL", nv } }));
    const asked = answers({ r: { callejero: { calle } } }, { r: { callejero: { calle } } });
    expect(await findStreets("puçol", "Carrer Major")).toEqual([{ type: "CL", name: "MAJOR" }]);
    expect(asked[0]!.searchParams.get("Municipio")).toBe("PUÇOL");
    expect(await findStreets("puçol", "ajo")).toHaveLength(2);
  });
  test("no match is an answer, and any other error is not", async () => {
    answers({ r: { lerr: { err: [{ cod: "10" }] } } }, { r: { lerr: [{ cod: "99" }] } });
    expect(await findStreets("paterna", "xyz")).toEqual([]);
    await expect(findStreets("paterna", "xyz")).rejects.toThrow();
  });
  test("a missing number offers its neighbours, each plot once", async () => {
    const pc = { pc1: "0000001", pc2: "YJ0000A" };
    answers({ r: { nump: [{ pc, num: { pnp: "15", plp: " " } }, { pc, num: { pnp: "15" } }], lerr: { err: [{ cod: "43" }] } } });
    expect(await findPlots("paterna", { type: "CL", name: "MAJOR" }, "16")).toEqual({ near: true, plots: [{ ref: "0000001YJ0000A", number: "15" }] });
  });
  test("a building and a lone house arrive in different shapes", async () => {
    const lone = raw("0001", "T", "OD", "OS", "180");
    answers({ r: { lrcdnp: { rcdnp: [raw("0001", "1", "01", "02", "82")] } } }, { r: { bico: { bi: { idbi: { rc: lone.rc }, dt: lone.dt, debi: lone.debi } } } });
    expect(await unitsOf("x")).toEqual([{ ref: "0000001YJ0000A0001AB", stair: "1", floor: "01", door: "02", home: true, use: "Residencial", sqm: 82, year: 1970 }]);
    expect(await unitsOf("x")).toMatchObject([{ sqm: 180, floor: undefined, door: undefined }]);
  });
  test("only the latest certificate of each home counts, and only web links are kept", async () => {
    const cert = (letter: string, until: string, url: string) => ({ properties: { cer_concalificacion: letter, validohasta: until, ref_referencia: "A", url_castellano: url } });
    answers({ features: [cert("G", "01/03/2024", "https://x.test"), cert("D", "28/02/2034", "javascript:alert(1)")] });
    expect(await certificatesOf("x")).toEqual([{ ref: "A", letter: "D", until: "2034-02-28", url: "" }]);
  });
  test("the worst flood level on the spot counts; the map's own errors are not 'no risk'", async () => {
    const point = "<a><xcen>-0.4</xcen><ycen>39.5</ycen></a>";
    answers(point, { results: [{ layerId: 9 }, { layerId: 4 }, { layerId: 10 }] }, point, { results: [] }, point, { error: { code: 500 } }, "<a/>");
    expect(await floodAt("x")).toEqual({ level: 1, land: true });
    expect(await floodAt("x")).toEqual({ level: undefined, land: false });
    await expect(floodAt("x")).rejects.toThrow();
    await expect(floodAt("x")).rejects.toThrow();
  });
  test("floors, sizes and ages are read the way people say them", () => {
    expect(["00", "BJ", "01", "-1", "AT", undefined].map(floorNumber)).toEqual([0, 0, 1, -1, undefined, undefined]);
    expect([sizeFits(80, 89), sizeFits(80, 93), sizeFits(80, 67)]).toEqual([true, false, false]);
    expect([needsReport(1976, 2026), needsReport(1975, 2026)]).toEqual([false, true]);
  });
});
