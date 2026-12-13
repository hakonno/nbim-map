import { it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "./lib/join.mjs";
import { fetchRelease } from "./lib/nbim-source.mjs";
import releases from "../data/releases.json";
const read = (r) => JSON.parse(readFileSync("public" + r.file));
// Every JSON file under public/ ships with the site, even when no page links
// to it. Catch superseded snapshots before they enter the static export.
it("publishes only manifest snapshots and the generated history", () => {
  const files = readdirSync("public/holdings")
    .filter((name) => name !== "history.json")
    .map((name) => "/holdings/" + name);
  expect(files.sort()).toEqual(releases.map((r) => r.file).sort());
  for (const { date } of releases) {
    const csv = `data/raw/${date}/re_${date.replaceAll("-", "")}.csv`;
    expect(readFileSync(csv).length, csv).toBeGreaterThan(0);
  }
});

it("validates every release and content hash", () => {
  expect(releases.map((r) => r.date)).toEqual(
    [...new Set(releases.map((r) => r.date))].sort().reverse(),
  );
  for (const r of releases) {
    const s = read(r);
    const hash = createHash("sha256")
      .update(readFileSync("public" + r.file))
      .digest("hex")
      .slice(0, 16);
    expect(r.file).toBe(`/holdings/${r.date}-${hash}.json`);
    expect(s.date).toBe(r.date);
    expect(s.points.length).toBe(r.count);
    expect(new Set(s.points.map((p) => p.id)).size).toBe(r.count);
    expect(
      s.points.every(
        (p) =>
          p.nbim.length === 2 &&
          p.nbim.every((id) => /^[a-zA-Z0-9_-]+$/.test(id)) &&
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
    "Country;Address;Partnership;Industry;Ownership;Total country value;Total country value (USD);Region\nFrance;A, Paris;P;Office;50%;20;2;Europe",
  );
  const p = {
    groupId: "group",
    countryCode: "FR",
    amounts: { n: 20, e: 2 },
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
    { amounts: { n: 20, e: 3 } },
    { ownership: 25 },
    { address: "B" },
    { lat: null },
    { lng: 181 },
  ])
    expect(() => join({ csv, properties: [{ ...p, ...bad }] })).toThrow();
  expect(() => join({ csv, properties: [p, p] })).toThrow();
});
