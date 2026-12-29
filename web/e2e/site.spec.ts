import { expect, test, type Page } from "@playwright/test";
import type { Listing, Meta, Town } from "../lib/types";

/** Invented homes: real adverts never enter the repo. */
const home = (i: number, over: Partial<Listing> = {}): Listing => ({
  id: String(1000 + i), area: "paterna", town: "paterna", comarca: "horta nord",
  url: `https://example.test/${i}`, op: "sale", type: "apartment", price: 150_000 + i * 10_000,
  sqm: 90, rooms: 3, floor: 2, lift: true, ppsqm: Math.round((150_000 + i * 10_000) / 90),
  area_ppsqm: 2400, expected_ppsqm: 2500, size_effect: 0.041, level: "municipality", comps: 20,
  adjusted: true,
  first_seen: "2026-12-14", last_seen: "2026-12-21", ...over,
});
const LISTINGS = [
  ...Array.from({ length: 30 }, (_, i) => home(i)),
  home(40, { area: "valència/russafa", town: "valència", barrio: "russafa", district: "l'eixample", level: "neighbourhood" }),
  home(41, { op: "rent", price: 900, ppsqm: 10, area_ppsqm: 12, expected_ppsqm: 12, adjusted: undefined }),
  home(42, { encumbrance: "occupied", price: 40_000 }),
  home(43, { last_seen: "2026-11-01", price: 41_000 }),
  // Enough rentals in one town to suggest a rent there: 10 €/m².
  ...Array.from({ length: 8 }, (_, i) => home(70 + i, { op: "rent", price: 900, ppsqm: 10, area_ppsqm: 10, expected_ppsqm: 10, adjusted: undefined })),
];
const town = (municipality: string, over: Partial<Town> = {}): Town => ({
  municipality, lat: 39.5, lon: -0.44, km_to_valencia: 6.8, flood_share: 0.032, flood_share_severe: 0.03,
  rail_station: "Centre", rail_minutes: 17, rail_per_hour: 5, sale_listings: 30, sale_listings_recent: 20,
  flats: 25, flat_median_ppsqm: 2457, flat_median_price_eur: 239_950, houses: 0, low_sample_flag: false,
  population: 77_165, population_year: 2026, population_change_5y_pct: 8.1, homes_sold_12m: 850, homes_sold_per_1000: 11,
  official_rent_year: 2024, official_rent_flat_ppsqm: 6.6, official_rent_flat_ppsqm_p25: 5.2, official_rent_flat_ppsqm_p75: 8.4, official_rent_flat_eur: 600,
  income_year: 2024, net_income_per_household: 40_918, years_of_household_income: 5.9, ...over,
});
const META: Meta = {
  generated_at: "2026-12-25T10:00:00Z", last_seen: "2026-12-21", listings: LISTINGS.length,
  screened: { not_a_home: 9 }, market: { latest_period: "2026-09-30", hpi_yoy_second_hand: 12.9 },
  effects: [
    { property_type: "apartment", feature: "ln_size", effect: -0.33, listings: 400, listings_with_feature: 400, cv_r2: 0.25, fitted_on: "2026-12-25" },
    { property_type: "house", feature: "ln_size", effect: -0.2, listings: 200, listings_with_feature: 200, cv_r2: 0.16, fitted_on: "2026-12-25" },
  ],
};
const square = (x: number) => ({ type: "Polygon", coordinates: [[[x, 39.5], [x + 0.05, 39.5], [x + 0.05, 39.55], [x, 39.55], [x, 39.5]]] });
const shapes = (key: string, names: string[]) => ({
  type: "FeatureCollection",
  features: names.map((n, i) => ({ type: "Feature", properties: { [key]: n }, geometry: square(-0.5 + i * 0.06) })),
});
const FILES: Record<string, unknown> = {
  "listings.json": LISTINGS, "meta.json": META,
  "areas.json": { towns: [town("paterna"), town("bétera", { rail_minutes: undefined, flat_median_ppsqm: 1644, flats: 3, low_sample_flag: true, flood_share: 0.31 }),
    town("serra", { flats: 0, houses: 12, flat_median_ppsqm: undefined, flat_median_price_eur: undefined, years_of_household_income: undefined, low_sample_flag: true, house_median_ppsqm: 1900, house_low_sample_flag: false, population_change_5y_pct: 18.4, population: 3939 }), town("valència")], districts: [],
    trend: Array.from({ length: 20 }, (_, i) => ({ period: new Date(Date.UTC(2021, 12 + i * 3, 0)).toISOString().slice(0, 10), index: 80 + i * 2 })) },
  "towns.geojson": shapes("municipality", ["paterna", "bétera", "valència"]),
  "barrios.geojson": shapes("name", ["russafa"]),
};

