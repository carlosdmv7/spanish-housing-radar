"use client";
import { useState } from "react";
import { UPKEEP } from "@/lib/finance";
import { useQuery } from "@/lib/nav";
import { usePlan } from "@/lib/plan";
import { BuyOrRent } from "./BuyOrRent";
import { CheckHome } from "./CheckHome";
import { Costs } from "./Costs";
import { Questions } from "./Questions";
import { Footer, useLang } from "./Shell";

/** The costs of a home that is not in the list: only its price is needed. */
export function Calculator() {
  const { t } = useLang();
  const [query, setQuery] = useQuery();
  const typed = Number(new URLSearchParams(query).get("price"));
  const price = Number.isFinite(typed) && typed > 0 ? typed : 0;
  const [stored, change] = usePlan();
  const [agencyPct, setAgency] = useState(0);
  const plan = { ...stored, depositPct: Math.max(stored.depositPct, 100 - stored.bankPct), agencyPct };
  const [upkeep, setUpkeep] = useState(UPKEEP.flat);
  return (
    <div className="page">
      <h1>{t.costs.title}</h1>
      <p>{t.costs.lead}</p>
      <label className="field price-field"><small>{t.costs.price}</small>
        <input type="number" inputMode="numeric" placeholder="€" min={0} step={1000} value={price || ""}
          onChange={(e) => setQuery(Number(e.target.value) > 0 ? `?price=${Number(e.target.value)}` : "")} /></label>
      {price > 0 && <>
        <Costs price={price} {...{ plan, change, upkeep, setUpkeep, setAgency }} />
        <BuyOrRent price={price} {...{ plan, change, upkeep }} noted={false} />
      </>}
      <CheckHome />
      <Questions />
      <Footer />
    </div>
  );
}
