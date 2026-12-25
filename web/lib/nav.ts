"use client";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

/**
 * The list a home was opened from, for its "back to homes" link. In memory: a home
 * opened from a shared link has no list behind it, whatever the tab's history says.
 */
export const list = { search: "", shown: 0, odd: false, justLeft: false };

/**
 * The query string as state. The address is the truth; this is a copy that changes
 * at once, because Next updates its own a moment later and a checkbox bound to that
 * visibly flicks back. Links and the back button re-sync it.
 */
export function useQuery(): [string, (next: string) => void] {
  const params = useSearchParams().toString();
  const [query, setQuery] = useState(params && `?${params}`);
  useEffect(() => setQuery(location.search), [params]);
  const write = useCallback((next: string) => {
    history.replaceState(null, "", location.pathname + next);
    setQuery(next);
  }, []);
  return [query, write];
}
