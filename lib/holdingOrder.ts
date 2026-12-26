// The first choice for each column is the order used on its first click.
export const orders = {
  name: ["name", "name-desc"],
  stake: ["stake", "stake-asc"],
  change: ["change", "change-asc"],
  value: ["value", "value-asc"],
} as const;
export type Column = keyof typeof orders;
export type Order = (typeof orders)[Column][number];
export const minima = [0, 0.1, 1, 3, 5, 10, 20] as const;
export const ascending = (order: Order | "") =>
  order === "name" || order.endsWith("-asc");

const names = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
type Row = { short: string; value: number; own?: number; rank: number };

/** Keep the disclosure in value order for the tiles, peers and detail ranks.
 * An empty order keeps the source order, including the two lists of changes. */
export function orderedHoldings<T extends Row>(
  rows: T[],
  order: Order | "",
  change?: (row: T) => number | undefined,
) {
  if (!order) return rows;
  const sign = ascending(order) ? 1 : -1;
  if (order === "name" || order === "name-desc")
    return rows.toSorted(
      (a, b) => sign * names.compare(a.short, b.short) || a.rank - b.rank,
    );
  function metric(row: T) {
    // Only equities encode unavailable ownership as zero.
    if (order === "stake" || order === "stake-asc") return row.own || undefined;
    if (order === "change" || order === "change-asc") return change?.(row);
    return row.value;
  }
  return rows.toSorted((a, b) => {
    const x = metric(a);
    const y = metric(b);
    // Missing observations come last in both directions. A zero change is real.
    if (x === undefined || y === undefined)
      return (
        Number(x === undefined) - Number(y === undefined) || a.rank - b.rank
      );
    return sign * (x - y) || a.rank - b.rank;
  });
}
