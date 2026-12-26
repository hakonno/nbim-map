import { useEffect, useMemo, useState } from "react";
import releases from "@/data/releases.json";
import type { Holding, Snapshot } from "@/lib/atlas";

const NOTHING: Holding[] = [];

/** The buildings on the list of one date, in one country or in all of them. */
export function useBuildings(
  date: string | undefined,
  /** The country as the property list names it, or "" for the world. */
  country: string,
  /** The newest list, which the site has loaded already. */
  newest: Snapshot | undefined,
  load: (index: number) => Promise<Snapshot>,
) {
  const [older, setOlder] = useState<{ date: string; points: Holding[] }>();
  const past = date !== newest?.date;
  useEffect(() => {
    if (!date || !past) return;
    let live = true;
    const index = releases.findIndex((r) => r.date === date);
    // The first buildings came in 2011.
    (index < 0 ? Promise.resolve({ points: NOTHING }) : load(index)).then(
      ({ points }) => live && setOlder({ date, points }),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [date, past, load]);
  const points = past ? older?.date === date && older?.points : newest?.points;
  return useMemo(
    () =>
      !date || !points
        ? NOTHING
        : country
          ? points.filter((p) => p.country === country)
          : points,
    [date, points, country],
  );
}
