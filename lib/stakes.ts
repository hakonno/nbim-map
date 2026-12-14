import type { Holding } from "./atlas";

export const stakes = {
  "": "All stakes",
  minority: "Below 50%",
  majority: "50% to <100%",
  full: "100%",
};
export type Stake = keyof typeof stakes;

export function stakeOf(p: Holding): Stake {
  return p.ownership === 100
    ? "full"
    : p.ownership < 50
      ? "minority"
      : "majority";
}

// Archived versions arrive newest first. An ID can match several stake ranges
// over time, but only its newest matching observation counts in each range.
export function stakeOptions<T extends Holding>(matches: T[]) {
  const groups = {
    "": new Map<string, T>(),
    minority: new Map<string, T>(),
    majority: new Map<string, T>(),
    full: new Map<string, T>(),
  };
  for (const p of matches) {
    const bucket = stakeOf(p);
    if (!groups[""].has(p.id)) groups[""].set(p.id, p);
    if (!groups[bucket].has(p.id)) groups[bucket].set(p.id, p);
  }
  return (Object.keys(stakes) as Stake[]).map((value) => {
    const points = Array.from(groups[value].values());
    return { value, label: stakes[value], points };
  });
}
