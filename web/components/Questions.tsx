"use client";
import { useState } from "react";
import { dict } from "@/lib/i18n";
import { useLang } from "./Shell";

const LAW = "https://www.boe.es/buscar/act.php?id=BOE-A-2023-12203#a3-3";

/** What to ask the seller before paying a deposit, ready to send. */
export function Questions() {
  const { lang, t } = useLang();
  const q = t.questions;
  const [copied, setCopied] = useState(false);
  async function copy() {
    // The agency reads Spanish, whatever language the page is in.
    const { hello, items } = dict.es.questions;
    await navigator.clipboard.writeText([hello, ...items.map(([ask], i) => `${i + 1}. ${ask}`)].join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <section className="panel questions">
      <h2>{q.title}</h2>
      <p>{q.lead} <a href={LAW} target="_blank" rel="noreferrer">{q.law}</a></p>
      <ol>{q.items.map(([ask, why], i) => (
        <li key={ask}><strong>{ask}</strong><span className="fine">{why}</span>
          {lang !== "es" && <span className="fine" lang="es">{dict.es.questions.items[i]![0]}</span>}</li>
      ))}</ol>
      <button className="btn" onClick={copy}><span aria-live="polite">{copied ? q.copied : q.copy}</span></button>
    </section>
  );
}
