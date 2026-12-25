import fs from "node:fs";
import { VectorTile } from "@mapbox/vector-tile";
import Pbf from "pbf";
import { afterEach, expect, it, vi } from "vitest";
import { worldTile } from "../lib/world";

// What scripts/world-tiles.mjs made, which is checked in.
const folder = "public/world";
const tiles = () =>
  (fs.readdirSync(folder, { recursive: true }) as string[])
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => fs.statSync(`${folder}/${file}`).isFile());
const features = (tile: string, layer: string) => {
  const bytes = fs.readFileSync(`${folder}/${tile}.pbf`);
  const found = new VectorTile(new Pbf(bytes)).layers[layer];
  return Array.from({ length: found?.length ?? 0 }, (_, i) => found.feature(i));
};

afterEach(() => vi.unstubAllGlobals());

it("has a small copy of each of the 85 world tiles, and nothing else", () => {
  const all = [];
  for (let z = 0; z <= 3; z++)
    for (let x = 0; x < 2 ** z; x++)
      for (let y = 0; y < 2 ** z; y++) all.push(`${z}/${x}/${y}.pbf`);
  expect(tiles().sort()).toEqual(all.sort());
  const bytes = all.reduce(
    (sum, file) => sum + fs.statSync(`${folder}/${file}`).size,
    0,
  );
  expect(bytes).toBeLessThan(1_000_000);
});

it("keeps the labels the map draws and only the properties it reads", () => {
  const places = features("2/2/1", "place");
  expect(places.map((place) => place.properties.name_en)).toContain("France");
  expect(
    features("3/4/2", "place").map((place) => place.properties.class),
  ).toContain("city");
  // What the filters and labels of the style read.
  const read = new Set([
    "admin_level",
    "brunnel",
    "capital",
    "claimed_by",
    "class",
    "disputed",
    "maritime",
    "name",
    "name:latin",
    "name:nonlatin",
    "name_en",
    "rank",
    "subclass",
  ]);
  const extra = new Set<string>();
  for (const file of tiles()) {
    const bytes = fs.readFileSync(`${folder}/${file}`);
    const { layers } = new VectorTile(new Pbf(bytes));
    for (const name in layers)
      for (let i = 0; i < layers[name].length; i++)
        for (const key in layers[name].feature(i).properties)
          if (!read.has(key)) extra.add(key);
  }
  expect([...extra]).toEqual([]);
});

it("loads the world tiles from this site and everything else as before", () => {
  vi.stubGlobal("location", { origin: "https://atlas.test" });
  const provider = "https://tiles.openfreemap.org";
  const planet = `${provider}/planet/20261220_080001_pt`;
  expect(worldTile(`${planet}/0/0/0.pbf`)).toBe(
    "https://atlas.test/world/0/0/0.pbf",
  );
  expect(worldTile(`${planet}/3/7/5.pbf`)).toBe(
    "https://atlas.test/world/3/7/5.pbf",
  );
  for (const url of [
    `${planet}/4/8/5.pbf`,
    `${planet}/13/1/2.pbf`,
    `${provider}/planet/0/0/0.pbf`,
    `${provider}/fonts/Noto%20Sans%20Regular/0-255.pbf`,
    `${provider}/natural_earth/ne2sr/2/1/1.png`,
    "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless/default/g/3/2/1.jpg",
  ])
    expect(worldTile(url)).toBe(url);
});
