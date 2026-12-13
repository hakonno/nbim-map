import releases from "@/data/releases.json";

export type Currency = "NOK" | "USD";
export type Group = "country" | "region";
type Release = (typeof releases)[number];

export function amount(value: number) {
  const billions = Math.abs(value) >= 1e9;
  return (
    (value / (billions ? 1e9 : 1e6)).toLocaleString("en-GB", {
      maximumFractionDigits: 2,
    }) + (billions ? "bn" : "m")
  );
}

// The international fund is an allocation, even though it has no map pin.
// Keep absent rows missing so a new disclosure cannot imply a 100% loss.
export function allocations(
  release: Release,
  currency: Currency,
  group: Group,
) {
  const result = new Map<string, number>();
  for (const row of release.finance.areas) {
    const key = row[group];
    result.set(key, (result.get(key) ?? 0) + row[currency]);
  }
  return result;
}

export function breakdown(
  now: Release,
  prior: Release | undefined,
  currency: Currency,
  group: Group,
) {
  const values = allocations(now, currency, group);
  const previous = prior
    ? allocations(prior, currency, group)
    : new Map<string, number>();
  const total = [...values.values()].reduce((sum, v) => sum + v, 0);
  const rows = [...new Set([...values.keys(), ...previous.keys()])]
    .map((name) => {
      const current = values.get(name);
      const before = previous.get(name);
      return {
        name,
        current,
        share: current != null && total ? current / total : undefined,
        change:
          current != null && before != null ? current - before : undefined,
      };
    })
    .sort((a, b) => (b.current ?? -Infinity) - (a.current ?? -Infinity));
  return { rows, total, gap: now.finance.market[currency] - total };
}
