"use client";
import { useSyncExternalStore } from "react";
import { DEFAULT_PLAN, type BuyingPlan } from "./finance";

const KEY = "housing-radar:plan:v1";
let plan: BuyingPlan | undefined;
const watchers = new Set<() => void>();

function read(): BuyingPlan {
  try {
    plan ??= { ...DEFAULT_PLAN, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch { /* unreadable or blocked: start from the defaults */ }
  return (plan ??= DEFAULT_PLAN);
}

function change(patch: Partial<BuyingPlan>) {
  plan = { ...read(), ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(plan)); } catch { /* lasts until the tab closes */ }
  watchers.forEach((tell) => tell());
}

const watch = (tell: () => void) => {
  watchers.add(tell);
  return () => { watchers.delete(tell); };
};

/**
 * Your savings, income and loan terms. They do not change from one home to the next,
 * and two parts of a page that use them always agree.
 */
export function usePlan(): [BuyingPlan, typeof change] {
  return [useSyncExternalStore(watch, read, () => DEFAULT_PLAN), change];
}
