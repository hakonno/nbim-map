import { useMemo } from "react";
import type { AtlasBounds as Bounds } from "./AtlasMap";
import { type Holding, type SearchPoint, nameOf } from "@/lib/atlas";
import { stakeOptions, type Stake } from "@/lib/stakes";

const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
export const contains = (b: Bounds, p: Holding) =>
  p.lat >= b[1] &&
  p.lat <= b[3] &&
  [p.lng, p.lng + 360, p.lng - 360].some((v) => v >= b[0] && v <= b[2]);

// Keep the map source independent of its viewport. Panning can narrow the
// list and stake counts without changing the points or triggering a refit.
export function useHoldings(
  pool: SearchPoint[] | undefined,
  options: Holding[] | undefined,
  {
    country,
    sector,
    stake,
    query,
  }: { country: string; sector: string; stake: Stake; query: string },
  bounds: Bounds | null,
) {
  const countries = useMemo(
    () => Array.from(new Set(options?.map((p) => p.country))).sort(),
    [options],
  );
  const sectors = useMemo(
    () => Array.from(new Set(options?.map((p) => p.sector))).sort(),
    [options],
  );
  const matches = useMemo(() => {
    const tokens = normalize(query.trim()).split(/\s+/);
    return (pool ?? []).filter(
      (p) =>
        (!country || country === p.country) &&
        (!sector || sector === p.sector) &&
        (!query ||
          tokens.every((t) =>
            normalize(
              [p.address, p.country, p.partner, p.sector].join(" "),
            ).includes(t),
          )),
    );
  }, [pool, country, sector, query]);
  const choices = useMemo(() => stakeOptions(matches), [matches]);
  const filtered = useMemo(
    () =>
      choices
        .find((c) => c.value === stake)!
        .points.toSorted((a, b) =>
          a.address.localeCompare(b.address, "en", { numeric: true }),
        ),
    [choices, stake],
  );
  const points = useMemo(
    () =>
      filtered.map((p) => ({
        id: p.id,
        name: nameOf(p),
        country: p.country,
        lat: p.lat,
        lng: p.lng,
      })),
    [filtered],
  );
  const visible = useMemo(
    () => (bounds ? filtered.filter((p) => contains(bounds, p)) : filtered),
    [filtered, bounds],
  );
  const ranking = useMemo(() => {
    const totals = new Map<string, number>();
    for (const { country } of filtered)
      totals.set(country, (totals.get(country) ?? 0) + 1);
    return countries
      .map((name) => ({ name, n: totals.get(name) ?? 0 }))
      .sort((a, b) => b.n - a.n);
  }, [countries, filtered]);

  const counts = useMemo(
    () =>
      choices.map(({ value, label, points }) => ({
        value,
        label,
        total: bounds
          ? points.filter((p) => contains(bounds, p)).length
          : points.length,
      })),
    [choices, bounds],
  );
  return { countries, sectors, filtered, visible, points, ranking, counts };
}
