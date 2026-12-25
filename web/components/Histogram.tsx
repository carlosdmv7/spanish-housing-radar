"use client";
import { useMemo, useState } from "react";
import { useLang } from "./Shell";

interface Props { values: number[]; mark: number; rent: boolean; label: string }
const W = 440, H = 142, BASE = 118, BINS = 18;

/** How €/m² spreads in the comparison area, with this home marked on it. */
export function Histogram({ values, mark, rent, label }: Props) {
  const { t, f } = useLang();
  const [hover, setHover] = useState<number>();
  const { lo, step, bins } = useMemo(() => {
    const all = [...values, mark];
    const min = Math.min(...all), max = Math.max(...all);
    // Round edges, so the axis reads in whole figures.
    const raw = (max - min) / BINS || 1;
    const unit = 10 ** Math.floor(Math.log10(raw));
    const width = [1, 2, 5, 10].map((k) => k * unit).find((k) => k >= raw)!;
    const start = Math.floor(min / width) * width;
    const n = Math.floor((max - start) / width) + 1;
    const counts = Array.from({ length: n }, () => 0);
    for (const v of values) counts[Math.floor((v - start) / width)]!++;
    return { lo: start, step: width, bins: counts };
  }, [values, mark]);

  const bw = W / bins.length;
  const top = Math.max(...bins);
  const x = (v: number) => ((v - lo) / step) * bw;
  const range = (i: number) => `${f.num(lo + i * step)}–${f.ppsqm(lo + (i + 1) * step, rent)}`;
  const mx = x(mark);
  const ticks = [0, Math.floor(bins.length / 2), bins.length];

  return (
    <figure className="hist">
      <figcaption>{label}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} onMouseLeave={() => setHover(undefined)}>
        <line x1="0" x2={W} y1={BASE} y2={BASE} className="axis" />
        {bins.map((n, i) => {
          const h = (n / top) * 84;
          return (
            <g key={i} onMouseEnter={() => setHover(i)}>
              <rect x={i * bw} y="0" width={bw} height={BASE} fill="transparent" />
              {n > 0 && <path className={hover === i ? "bin on" : "bin"}
                d={`M${i * bw + 1} ${BASE}v${-Math.max(h - 3, 1)}q0-3 3-3h${bw - 8}q3 0 3 3v${Math.max(h - 3, 1)}z`} />}
            </g>
          );
        })}
        <line x1={mx} x2={mx} y1="20" y2={BASE} className="mark" />
        <text x={mx} y="13" className="mark-label"
          textAnchor={mx < 70 ? "start" : mx > W - 70 ? "end" : "middle"}>{t.flat.spreadThis}</text>
        {ticks.map((i) => (
          <text key={i} x={i * bw} y={BASE + 20} className="tick"
            textAnchor={i === 0 ? "start" : i === bins.length ? "end" : "middle"}>{f.ppsqm(lo + i * step, rent)}</text>
        ))}
      </svg>
      <p className="hist-tip" aria-hidden="true">{hover === undefined ? " " : `${range(hover)}: ${t.mapCount(bins[hover]!)}`}</p>
      <details>
        <summary>{t.flat.spreadTable}</summary>
        <table><tbody>
          {bins.map((n, i) => n > 0 && <tr key={i}><th scope="row">{range(i)}</th><td>{n}</td></tr>)}
        </tbody></table>
      </details>
    </figure>
  );
}
