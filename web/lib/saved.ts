"use client";
import { useSyncExternalStore } from "react";
import type { Listing } from "./types";

/** Saved homes live in this browser: no account, and nothing about them is sent. */
export const STATUSES = ["interested", "contacted", "visited", "offer", "discarded"] as const;
export type Status = (typeof STATUSES)[number];

export interface SavedHome {
  status: Status;
  note: string;
  savedAt: string;
  /** As it was when saved, to show a price change or a home that has gone. */
  home: Listing;
}
export type SavedHomes = Record<string, SavedHome>;

const KEY = "housing-radar:saved:v1";
const EMPTY: SavedHomes = {};
let raw: string | null | undefined;
let value: SavedHomes = EMPTY;
const listeners = new Set<() => void>();

export function decode(text: string | null): SavedHomes {
  try {
    const v: unknown = JSON.parse(text ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as SavedHomes) : EMPTY;
  } catch {
    return EMPTY;
  }
}

function read(): SavedHomes {
  let now: string | null = null;
  try { now = localStorage.getItem(KEY); } catch { /* storage blocked */ }
  if (now !== raw) { raw = now; value = decode(now); }
  return value;
}

/** False when the browser refuses (private mode, quota, blocked storage). */
function write(next: SavedHomes): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { return false; }
  for (const l of listeners) l();
  return true;
}

function subscribe(l: () => void) {
  listeners.add(l);
  addEventListener("storage", l);
  return () => { listeners.delete(l); removeEventListener("storage", l); };
}

export const useSaved = () => useSyncExternalStore(subscribe, read, () => EMPTY);

export function toggleSaved(home: Listing): boolean {
  const { [home.id]: existing, ...others } = read();
  return write(existing ? others : {
    ...others,
    [home.id]: { status: "interested", note: "", savedAt: new Date().toISOString(), home },
  });
}

export function updateSaved(id: string, patch: Partial<Pick<SavedHome, "status" | "note">>): boolean {
  const all = read();
  const old = all[id];
  return old ? write({ ...all, [id]: { ...old, ...patch } }) : false;
}
