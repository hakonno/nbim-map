import { expect, it } from "vitest";
import { ownershipEvents } from "../lib/ownership";

it("summarises unchanged stakes and handles first observations", () => {
  expect(ownershipEvents([49.9, 49.9, 49.9, null])).toEqual([
    { i: 2, label: "First listed" },
  ]);
  expect(ownershipEvents([0, null])).toEqual([{ i: 0, label: "First listed" }]);
});

it("never computes a change across an absence or substitutes zero", () => {
  expect(ownershipEvents([49.9, 50, null, null, 25, 0, null])).toEqual([
    { i: 0, label: "−0.1 pp" },
    { i: 1, label: "Listed again" },
    { i: 3, label: "Not listed" },
    { i: 4, label: "+25 pp" },
    { i: 5, label: "First listed" },
  ]);
});
