import { readFileSync, readdirSync } from "node:fs";
import { expect, it, vi } from "vitest";
import releases from "../data/releases.json";
import { byAddress, count, period } from "../lib/atlas";
import { amount, bareSum, fullSum } from "../lib/finance";
import { distanceLabel } from "../lib/proximity";

it("sorts every snapshot exactly like localeCompare with numeric English", () => {
  const files = readdirSync("public/holdings").filter((name) =>
    /^2.*\.json$/.test(name),
  );
  expect(files.length).toBe(releases.length);
  for (const file of files) {
    const snapshot: { points: { id: string; address: string }[] } = JSON.parse(
      readFileSync("public/holdings/" + file, "utf8"),
    );
    const expected = snapshot.points
      .toSorted((a, b) =>
        a.address.localeCompare(b.address, "en", { numeric: true }),
      )
      .map((p) => p.id);
    expect(snapshot.points.toSorted(byAddress).map((p) => p.id)).toEqual(
      expected,
    );
  }
});

it("writes kroner the Norwegian way and dollars the English way", () => {
  const sums = {
    "372,81 mrd. kr": fullSum(amount(372_805_033_083), "NOK"),
    "-1 234,57 mrd.": bareSum(amount(-1_234_567_890_123), "NOK"),
    "428,34 mill.": bareSum(amount(428_340_000), "NOK"),
    "22 695 173 420 247 kr": fullSum(count(22_695_173_420_247), "NOK"),
    "$37.67bn": fullSum(amount(37_674_198_685), "USD"),
    "37.67bn": bareSum(amount(37_674_198_685), "USD"),
    "USD 1.86bn": fullSum(amount(1_860_000_000), "USD", "USD "),
  };
  for (const [expected, sum] of Object.entries(sums))
    expect(sum.replaceAll("\u00a0", " ")).toBe(expected);
  // A sum in kroner must not be split between two lines.
  expect(sums["22 695 173 420 247 kr"]).not.toContain(" ");
});

it("formats dates, counts, amounts and distances like the old expressions", () => {
  for (const { date } of releases) {
    expect(period(date)).toBe(
      new Date(date + "T00:00:00Z").toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }),
    );
  }
  expect(period("2026-06-30")).toBe("30 Jun 2026");

  for (const n of [0, 999, 1624, 1234567]) {
    expect(count(n)).toBe(n.toLocaleString("en-US"));
  }
  expect(count(1624)).toBe("1,624");

  const financeValues = releases.flatMap(({ finance }) => [
    finance.market.NOK,
    finance.market.USD,
    ...finance.areas.flatMap(({ NOK, USD }) => [NOK, USD]),
  ]);
  for (const value of [...financeValues, 0, -12345678.9]) {
    const billions = Math.abs(value) >= 1e9;
    expect(amount(value)).toBe(
      (value / (billions ? 1e9 : 1e6)).toLocaleString("en-GB", {
        maximumFractionDigits: 2,
      }) + (billions ? "bn" : "m"),
    );
  }

  for (const metres of [0, 5, 120, 999, 1000, 12345, 1234567]) {
    const old =
      metres < 10
        ? "<10 m"
        : metres < 995
          ? Math.round(metres / 10) * 10 + " m"
          : (metres / 1000).toLocaleString("en-GB", {
              maximumFractionDigits: metres < 10000 ? 1 : 0,
            }) + " km";
    expect(distanceLabel(metres)).toBe(old);
  }
  expect(distanceLabel(12345)).toBe("12 km");
});

it("does not build formatters or collators for each call", () => {
  const localeCompare = vi.spyOn(String.prototype, "localeCompare");
  const toLocaleDateString = vi.spyOn(Date.prototype, "toLocaleDateString");
  const toLocaleString = vi.spyOn(Number.prototype, "toLocaleString");
  try {
    [{ address: "10 Street" }, { address: "2 Street" }, { address: "1 Street" }]
      .toSorted(byAddress)
      .map((p) => p.address);
    period("2026-06-30");
    count(1624);
    amount(371200943411);
    distanceLabel(12345);
    expect(localeCompare).not.toHaveBeenCalled();
    expect(toLocaleDateString).not.toHaveBeenCalled();
    expect(toLocaleString).not.toHaveBeenCalled();
  } finally {
    vi.restoreAllMocks();
  }
});
