"use client";
import Link from "next/link";
import { placeName } from "@/lib/format";
import { CITY } from "@/lib/filters";
import type { Town } from "@/lib/types";
import { useLang } from "./Shell";

export const FLOOD_MAP = "https://visor.gva.es/visor/";
/** From this share of a town's residential land on, flooding is worth a warning. */
const FLOODED = 0.1;

/** What the town is like, on the page of each home in it. Averages, never this address. */
export function TownStrip({ town }: { town: Town }) {
  const { lang, t, f } = useLang();
  const s = t.strip, name = placeName(town.municipality), city = town.municipality === CITY;
  const risky = town.flood_share >= FLOODED;
  const price = town.flat_median_price_eur ?? town.house_median_price_eur;
  const grew = town.population_change_5y_pct;
  return (
    <section className="panel strip" aria-label={s.title(name)}>
      <h2>{s.title(name)}</h2>
      <dl className="pair">
        <div className={risky ? "alarm" : ""}><dt>{s.flood}</dt><dd>{f.share(town.flood_share)}</dd><dd className="fine">{s.floodNote}</dd></div>
        {!city && <div><dt>{s.train}</dt><dd>{town.rail_minutes ? t.areas.minutes(f.num(town.rail_minutes)) : t.areas.noTrain}</dd>
          <dd className="fine">{town.rail_minutes ? t.areas.trainEvery(town.rail_station!, f.num(town.rail_per_hour ?? 0)) : s.noTrainNote(f.one(town.km_to_valencia))}</dd></div>}
        {price && <div><dt>{town.flat_median_price_eur ? t.areas.row.flat : t.areas.row.house}</dt><dd>{f.eur(price)}</dd>
          <dd className="fine">{s.priceNote(town.flat_median_price_eur ? town.flats : town.houses)}</dd></div>}
        {town.population && grew !== undefined && <div><dt>{s.people}</dt><dd>{f.num(town.population)}</dd>
          <dd className="fine">{s.growth(f.signedOne(grew))}</dd></div>}
        {town.homes_sold_12m !== undefined && <div><dt>{s.sold}</dt><dd>{f.num(town.homes_sold_12m)}</dd>
          <dd className="fine">{s.soldNote}</dd></div>}
      </dl>
      {risky && <p className="notice">{s.risky(name)} <a href={FLOOD_MAP} target="_blank" rel="noreferrer">{t.areas.floodMap}</a></p>}
      <p className="fine">{s.note} <Link href={`/${lang}/areas/?t=${encodeURIComponent(town.municipality)}`}>{s.compare}</Link></p>
    </section>
  );
}
