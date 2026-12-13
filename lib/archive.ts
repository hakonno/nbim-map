import fs from "node:fs";
import releases from "@/data/releases.json";
import { slug, type Snapshot, type Holding } from "./atlas";

// Build-time only. Importing this module in a client component would pull
// the complete archive into a path intended to load one release at a time.
export const archive: Snapshot[] = releases.map((r) =>
  JSON.parse(fs.readFileSync(process.cwd() + "/public" + r.file, "utf8")),
);
export const current = archive[0];
export const records = new Map<string, { date: string; point: Holding }[]>();
for (const s of archive)
  for (const point of s.points) {
    const list = records.get(point.id) ?? [];
    list.push({ date: s.date, point });
    records.set(point.id, list);
  }
const cityCountries = new Map<string, Set<string>>();
for (const s of archive.toReversed())
  for (const p of s.points) {
    const key = slug(p.city);
    const countries = cityCountries.get(key) ?? new Set<string>();
    countries.add(p.country);
    cityCountries.set(key, countries);
  }
export function cityKey(p: Holding) {
  const k = slug(p.city);
  return cityCountries.get(k)!.size > 1 ? k + "-" + slug(p.country) : k;
}
// A city can disappear from the latest release. Keep its permalink and
// show the most recent snapshot in which the city was still represented.
export function groups(key: (p: Holding) => string) {
  const result = new Map<string, { date: string; points: Holding[] }>();
  for (const s of archive)
    for (const point of s.points) {
      const id = key(point);
      if (!id) continue;
      const group = result.get(id) ?? { date: s.date, points: [] };
      if (s.date === group.date) group.points.push(point);
      result.set(id, group);
    }
  return result;
}
export const cities = groups(cityKey),
  countries = groups((p) => slug(p.country));
