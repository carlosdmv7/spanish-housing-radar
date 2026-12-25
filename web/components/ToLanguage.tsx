"use client";
import { useEffect } from "react";
import { BASE } from "@/lib/data";

export function ToLanguage() {
  useEffect(() => {
    const spanish = navigator.languages.some((l) => /^(es|ca|gl|eu)\b/i.test(l));
    location.replace(`${BASE}/${spanish ? "es" : "en"}/${location.search}`);
  }, []);
  return null;
}
