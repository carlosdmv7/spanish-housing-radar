"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { loadTowns } from "@/lib/data";
import { placeName } from "@/lib/format";
import {
  asReference, certificatesOf, findPlots, findStreets, floodAt, floorNumber, needsReport, sizeFits, unitsOf,
  type Certificate, type Flood, type Plot, type Street, type Unit,
} from "@/lib/registers";
import { useLang } from "./Shell";
import { FLOOD_MAP } from "./TownStrip";

interface Building { name: string; units: Unit[]; certificates?: Certificate[]; flood?: Flood; own?: string }
type Step =
  | { at: "start" | "busy" }
  | { at: "problem"; why: "noStreet" | "noNumber" | "down" }
  | { at: "streets"; streets: Street[] }
  | { at: "plots"; street: Street; plots: Plot[]; near: boolean }
  | { at: "found"; building: Building };

/** More than this and the name typed was too short to choose from. */
const CHOICES = 12;
const label = (s: Street) => `${s.type} ${placeName(s.name.toLowerCase())}`;

/** What the advert says against what the registers say, once the reader knows the address. */
export function CheckHome({ town, sqm, floor }: { town?: string; sqm?: number; floor?: number }) {
  const { t } = useLang();
  const c = t.check;
  const [towns, setTowns] = useState<string[]>([]);
  const [place, setPlace] = useState(town ?? "");
  const [street, setStreet] = useState("");
  const [number, setNumber] = useState("");
  const [step, setStep] = useState<Step>({ at: "start" });
  /** Only the last search may answer. */
  const turn = useRef(0);
  useEffect(() => {
    if (!town) loadTowns().then(setTowns, () => undefined);
  }, [town]);

  async function run(work: () => Promise<Step>) {
    const mine = ++turn.current;
    setStep({ at: "busy" });
    const next = await work().catch((): Step => ({ at: "problem", why: "down" }));
    if (mine === turn.current) setStep(next);
  }
  async function open(plot: string, name: string, own?: string): Promise<Step> {
    // The building is the answer; without the other two it is still worth showing.
    const [units, certificates, flood] = await Promise.allSettled([unitsOf(plot), certificatesOf(plot), floodAt(plot)]);
    if (units.status === "rejected") throw units.reason;
    // A mistyped ending must not quietly show the neighbours.
    if (units.value.length === 0 || (own && !units.value.some((u) => u.ref === own))) return { at: "problem", why: "noNumber" };
    return { at: "found", building: { name, own, units: units.value,
      certificates: certificates.status === "fulfilled" ? certificates.value : undefined,
      flood: flood.status === "fulfilled" ? flood.value : undefined } };
  }
  async function inStreet(s: Street): Promise<Step> {
    const { plots, near } = await findPlots(place, s, number.trim());
    if (plots.length === 0) return { at: "problem", why: "noNumber" };
    if (near || plots.length > 1) return { at: "plots", street: s, plots, near };
    return open(plots[0]!.ref, `${label(s)}, ${plots[0]!.number}`);
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    const ref = asReference(street);
    void run(async () => {
      if (ref) return open(ref.slice(0, 14), ref, ref.length === 20 ? ref : undefined);
      const streets = await findStreets(place, street);
      if (streets.length === 0) return { at: "problem", why: "noStreet" };
      return streets.length === 1 ? inStreet(streets[0]!) : { at: "streets", streets };
    });
  }
  const byReference = !!asReference(street);

  return (
    <section className="panel check-home">
      <h2>{c.title}</h2>
      <p>{c.lead}</p>
      <form onSubmit={submit}>
        {!town && <label className="field"><small>{c.town}</small>
          <select value={place} required={!byReference} onChange={(e) => setPlace(e.target.value)}>
            <option value="">{c.pickTown}</option>
            {towns.map((x) => <option key={x} value={x}>{placeName(x)}</option>)}
          </select></label>}
        <label className="field grow"><small>{c.street}</small>
          <input value={street} required minLength={3} autoComplete="off" onChange={(e) => setStreet(e.target.value)} /></label>
        {!byReference && <label className="field short"><small>{c.number}</small>
          <input value={number} required inputMode="numeric" pattern="[0-9]+" autoComplete="off" onChange={(e) => setNumber(e.target.value)} /></label>}
        <button className="btn primary" disabled={step.at === "busy"}>{c.go}</button>
      </form>
      <p className="fine">{c.private}</p>
      <div aria-live="polite" className="stack">
        {step.at === "busy" && <p>{c.busy}</p>}
        {step.at === "problem" && <p className="notice">{c[step.why]}</p>}
        {step.at === "streets" && <>
          <p>{step.streets.length > CHOICES ? c.manyStreets(step.streets.length) : c.whichStreet}</p>
          {step.streets.length <= CHOICES && <div className="links">{step.streets.map((s) => (
            <button key={s.type + s.name} className="btn" onClick={() => void run(() => inStreet(s))}>{label(s)}</button>))}</div>}
        </>}
        {step.at === "plots" && <>
          <p>{step.near ? c.nearNumbers(number.trim()) : c.whichPlot}</p>
          <div className="links">{step.plots.map((p) => (
            <button key={p.ref} className="btn" onClick={() => void run(() => open(p.ref, `${label(step.street)}, ${p.number}`))}>
              {p.number}{!step.near && <small> · {p.ref}</small>}</button>))}</div>
        </>}
        {step.at === "found" && <Found key={step.building.name} b={step.building} sqm={sqm} floor={floor} />}
      </div>
    </section>
  );
}

