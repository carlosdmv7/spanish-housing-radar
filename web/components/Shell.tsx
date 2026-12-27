"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, type ReactNode } from "react";
import { useSiteData } from "@/lib/data";
import { formatters, type Format } from "@/lib/format";
import { dict, type Dict, type Lang } from "@/lib/i18n";
import { useSaved } from "@/lib/saved";
import type { SiteData } from "@/lib/types";
import { Icon } from "./Icon";

interface Ctx { lang: Lang; t: Dict; f: Format }
const LangContext = createContext<Ctx | null>(null);

export function useLang(): Ctx {
  const c = useContext(LangContext);
  if (!c) throw new Error("useLang outside <Shell>");
  return c;
}

const AUTHOR = {
  name: "Carlos De Manuel", site: "https://carlosdmv7.github.io/personal-portfolio/",
  code: "https://github.com/carlosdmv7/spanish-housing-radar",
};
const TABS = [
  ["explore", ""], ["areas", "areas/"], ["saved", "saved/"], ["how", "how/"],
] as const;

export function Shell({ lang, children }: { lang: Lang; children: ReactNode }) {
  const t = dict[lang];
  const path = usePathname();
  const saved = Object.keys(useSaved()).length;
  const rest = path.replace(/^\/(es|en)\/?/, "");
  const other = lang === "es" ? "en" : "es";
  const current = rest.startsWith("flat") ? "" : rest;

  return (
    <LangContext value={{ lang, t, f: formatters(lang) }}>
      <a className="skip" href="#main">{t.skip}</a>
      <header className="top">
        <Link className="brand" href={`/${lang}/`}>
          <Icon name="radar" /> Housing Radar <span>València</span>
        </Link>
        <nav aria-label="Principal" className="tabs">
          {TABS.map(([key, href]) => (
            <Link key={key} href={`/${lang}/${href}`} aria-current={current === href ? "page" : undefined}>
              <Icon name={key} />
              <span>{t.nav[key]}</span>
              {key === "saved" && saved > 0 && <b className="count">{saved}</b>}
            </Link>
          ))}
        </nav>
        {/* A real navigation, so the page keeps its filters in either language. */}
        <a className="lang" href={`../`} hrefLang={other} lang={other}
          onClick={(e) => {
            e.preventDefault();
            location.assign(location.pathname.replace(`/${lang}/`, `/${other}/`) + location.search);
          }}>
          {t.otherLang}
        </a>
      </header>
      <main id="main">{children}</main>
    </LangContext>
  );
}

export function Footer() {
  const { lang, t } = useLang();
  return (
    <footer className="foot">
      <p>{t.by} <a href={AUTHOR.site}>{AUTHOR.name}</a> · <a href={AUTHOR.code}>{t.how.links.code}</a> · <Link href={`/${lang}/costs/`}>{t.costs.title}</Link></p>
      <p>{t.footer}</p>
    </footer>
  );
}

/** Runs the page once the data is in; says so plainly when it is not. */
export function WithData({ children }: { children: (d: SiteData) => ReactNode }) {
  const { t } = useLang();
  const { data, failed, retry } = useSiteData();
  if (data) return children(data);
  return (
    <div className="state" role="status">
      <p>{failed ? t.loadError : t.loading}</p>
      {failed && <button className="btn" onClick={retry}>{t.retry}</button>}
    </div>
  );
}