let errors: string[];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/openfreemap|icv\.gva|ERR_FAILED/.test(m.text() + m.location().url)) errors.push(m.text()); });
  await page.route("**/data/*", (r) => r.fulfill({ json: FILES[new URL(r.request().url()).pathname.split("/").at(-1)!] }));
  // The basemap is someone else's server: the site must work without it.
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
});
test.afterEach(async ({ page }) => {
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

const card = (page: Page) => page.locator(".card");

test("filters narrow the list, live in the address and survive a reload", async ({ page }) => {
  await page.goto("es/");
  await expect(page.locator(".bar strong")).toHaveText("31 viviendas");
  await page.getByLabel("Precio máximo").selectOption("200000");
  await expect(page.locator(".bar strong")).toHaveText("6 viviendas");
  await expect(page).toHaveURL(/max=200000/);
  await page.reload();
  await expect(card(page)).toHaveCount(6);
  await page.getByRole("link", { name: "English" }).click();
  await expect(page).toHaveURL(/\/en\/\?max=200000/);
  await expect(page.locator(".bar strong")).toHaveText("6 homes");
});

test("old adverts are hidden until asked for", async ({ page }) => {
  await page.goto("es/");
  await expect(page.locator(".bar")).toContainText("vistas en las 2 últimas semanas");
  await page.getByRole("button", { name: "Más filtros" }).click();
  await page.getByLabel("Vistas en").selectOption("60");
  await expect(page.locator(".bar strong")).toHaveText("32 viviendas");
  await expect(page).toHaveURL(/seen=60/);
});

test("homes too cheap to believe are set apart, not ranked first", async ({ page }) => {
  const odd = home(50, { price: 90_000, ppsqm: 1000 });
  await page.route("**/data/listings.json", (r) => r.fulfill({ json: [...LISTINGS, odd] }));
  await page.goto("es/");
  await expect(page.locator(".bar strong")).toHaveText("32 viviendas");
  await expect(page.locator(".list > .card h3").first()).toContainText("150.000");
  const group = page.locator(".odd-homes");
  await expect(group.locator(".card")).toBeHidden();
  await group.getByText("1 vivienda es demasiado barata").click();
  await group.locator("h3 a").click();
  await expect(page.getByRole("heading", { name: "Demasiado barata: pregunta por qué" })).toBeVisible();
  // Coming back, the group is still open.
  await page.getByRole("link", { name: "Volver a viviendas" }).click();
  await expect(group.locator(".card")).toBeVisible();
  await group.getByText("1 vivienda es demasiado barata").click();
  // Alone in the list it opens by itself, and closes again when the rest come back.
  await page.getByLabel("Precio máximo").selectOption("100000");
  await expect(group.locator(".card")).toBeVisible();
  await page.getByLabel("Precio máximo").selectOption("");
  await expect(group.locator(".card")).toBeHidden();
  await page.getByLabel("Ordenar por").selectOption("price");
  await expect(group).toHaveCount(0);
  await expect(card(page).locator("h3").first()).toContainText("90.000");
});

test("savings and income become a maximum price, and never reach the address", async ({ page }) => {
  await page.goto("es/");
  await page.getByRole("button", { name: "¿Cuánto puedo pagar?" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Ver estas viviendas" })).toBeDisabled();
  await dialog.getByLabel("Ahorros").fill("50000");
  await dialog.getByLabel("Ingresos netos").fill("2400");
  await dialog.getByLabel("Menor de 35").check();
  await expect(dialog).toContainText("Hasta 180.000 €");
  await dialog.getByRole("button", { name: "Ver estas viviendas" }).click();
  await expect(page.locator(".bar strong")).toHaveText("4 viviendas");
  expect(new URL(page.url()).search).toBe("?max=180000");
  await card(page).first().locator("h3 a").click();
  await expect(page.locator(".costs")).toContainText("Dentro de tu presupuesto de 180.000 €");
  await expect(page.locator(".costs")).toContainText("(6 %)");
  // The payment never assumes a bigger loan than the bank gives.
  await page.getByText("Compararla con tus ahorros e ingresos").click();
  await page.getByLabel("El banco presta hasta").selectOption("70");
  await expect(page.locator(".costs")).toContainText("45.000 € de entrada");
});

test("a place can be picked by name and removed again", async ({ page }) => {
  await page.goto("es/");
  await page.getByRole("button", { name: /Dónde/ }).click();
  await page.getByRole("searchbox").fill("russ");
  await page.getByRole("checkbox", { name: /Russafa/ }).check();
  await page.getByRole("button", { name: "OK" }).click();
  await expect(card(page)).toHaveCount(1);
  await page.getByRole("button", { name: "Russafa", exact: true }).click();
  await expect(page.locator(".bar strong")).toHaveText("31 viviendas");
});

test("a home explains its price, can be saved and keeps its notes", async ({ page }) => {
  await page.goto("es/");
  await card(page).first().locator("h3 a").click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("150.000");
  await expect(page.locator(".steps")).toContainText("Medir 90 m²");
  await expect(page.locator(".costs")).toContainText("45.700");
  await page.getByRole("button", { name: "Guardar" }).click();
  await page.getByLabel("Notas").fill("Mucha luz");
  await page.getByLabel("Estado").selectOption("visited");
  await page.getByRole("link", { name: /Guardadas/ }).click();
  await expect(page).toHaveURL(/\/saved\/$/);
  await page.reload();
  await expect(card(page)).toHaveCount(1);
  await expect(page.getByLabel("Notas")).toHaveValue("Mucha luz");
  await expect(page.getByLabel("Estado")).toHaveValue("visited");
});

test("buying is compared with renting a similar home", async ({ page }) => {
  await page.goto("es/flat/?id=1005");
  const panel = page.locator(".rent-or-buy");
  await expect(panel.getByLabel(/Alquiler al mes/)).toHaveValue("900");
  const verdict = panel.locator(".big");
  await expect(verdict).toContainText(/si te quedas \d+ años o más/);
  const before = await verdict.textContent();
  await panel.getByLabel(/Alquiler al mes/).fill("1500");
  await expect(verdict).not.toHaveText(before!);
  await panel.getByRole("slider", { name: /Años que te quedarías/ }).fill("20");
  await expect(panel).toContainText("Al cabo de 20 años");
  await expect(panel.locator(".lines-read")).toContainText("Año 20");
  // The loan is the one set in the costs panel, and the years are remembered.
  await page.getByText("Cambiar el préstamo").click();
  await page.locator(".costs").getByRole("slider", { name: "Interés" }).fill("6");
  await page.reload();
  await expect(panel).toContainText("Al cabo de 20 años");
  await expect(panel.locator(".lines tbody tr")).toHaveCount(30);
});

test("without rentals nearby it asks for a rent, and hides the verdict until then", async ({ page }) => {
  await page.goto("es/flat/?id=1040");
  const panel = page.locator(".rent-or-buy");
  await expect(panel).toContainText("Escribe un alquiler");
  await expect(panel.locator(".lines")).toHaveCount(0);
  await panel.getByLabel(/Alquiler al mes/).pressSequentially("800");
  await expect(panel.locator(".lines")).toBeVisible();
});

test("the rent tenants already pay is offered next to the one adverts ask", async ({ page }) => {
  await page.goto("en/flat/?id=1005");
  const panel = page.locator(".rent-or-buy");
  await expect(panel).toContainText("Tenants here already pay about €590");
  await expect(panel).toContainText("If renting a similar home costs €900 a month");
  await expect(panel).toContainText("At €590 a month, what tenants already pay, renting would always be better.");
  await panel.getByRole("button", { name: "Use €590" }).click();
  await expect(panel.locator(".big")).toHaveText("Renting works out better, however long you stay.");
  await expect(panel).not.toContainText("Suggested from the adverts");
});

test("a home warns when its town floods, and says when the comparison is wide", async ({ page }) => {
  const wide = home(60, { town: "bétera", area: "bétera", level: "comarca", comarca: "camp de túria", ppsqm: 1700 });
  await page.route("**/data/listings.json", (r) => r.fulfill({ json: [...LISTINGS, wide] }));
  await page.goto("en/flat/?id=1060");
  await expect(page.locator(".verdict-panel h2")).toHaveText("Good price");
  await expect(page.locator(".verdict-panel")).toContainText("32% less than Camp de Túria as a whole");
  await expect(page.locator(".strip")).toContainText("Part of Bétera is in a mapped flood zone");
  await page.goto("en/flat/?id=1000");
  await expect(page.locator(".strip")).toContainText("What Paterna is like");
  await expect(page.locator(".strip .notice")).toHaveCount(0);
});

test("the costs of any home can be worked out from its price", async ({ page }) => {
  await page.goto("en/");
  await page.getByRole("button", { name: "What can I afford?" }).click();
  await page.getByRole("link", { name: /Found a home somewhere else/ }).click();
  await page.getByLabel("Price of the home").fill("200000");
  await expect(page).toHaveURL(/price=200000/);
  await expect(page.locator(".costs")).toContainText("€60,200");
  await expect(page.locator(".costs")).toContainText("in interest");
  await expect(page.locator(".rent-or-buy .notice")).toHaveText("Type a rent to compare.");
  await expect(page.locator(".rent-or-buy").getByRole("slider")).toHaveCount(0);
});

test("the agency's fee joins the savings, for this home only", async ({ page }) => {
  await page.goto("en/costs/?price=200000");
  await expect(page.locator(".costs")).toContainText("about 3% plus VAT. Here that would be €7,260 more");
  await page.getByRole("button", { name: "Add it" }).click();
  await expect(page.locator(".costs")).toContainText("€67,460");
  await expect(page.locator(".costs")).toContainText("+ €7,260 agency");
  await page.reload();
  await expect(page.locator(".costs")).toContainText("€60,200");
});

/** Invented answers in the registers' own shapes. */
async function registers(page: Page, { flood = [] as number[], down = false } = {}) {
  const unit = (car: string, pt: string, pu: string, sfc: string) => ({
    rc: { pc1: "0000001", pc2: "YJ0000A", car, cc1: "A", cc2: "B" }, dt: { locs: { lous: { lourb: { loint: { es: "1", pt, pu } } } } },
    debi: { luso: "Residencial", sfc, ant: "1970" } });
  const pc = { pc1: "0000001", pc2: "YJ0000A" };
  await page.route("https://ovc.catastro.meh.es/**", (r) => {
    const url = new URL(r.request().url());
    if (url.pathname.endsWith("Consulta_CPMRC")) return r.fulfill({ body: "<a><xcen>-0.4</xcen><ycen>39.5</ycen></a>" });
    if (url.pathname.endsWith("ObtenerCallejero")) return r.fulfill({ json: { a: { callejero: { calle: ["CL", "PZ"].map((tv) => ({ dir: { tv, nv: "MAJOR" } })) } } } });
    if (url.pathname.endsWith("ObtenerNumerero")) return r.fulfill({ json: { a: url.searchParams.get("Numero") === "4" ? { nump: [{ pc, num: { pnp: "4" } }] }
      : { nump: [{ pc, num: { pnp: "4" } }], lerr: { err: [{ cod: "43" }] } } } });
    return r.fulfill({ json: { a: { lrcdnp: { rcdnp: [unit("0001", "01", "01", "62"), unit("0002", "02", "01", "96"), unit("0003", "02", "02", "120"),
      { ...unit("0004", "00", "01", "88"), debi: { luso: "Comercial", sfc: "88", ant: "1970" } }] } } } });
  });
  await page.route("https://terramapas.icv.gva.es/**", (r) => (down ? r.abort() : r.fulfill({ json: { features: [
    { properties: { cer_concalificacion: "E", validohasta: "01/03/2099", ref_referencia: "0000001YJ0000A0002AB", url_castellano: "https://example.test/e" } },
    { properties: { cer_concalificacion: "A", validohasta: "01/03/2099", ref_referencia: "0000001YJ0000A0004AB", url_castellano: "" } },
    { properties: { cer_concalificacion: "G", validohasta: "01/03/2099", ref_referencia: "0000001YJ0000A", url_castellano: "" } }] } })));
  await page.route("https://carto.icv.gva.es/**", (r) => (down ? r.abort() : r.fulfill({ json: { results: flood.map((layerId) => ({ layerId })) } })));
}
const check = (page: Page) => page.locator(".check-home");

test("an address shows the building, starting on the advert's floor", async ({ page }) => {
  await registers(page, { flood: [5] });
  await page.goto("en/flat/?id=1000");
  await check(page).getByLabel("Street, or cadastral reference").fill("Calle Major");
  await check(page).getByLabel("Number").fill("4");
  await check(page).getByRole("button", { name: "Check" }).click();
  await check(page).getByRole("button", { name: "CL Major" }).click();
  await expect(check(page).getByRole("heading", { level: 3 })).toHaveText("CL Major, 4");
  await expect(check(page)).toContainText("1970");
  await expect(check(page)).toContainText("Level 2 of 6");
  await expect(check(page)).toContainText("evaluation report");
  await expect(check(page)).toContainText("the advert says 90 m² and there is a home here with 96 m²");
  await expect(check(page).locator("tbody tr")).toHaveCount(2);
  await expect(check(page).getByRole("link", { name: "E", exact: true })).toHaveAttribute("href", "https://example.test/e");
  await check(page).getByLabel("Floor").selectOption({ label: "Floor 1" });
  await expect(check(page)).toContainText("the register says 62 m²");
  expect(page.url()).not.toContain("ajor");
});

test("a number that does not exist offers its neighbours, and a register that is down does not hide the rest", async ({ page }) => {
  await registers(page, { down: true });
  await page.goto("es/costs/");
  await check(page).getByLabel("Municipio").selectOption("paterna");
  await check(page).getByLabel("Calle, o referencia catastral").fill("Major");
  await check(page).getByLabel("Número").fill("5");
  await check(page).getByRole("button", { name: "Comprobar" }).click();
  await check(page).getByRole("button", { name: "PZ Major" }).click();
  await expect(check(page)).toContainText("El número 5 no está en el registro");
  await check(page).getByRole("button", { name: "4", exact: true }).click();
  await expect(check(page).locator("tbody tr")).toHaveCount(3);
  await expect(check(page).getByText("Sin respuesta")).toHaveCount(2);
});

test("a cadastral reference needs neither town nor number", async ({ page }) => {
  await registers(page);
  await page.goto("en/costs/");
  await check(page).getByLabel("Street, or cadastral reference").fill("0000001YJ0000A0003AB");
  await expect(check(page).getByLabel("Number")).toHaveCount(0);
  await check(page).getByRole("button", { name: "Check" }).click();
  await expect(check(page).locator("tr.own")).toContainText("120 m²");
  await expect(check(page)).toContainText("Not in a zone");
  await expect(check(page)).toContainText("E × 1, G × 1");
  await expect(check(page)).toContainText("One G does not say which home it is for");
  await expect(check(page).locator("tbody td", { hasText: "until 2099" })).toHaveCount(1);
  await expect(check(page)).not.toContainText("A × 1");
});

test("a shop sold as a home is said to be a shop, and a mistyped reference finds nothing", async ({ page }) => {
  await registers(page);
  await page.goto("en/flat/?id=1000");
  const box = check(page).getByLabel("Street, or cadastral reference");
  await box.fill("0000001YJ0000A0004AB");
  await check(page).getByRole("button", { name: "Check" }).click();
  await expect(check(page)).toContainText("not have this one as a home, but as “Comercial” (88 m²)");
  await expect(check(page)).not.toContainText("The size fits");
  await box.fill("0000001YJ0000A0009ZZ");
  await check(page).getByRole("button", { name: "Check" }).click();
  await expect(check(page)).toContainText("nothing at that number or reference");
});

test("the questions are copied in Spanish, ready to send", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("en/flat/?id=1000");
  await page.getByRole("button", { name: "Copy the questions in Spanish" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^Hola,[^]*1\. ¿Cobráis honorarios[^]*8\. /);
  await page.goto("en/flat/?id=1041");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator(".questions")).toHaveCount(0);
});

test("the city can be left out with one tap, and naming a town narrows it", async ({ page }) => {
  await page.goto("en/");
  await page.getByRole("button", { name: "Towns only" }).click();
  await expect(page.locator(".bar strong")).toHaveText("30 homes");
  await expect(page).toHaveURL(/in=towns/);
  await page.getByRole("button", { name: /Where/ }).click();
  await page.getByRole("checkbox", { name: /Paterna/ }).check();
  await expect(page).toHaveURL(/\?in=paterna$/);
});

test("a bank discount counts what its products cost", async ({ page }) => {
  await page.goto("es/flat/?id=1000");
  await page.getByText("¿Compensan las bonificaciones del banco?").click();
  const box = page.locator(".discounts");
  await expect(box).toContainText("2,65 %");
  await expect(box.locator(".notice")).toContainText("Compensa");
  await box.getByRole("checkbox", { name: "Seguro de vida" }).check();
  const cost = box.getByLabel("Seguro de vida: Cuesta al año");
  await cost.fill("900");
  await expect(box.locator(".notice")).toContainText("No compensa");
  await expect(box.locator("tr", { hasText: "Seguro de vida" })).toContainText("pierde");
  await expect(box.locator(".notice")).toContainText("Sin los que te hacen perder dinero");
  const cut = box.getByLabel("Seguro de vida: Baja el interés");
  await cut.fill("");
  await cut.pressSequentially("0.75");
  await expect(cut).toHaveValue("0.75");
  await expect(box).toContainText("1,9 %");
});

test("going back from a home returns to the same search", async ({ page }) => {
  await page.goto("es/?max=200000");
  await card(page).first().locator("h3 a").click();
  await page.getByRole("link", { name: "Volver a viviendas" }).click();
  await expect(page).toHaveURL(/\/es\/\?max=200000/);
  await expect(card(page)).toHaveCount(6);
});

test("a similar home replaces the one on screen, and the way back is still the list", async ({ page }) => {
  await page.goto("es/?max=200000");
  await card(page).first().locator("h3 a").click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("150.000");
  await page.locator(".rows a").first().click();
  await expect(page.getByRole("heading", { level: 1 })).not.toContainText("150.000");
  const id = new URL(page.url()).searchParams.get("id")!;
  await expect(page.getByRole("heading", { level: 1 }))
    .toContainText(LISTINGS.find((l) => l.id === id)!.price.toLocaleString("es-ES"));
  await page.getByRole("link", { name: "Volver a viviendas" }).click();
  await expect(page).toHaveURL(/\/es\/\?max=200000/);
});

test("a shared link goes back to the list, not to the site it came from", async ({ page }) => {
  await page.goto("about:blank");
  await page.goto("es/flat/?id=1000");
  await page.getByRole("link", { name: "Volver a viviendas" }).click();
  await expect(page).toHaveURL(/\/es\/$/);
  await expect(card(page).first()).toBeVisible();
});

test("the Homes tab clears the filters it clears from the address", async ({ page }) => {
  await page.goto("es/?max=200000");
  await expect(page.locator(".bar strong")).toHaveText("6 viviendas");
  await page.getByRole("link", { name: "Viviendas", exact: true }).click();
  await expect(page).toHaveURL(/\/es\/$/);
  await expect(page.locator(".bar strong")).toHaveText("31 viviendas");
});

test("a link to a home that is gone says so", async ({ page }) => {
  await page.goto("en/flat/?id=nope");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("This home is no longer in the data");
});

test("towns can be compared and lead to their homes", async ({ page }) => {
  await page.goto("es/areas/");
  await page.getByRole("button", { name: "Tren", exact: true }).click();
  await expect(page.locator(".ranking")).toContainText("sin tren directo");
  await page.locator(".ranking button", { hasText: "Paterna" }).click();
  await page.locator(".ranking button", { hasText: "Bétera" }).click();
  await expect(page.locator(".compare thead th")).toHaveCount(2);
  await expect(page).toHaveURL(/m=train&t=paterna&t=b%C3%A9tera/);
  await page.locator(".compare").getByRole("link").first().click();
  await expect(page.locator(".bar strong")).toHaveText("30 viviendas");
});

test("towns with few or no flats are not ranked as cheap", async ({ page }) => {
  await page.goto("en/areas/");
  const names = page.locator(".ranking li");
  await expect(names.first()).toContainText("25 flats");
  await expect(names.nth(2)).toContainText("only 3 flats");
  await expect(names.nth(3)).toContainText("no flats, 12 houses");
  await page.getByRole("button", { name: "Houses", exact: true }).click();
  await expect(names.first()).toContainText("12 houses");
  await page.getByRole("button", { name: "Your budget" }).click();
  await page.getByRole("button", { name: "What can I afford?" }).click();
  await page.getByLabel("Savings").fill("60000");
  await page.getByLabel("Net income").fill("2400");
  await page.getByRole("button", { name: "Close" }).last().click();
  await expect(names.first()).toContainText("Paterna");
  await expect(names.first()).toContainText(/\d+ homes/);
});

test("areas show how official prices have moved", async ({ page, isMobile }) => {
  await page.goto("es/areas/");
  await expect(page.locator(".trend h2")).toContainText("Cómo han cambiado");
  await expect(page.locator(".trend figcaption")).toHaveText("Cambio desde diciembre de 2021");
  await expect(page.locator(".lines-read")).toContainText("+48 %");
  await expect(page.locator(".trend")).toContainText("12,9 %");
  // A tapped quarter stays after the finger lifts.
  const chart = page.locator(".lines svg");
  const read = page.locator(".lines-read");
  await expect(read).toContainText("septiembre de 2026");
  // Retried: while the page is still settling, the chart can move away from the mouse.
  await expect(async () => {
    if (isMobile) await chart.tap({ position: { x: 120, y: 60 } });
    else await chart.hover({ position: { x: 120 + Math.random() * 20, y: 60 } });
    await expect(read).not.toContainText("septiembre de 2026", { timeout: 500 });
  }).toPass({ timeout: 10_000 });
});

test("the map draws without the basemap and picks an area", async ({ page, isMobile }) => {
  await page.goto("es/");
  if (isMobile) await page.getByRole("button", { name: "Mapa" }).click();
  const canvas = page.locator(".map canvas");
  await expect(canvas).toBeVisible();
  const box = (await canvas.boundingBox())!;
  if (isMobile) {
    // The map ends where the tab bar starts, or its controls sit underneath it.
    const tabs = (await page.locator(".tabs").boundingBox())!;
    expect(Math.abs(box.y + box.height - tabs.y)).toBeLessThanOrEqual(1);
  }
  // Paterna's square sits around −0.475, 39.525: sweep its row until a click lands.
  await expect(async () => {
    for (let i = 2; i <= 8; i++) {
      await page.mouse.click(box.x + (box.width * i) / 10, box.y + box.height * 0.54);
      if (/in=/.test(page.url())) return;
    }
    throw new Error("no area picked yet");
  }).toPass({ timeout: 15_000 });
});

test("how it works shows the measured effects", async ({ page }) => {
  await page.goto("en/how/");
  await expect(page.locator("table").first()).toContainText("−3%");
  await expect(page.locator(".flow li")).toHaveCount(5);
});

test("the front door opens in English, whatever the browser speaks, and keeps the search", async ({ page }) => {
  await page.goto("./?in=paterna");
  await expect(page).toHaveURL(/\/en\/\?in=paterna$/);
});
