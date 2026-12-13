import fs from "node:fs";
import releases from "../data/releases.json" with { type: "json" };
// Null means absent from this release. Zero is a reported ownership value.
const history = Object.create(null);
for (const [i, r] of releases.entries()) {
  const { points } = JSON.parse(fs.readFileSync("public" + r.file));
  for (const p of points) {
    const series = (history[p.id] ??= Array(releases.length).fill(null));
    series[i] = p.ownership;
  }
}
fs.writeFileSync(
  "public/holdings/history.json",
  JSON.stringify({ dates: releases.map((r) => r.date), history }),
);
