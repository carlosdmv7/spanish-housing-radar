"use client";
import { useState } from "react";
import { Icon } from "./Icon";
import { useLang } from "./Shell";

export function ShareButton() {
  const { t } = useLang();
  const [copied, setCopied] = useState(false);
  async function share() {
    const url = location.href;
    if (navigator.share && matchMedia("(pointer: coarse)").matches) {
      await navigator.share({ url, title: document.title }).catch(() => undefined);
      return;
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <button className="btn" onClick={share}>
      <Icon name="share" /><span aria-live="polite">{copied ? t.copied : t.share}</span>
    </button>
  );
}
