"use client";
import { useEffect } from "react";
import { BASE } from "@/lib/data";

export function ToLanguage() {
  useEffect(() => location.replace(`${BASE}/en/${location.search}`), []);
  return null;
}
