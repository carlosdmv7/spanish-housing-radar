"use client";
/** The pieces every page uses to describe one home. */
import Link from "next/link";
import { useState } from "react";
import { areaName, placeName, type Format } from "@/lib/format";
import type { Dict } from "@/lib/i18n";
import { toggleSaved, useSaved } from "@/lib/saved";
import type { Listing } from "@/lib/types";
import { gap, isWide, tierOf, tooCheap } from "@/lib/verdict";
import { Icon } from "./Icon";
import { useLang } from "./Shell";

export function where(l: Listing): string {
  if (l.town !== "valència") return [l.barrio, l.town].filter(Boolean).map((s) => placeName(s!)).join(", ");
  return [l.barrio ?? l.district, l.town].filter(Boolean).map((s) => placeName(s!)).join(", ");
}

/** The place the comparison is made in, in words: "Russafa", "Paterna". */
export function scopeName(l: Listing, t: Dict): string {
  const raw = l.level === "neighbourhood" ? l.barrio : l.level === "district" ? l.district
    : l.level === "comarca" ? l.comarca : l.town;
  return raw ? placeName(raw) : t.flat.level[l.level];
}

export function facts(l: Listing, t: Dict, f: Format): string[] {
  const out: string[] = [];
  if (l.rooms !== undefined) out.push(t.rooms(l.rooms));
  out.push(`${f.num(l.sqm)} m²`);
  if (l.floor !== undefined) out.push(t.floor(l.floor));
  if (l.exterior !== undefined && l.type !== "house") out.push(l.exterior ? t.exterior : t.interior);
  if (l.lift !== undefined) out.push(l.lift ? t.lift : t.noLift);
  if (l.garage) out.push(t.garage[l.garage] + (l.garage_price ? ` (+${f.eur(l.garage_price)})` : ""));
  return out;
}

export function gapText(l: Listing, t: Dict, f: Format): string {
  const g = gap(l);
  const than = isWide(l) ? t.than.wide(scopeName(l, t)) : l.adjusted ? t.than.similar : t.than.area;
  return Math.round(g * 100) === 0 ? t.gapSame(than) : t.gapLine(f.pct(g), g < 0, than);
}

/** The verdict in words. Far too cheap is a question to ask, not a very good price. */
export function verdictOf(l: Listing, t: Dict): { label: string; tone: string } {
  return tooCheap(l) ? { label: t.tooCheap, tone: "odd" } : { label: t.tier[tierOf(l)], tone: tierOf(l) };
}

/** Where the price falls against similar homes: left is cheaper, ±40% wide. */
export function Gauge({ l, large }: { l: Listing; large?: boolean }) {
  const { t } = useLang();
  const at = 50 + Math.max(-1, Math.min(1, gap(l) / 0.4)) * 50;
  const from = Math.min(at, 50);
  return (
    <div className={`gauge ${tooCheap(l) ? "odd" : tierOf(l)}${large ? " large" : ""}`} aria-hidden="true">
      <div className="track">
        <i className="span" style={{ left: `${from}%`, width: `${Math.abs(at - 50)}%` }} />
        <i className="mid" />
        <i className="dot" style={{ left: `${at}%` }} />
      </div>
      {large && (
        <div className="ends"><span>{t.gauge.cheaper}</span><span>{t.gauge.similar}</span><span>{t.gauge.dearer}</span></div>
      )}
    </div>
  );
}

export function SaveButton({ l, compact }: { l: Listing; compact?: boolean }) {
  const { t } = useLang();
  const isSaved = !!useSaved()[l.id];
  const [blocked, setBlocked] = useState(false);
  return (
    <>
      <button className={`btn save${isSaved ? " on" : ""}${compact ? " compact" : ""}`} aria-pressed={isSaved}
        aria-label={compact ? (isSaved ? t.unsave : t.save) : undefined}
        onClick={() => setBlocked(!toggleSaved(l))}>
        <Icon name="saved" filled={isSaved} />
        {!compact && <span>{isSaved ? t.savedOne : t.save}</span>}
      </button>
      {blocked && <span className="warn" role="alert">{t.saved.storageError}</span>}
    </>
  );
}

export function Flags({ l }: { l: Listing }) {
  const { t, f } = useLang();
  return (
    <>
      {l.encumbrance && <span className="flag alarm">{t.encumbrance[l.encumbrance] ?? l.encumbrance}</span>}
      {l.condition && <span className={`flag${l.condition === "needs_work" ? " alarm" : ""}`}>{t.condition[l.condition]}</span>}
      {l.previous_price && l.previous_price > l.price && <span className="flag">{t.priceDrop(f.eur(l.previous_price))}</span>}
      {isWide(l) && !l.encumbrance && !l.few_comps && <span className="flag quiet">{t.wide}</span>}
      {l.few_comps && <span className="flag quiet">{t.fewComps}</span>}
    </>
  );
}

export function Price({ l }: { l: Listing }) {
  const { t, f } = useLang();
  return <>{f.eur(l.price)}{l.op === "rent" && <small>{t.perMonth}</small>}</>;
}

export function HomeCard({ l }: { l: Listing }) {
  const { lang, t, f } = useLang();
  const verdict = verdictOf(l, t);
  return (
    <article className="card">
      <div className="card-head">
        <h3><Link href={`/${lang}/flat/?id=${l.id}`}><Price l={l} /></Link></h3>
        <SaveButton l={l} compact />
      </div>
      <p className="place">{t.type[l.type]} · {where(l)}</p>
      <p className="facts">{facts(l, t, f).join(" · ")}</p>
      {l.encumbrance ? (
        <p className="verdict"><strong>{t.notComparable}</strong></p>
      ) : (
        <>
          <Gauge l={l} />
          <p className="verdict"><strong className={verdict.tone}>{verdict.label}</strong> {gapText(l, t, f)}</p>
        </>
      )}
      <p className="flags"><Flags l={l} /></p>
      <p className="card-foot"><span>{t.seen(f.date(l.last_seen))}</span>
        <a href={l.url} target="_blank" rel="noreferrer" title={t.photosHint}>{t.photos} <Icon name="out" /></a></p>
    </article>
  );
}

export { areaName };
