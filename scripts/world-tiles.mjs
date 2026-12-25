// Makes public/world/, this site's copies of the street map's tiles at zoom 0 to 3
// (lib/world.ts). On these levels more than nine tenths of the provider's tiles are
// place names in a hundred languages, of places the style does not even draw there.
// The copies keep what the style draws, and nothing else changes.
//   node scripts/world-tiles.mjs [version]
// The source is the provider's weekly planet file, from
// https://btrfs.openfreemap.com/files.txt (the newest version is the default).
// Never collect the tiles from tiles.openfreemap.org: its terms forbid that.
import fs from "node:fs";
import zlib from "node:zlib";
import { VectorTile } from "@mapbox/vector-tile";
import { convertFilter, featureFilter } from "@maplibre/maplibre-gl-style-spec";
import { fromVectorTileJs } from "@maplibre/vt-pbf";
import Pbf from "pbf";
import { PMTiles } from "pmtiles";

const MAX_ZOOM = 3;
const AT_ONCE = 4;
const PLANETS = "https://btrfs.openfreemap.com";
// The same style as in components/AtlasMap.tsx.
const STYLE = "https://tiles.openfreemap.org/styles/positron";

const get = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response;
};

/** The names of the properties that filters, layout and paint read. */
function read(expression, names = new Set()) {
  if (!expression || typeof expression !== "object") return names;
  const [operator, name] = Array.isArray(expression) ? expression : [];
  if ((operator === "get" || operator === "has") && typeof name === "string")
    names.add(name);
  for (const part of Object.values(expression)) read(part, names);
  return names;
}

const style = await (await get(STYLE)).json();
const version =
  process.argv[2] ??
  (await (await get(`${PLANETS}/files.txt`)).text())
    .match(/(?<=areas\/planet\/)[^/\n]+(?=\/tiles\.pmtiles)/g)
    .sort()
    .at(-1);
const planet = new PMTiles(`${PLANETS}/areas/planet/${version}/tiles.pmtiles`);

/** The tile without what no layer of the style draws at this zoom level. */
function slim(bytes, zoom) {
  const layers = {};
  const tile = new VectorTile(new Pbf(bytes));
  for (const [name, layer] of Object.entries(tile.layers)) {
    // MapLibre's own rules for which layers of the style a tile is used by.
    const rules = style.layers.filter(
      (rule) =>
        rule["source-layer"] === name &&
        rule.layout?.visibility !== "none" &&
        zoom >= Math.floor(rule.minzoom ?? 0) &&
        zoom < (rule.maxzoom ?? Infinity),
    );
    const filters = rules.map((rule) => featureFilter(rule.filter));
    // convertFilter rewrites the old filter syntax, which has no "get".
    const names = read(
      rules.map((r) => [convertFilter(r.filter), r.layout, r.paint]),
    );
    const kept = [];
    // The order of the features stays: it decides which labels win.
    for (let i = 0; i < layer.length; i++) {
      const feature = layer.feature(i);
      if (!filters.some((test) => test.filter({ zoom }, feature))) continue;
      const geometry = feature.loadGeometry();
      kept.push({
        type: feature.type,
        properties: Object.fromEntries(
          Object.entries(feature.properties).filter(([key]) => names.has(key)),
        ),
        loadGeometry: () => geometry,
      });
    }
    const { version, extent } = layer;
    const feature = (i) => kept[i];
    if (kept.length)
      layers[name] = { name, version, extent, length: kept.length, feature };
  }
  return fromVectorTileJs({ layers });
}

const todo = [];
for (let z = 0; z <= MAX_ZOOM; z++)
  for (let x = 0; x < 2 ** z; x++)
    for (let y = 0; y < 2 ** z; y++) todo.push({ z, x, y });
const made = [];
const sizes = {};
await Promise.all(
  Array.from({ length: AT_ONCE }, async () => {
    for (let id; (id = todo.shift());) {
      const { z, x, y } = id;
      // A tile that the file leaves out is empty sea. It still needs its file.
      const data = (await planet.getZxy(z, x, y))?.data ?? new ArrayBuffer(0);
      const bytes = new Uint8Array(data);
      const small = slim(bytes, z);
      made.push({ path: `${z}/${x}/${y}.pbf`, small });
      const size = (sizes[z] ??= { tiles: 0, before: 0, after: 0 });
      size.tiles++;
      size.before += zlib.gzipSync(bytes).length;
      size.after += zlib.gzipSync(small).length;
    }
  }),
);

// Written at the end, so that a failed run leaves the last copies as they are.
const folder = new URL("../public/world/", import.meta.url);
fs.rmSync(folder, { recursive: true, force: true });
for (const { path, small } of made) {
  const file = new URL(path, folder);
  fs.mkdirSync(new URL(".", file), { recursive: true });
  fs.writeFileSync(file, small);
}
console.log(`planet ${version}, gzipped`);
for (const [z, { tiles, before, after }] of Object.entries(sizes))
  console.log(
    `zoom ${z}: ${tiles} tiles, ${Math.round(before / 1000)} KB -> ${Math.round(after / 1000)} KB`,
  );