function Found({ b, sqm, floor }: { b: Building; sqm?: number; floor?: number }) {
  const { t, f } = useLang();
  const c = t.check;
  const homes = b.units.filter((u) => u.home);
  const own = b.units.find((u) => u.ref === b.own);
  const floors = [...new Set(homes.map((u) => u.floor ?? ""))].sort((x, y) => (floorNumber(x) ?? 99) - (floorNumber(y) ?? 99));
  const [at, setAt] = useState((own?.home ? own.floor ?? "" : undefined) ?? (floor === undefined ? undefined : floors.find((x) => floorNumber(x) === floor)) ?? "all");
  const shown = homes.filter((u) => at === "all" || (u.floor ?? "") === at);
  const stairs = new Set(homes.map((u) => u.stair)).size > 1;
  // The ones of shops and garages say nothing about the homes.
  const certificates = b.certificates?.filter((x) => !b.units.some((u) => u.ref === x.ref && !u.home));
  // Filed under the plot: the building, or a home nobody named. Only a lone home can claim it.
  const forPlot = certificates?.filter((x) => x.ref.length === 14) ?? [];
  const certificateOf = (u: Unit) => certificates?.find((x) => x.ref === u.ref) ?? (homes.length === 1 ? forPlot[0] : undefined);
  const today = new Date().toISOString().slice(0, 10);

  const years = homes.flatMap((u) => u.year ?? []);
  const [first, last] = [Math.min(...years), Math.max(...years)];
  const letters = (certificates ?? []).map((x) => x.letter).sort();
  const summary = [...new Set(letters)].map((x) => `${x} × ${letters.filter((y) => y === x).length}`).join(", ");
  const sizes = (own ? [own] : shown).map((u) => u.sqm).filter((n) => n > 0);
  const match = sqm !== undefined ? sizes.filter((n) => sizeFits(sqm, n)).sort((x, y) => Math.abs(x - sqm) - Math.abs(y - sqm))[0] : undefined;

  return (
    <>
      <h3>{b.name}</h3>
      {own && !own.home && <p className="notice">{c.notAHome(own.use, f.num(own.sqm), homes.length === 0)}</p>}
      {homes.length === 0 ? <p className="notice">{c.noHomes}</p> : <>
        <dl className="pair facts-grid">
          {years.length > 0 && <div><dt>{c.built}</dt><dd>{first === last ? first : `${first}–${last}`}</dd>
            <dd className="fine">{c.homes(homes.length)}</dd></div>}
          <div className={b.flood?.level || b.flood?.land ? "alarm" : ""}><dt>{c.flood}</dt>
            <dd>{!b.flood ? c.unknown : b.flood.level ? c.floodLevel(b.flood.level) : b.flood.land ? c.floodLand : c.floodNone}</dd>
            <dd className="fine">{b.flood && (b.flood.level ? c.floodMeans[b.flood.level] : b.flood.land ? c.floodLandNote : c.floodNote)}{" "}
              <a href={FLOOD_MAP} target="_blank" rel="noreferrer">{t.areas.floodMap}</a></dd></div>
          <div><dt>{c.energy}</dt><dd>{!certificates ? c.unknown : letters.length === 0 ? c.noCertificates : summary}</dd>
            {certificates && <dd className="fine">{letters.length === 0 ? c.noCertificatesNote : c.energyNote}{forPlot.length > 0 && homes.length > 1 && ` ${c.energyPlot(forPlot[0]!.letter)}`}</dd>}</div>
        </dl>
        {years.length > 0 && needsReport(first, new Date().getFullYear()) && <p className="notice">{c.report}</p>}
        {sqm !== undefined && sizes.length > 0 && (!own || own.home) && (match !== undefined
          ? <p className="notice good">{c.sizeFits(f.num(sqm), f.num(match))}</p>
          : <p className="notice">{c.sizeOff(f.num(sqm), f.num(Math.min(...sizes)), f.num(Math.max(...sizes)))}</p>)}
        {floors.length > 1 && <label className="field short"><small>{c.floor}</small>
          <select value={at} onChange={(e) => setAt(e.target.value)}>
            <option value="all">{c.allFloors}</option>
            {floors.map((x) => <option key={x} value={x}>{floorName(x, c)}</option>)}
          </select></label>}
        <div className="tall" tabIndex={0} role="region" aria-label={c.list}><table>
          <thead><tr><th>{c.home}</th><th>{c.sqm}</th><th>{c.energy}</th></tr></thead>
          <tbody>{shown.map((u) => {
            const e = certificateOf(u);
            return (
              <tr key={u.ref} className={u.ref === b.own ? "own" : ""}>
                <th scope="row">{[stairs && u.stair && `${c.stair} ${u.stair}`, floorName(u.floor ?? "", c), u.door && `${c.door} ${u.door}`].filter(Boolean).join(", ")}</th>
                <td>{f.num(u.sqm)} m²</td>
                <td>{!e ? "–" : <>{e.url ? <a href={e.url} target="_blank" rel="noreferrer">{e.letter}</a> : e.letter}
                  <small>{e.until < today ? c.expired(e.until.slice(0, 4)) : c.valid(e.until.slice(0, 4))}</small></>}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
      </>}
      <p className="fine">{c.sources}</p>
    </>
  );
}

function floorName(raw: string, c: { ground: string; floorN: (n: string) => string; whole: string }) {
  const n = floorNumber(raw);
  return raw === "" ? c.whole : n === 0 ? c.ground : c.floorN(n === undefined ? raw : String(n));
}
