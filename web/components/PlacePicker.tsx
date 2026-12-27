"use client";
import { useMemo, useRef, useState } from "react";
import { CITY, togglePlace, TOWNS } from "@/lib/filters";
import { areaName } from "@/lib/format";
import type { Dict } from "@/lib/i18n";
import type { Listing } from "@/lib/types";
import { Icon } from "./Icon";
import { useLang } from "./Shell";

interface Props { homes: Listing[]; chosen: string[]; onChange: (areas: string[]) => void }

/** "All towns" is a choice too, and has no name of its own on the map. */
export const placeLabel = (a: string, t: Dict) => (a === TOWNS ? t.filters.onlyTowns : areaName(a));

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** A dialog with every place that has homes. The map does the same by touch. */
export function PlacePicker({ homes, chosen, onChange }: Props) {
  const { t } = useLang();
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const { towns, barrios } = useMemo(() => {
    const count = new Map<string, number>();
    for (const l of homes) {
      count.set(l.town, (count.get(l.town) ?? 0) + 1);
      if (l.area !== l.town) count.set(l.area, (count.get(l.area) ?? 0) + 1);
    }
    const all = [...count].sort((a, b) => a[0].localeCompare(b[0], "ca"));
    return { towns: all.filter(([a]) => !a.includes("/")), barrios: all.filter(([a]) => a.includes("/")) };
  }, [homes]);

  const toggle = (area: string) => onChange(togglePlace(chosen, area));
  const outside = homes.filter((l) => l.town !== CITY).length;
  const label = chosen.length === 0 ? t.filters.anywhere
    : chosen.length <= 2 ? chosen.map((a) => placeLabel(a, t)).join(", ") : `${placeLabel(chosen[0]!, t)} +${chosen.length - 1}`;

  const group = (title: string, areas: [string, number][]) => {
    const hits = areas.filter(([a]) => plain(areaName(a)).includes(plain(query)));
    return hits.length > 0 && (
      <fieldset>
        <legend>{title}</legend>
        {hits.map(([a, n]) => (
          <label key={a} className="check">
            <input type="checkbox" checked={chosen.includes(a)} onChange={() => toggle(a)} />
            <span>{a === "valència" ? `${areaName(a)} (${t.filters.wholeCity.toLowerCase()})` : areaName(a)}</span>
            <small>{n}</small>
          </label>
        ))}
      </fieldset>
    );
  };

  return (
    <>
      <button className={`field-btn${chosen.length ? " set" : ""}`} aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}>
        <small>{t.filters.where}</small><span>{label}</span>
      </button>
      <dialog ref={dialog} className="sheet" aria-label={t.filters.where}
        onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}>
        <div className="sheet-head">
          <input type="search" value={query} placeholder={t.filters.searchPlace}
            aria-label={t.filters.searchPlace} onChange={(e) => setQuery(e.target.value)} />
          <button className="btn compact" aria-label="×" onClick={() => dialog.current?.close()}><Icon name="close" /></button>
        </div>
        <div className="sheet-body">
          {!query && outside > 0 && <label className="check"><input type="checkbox" checked={chosen.includes(TOWNS)} onChange={() => toggle(TOWNS)} />
            <span>{t.filters.onlyTowns}</span><small>{outside}</small></label>}
          {group(t.filters.towns, towns)}
          {group(t.filters.barrios, barrios)}
        </div>
        <div className="sheet-foot">
          <button className="btn" onClick={() => onChange([])}>{t.filters.clear}</button>
          <button className="btn primary" onClick={() => dialog.current?.close()}>OK</button>
        </div>
      </dialog>
    </>
  );
}
