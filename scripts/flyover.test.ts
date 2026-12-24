import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Map as MapLibreMap, RequestParameters } from "maplibre-gl";
import { skipFlyoverTiles } from "../lib/flyover";

const tile = (z: number, x: number, y: number) =>
  `https://tiles.test/${z}/${x}/${y}.pbf`;
const photo = (z: number, x: number, y: number) =>
  `https://tiles.test/${z}/${x}/${y}.jpg`;
type Transform = (
  url: string,
  type: string,
) => Promise<RequestParameters> | undefined;

/** Fires events in the same order as MapLibre, without WebGL. */
function fakeMap() {
  const listeners = new Map<string, ((event: object) => void)[]>();
  let transform: Transform = () => undefined;
  const streets = {
    type: "vector",
    tiles: ["https://tiles.test/{z}/{x}/{y}.pbf"] as string[] | undefined,
    tileSize: 512,
    maxzoom: 14,
  };
  const imagery = {
    type: "raster",
    tiles: ["https://tiles.test/{z}/{x}/{y}.jpg"],
    tileSize: 256,
    maxzoom: 14,
  };
  const sources: Record<string, object> = { imagery, streets };
  const map = {
    on: (type: string, listener: (event: object) => void) =>
      listeners.set(type, [...(listeners.get(type) ?? []), listener]),
    setTransformRequest: (next: Transform) => (transform = next),
    getContainer: () => ({ clientWidth: 512, clientHeight: 512 }),
    getBearing: () => 0,
    getZoom: () => 2,
    getStyle: () => ({ sources }),
    getSource: (id: string) => sources[id],
    triggerRepaint: vi.fn(),
  };
  skipFlyoverTiles(map as unknown as MapLibreMap);
  const fire = (type: string, event: object = {}) =>
    listeners.get(type)?.forEach((listener) => listener(event));
  const sent: string[] = [];
  const request = (url: string, type = "Tile") => {
    const result = transform(url, type);
    if (result) void result.then((r) => sent.push(r.url));
    else sent.push(url);
  };
  return {
    fire,
    sent,
    map,
    streets,
    request,
    /** A new tile: the request comes first, then the event that names it. */
    load(url: string) {
      const tile = { aborted: false };
      request(url);
      fire("sourcedataloading", { tile, source: streets });
      return tile;
    },
    fly: () =>
      fire("movestart", { destination: { center: [0.1, 0.1], zoom: 12.6 } }),
    settle: () => vi.advanceTimersByTimeAsync(0),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", globalThis);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("never sends a tile that the flight has already passed", async () => {
  const map = fakeMap();
  map.fly();
  const passed = map.load(tile(7, 64, 63));
  await map.settle();
  expect(map.sent).toEqual([]);
  passed.aborted = true;
  map.fire("moveend");
  map.fire("render");
  await vi.advanceTimersByTimeAsync(5000);
  expect(map.sent).toEqual([]);
});

it("sends destination tiles at once, and other resources too", async () => {
  const map = fakeMap();
  map.fly();
  map.load(tile(12, 2049, 2046));
  // Satellite tiles are half as wide, and MapLibre rounds their level up.
  map.load(photo(14, 8196, 8187));
  map.request("https://tiles.test/font.pbf", "Glyphs");
  expect(map.sent).toEqual([
    tile(12, 2049, 2046),
    photo(14, 8196, 8187),
    "https://tiles.test/font.pbf",
  ]);
});

it("looks again when a source did not know its tile URLs at takeoff", () => {
  const map = fakeMap();
  const { tiles } = map.streets;
  map.streets.tiles = undefined;
  map.fly();
  map.load(photo(8, 128, 127));
  map.streets.tiles = tiles;
  map.load(tile(12, 2049, 2046));
  expect(map.sent).toEqual([tile(12, 2049, 2046)]);
});

it("sends what is still in view when the reader interrupts the flight", async () => {
  const map = fakeMap();
  map.fly();
  map.load(tile(7, 64, 63));
  map.fire("moveend", {});
  expect(map.map.triggerRepaint).toHaveBeenCalled();
  map.fire("movestart", { originalEvent: {} });
  map.load(tile(6, 32, 31));
  expect(map.sent).toEqual([tile(6, 32, 31)]);
  map.fire("render");
  await map.settle();
  expect(map.sent).toEqual([tile(6, 32, 31), tile(7, 64, 63)]);
});

it("keeps holding when a new flight replaces the old one", async () => {
  const map = fakeMap();
  map.fly();
  const passed = map.load(tile(7, 64, 63));
  map.fire("moveend");
  map.fly();
  map.fire("render");
  await map.settle();
  expect(map.sent).toEqual([]);
  passed.aborted = true;
  map.fire("moveend");
  map.fire("render");
  await map.settle();
  expect(map.sent).toEqual([]);
});

it("lets tiles through when no frame is drawn, as in a hidden tab", async () => {
  const map = fakeMap();
  map.fly();
  map.load(tile(7, 64, 63));
  await vi.advanceTimersByTimeAsync(2000);
  expect(map.sent).toEqual([tile(7, 64, 63)]);
});

it("does not hold a refresh of a tile that is already on screen", async () => {
  const map = fakeMap();
  map.fly();
  map.request(tile(2, 1, 1));
  // A GeoJSON tile in the same task must not claim the request above.
  map.fire("sourcedataloading", { tile: {}, source: { type: "geojson" } });
  await map.settle();
  expect(map.sent).toEqual([tile(2, 1, 1)]);
});

it("sends nothing after the map is removed", async () => {
  const map = fakeMap();
  map.fly();
  map.load(tile(7, 64, 63));
  map.fire("remove");
  await vi.advanceTimersByTimeAsync(5000);
  expect(map.sent).toEqual([]);
});
