"use client";
import { useMemo } from "react";
import { STATUSES, updateSaved, useSaved, type SavedHome, type Status } from "@/lib/saved";
import type { SiteData } from "@/lib/types";
import { HomeCard } from "./Home";
import { Footer, useLang, WithData } from "./Shell";

export function NotesForm({ id, saved }: { id: string; saved: SavedHome }) {
  const { t } = useLang();
  return (
    <div className="notes">
      <label className="field"><small>{t.saved.status}</small>
        <select value={saved.status} onChange={(e) => updateSaved(id, { status: e.target.value as Status })}>
          {STATUSES.map((s) => <option key={s} value={s}>{t.saved.statuses[s]}</option>)}
        </select>
      </label>
      <label className="field area"><small>{t.saved.note}</small>
        <textarea rows={2} value={saved.note} placeholder={t.saved.notePlaceholder}
          onChange={(e) => updateSaved(id, { note: e.target.value })} />
      </label>
    </div>
  );
}

export function Saved() {
  return <WithData>{(d) => <Watchlist data={d} />}</WithData>;
}

function Watchlist({ data }: { data: SiteData }) {
  const { t, f } = useLang();
  const saved = useSaved();
  const now = useMemo(() => new Map(data.listings.map((l) => [l.id, l])), [data]);
  // Furthest along first, discarded last, then the latest saved.
  const rank = (s: SavedHome) => (s.status === "discarded" ? -1 : STATUSES.indexOf(s.status));
  const order = Object.entries(saved).sort(([, a], [, b]) =>
    rank(b) - rank(a) || b.savedAt.localeCompare(a.savedAt));
  return (
    <div className="page">
      <h1>{t.saved.title}</h1>
      <p className="fine">{t.saved.where}</p>
      {order.length === 0 && <div className="state"><p><strong>{t.saved.empty}</strong></p><p>{t.saved.emptyHint}</p></div>}
      <div className="saved-list">
        {order.map(([id, s]) => {
          const live = now.get(id);
          const change = live ? live.price - s.home.price : 0;
          return (
            <div key={id} className={`saved-item ${s.status}`}>
              <HomeCard l={live ?? s.home} />
              {!live && <p className="notice">{t.saved.gone}</p>}
              {change !== 0 && <p className="notice">{change < 0 ? t.saved.cheaper(f.eur(-change)) : t.saved.dearer(f.eur(change))}</p>}
              <NotesForm id={id} saved={s} />
            </div>
          );
        })}
      </div>
      <Footer />
    </div>
  );
}
