"use client";
import { useEffect, useState, type PointerEvent } from "react";

interface Series { name: string; tone: "one" | "two"; values: number[] }
interface Props {
  label: string;
  series: Series[];
  /** One per value: the short text under the axis and the full one in the readout. */
  ticks: Record<number, string>;
  name: (i: number) => string;
  format: (v: number) => string;
  /** The point to read out while nothing is hovered. */
  at: number;
  table: string;
}
const W = 480, H = 220, RIGHT = 8, TOP = 12, BASE = 190;

/** Round steps that cover the range in three to six lines. */
function levels(lo: number, hi: number): number[] {
  const raw = (hi - lo || 1) / 4;
  const unit = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((k) => k * unit).find((k) => k >= raw)!;
  // Whole multiples of the step: adding it up drifts, and zero would not be zero.
  const first = Math.floor(lo / step), last = Math.max(first + 1, Math.ceil(hi / step));
  return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step);
}

/** One or two lines over time. The readout above doubles as the legend. */
export function Lines({ label, series, ticks, name, format, at, table }: Props) {
  const [hover, setHover] = useState<number>();
  useEffect(() => setHover(undefined), [at]);
  const n = series[0]!.values.length;
  const all = series.flatMap((s) => s.values);
  const grid = levels(Math.min(0, ...all), Math.max(0, ...all));
  const lo = grid[0]!, hi = grid.at(-1)!;
  // Room for the longest figure, so no line runs through the labels.
  const LEFT = Math.max(...grid.map((v) => format(v).length)) * 7.6 + 8;
  const x = (i: number) => LEFT + (i / Math.max(1, n - 1)) * (W - LEFT - RIGHT);
  const y = (v: number) => BASE - ((v - lo) / (hi - lo)) * (BASE - TOP);
  const shown = Math.min(hover ?? at, n - 1);
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    setHover(Math.max(0, Math.min(n - 1, Math.round(((px - LEFT) / (W - LEFT - RIGHT)) * (n - 1)))));
  };
  return (
    <figure className="lines">
      <figcaption>{label}</figcaption>
      <p className="lines-read"><span>{name(shown)}</span>
        {series.map((s) => <span key={s.name}><i className={s.tone} />{s.name} <strong>{format(s.values[shown]!)}</strong></span>)}</p>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}
        onPointerMove={move} onPointerDown={move} onPointerLeave={(e) => { if (e.pointerType === "mouse") setHover(undefined); }}>
        <rect width={W} height={H} fill="transparent" />
        {grid.map((v) => <line key={v} x1={LEFT} x2={W - RIGHT} y1={y(v)} y2={y(v)} className={v === 0 ? "axis" : "grid"} />)}
        <line x1={x(shown)} x2={x(shown)} y1={TOP} y2={BASE} className="cross" />
        {series.map((s) => <path key={s.name} className={s.tone} d={`M${s.values.map((v, i) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("L")}`} />)}
        {series.map((s) => <circle key={s.name} className={s.tone} cx={x(shown)} cy={y(s.values[shown]!)} r="5" />)}
        {grid.map((v) => <text key={v} x={LEFT - 8} y={y(v) + 4} textAnchor="end">{format(v)}</text>)}
        {Object.entries(ticks).map(([i, text]) => (
          <text key={i} x={x(Number(i))} y={BASE + 20}
            textAnchor={Number(i) === 0 ? "start" : Number(i) === n - 1 ? "end" : "middle"}>{text}</text>
        ))}
      </svg>
      <details>
        <summary>{table}</summary>
        <table>
          <thead><tr><th />{series.map((s) => <th key={s.name} scope="col">{s.name}</th>)}</tr></thead>
          <tbody>{Array.from({ length: n }, (_, i) => (
            <tr key={i}><th scope="row">{name(i)}</th>{series.map((s) => <td key={s.name}>{format(s.values[i]!)}</td>)}</tr>
          ))}</tbody>
        </table>
      </details>
    </figure>
  );
}
