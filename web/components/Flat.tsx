"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { UPKEEP } from "@/lib/finance";
import { CITY, daysBetween, RECENT_DAYS } from "@/lib/filters";
import { placeName } from "@/lib/format";
import { list } from "@/lib/nav";
import { usePlan } from "@/lib/plan";
import type { Listing, SiteData } from "@/lib/types";
import { useSaved } from "@/lib/saved";
import { BANDS, comparables, expectedPrice, isWide, officialRent, peers, rentEstimate, rentFromPrice, steps, tooCheap } from "@/lib/verdict";
import { BuyOrRent } from "./BuyOrRent";
import { CheckHome } from "./CheckHome";
import { Costs } from "./Costs";
import { facts, Flags, gapText, Gauge, Price, SaveButton, scopeName, verdictOf, where } from "./Home";
import { Histogram } from "./Histogram";
import { Icon } from "./Icon";
import { Questions } from "./Questions";
import { NotesForm } from "./Saved";
import { ShareButton } from "./ShareButton";
import { Footer, useLang, WithData } from "./Shell";
import { TownStrip } from "./TownStrip";

export function Flat() {
  return <WithData>{(d) => <Detail data={d} />}</WithData>;
}

function Detail({ data }: { data: SiteData }) {
  const { lang, t } = useLang();
  // Not location.search: "similar homes" links change ?id= without leaving the page,
  // and the address only updates after the render.
  const id = useSearchParams().get("id");
  const home = data.listings.find((l) => l.id === id);
  // Straight from the list, the browser's own "back" also restores the scroll. After
  // moving on to a similar home, or from a shared link, go to the list by address.
  const [first] = useState({ id, fromList: list.justLeft });
  useEffect(() => { list.justLeft = false; }, []);
  const canGoBack = first.fromList && first.id === id;
  useEffect(() => {
    if (home) document.title = `${where(home)} · ${t.title}`;
  }, [home, t]);
  return (
    <div className="page flat">
      <Link className="link back" href={`/${lang}/${list.search}`} onClick={(e) => {
        if (canGoBack) { e.preventDefault(); history.back(); }
      }}><Icon name="back" /> {t.flat.back}</Link>
      {home ? <Body l={home} data={data} key={home.id} />
        : <div className="state"><h1>{t.flat.missing}</h1><p>{t.flat.missingHint}</p></div>}
      <Footer />
    </div>
  );
}

