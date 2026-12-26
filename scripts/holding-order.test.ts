import { expect, it } from "vitest";
import { orderedHoldings } from "../lib/holdingOrder";

const rows = [
  { short: "Company 10", rank: 1, value: 120, own: 0 },
  { short: "Company 2", rank: 2, value: 80, own: 5 },
  { short: "A", rank: 3, value: 15, own: 0.0002 },
  { short: "B", rank: 4, value: 11, own: 5 },
  { short: "C", rank: 5, value: -1, own: 0 },
];

it("orders by unrounded stake, then value rank, with unavailable stakes last either way", () => {
  expect(orderedHoldings(rows, "stake").map((x) => x.rank)).toEqual([
    2, 4, 3, 1, 5,
  ]);
  expect(orderedHoldings(rows, "stake-asc").map((x) => x.rank)).toEqual([
    3, 2, 4, 1, 5,
  ]);
  expect(rows.map((x) => x.rank)).toEqual([1, 2, 3, 4, 5]);
});

it("orders displayed names naturally and preserves change order until a column is chosen", () => {
  const changed = [rows[3], rows[1], rows[0]];
  expect(orderedHoldings(changed, "")).toBe(changed);
  expect(orderedHoldings(changed, "name").map((x) => x.rank)).toEqual([
    4, 2, 1,
  ]);
  expect(orderedHoldings(changed, "name-desc").map((x) => x.rank)).toEqual([
    1, 2, 4,
  ]);
  expect(orderedHoldings(changed, "value").map((x) => x.rank)).toEqual([
    1, 2, 4,
  ]);
  expect(orderedHoldings(rows, "value-asc")[0].value).toBe(-1);
});

it("keeps actual zero changes between increases and decreases, before unmatched issuers", () => {
  const changes = [undefined, -17, 0, 31, undefined];
  const change = (row: (typeof rows)[number]) => changes[row.rank - 1];
  expect(orderedHoldings(rows, "change", change).map((x) => x.rank)).toEqual([
    4, 3, 2, 1, 5,
  ]);
  expect(
    orderedHoldings(rows, "change-asc", change).map((x) => x.rank),
  ).toEqual([2, 3, 4, 1, 5]);
});
