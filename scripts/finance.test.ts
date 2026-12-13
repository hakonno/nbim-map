import { readFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { expect, it } from "vitest";
import releases from "../data/releases.json";
import { breakdown } from "../lib/finance";

it("reconciles both currencies to every original row and counts each allocation once", () => {
  for (const release of releases) {
    const { date, finance } = release;
    const csv = readFileSync(
      `data/raw/${date}/re_${date.replaceAll("-", "")}.csv`,
    );
    const rows: Record<string, string>[] = parse(
      csv.toString(csv[0] === 255 ? "utf16le" : "utf8"),
      {
        columns: true,
        delimiter: ";",
        bom: true,
        skip_empty_lines: true,
      },
    );
    const countries = new Map(finance.areas.map((a) => [a.country, a]));
    expect(countries.size).toBe(finance.areas.length);
    expect(new Set(rows.map((r) => r.Country))).toEqual(
      new Set(countries.keys()),
    );
    for (const row of rows) {
      const area = countries.get(row.Country)!;
      if (
        area.NOK !== Number(row["Total country value"]) ||
        area.USD !== Number(row["Total country value (USD)"]) ||
        area.region !== row.Region
      )
        throw Error(date + " " + row.Country);
    }
    for (const c of ["NOK", "USD"] as const) {
      expect(breakdown(release, undefined, c, "region").total).toBe(
        breakdown(release, undefined, c, "country").total,
      );
    }
  }
});

it("keeps the market value separate and does not infer a zero for absent funds", () => {
  const june = releases.find((r) => r.date === "2026-06-30")!;
  const before = releases.find((r) => r.date === "2024-12-31")!;
  const result = breakdown(june, before, "NOK", "country");
  expect(result.total).toBe(371200943411);
  expect(result.gap).toBe(1604089672);
  expect(
    result.rows.find((r) => r.name === "International fund")?.change,
  ).toBeUndefined();
  expect(breakdown(june, before, "USD", "country").total).toBe(37512095743);
});