function Body({ l, data }: { l: Listing; data: SiteData }) {
  const { lang, t, f } = useLang();
  const saved = useSaved()[l.id];
  const rent = l.op === "rent";
  const scope = scopeName(l, t);
  /** Adjusted to this home and measured nearby: only then are the others "similar". */
  const local = !!l.adjusted && !isWide(l);
  const near = useMemo(() => comparables(l, data.listings), [l, data]);
  const spread = useMemo(() => peers(l, data.listings).map((o) => o.ppsqm), [l, data]);
  const town = data.towns.find((x) => x.municipality === l.town);
  // The costs and the buy-or-rent panels answer for the same loan and the same home.
  const [stored, change] = usePlan();
  const [agencyPct, setAgency] = useState(0);
  const plan = { ...stored, depositPct: Math.max(stored.depositPct, 100 - stored.bankPct), agencyPct };
  // Community fees belong to the building, so this one is not remembered.
  const [upkeep, setUpkeep] = useState(l.type === "house" ? UPKEEP.house : UPKEEP.flat);
  const rental = useMemo(() => rentEstimate(l, data.listings), [l, data]);
  const rough = useMemo(() => (rental ? undefined : rentFromPrice(l, data.listings)), [rental, l, data]);
  // València is large: its districts have their own figure.
  const official = useMemo(() => officialRent(l, data.districts.find((x) => l.town === CITY && x.district === l.district)) ?? officialRent(l, town), [l, data, town]);
  const stale = daysBetween(l.last_seen, data.meta.last_seen) > RECENT_DAYS;

  return (
    <>
      <header className="flat-head">
        <div>
          <p className="eyebrow">{t.type[l.type]} · {where(l)}</p>
          <h1><Price l={l} /></h1>
          <p className="facts">{facts(l, t, f).join(" · ")} · {f.ppsqm(l.ppsqm, rent)}</p>
          <p className="flags"><Flags l={l} /></p>
        </div>
        <div className="actions">
          <a className="btn primary" href={l.url} target="_blank" rel="noreferrer">{t.flat.original} <Icon name="out" /></a>
          <SaveButton l={l} /><ShareButton />
        </div>
      </header>

      <section className="panel verdict-panel">
        {l.encumbrance ? (
          <p className="notice">{t.flat.encumbered(t.encumbrance[l.encumbrance] ?? l.encumbrance)}</p>
        ) : (
          <>
            <h2 className={verdictOf(l, t).tone}>{verdictOf(l, t).label}</h2>
            <p className="big">{gapText(l, t, f)}</p>
            <Gauge l={l} large />
          </>
        )}
        <dl className="pair">
          <div><dt>{t.flat.asks}</dt><dd><Price l={l} /></dd></div>
          <div><dt>{local ? t.flat.expected : t.flat.expectedArea(scope)}</dt><dd>{f.eur(Math.round(expectedPrice(l) / (rent ? 10 : 1000)) * (rent ? 10 : 1000))}{rent && <small>{t.perMonth}</small>}</dd></div>
        </dl>
        {tooCheap(l) && <p className="notice">{t.flat.tooCheap}</p>}
        {l.condition === "needs_work" && <p className="notice">{t.flat.needsWork}</p>}
        {isWide(l) && !l.encumbrance && <p className="notice">{t.flat.wide(scope)}</p>}
        {l.few_comps && <p className="notice">{t.flat.fewComps}</p>}
        {!l.encumbrance && !isWide(l) && !tooCheap(l) && <p className="fine">{t.flat.bands(BANDS.some, BANDS.much)}</p>}
      </section>
      {town && <TownStrip town={town} />}
      <CheckHome town={l.town} sqm={l.sqm} floor={l.floor} />

      <div className="cols">
        <div className="stack">
        <section className="panel">
          <h2>{t.flat.why}</h2>
          <p>{l.adjusted ? t.flat.whyLead : t.flat.notAdjusted}</p>
          <table className="steps"><tbody>
            <tr><th scope="row">{t.flat.areaPrice(scope, l.comps)}</th><td>{f.ppsqm(l.area_ppsqm, rent)}</td></tr>
            {l.adjusted && steps(l).map((s) => (
              <tr key={s.key}><th scope="row">{t.flat.step[s.key](l)}</th><td>{f.signedEur(s.eur)}</td></tr>
            ))}
            {l.adjusted && <tr className="sum"><th scope="row">{t.flat.result}</th><td>{f.ppsqm(l.expected_ppsqm, rent)}</td></tr>}
            <tr className="sum this"><th scope="row">{t.flat.thisHome}</th><td>{f.ppsqm(l.ppsqm, rent)}</td></tr>
          </tbody></table>
          {spread.length >= 8 && <Histogram values={spread} mark={l.ppsqm} rent={rent} label={t.flat.spread(spread.length, scope)} />}
          <p className="fine">{t.flat.limits}</p>
        </section>
        <section className="panel">
          <h2>{t.flat.nearby}</h2>
          {near.length === 0 ? <p>{t.flat.nearbyNone}</p> : (
            <ul className="rows">
              {near.map((o) => (
                <li key={o.id}><Link href={`/${lang}/flat/?id=${o.id}`}>
                  <strong><Price l={o} /></strong>
                  <span>{facts(o, t, f).slice(0, 4).join(" · ")}</span>
                  <span className="num">{f.ppsqm(o.ppsqm, rent)}</span>
                </Link></li>
              ))}
            </ul>
          )}
        </section>
        {saved && <section className="panel"><h2>{t.flat.yourNotes}</h2><NotesForm id={l.id} saved={saved} /></section>}
        </div>
        {!rent && <Costs price={l.price} {...{ plan, change, upkeep, setUpkeep, setAgency }}
          similar={l.encumbrance || !local ? undefined : Math.round(expectedPrice(l) / 1000) * 1000}
          rental={rental && { ...rental, where: placeName(rental.scope === "district" ? l.district! : l.town) }} />}
      </div>
      {!rent && !l.encumbrance && <BuyOrRent price={l.price} plan={plan} change={change} upkeep={upkeep}
        suggested={(rental ?? rough)?.monthly} rough={rough?.yearly} official={official} />}
      {!rent && <Questions />}

      <p className={stale ? "notice" : "fine"}>{l.first_seen && t.flat.dates(f.date(l.first_seen), f.date(l.last_seen))}</p>
    </>
  );
}
