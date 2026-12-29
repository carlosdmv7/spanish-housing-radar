/**
 * What public registers say about one building, asked straight from the reader's
 * browser: no server of ours sees the address, and nothing is looked up until the
 * reader asks (the Catastro forbids bulk and automatic use). See ADR-0024.
 */
const CATASTRO = "https://ovc.catastro.meh.es/OVCServWeb/OVCWcfCallejero/COVCCallejero.svc/json";
const COORDINATES = "https://ovc.catastro.meh.es/ovcservweb/OVCSWLocalizacionRC/OVCCoordenadas.asmx/Consulta_CPMRC";
const CERTIFICATES = "https://terramapas.icv.gva.es/26_GCEE";
const FLOODS = "https://carto.icv.gva.es/arcgis/rest/services/tm_infraestructuras/ordenacion_territorial/MapServer/identify";
/** Hazard levels 1–6, and the areas marked for the shape of the land alone. */
const FLOOD_LAYERS = "4,5,6,7,8,9,10";
const GEOMORPHOLOGICAL = 10;

/** Our names where the Catastro's differ by more than accents. */
const TOWNS: Record<string, string> = {
  alboraia: "ALBORAIA/ALBORAYA", "benisanó": "BENISSANO", moncada: "MONTCADA/MONCADA",
};

export interface Street { type: string; name: string }
/** `ref` is the 14 characters that name a plot. */
export interface Plot { ref: string; number: string }
export interface Unit { ref: string; stair?: string; floor?: string; door?: string; home: boolean; use: string; sqm: number; year?: number }
export interface Certificate { ref: string; letter: string; until: string; url: string }
/** Hazard level 1 (worst) to 6, or "land" when only the shape of the land warns. */
export type Flood = { level?: number; land: boolean };

export class RegisterError extends Error {}

