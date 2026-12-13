import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "./lib/join.mjs";
import { fetchRelease } from "./lib/nbim-source.mjs";
import releases from "../data/releases.json";
const read = (r) => JSON.parse(readFileSync("public" + r.file));
it("validates every release and content hash", () => {
  expect(releases.map((r) => r.date)).toEqual(
    [...new Set(releases.map((r) => r.date))].sort().reverse(),
  );
  for (const r of releases) {
    const s = read(r);
    expect(r.file).toContain(
      createHash("sha256").update(JSON.stringify(s)).digest("hex").slice(0, 16),
    );
    expect(s.date).toBe(r.date);
    expect(s.points.length).toBe(r.count);
    expect(new Set(s.points.map((p) => p.id)).size).toBe(r.count);
    expect(
      s.points.every(
        (p) =>
          Number.isFinite(p.lat) &&
          Number.isFinite(p.lng) &&
          p.ownership >= 0 &&
          p.ownership <= 100,
      ),
    ).toBe(true);
  }
});
it("keeps old links and excludes the international fund from pins", () => {
  const june = read(releases.find((r) => r.date === "2026-06-30"));
  expect(june.points).toHaveLength(1624);
  expect(june.points.find((p) => p.id === "prop_f223a4f4ee1d7d").lng).toBe(
    -73.98285,
  );
  expect(june.totals["International fund"]).toBeGreaterThan(0);
  expect(june.points.some((p) => p.sector === "Fund")).toBe(false);
});
it("rejects invalid dates and invalid joins before writing", async () => {
  await expect(fetchRelease("2026-02-30")).rejects.toThrow(/Invalid date/);
  const csv = Buffer.from(
    "Country;Address;Partnership;Industry;Ownership;Total country value\nFrance;A, Paris;P;Office;50%;20",
  );
  const p = {
    countryCode: "FR",
    address: "A, Paris",
    id: "a",
    partner: "P",
    sector: "Office",
    ownership: 50,
    lat: 48,
    lng: 2,
  };
  expect(join({ csv, properties: [p] }).points[0].city).toBe("Paris");
  for (const bad of [
    { ownership: 25 },
    { address: "B" },
    { lat: null },
    { lng: 181 },
  ])
    expect(() => join({ csv, properties: [{ ...p, ...bad }] })).toThrow();
  expect(() => join({ csv, properties: [p, p] })).toThrow();
});
