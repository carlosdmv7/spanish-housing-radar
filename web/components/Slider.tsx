import { useId } from "react";

interface Props {
  label: string;
  value: number;
  /** Lowest, highest, step. */
  range: [number, number, number];
  shown: string;
  onChange: (v: number) => void;
}

/** The label names the input by id: wrapped around both, it would name the output. */
export function Slider({ label, value, range: [min, max, step], shown, onChange }: Props) {
  const id = useId();
  return (
    <div className="slider">
      <label htmlFor={id}>{label}</label><output htmlFor={id}>{shown}</output>
      <input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={shown}
        onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}