async function ask(url: string, params: Record<string, string>): Promise<Response> {
  const r = await fetch(`${url}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(20_000), credentials: "omit", referrerPolicy: "no-referrer" });
  if (!r.ok) throw new RegisterError(String(r.status));
  return r;
}

const bare = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "");
/** As the Catastro writes: no accents, but Ñ and Ç are letters of their own. */
const plain = (s: string) => s.normalize("NFC").toUpperCase().replace(/[^ÑÇ]/gu, bare).replace(/’/g, "'").replace(/\s+/g, " ").trim();
export const catastroTown = (town: string) => TOWNS[town] ?? plain(town);

/** Codes for "nothing matches": an answer, not a failure. */
const NOTHING = new Set(["5", "10", "33", "43"]);
interface Problem { cod: string }
interface Answer { lerr?: Problem[] | { err: Problem[] } }

/** The Catastro answers 200 with an error inside, in two shapes. */
async function catastro<T extends Answer>(service: string, params: Record<string, string>): Promise<T> {
  const body = await (await ask(`${CATASTRO}/${service}`, params)).json() as Record<string, T>;
  const answer = Object.values(body)[0];
  if (!answer) throw new RegisterError("empty");
  const problems = Array.isArray(answer.lerr) ? answer.lerr : answer.lerr?.err ?? [];
  const bad = problems.find((p) => !NOTHING.has(p.cod));
  if (bad) throw new RegisterError(bad.cod);
  return answer;
}

/** "Calle de Colón" → "COLON": the register keeps the kind of street apart, and finds by part of the name. */
const KIND = /^(?:CALLE|CARRER|CL|C|AVENIDA|AVINGUDA|AVDA|AV|PLAZA|PLACA|PZA|PL|CAMINO|CAMI|PASEO|PASSEIG|CARRETERA|CTRA|TRAVESIA|TRAVESSIA)(?:[./]\s*|\s+)(?:(?:DE LA|DE LES|DE LOS|DELS|DEL|DE)\s+(?!L')|(?:DE )?L'|D')?(?=\S)/;
export const streetName = (typed: string) => plain(typed).replace(KIND, "");

const REFERENCE = /^\d{5}[0-9A-Z]{9}(?:[0-9A-Z]{6})?$/;
/** A cadastral reference typed instead of a street. It starts with five digits at least; "Calle 25 de Abril" does not. */
export function asReference(typed: string): string | undefined {
  const ref = typed.replace(/[\s-]/g, "").toUpperCase();
  return REFERENCE.test(ref) ? ref : undefined;
}

async function streetsWith(town: string, name: string): Promise<Street[]> {
  const a = await catastro<Answer & { callejero?: { calle: { dir: { tv: string; nv: string } }[] } }>("ObtenerCallejero",
    { Provincia: "VALENCIA", Municipio: catastroTown(town), TipoVia: "", NomVia: name });
  return (a.callejero?.calle ?? []).map((c) => ({ type: c.dir.tv, name: c.dir.nv }));
}

export async function findStreets(town: string, typed: string): Promise<Street[]> {
  const name = streetName(typed);
  let all = await streetsWith(town, name);
  if (all.length === 0) {
    // "Ibanez" is not "Ibañez" to the register: ask for the longest piece without the doubtful letter.
    const piece = name.split(/[NÑCÇ]/).map((x) => x.trim()).sort((x, y) => y.length - x.length)[0]!;
    if (piece !== name && piece.length >= 3)
      all = (await streetsWith(town, piece)).filter((s) => bare(s.name).includes(bare(name)));
  }
  const exact = all.filter((s) => bare(s.name) === bare(name));
  return exact.length ? exact : all;
}

/** The plots with that number, or `near` ones when the register has no such number. */
export async function findPlots(town: string, street: Street, number: string): Promise<{ plots: Plot[]; near: boolean }> {
  const a = await catastro<Answer & { nump?: { pc: { pc1: string; pc2: string }; num: { pnp: string; plp?: string } }[] }>("ObtenerNumerero",
    { Provincia: "VALENCIA", Municipio: catastroTown(town), TipoVia: street.type, NomVia: street.name, Numero: number });
  const seen = new Map<string, Plot>();
  for (const n of a.nump ?? []) {
    const ref = n.pc.pc1 + n.pc.pc2;
    if (!seen.has(ref)) seen.set(ref, { ref, number: `${n.num.pnp}${n.num.plp?.trim() ?? ""}` });
  }
  return { plots: [...seen.values()], near: !!a.lerr };
}

interface RawUnit {
  rc: { pc1: string; pc2: string; car: string; cc1: string; cc2: string };
  dt?: { locs?: { lous?: { lourb?: { loint?: { es?: string; pt?: string; pu?: string } } } } };
  debi?: { luso?: string; sfc?: string; ant?: string };
}
const unit = ({ rc, dt, debi }: RawUnit): Unit => {
  const loint = dt?.locs?.lous?.lourb?.loint;
  // "TODOS", all of the plot, is spread over the three fields.
  const at = `${loint?.es}${loint?.pt}${loint?.pu}` === "TODOS" ? undefined : loint;
  return {
    ref: rc.pc1 + rc.pc2 + rc.car + rc.cc1 + rc.cc2, stair: at?.es, floor: at?.pt, door: at?.pu,
    home: debi?.luso === "Residencial", use: debi?.luso ?? "", sqm: Number(debi?.sfc) || 0, year: Number(debi?.ant) || undefined,
  };
};

/** Everything registered on a plot. A plot with one property answers in another shape. */
export async function unitsOf(plot: string): Promise<Unit[]> {
  const a = await catastro<Answer & {
    lrcdnp?: { rcdnp: RawUnit[] };
    bico?: { bi: { idbi: { rc: RawUnit["rc"] }; dt: RawUnit["dt"]; debi: RawUnit["debi"] } };
  }>("Consulta_DNPRC", { RefCat: plot });
  if (a.bico) return [unit({ rc: a.bico.bi.idbi.rc, dt: a.bico.bi.dt, debi: a.bico.bi.debi })];
  return (a.lrcdnp?.rcdnp ?? []).map(unit);
}

/** Energy certificates registered since 2011, the latest of each home. One for the whole building carries the plot's 14 characters. */
export async function certificatesOf(plot: string): Promise<Certificate[]> {
  const filter = `<Filter xmlns="http://www.opengis.net/fes/2.0"><PropertyIsEqualTo><ValueReference>ref_parcela</ValueReference><Literal>${plot}</Literal></PropertyIsEqualTo></Filter>`;
  const r = await ask(CERTIFICATES, {
    service: "WFS", version: "2.0.0", request: "GetFeature", typeNames: "ms:CEEEdificios", outputFormat: "geojson",
    propertyName: "cer_concalificacion,validohasta,ref_referencia,url_castellano", FILTER: filter,
  });
  const body = await r.json() as { features: { properties: Record<string, string | null> }[] };
  const latest = new Map<string, Certificate>();
  for (const { properties: p } of body.features) {
    const [d, m, y] = (p.validohasta ?? "").split("/");
    if (!p.cer_concalificacion || !p.ref_referencia || !y) continue;
    const c = { ref: p.ref_referencia, letter: p.cer_concalificacion, until: `${y}-${m}-${d}`,
      url: p.url_castellano?.startsWith("https://") ? p.url_castellano : "" };
    if ((latest.get(c.ref)?.until ?? "") < c.until) latest.set(c.ref, c);
  }
  return [...latest.values()];
}

/** The regional flood plan at the middle of the plot. */
export async function floodAt(plot: string): Promise<Flood> {
  const xml = await (await ask(COORDINATES, { Provincia: "", Municipio: "", SRS: "EPSG:4326", RC: plot })).text();
  const [x, y] = ["xcen", "ycen"].map((k) => Number(new RegExp(`<${k}>([^<]+)</${k}>`).exec(xml)?.[1]));
  if (!x || !y) throw new RegisterError("no point");
  const r = await ask(FLOODS, {
    f: "json", geometry: `${x},${y}`, geometryType: "esriGeometryPoint", sr: "4326", layers: `all:${FLOOD_LAYERS}`,
    tolerance: "0", mapExtent: `${x - 0.01},${y - 0.01},${x + 0.01},${y + 0.01}`, imageDisplay: "600,600,96", returnGeometry: "false",
  });
  const body = await r.json() as { results?: { layerId: number }[] };
  if (!body.results) throw new RegisterError("flood map"); // ArcGIS reports its errors with a 200 too
  const levels = body.results.filter((l) => l.layerId !== GEOMORPHOLOGICAL).map((l) => l.layerId - 3);
  return { level: levels.length ? Math.min(...levels) : undefined, land: body.results.some((l) => l.layerId === GEOMORPHOLOGICAL) };
}

/** The floor as a number: "00" and "BJ" are the ground floor. Undefined for attics, "SM"… */
export const floorNumber = (floor?: string) =>
  floor === undefined ? undefined : /^(BJ|BX|PB|B0|OO)$/.test(floor) ? 0 : /^-?\d+$/.test(floor) ? Number(floor) : undefined;

/** The register counts a share of stairs and hallways, so a few more m² are normal. */
const SIZE_MARGIN = 0.15;
export const sizeFits = (advert: number, registered: number) => Math.abs(registered / advert - 1) <= SIZE_MARGIN;

/** From this age on, a building must have its evaluation report (Decret 53/2018). */
export const needsReport = (built: number, thisYear: number) => thisYear - built > 50;
