import { expect, it } from "vitest";
import { stakeOptions } from "../lib/stakes";
import type { Holding } from "../lib/atlas";

it("counts each property once per range using the newest matching stake", () => {
  const row = (id: string, ownership: number): Holding => ({
    id,
    ownership,
    lat: 0,
    lng: 0,
    nbim: ["", ""],
    address: "",
    city: "",
    country: "",
    sector: "",
    partner: "",
  });
  const choices = stakeOptions([
    row("A", 100),
    row("B", 50),
    row("A", 49.9),
    row("B", 99),
    row("A", 0),
  ]);
  expect(choices.map((c) => c.points.map((p) => p.ownership))).toEqual([
    [100, 50],
    [49.9],
    [50],
    [100],
  ]);
});
