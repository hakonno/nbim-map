import {
  MercatorCoordinate,
  type LngLatLike,
  type Map as MapLibreMap,
  type RasterTileSource,
  type RequestParameters,
  type Tile,
  type VectorTileSource,
} from "maplibre-gl";

/** Where a move ends. Pass it as event data: `flyTo(camera, { destination })`. */
type Destination = { center?: LngLatLike; zoom?: number };
type Flight = {
  destination: Destination;
  /** Tile URLs at the destination, once every source knows its own. */
  tiles?: Set<string>;
};

type Hold = { tile?: Tile; send: () => void };

// Longer than any flight. A hidden tab draws no frames, so its flights
// neither end nor render. The timer lets the tiles through anyway.
const HOLD_LIMIT_MS = 2_000;

/**
 * An animated flight asks for tiles at every zoom level it passes. Hold those
 * requests until the camera stops. By then MapLibre has dropped most of them.
 * Tiles in the destination view are never held, so the reader does not wait
 * longer for them. Moves without a destination are left alone.
 */
export function skipFlyoverTiles(map: MapLibreMap) {
  const held = new Set<Hold>();
  let flight: Flight | undefined;
  let latest: Hold | undefined;
  let limit = 0;

  // MapLibre would still download a dropped tile once its request resolves.
  // Leave that promise pending. Nothing refers to it after this.
  const send = (hold: Hold) => {
    if (held.delete(hold) && !hold.tile?.aborted) hold.send();
  };
  const land = () => {
    window.clearTimeout(limit);
    flight = undefined;
    for (const hold of held) send(hold);
  };

  map.setTransformRequest((url, type) => {
    latest = undefined;
    if (String(type) !== "Tile" || !flight) return undefined;
    flight.tiles ??= tilesInView(map, flight.destination);
    if (flight.tiles?.has(url)) return undefined;
    return new Promise<RequestParameters>((resolve) => {
      const hold: Hold = { send: () => resolve({ url }) };
      latest = hold;
      held.add(hold);
      // No new tile claimed this request, so it refreshes one on screen.
      queueMicrotask(() => {
        if (!hold.tile) send(hold);
      });
    });
  });
  // MapLibre fires this in the same task as the request for a new tile.
  // GeoJSON tiles never pass through transformRequest.
  map.on("sourcedataloading", (event) => {
    if (!event.tile || event.source.type === "geojson") return;
    if (latest) latest.tile = event.tile;
    latest = undefined;
  });

  map.on("movestart", (event) => {
    const { destination } = event as { destination?: Destination };
    flight = destination && { destination };
    window.clearTimeout(limit);
    if (flight) limit = window.setTimeout(land, HOLD_LIMIT_MS);
  });
  // A new flight ends the old one first, in the same task. Wait for the next
  // frame to tell the two apart, and to let MapLibre drop outdated tiles.
  map.on("moveend", () => {
    flight = undefined;
    if (held.size) map.triggerRepaint();
  });
  map.on("render", () => {
    if (!flight && held.size) land();
  });
  map.on("remove", () => {
    window.clearTimeout(limit);
    held.clear();
  });
}

/**
 * Tile URLs for a flat map at the destination. They only decide what may load
 * before the stop. A tile missing here, as on a tilted map, loads at the stop.
 */
function tilesInView(map: MapLibreMap, destination: Destination) {
  const urls = new Set<string>();
  const { center = map.getCenter(), zoom = map.getZoom() } = destination;
  const { x, y } = MercatorCoordinate.fromLngLat(center);
  const { clientWidth, clientHeight } = map.getContainer();
  const turn = (map.getBearing() * Math.PI) / 180;
  const cos = Math.abs(Math.cos(turn)),
    sin = Math.abs(Math.sin(turn));
  const world = 512 * 2 ** zoom;
  const halfWidth = (clientWidth * cos + clientHeight * sin) / 2 / world;
  const halfHeight = (clientWidth * sin + clientHeight * cos) / 2 / world;
  for (const id of Object.keys(map.getStyle()?.sources ?? {})) {
    const source = map.getSource<VectorTileSource | RasterTileSource>(id);
    if (source?.type !== "vector" && source?.type !== "raster") continue;
    // A shared link can take off before the provider has sent its tile URLs.
    if (!source.tiles) return undefined;
    // The same rule as MapLibre: raster tiles round to the nearest level.
    const level = zoom + Math.log2(512 / source.tileSize);
    const z = Math.min(
      source.maxzoom,
      Math.max(
        0,
        source.type === "raster" ? Math.round(level) : Math.floor(level),
      ),
    );
    const count = 2 ** z;
    const first = Math.floor((x - halfWidth) * count),
      last = Math.floor((x + halfWidth) * count);
    const top = Math.max(0, Math.floor((y - halfHeight) * count)),
      bottom = Math.min(count - 1, Math.floor((y + halfHeight) * count));
    for (let column = first; column <= last; column++)
      for (let row = top; row <= bottom; row++)
        for (const template of source.tiles)
          urls.add(
            template
              .replace("{z}", String(z))
              .replace("{x}", String(((column % count) + count) % count))
              .replace("{y}", String(row)),
          );
  }
  return urls;
}
