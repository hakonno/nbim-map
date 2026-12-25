import type { Map as MaplibreMap, Tile, VectorTileSource } from "maplibre-gl";

// From zoom 2 the provider needs nine tiles of about 500 KB each for a wide
// window. One level down, four tiles of about 100 KB hold the same world.
const WIDEST = 1.99;
// A phone needs most of the world in frame to see both continents at once.
const NARROWEST = 0.5;
// Between them the zoom follows the width of the map: this many pixels at zoom 0.
const WIDTH_AT_ZERO = 245;

// Mid-Atlantic, so the portfolio's two cores (US, Europe) share the first frame,
// with the surrounding world as context.
const CENTER = { lng: -47, lat: 43 };

/** The camera of a new map with this width in px. */
export const openingView = (width: number) => ({
  center: CENTER,
  zoom: Math.max(NARROWEST, Math.min(WIDEST, Math.log2(width / WIDTH_AT_ZERO))),
});

/** Web Mercator, from 0 in the north-west corner of the world to 1. */
export const mercator = ({ lng, lat }: { lng: number; lat: number }) => ({
  x: (lng + 180) / 360,
  y: 0.5 - Math.log(Math.tan(((90 + lat) * Math.PI) / 360)) / (2 * Math.PI),
});

/**
 * The same camera as CSS, for the picture of the opening map: the width of the
 * world, and the centre of the view as a share of it. MapLibre draws the world
 * 512 px wide at zoom 0 and doubles that with every zoom level.
 */
export const openingCamera = () => {
  const { x, y } = mercator(CENTER);
  return {
    "--world": `clamp(${512 * 2 ** NARROWEST}px, ${(100 * 512) / WIDTH_AT_ZERO}cqw, ${512 * 2 ** WIDEST}px)`,
    "--x": x,
    "--y": y,
  };
};

/**
 * The picture shows every circle seconds before the map can answer a tap on
 * one. Mark the tapped circle: the reader sees that the tap counts, and
 * `whenSettled` repeats it on the map.
 */
export function markTap(event: {
  target: EventTarget;
  clientX: number;
  clientY: number;
  defaultPrevented: boolean;
}) {
  // The map has answered this one itself, or it was a button on the map.
  if (event.defaultPrevented) return;
  if (!(event.target as Element).matches(".canvas, .canvas canvas")) return;
  const circles = [...document.querySelectorAll(".opening-map i")];
  const tapped = circles.findLast((circle) => {
    const { x, y, width } = circle.getBoundingClientRect();
    const r = width / 2;
    // Like the map, count the white ring of 2 px.
    return (
      r && Math.hypot(event.clientX - x - r, event.clientY - y - r) < r + 2
    );
  });
  if (!tapped) return;
  document.querySelector("[data-tapped]")?.removeAttribute("data-tapped");
  tapped.setAttribute("data-tapped", "");
}

/** Repeat a marked tap once the map has drawn the same circle. */
function repeatTap(map: MaplibreMap, layers: string[]) {
  const circle = document.querySelector("[data-tapped]");
  if (!circle || !layers.every((layer) => map.getLayer(layer))) return;
  const { x, y, width } = circle.getBoundingClientRect();
  const canvas = map.getCanvas().getBoundingClientRect();
  const point: [number, number] = [
    x + width / 2 - canvas.x,
    y + width / 2 - canvas.y,
  ];
  if (!map.queryRenderedFeatures(point, { layers }).length) return;
  circle.removeAttribute("data-tapped");
  map.fire("click", { point });
}

/**
 * Call back once, when the picture has to leave: the map is complete, or its
 * camera or size is no longer the one in the picture. Until then, a tap on a
 * circle of the picture goes to `layers`.
 */
export function whenSettled(
  map: MaplibreMap,
  callback: () => void,
  layers: string[] = [],
) {
  const container = map.getContainer();
  // Rounded, because a flight to the same view ends very slightly off.
  const view = () => {
    const { lng, lat } = map.getCenter();
    const { clientWidth, clientHeight } = container;
    return [map.getZoom(), lng, lat, clientWidth, clientHeight]
      .map((n) => n.toFixed(3))
      .join();
  };
  const opening = view();
  // What the map asked for and did not get: a tile, or the addresses of all
  // tiles of a source. Another request may have succeeded since.
  const failures: { sourceId?: string; tile?: Tile }[] = [];
  const missing = ({ sourceId, tile }: (typeof failures)[number]) =>
    tile
      ? tile.state === "errored"
      : sourceId && !map.getSource<VectorTileSource>(sourceId)?.tiles;
  const listeners = [
    map.on("render", () => repeatTap(map, layers)),
    map.on("error", (event) => {
      failures.push(event as (typeof failures)[number]);
    }),
    // After a failed request MapLibre sends this too early: tiles are missing
    // or still on their way. The picture is better than a map without land.
    map.on("idle", () => {
      if (map.areTilesLoaded() && !failures.some(missing)) settle();
    }),
    // resize() sends this event too, even at the same size. A map that has
    // been removed has no size.
    map.on("move", () => {
      if (container.clientWidth && view() !== opening) settle();
    }),
  ];
  function settle() {
    for (const listener of listeners) listener.unsubscribe();
    callback();
  }
}

// Dots decluster past this zoom — well before street level, so a city's
// points sit side by side while continents still merge into clusters.
export const CLUSTERS = { radius: 28, maxZoom: 11 };
/** Radius of a cluster in px, then the number of properties where the next begins. */
export const CLUSTER_SIZES = [14, 10, 18, 25, 22, 100, 28] as const;
