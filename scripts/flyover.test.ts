import { afterEach, beforeEach, expect, it, vi } from "vitest";
import maplibregl, {
  type Map as MapLibreMap,
  type RequestParameters,
} from "maplibre-gl";
import { skipFlyoverTiles } from "../lib/flyover";

const tile = (z: number, x: number, y: number) =>
  `https://tiles.test/${z}/${x}/${y}.pbf`;
const photo = (z: number, x: number, y: number) =>
  `https://tiles.test/${z}/${x}/${y}.jpg`;
type Transform = (
  url: string,
  type: string,
) => RequestParameters | Promise<RequestParameters> | undefined;

/** One tile at the destination of `fly()`, and how MapLibre asks for our copy. */
const goal = tile(12, 2049, 2046);
const copy = (url: string) => `ahead://${url}`;
/** Reads a tile the way MapLibre's worker does. */
const { REGISTERED_PROTOCOLS } = maplibregl.config;
const read = (url: string, controller = new AbortController()) =>
  REGISTERED_PROTOCOLS.ahead({ url: copy(url) }, controller);

/** Downloads that the test finishes by hand. */
const downloads: {
  url: string;
  signal: AbortSignal;
  finish: (status?: number) => void;
  fail: () => void;
}[] = [];
const underWay = () =>
  downloads.filter((d) => !d.signal.aborted).map((d) => d.url);

/** Fires events in the same order as MapLibre, without WebGL. */
function fakeMap() {
  const listeners = new Map<string, ((event: object) => void)[]>();
  let transform: Transform = () => undefined;
  let camera = { center: [0, 0], zoom: 2 };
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
    getCenter: () => camera.center,
    getZoom: () => camera.zoom,
    getStyle: vi.fn(() => ({ sources })),
    getSource: (id: string) => sources[id],
    triggerRepaint: vi.fn(),
  };
  skipFlyoverTiles(map as unknown as MapLibreMap);
  const fire = (type: string, event: object = {}) =>
    listeners.get(type)?.forEach((listener) => listener(event));
  const sent: string[] = [];
  const request = (url: string, type = "Tile") => {
    const result = transform(url, type) ?? { url };
    if (result instanceof Promise) void result.then((r) => sent.push(r.url));
    else sent.push(result.url);
  };
  const goTo = (lng = 0.1, zoom = 12.6) => ({ center: [lng, 0.1], zoom });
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
    fly: (lng?: number, zoom?: number) =>
      fire("movestart", { destination: goTo(lng, zoom) }),
    arrive(lng?: number, zoom?: number) {
      camera = goTo(lng, zoom);
      fire("moveend");
      fire("render");
    },
    settle: () => vi.advanceTimersByTimeAsync(0),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", globalThis);
  downloads.length = 0;
  vi.stubGlobal("fetch", (url: string, { signal }: { signal: AbortSignal }) => {
    return new Promise((resolve, reject) => {
      const fail = () => reject(new TypeError("offline"));
      const headers = { "Cache-Control": "max-age=60" };
      const finish = (status = 200) =>
        resolve(new Response(url, { status, headers }));
      signal.addEventListener("abort", fail);
      downloads.push({ url, signal, finish, fail });
    });
  });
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

it("downloads the destination once, however often MapLibre starts over", async () => {
  const map = fakeMap();
  map.fly();
  await vi.advanceTimersByTimeAsync(250);
  map.load(goal).aborted = true;
  map.load(goal);
  expect(map.sent).toEqual([copy(goal), copy(goal)]);
  const cancelled = new AbortController();
  void read(goal, cancelled);
  cancelled.abort();
  const first = read(goal);
  const second = read(goal);
  map.arrive();
  downloads.find((d) => d.url === goal)?.finish();
  // MapLibre moves the bytes to a worker, so each read needs its own.
  expect((await first).data).not.toBe((await second).data);
  expect((await first).cacheControl).toBe("max-age=60");
  expect(new TextDecoder().decode((await second).data)).toBe(goal);
  expect(new Set(downloads.map((d) => d.url)).size).toBe(downloads.length);
});

it("downloads a destination tile when MapLibre asks before that", () => {
  const map = fakeMap();
  map.fly();
  map.load(goal);
  expect(map.sent).toEqual([copy(goal)]);
  expect(underWay()).toEqual([goal]);
});

it("downloads nothing for a flight that the next letter replaces", async () => {
  const map = fakeMap();
  for (const lng of [10, 20, 30]) {
    map.fly(lng);
    await vi.advanceTimersByTimeAsync(200);
    map.fire("moveend");
  }
  expect(downloads).toEqual([]);
});

it("cancels downloads that a new flight does not need", async () => {
  const map = fakeMap();
  map.fly();
  await vi.advanceTimersByTimeAsync(250);
  expect(underWay()).toContain(goal);
  map.fire("moveend");
  map.fly();
  expect(underWay()).toContain(goal);
  map.fire("moveend");
  map.fly(90);
  expect(underWay()).toEqual([]);
});

