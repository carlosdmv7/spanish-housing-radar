"use client";
import type { Effect } from "@/lib/types";
import { Footer, useLang, WithData } from "./Shell";

const REPO = "https://github.com/carlosdmv7/spanish-housing-radar";
const LINKS = {
  code: REPO, adr: `${REPO}/tree/main/docs/adr`,
  lineage: "https://carlosdmv7.github.io/spanish-housing-radar/",
  streamlit: "https://spanish-housing-radar-carlosdmv7.streamlit.app",
};
const ORDER = ["ln_size", "needs_work", "renovated", "no_lift", "garage_included"];

export function How() {
  const { t, f } = useLang();
  // Size is a slope on ln(m²): show what 10% more floor does.
  const change = (e?: Effect) => {
    if (!e) return "–";
    const share = Math.exp(e.effect * (e.feature === "ln_size" ? Math.log(1.1) : 1)) - 1;
    return `${share < 0 ? "−" : "+"}${f.pct(share)}`;
  };
  return (
    <div className="page prose">
      <h1>{t.how.title}</h1>
      <p className="big">{t.how.lead}</p>
      <h2>{t.how.s1}</h2><p>{t.how.p1}</p>
      <h2>{t.how.s2}</h2><p>{t.how.p2}</p>
      <WithData>{({ meta }) => {
        const find = (type: string, feature: string) =>
          meta.effects.find((e) => e.property_type === type && e.feature === feature);
        const flats = find("apartment", "ln_size"), houses = find("house", "ln_size");
        return (
          <>
            <div className="scroll"><table>
              <thead><tr><th scope="col">{t.how.effectCol}</th><th scope="col">{t.types.apartment}</th><th scope="col">{t.types.house}</th></tr></thead>
              <tbody>{ORDER.map((k) => (
                <tr key={k}><th scope="row">{t.how.effect[k]}</th>
                  {(["apartment", "house"] as const).map((type) => {
                    const e = find(type, k);
                    return <td key={type}>{change(e)}{e && k !== "ln_size" && <small>{t.how.basisN(e.listings_with_feature, e.listings)}</small>}</td>;
                  })}</tr>
              ))}</tbody>
            </table></div>
            {flats && houses && <p>{t.how.r2(f.pct(flats.cv_r2), f.pct(houses.cv_r2))}</p>}
            <h2>{t.how.s3}</h2><p>{t.how.p3}</p>
            <ul>{Object.entries(meta.screened).sort((a, b) => b[1] - a[1]).map(([k, n]) => (
              <li key={k}>{f.num(n)}: {t.how.screened[k] ?? k}</li>
            ))}</ul>
            <p className="fine">{t.how.updated(f.date(meta.last_seen), f.num(meta.listings))}</p>
          </>
        );
      }}</WithData>
      <h2>{t.how.s4}</h2>
      <ul>{t.how.limits.map((x) => <li key={x}>{x}</li>)}</ul>
      <h2>{t.how.s5}</h2><p>{t.how.sources}</p>
      <h2>{t.how.s6}</h2><p>{t.how.p6}</p>
      <p className="links">{(Object.keys(LINKS) as (keyof typeof LINKS)[]).map((k) => (
        <a key={k} className="btn" href={LINKS[k]}>{t.how.links[k]}</a>
      ))}</p>
      <Footer />
    </div>
  );
}
