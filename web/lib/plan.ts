"use client";
import { useCallback, useState } from "react";
import { DEFAULT_PLAN, type BuyingPlan } from "./finance";

const KEY = "housing-radar:plan:v1";

function read(): BuyingPlan {
  try {
    return { ...DEFAULT_PLAN, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return DEFAULT_PLAN;
  }
}

/** Your savings, income and loan terms. They do not change from one home to the next. */
export function usePlan(): [BuyingPlan, (patch: Partial<BuyingPlan>) => void] {
  const [plan, setPlan] = useState(read);
  const change = useCallback((patch: Partial<BuyingPlan>) => setPlan((old) => {
    const next = { ...old, ...patch };
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* lasts until the tab closes */ }
    return next;
  }), []);
  return [plan, change];
}
