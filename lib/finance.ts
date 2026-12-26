import releases from "@/data/releases.json";

export type Currency = "NOK" | "USD";
export type Group = "country" | "region";
type Release = (typeof releases)[number];

// Building an Intl formatter is expensive, so share one across calls.
const amountFormat = new Intl.NumberFormat("en-GB", {
  maximumFractionDigits: 2,
});

export function amount(value: number) {
  const billions = Math.abs(value) >= 1e9;
  return (
    amountFormat.format(value / (billions ? 1e9 : 1e6)) +
    (billions ? "bn" : "m")
  );
}

// Kroner are written the Norwegian way, because most who read sums in kroner
// are Norwegian. To them a "billion" is a thousand times more than in English,
// and a comma marks decimals, so "1,191bn" can be misread twice.
const space = "\u00a0";
const norwegian = (text: string) =>
  text
    .replaceAll(",", space)
    .replace(".", ",")
    .replace(/(bn|m)$/, (unit) => space + (unit === "bn" ? "mrd." : "mill."));

/** An English sum for tables, "1,191bn", as its currency is written:
 *  "1 191 mrd." in kroner. */
export const bareSum = (sum: string, currency: Currency) =>
  currency === "NOK" ? norwegian(sum) : sum;

/** The same with the currency: "1 191 mrd. kr" or "$124bn". */
export const fullSum = (sum: string, currency: Currency, dollars = "$") =>
  currency === "NOK" ? norwegian(sum) + space + "kr" : dollars + sum;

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