it("cancels a download that MapLibre reads when MapLibre does", async () => {
  const map = fakeMap();
  map.fly();
  await vi.advanceTimersByTimeAsync(250);
  const reader = new AbortController();
  void read(goal, reader);
  map.fire("moveend");
  map.fly(90);
  map.fire("idle");
  expect(underWay()).toEqual([goal]);
  reader.abort();
  expect(underWay()).toEqual([]);
});

it("leaves tiles that were on screen before to MapLibre's memory", async () => {
  const map = fakeMap();
  map.arrive();
  map.fire("idle");
  // One tile further east. The other column has been drawn already.
  const east = 0.1 + 360 / 4096;
  map.fly(east);
  await vi.advanceTimersByTimeAsync(250);
  expect(new Set(underWay())).toEqual(
    new Set([tile(12, 2050, 2046), tile(12, 2050, 2047)]),
  );
  map.arrive(east);
  downloads.length = 0;
  map.fly();
  await vi.advanceTimersByTimeAsync(250);
  expect(downloads).toEqual([]);
});

it("downloads a drawn tile for a deeper zoom, as MapLibre asks again", async () => {
  const map = fakeMap();
  map.arrive(0.1, 14.6);
  map.fire("idle");
  map.fly(0.1, 15.6);
  await vi.advanceTimersByTimeAsync(250);
  expect(underWay()).toContain(tile(14, 8196, 8187));
});

it("looks for unused downloads once per stop, not on every frame", async () => {
  const map = fakeMap();
  map.fly();
  await vi.advanceTimersByTimeAsync(250);
  map.arrive();
  map.map.getStyle.mockClear();
  map.fire("render");
  expect(map.map.getStyle).not.toHaveBeenCalled();
});

it("keeps only the view on screen when the reader stops the flight", async () => {
  const map = fakeMap();
  map.fly();
  await vi.advanceTimersByTimeAsync(250);
  map.fire("moveend");
  map.fire("movestart", { originalEvent: {} });
  map.fire("render");
  expect(underWay()).toEqual([]);
});

it("keeps what is under way when the flight arrives", async () => {
  const map = fakeMap();
  map.fly();
  await vi.advanceTimersByTimeAsync(250);
  map.arrive();
  expect(underWay()).toContain(goal);
});

it("tries again after a failed download", async () => {
  const map = fakeMap();
  map.fly();
  await vi.advanceTimersByTimeAsync(250);
  downloads.forEach((d) => d.fail());
  await map.settle();
  map.load(goal);
  expect(downloads.filter((d) => d.url === goal)).toHaveLength(2);
});

it("loads the tile itself when the download it reads fails", async () => {
  const map = fakeMap();
  map.fly();
  map.load(goal);
  const tile = read(goal);
  downloads[0].fail();
  await map.settle();
  downloads[1].finish();
  expect(new TextDecoder().decode((await tile).data)).toBe(goal);
});

it("passes on the status of a refused tile", async () => {
  const map = fakeMap();
  map.fly();
  map.load(goal);
  const refused = expect(read(goal)).rejects.toMatchObject({ status: 403 });
  downloads[0].finish(403);
  await refused;
});

it("loads a tile again when its download is gone", async () => {
  fakeMap();
  const late = read(goal);
  downloads[0].finish();
  expect(new TextDecoder().decode((await late).data)).toBe(goal);
});

it("drops its copies once every tile is drawn", async () => {
  const map = fakeMap();
  map.fly();
  await vi.advanceTimersByTimeAsync(250);
  map.arrive();
  downloads.forEach((d) => d.finish());
  await map.settle();
  map.fire("idle");
  map.load(goal);
  expect(map.sent).toEqual([goal]);
});

it("downloads once a source that was late at takeoff knows its tile URLs", async () => {
  const map = fakeMap();
  const { tiles } = map.streets;
  map.streets.tiles = undefined;
  map.fly();
  await vi.advanceTimersByTimeAsync(250);
  map.load(photo(8, 128, 127));
  expect(underWay()).toEqual([]);
  map.streets.tiles = tiles;
  map.load(tile(7, 64, 63));
  expect(underWay()).toContain(goal);
});

it("leaves satellite tiles at the destination and fonts to MapLibre", async () => {
  const map = fakeMap();
  map.fly();
  await vi.advanceTimersByTimeAsync(250);
  // Satellite tiles are half as wide, and MapLibre rounds their level up.
  map.load(photo(14, 8196, 8187));
  map.request("https://tiles.test/font.pbf", "Glyphs");
  expect(map.sent).toEqual([
    photo(14, 8196, 8187),
    "https://tiles.test/font.pbf",
  ]);
  expect(underWay().filter((url) => url.endsWith("jpg"))).toEqual([]);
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

it("sends and downloads nothing after the map is removed", async () => {
  const map = fakeMap();
  map.fly();
  map.load(tile(7, 64, 63));
  map.load(goal);
  map.fire("remove");
  await vi.advanceTimersByTimeAsync(5000);
  expect(map.sent).toEqual([copy(goal)]);
  expect(underWay()).toEqual([]);
  expect(REGISTERED_PROTOCOLS).not.toHaveProperty("ahead");
});

it("leaves the next map's copies alone when an old map is removed", () => {
  const old = fakeMap();
  fakeMap();
  old.fire("remove");
  expect(REGISTERED_PROTOCOLS).toHaveProperty("ahead");
});
