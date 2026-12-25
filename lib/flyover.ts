import maplibregl, {
  AJAXError,
  MercatorCoordinate,
  type AddProtocolAction,
  type GetResourceResponse,
  type LngLatLike,
  type Map as MapLibreMap,
  type RasterTileSource,
  type RequestParameters,
  type Tile,
  type VectorTileSource,
} from "maplibre-gl";
import { worldTile } from "./world";

type TileSource = VectorTileSource | RasterTileSource;

/** Where a move ends. Pass it as event data: `flyTo(camera, { destination })`. */
type Destination = { center?: LngLatLike; zoom?: number };
type Flight = {
  destination: Destination;
  /** Tiles at the destination by URL, once every source knows its own. */
  tiles?: Map<string, TileSource>;
  /** True when the flight has lasted long enough to download them. */
  due: boolean;
};

type Hold = { tile?: Tile; send: () => void };
type TileData = GetResourceResponse<ArrayBuffer>;
type Download = {
  controller: AbortController;
  body: Promise<TileData>;
  /** Reads by MapLibre that have neither ended nor been cancelled. */
  reads: Set<AbortSignal>;
};

// Longer than any flight. A hidden tab draws no frames, so its flights
// neither end nor render. The timer lets the tiles through anyway.
const HOLD_LIMIT_MS = 2_000;
// Every letter of a search starts a new flight. Only a pause starts downloads.
const DOWNLOAD_DELAY_MS = 250;
const PROTOCOL = "ahead";

/**
 * An animated flight asks for tiles at every zoom level it passes. Hold those
 * requests until the camera stops. By then MapLibre has dropped most of them.
 *
 * Meanwhile, download the street map at the destination. MapLibre asks for it
 * late, and starts over at every zoom step past the last tile level. It reads
 * our copy through a protocol of its own, so nothing depends on the browser's
 * cache. Safari has none in private windows.
 * Moves without a destination are left alone.
 */
export function skipFlyoverTiles(map: MapLibreMap) {
  const held = new Set<Hold>();
  const downloads = new Map<string, Download>();
  // Tiles drawn so far, by zoom level. MapLibre keeps the latest in memory.
  const drawn = new Set<string>();
  const drawnAt = (url: string, zoom = map.getZoom()) => Math.floor(zoom) + url;
  let flight: Flight | undefined;
  let latest: Hold | undefined;
  let landed = false;
  let limit = 0;
  let takeoff = 0;

  const download = (url: string) => {
    if (downloads.has(url)) return;
    const controller = new AbortController();
    const body = load(url, controller.signal);
    downloads.set(url, { controller, body, reads: new Set() });
    // The next request for this tile tries again.
    body.catch(() => {
      if (downloads.get(url)?.body === body) downloads.delete(url);
    });
  };
  const downloadDestination = () => {
    if (!flight) return;
    flight.due = true;
    const { zoom } = flight.destination;
    for (const [url, source] of flight.tiles ?? [])
      if (source.type === "vector" && !drawn.has(drawnAt(url, zoom)))
        download(url);
  };
  /** Drops every download that MapLibre does not read, except those in view. */
  const drop = (view?: Map<string, TileSource>) => {
    for (const [url, { controller, reads }] of downloads) {
      if (reads.size || view?.has(url)) continue;
      controller.abort();
      downloads.delete(url);
    }
  };
  const dropUnused = () => {
    if (downloads.size) drop(flight ? flight.tiles : tilesInView(map, {}));
  };

  const read: AddProtocolAction = async (request, { signal }) => {
    const url = request.url.slice(PROTOCOL.length + "://".length);
    const started = downloads.get(url);
    if (!started) return load(url, signal);
    started.reads.add(signal);
    signal.addEventListener("abort", () => {
      started.reads.delete(signal);
      dropUnused();
    });
    try {
      const response = await started.body;
      // MapLibre moves the bytes to its worker. The next zoom step needs ours.
      return { ...response, data: response.data.slice(0) };
    } catch (error) {
      // A status is an answer. Without one, load the tile as if there had
      // never been a copy, so that a copy cannot cost the reader a tile.
      if (error instanceof AJAXError) throw error;
      return load(url, signal);
    } finally {
      started.reads.delete(signal);
    }
  };
  maplibregl.addProtocol(PROTOCOL, read);
  const request = (url: string): RequestParameters =>
    downloads.has(url)
      ? { url: `${PROTOCOL}://${url}` }
      : { url: worldTile(url) };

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
    if (String(type) !== "Tile") return undefined;
    if (!flight) return request(url);
    if (!flight.tiles) {
      flight.tiles = tilesInView(map, flight.destination);
      if (flight.due) downloadDestination();
    }
    const source = flight.tiles?.get(url);
    if (source?.type === "vector") download(url);
    if (source) return request(url);
    return new Promise<RequestParameters>((resolve) => {
      const hold: Hold = { send: () => resolve(request(url)) };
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
    flight = undefined;
    window.clearTimeout(limit);
    window.clearTimeout(takeoff);
    if (!destination) return;
    const tiles = tilesInView(map, destination);
    flight = { destination, tiles, due: false };
    dropUnused();
    limit = window.setTimeout(land, HOLD_LIMIT_MS);
    takeoff = window.setTimeout(downloadDestination, DOWNLOAD_DELAY_MS);
  });
  // A new flight ends the old one first, in the same task. Wait for the next
  // frame to tell the two apart, and to let MapLibre drop outdated tiles.
  map.on("moveend", () => {
    flight = undefined;
    landed = true;
    if (held.size || downloads.size) map.triggerRepaint();
  });
  map.on("render", () => {
    if (flight || !landed) return;
    landed = false;
    land();
    dropUnused();
  });
  // Every tile in view is drawn, so our copies have done their job.
  map.on("idle", () => {
    drop();
    for (const url of tilesInView(map, {})?.keys() ?? [])
      drawn.add(drawnAt(url));
  });
  map.on("remove", () => {
    window.clearTimeout(limit);
    window.clearTimeout(takeoff);
    held.clear();
    for (const { controller } of downloads.values()) controller.abort();
    downloads.clear();
    // The next map may have registered its own by now.
    if (maplibregl.config.REGISTERED_PROTOCOLS[PROTOCOL] === read)
      maplibregl.removeProtocol(PROTOCOL);
  });
}

/** Answers as MapLibre's own request would. A refused tile keeps its status. */
async function load(url: string, signal: AbortSignal): Promise<TileData> {
  try {
    const response = await fetch(worldTile(url), { signal });
    if (!response.ok)
      throw new AJAXError(
        response.status,
        response.statusText,
        url,
        await response.blob(),
      );
    return {
      data: await response.arrayBuffer(),
      cacheControl: response.headers.get("Cache-Control"),
      expires: response.headers.get("Expires"),
      etag: response.headers.get("ETag") ?? undefined,
    };
  } catch (error) {
    // Nobody waits for a cancelled tile. Leave its promise pending too.
    if (signal.aborted) return new Promise(() => {});
    throw error;
  }
}

/**
 * Tile URLs for a flat map at the destination. They only decide what loads
 * before the stop. A tile missing here, as on a tilted map, loads at the stop.
 */
function tilesInView(map: MapLibreMap, destination: Destination) {
  const urls = new Map<string, TileSource>();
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
    const source = map.getSource<TileSource>(id);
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
          urls.set(
            template
              .replace("{z}", String(z))
              .replace("{x}", String(((column % count) + count) % count))
              .replace("{y}", String(row)),
            source,
          );
  }
  return urls.size ? urls : undefined;
}
