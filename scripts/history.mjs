import fs from "node:fs";
import releases from "../data/releases.json" with { type: "json" };
const history = {};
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
