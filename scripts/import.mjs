import fs from "node:fs";
import { parseArgs } from "node:util";
import { createHash } from "node:crypto";
import { fetchRelease, listReleases } from "./lib/nbim-source.mjs";
import { join } from "./lib/join.mjs";
const { values } = parseArgs({
  options: {
    date: { type: "string" },
    check: { type: "boolean" },
    source: { type: "string" },
    "dry-run": { type: "boolean" },
  },
});
const manifest = "data/releases.json";
const releases = fs.existsSync(manifest)
  ? JSON.parse(fs.readFileSync(manifest))
  : [];
if (values.check) {
  const dates = await listReleases();
  const newer = dates.filter((d) => d > (releases[0]?.date ?? ""));
  console.log(
    "Latest published:",
    dates[0],
    "Active:",
    releases[0]?.date,
    "New releases:",
    newer.join(", ") || "none",
  );
  if (newer.length) process.exitCode = 2;
} else {
  const source = await fetchRelease(values.date ?? "latest");
  if (values.source) source.csv = fs.readFileSync(values.source);
  const { areas, ...result } = join(source);
  const finance = { market: source.market, areas };
  const { date, points } = result;
  const payload = JSON.stringify(result);
  const hash = createHash("sha256").update(payload).digest("hex").slice(0, 16);
  const file = "/holdings/" + date + "-" + hash + ".json";
  const previous = releases.find((r) => r.date < date);
  const older = previous
    ? JSON.parse(fs.readFileSync("public" + previous.file)).points
    : [];
  const oldIds = new Set(older.map((p) => p.id)),
    ids = new Set(points.map((p) => p.id));
  console.log({
    date,
    rows: source.properties.length,
    mapped: points.length,
    market: finance.market,
    financeChanged:
      JSON.stringify(finance) !==
      JSON.stringify(releases.find((r) => r.date === date)?.finance),
    added: points.filter((p) => !oldIds.has(p.id)).length,
    removed: older.filter((p) => !ids.has(p.id)).length,
    file,
  });
  if (!values["dry-run"]) {
    const write = (path, bytes) => {
      fs.writeFileSync(path + ".tmp", bytes);
      fs.renameSync(path + ".tmp", path);
    };
    fs.mkdirSync("data/raw/" + date, { recursive: true });
    fs.mkdirSync("public/holdings", { recursive: true });
    write(
      "data/raw/" + date + "/re_" + date.replaceAll("-", "") + ".csv",
      source.csv,
    );
    write("public" + file, payload);
    const next = [
      { date, file, count: points.length, finance },
      ...releases.filter((r) => r.date !== date),
    ].sort((a, b) => b.date.localeCompare(a.date));
    write(manifest, JSON.stringify(next, null, 2) + "\n");
  }
}
