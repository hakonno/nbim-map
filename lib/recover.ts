import type { Map as MaplibreMap, Tile } from "maplibre-gl";

const FIRST_PAUSE_MS = 2_000;
const LONGEST_PAUSE_MS = 60_000;

/**
 * MapLibre never repeats a request that failed. After a short break in the
 * connection the map would stay empty until the reader zooms or reloads.
 * Ask again when the browser is back online, or after a growing pause when it
 * never noticed the break (a phone that changes networks).
 */
export function recoverMap(map: MaplibreMap) {
  const tiles = new Map<string, Set<Tile>>();
  const sources = new Set<string>();
  let timer = 0;
  let pause = FIRST_PAUSE_MS;

  const repeat = () => {
    window.clearTimeout(timer);
    timer = 0;
    for (const id of sources) {
      const source = map.getSource(id) as
        { url?: string; setUrl?: (url: string) => void } | undefined;
      if (source?.url) source.setUrl?.(source.url);
    }
    sources.clear();
    for (const [id, failed] of tiles) {
      // Satellite images are gone after repeated errors.
      if (!map.getSource(id)) continue;
      const missing = [...failed]
        .filter((tile) => tile.state === "errored" && !tile.aborted)
        .map((tile) => tile.tileID.canonical);
      if (!missing.length) continue;
      // When a tile fails, MapLibre tries every level above it as a stand-in.
      // Only the level the reader looks at is worth asking for again.
      const level = Math.max(...missing.map((tile) => tile.z));
      map.refreshTiles(
        id,
        missing.filter((tile) => tile.z === level),
      );
    }
    tiles.clear();
  };
  const online = () => {
    pause = FIRST_PAUSE_MS;
    repeat();
  };
  map.on("error", (event) => {
    const { error, sourceId, tile } = event as unknown as {
      error?: { status?: number };
      sourceId?: string;
      tile?: Tile;
    };
    // A status is an answer. Only requests that got none are repeated.
    if (!sourceId || error?.status) return;
    // Without a tile, the list of tile addresses of the source failed.
    if (tile) tiles.set(sourceId, (tiles.get(sourceId) ?? new Set()).add(tile));
    else sources.add(sourceId);
    if (timer || !navigator.onLine) return;
    timer = window.setTimeout(repeat, pause);
    pause = Math.min(2 * pause, LONGEST_PAUSE_MS);
  });
  // Everything in view has arrived, so the next break starts from scratch.
  map.on("idle", () => {
    if (!timer) pause = FIRST_PAUSE_MS;
  });
  window.addEventListener("online", online);
  map.on("remove", () => {
    window.clearTimeout(timer);
    window.removeEventListener("online", online);
  });
}
