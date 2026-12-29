"use client";
import { useEffect, useState } from "react";
import type { SiteData } from "./types";

export const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
export const dataUrl = (file: string) => `${BASE}/data/${file}`;

async function get<T>(file: string): Promise<T> {
  const r = await fetch(dataUrl(file));
  if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`);
  return r.json() as Promise<T>;
}

let pending: Promise<SiteData> | undefined;

/** The covered towns, without the adverts. */
export const loadTowns = () => get<Pick<SiteData, "towns">>("areas.json")
  .then((a) => a.towns.map((x) => x.municipality).sort((x, y) => x.localeCompare(y, "ca")));

/** One download per visit, shared by every page. A failure can be retried. */
function load(): Promise<SiteData> {
  pending ??= Promise.all([
    get<SiteData["listings"]>("listings.json"),
    get<Pick<SiteData, "towns" | "districts" | "trend">>("areas.json"),
    get<SiteData["meta"]>("meta.json"),
  ]).then(([listings, areas, meta]) => ({ listings, ...areas, meta }))
    .catch((e: unknown) => { pending = undefined; throw e; });
  return pending;
}

export function useSiteData() {
  const [data, setData] = useState<SiteData>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setFailed(false);
    load().then((d) => live && setData(d), () => live && setFailed(true));
    return () => { live = false; };
  }, [attempt]);
  return { data, failed, retry: () => setAttempt((n) => n + 1) };
}
