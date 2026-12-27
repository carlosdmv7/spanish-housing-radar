import type { Lang } from "./i18n";

const LOCALE = { es: "es-ES", en: "en-GB" } as const;

export function formatters(lang: Lang) {
  const loc = LOCALE[lang];
  const num = new Intl.NumberFormat(loc, { maximumFractionDigits: 0, useGrouping: "always" });
  const one = new Intl.NumberFormat(loc, { maximumFractionDigits: 1 });
  const date = new Intl.DateTimeFormat(loc, { day: "numeric", month: "short", timeZone: "UTC" });
  const day = new Intl.DateTimeFormat(loc, { dateStyle: "long", timeZone: "UTC" });
  const month = new Intl.DateTimeFormat(loc, { month: "long", year: "numeric", timeZone: "UTC" });
  // Spanish puts the sign after the figure; English before it.
  const eur = (n: number) => {
    const whole = Math.round(n) || 0; // never "-0"
    return lang === "es" ? `${num.format(whole)} €` : `${whole < 0 ? "-" : ""}€${num.format(Math.abs(whole))}`;
  };
  return {
    num: (n: number) => num.format(n),
    one: (n: number) => one.format(n),
    eur,
    ppsqm: (n: number, rent = false) =>
      rent ? (lang === "es" ? `${one.format(n)} €/m²` : `€${one.format(n)}/m²`)
           : (lang === "es" ? `${num.format(n)} €/m²` : `€${num.format(n)}/m²`),
    signedEur: (n: number) => `${n < 0 ? "−" : "+"}${eur(Math.abs(Math.round(n)))}`,
    pct: (share: number) => `${num.format(Math.abs(share * 100))}%`.replace("%", lang === "es" ? " %" : "%"),
    /** A share that is small but not nothing must not read as 0%. */
    share: (v: number) => `${v > 0 && v < 0.01 ? "<" : ""}${num.format(v > 0 && v < 0.01 ? 1 : v * 100)}${lang === "es" ? " %" : "%"}`,
    signedOne: (n: number) => `${Math.abs(n) < 0.05 ? "" : n < 0 ? "−" : "+"}${one.format(Math.abs(n))}${lang === "es" ? " %" : "%"}`,
    day: (iso: string) => day.format(new Date(iso)),
    date: (iso: string) => date.format(new Date(iso)),
    month: (iso: string) => month.format(new Date(iso)),
  };
}
export type Format = ReturnType<typeof formatters>;

const SMALL = new Set(["de", "del", "dels", "la", "les", "el", "els", "i", "y"]);

/** "l'horta" → "L'Horta", "la pobla de vallbona" → "La Pobla de Vallbona". */
export function placeName(raw: string): string {
  return raw.split(" ").map((w, i) => {
    if (i > 0 && SMALL.has(w)) return w;
    const m = /^([ld]')(.+)$/.exec(w);
    if (m) return (i ? m[1]! : m[1]!.toUpperCase()) + m[2]![0]!.toUpperCase() + m[2]!.slice(1);
    return w.charAt(0).toUpperCase() + w.slice(1);
  }).join(" ");
}

export const areaName = (area: string) => placeName(area.split("/").at(-1)!);
