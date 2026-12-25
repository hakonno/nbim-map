// Draws app/world.svg, the land behind the opening map (components/OpeningMap.tsx).
// Input is Natural Earth 1:110m, public domain, the data the tile provider also
// uses for its lowest zoom levels:
//   node scripts/world.mjs <folder with the three ne_110m_*.geojson files>
// from https://github.com/nvkelso/natural-earth-vector/tree/v5.1.2/geojson
import fs from "node:fs";

// Web Mercator on whole pixels. The map never opens wider than 2,034 px.
const SIZE = 2048;
const LAST_LATITUDE = 85.0511;
const project = ([lng, lat]) => {
  const y = Math.max(-LAST_LATITUDE, Math.min(LAST_LATITUDE, lat));
  return [
    (lng + 180) / 360,
    0.5 - Math.log(Math.tan(((90 + y) * Math.PI) / 360)) / (2 * Math.PI),
  ].map((share) => Math.round(share * SIZE));
};

function trace(ring) {
  const points = ring
    .map(project)
    .filter(
      ([x, y], i, all) => !i || x !== all[i - 1][0] || y !== all[i - 1][1],
    );
  if (points.length < 4) return "";
  let [x, y] = points[0];
  let steps = "";
  // Closing the path draws the last step, which leads back to the start.
  for (const [nextX, nextY] of points.slice(1, -1)) {
    for (const step of [nextX - x, nextY - y])
      steps += step < 0 || !steps ? step : " " + step;
    [x, y] = [nextX, nextY];
  }
  return `M${points[0].join(" ")}l${steps}z`;
}

const folder = process.argv[2];
const path = (fill, ...names) => {
  const rings = names.flatMap((name) => {
    const file = `${folder}/ne_110m_${name}.geojson`;
    return JSON.parse(fs.readFileSync(file, "utf8")).features.flatMap(
      ({ geometry: { type, coordinates } }) =>
        (type === "Polygon" ? [coordinates] : coordinates).flat(),
    );
  });
  return `<path fill="${fill}" d="${rings.map(trace).join("")}"/>`;
};

// Lakes are holes in the land. The colors are those of the map style.
fs.writeFileSync(
  new URL("../app/world.svg", import.meta.url),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}" fill-rule="evenodd">${path("#f2f3f0", "land", "lakes")}${path("#fff", "glaciated_areas")}</svg>\n`,
);
