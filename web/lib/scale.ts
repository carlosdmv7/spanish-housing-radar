/** One hue, light to dark: more is darker. Checked for even lightness steps. */
export const RAMP = ["#D5E5DF", "#A9CDC2", "#7FB3A4", "#3E8E7E", "#2E6B5E"] as const;

/** Colours by rank, not by value: one extreme town must not flatten the rest. */
export function quantileColour(values: number[]): (v: number) => string {
  const s = [...values].sort((a, b) => a - b);
  return (v) => {
    const below = s.findIndex((x) => x >= v);
    const share = s.length > 1 ? (below < 0 ? s.length - 1 : below) / (s.length - 1) : 1;
    return RAMP[Math.min(RAMP.length - 1, Math.floor(share * RAMP.length))]!;
  };
}
