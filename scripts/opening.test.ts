import type { Map as MaplibreMap } from "maplibre-gl";
import { expect, it, vi } from "vitest";
import { openingView, whenSettled } from "../lib/opening";

it.each([320, 393, 1070, 1550, 3840])(
  "shows San Francisco and Berlin on a %i px map",
  (width) => {
    const { center, zoom } = openingView(width);
    for (const lng of [-122.4, 13.4]) {
      const world = Math.abs(lng - center.lng) / 360;
      expect(world * 512 * 2 ** zoom).toBeLessThan(width / 2);
    }
  },
);

it("fits both continents on a phone", () => {
  expect(openingView(393).zoom).toBeCloseTo(0.68, 2);
  expect(openingView(320).zoom).toBe(0.5);
});

it("keeps the picture until nothing is missing", () => {
  const listeners: Record<string, (event: object) => void> = {};
  const container = { clientWidth: 393, clientHeight: 549 };
  const source: { tiles?: string[] } = {};
  let loaded = true;
  const map = {
    getContainer: () => container,
    getZoom: () => 1,
    getCenter: () => ({ lng: 0, lat: 0 }),
    getSource: () => source,
    areTilesLoaded: () => loaded,
    on: (type: string, listener: (event: object) => void) => {
      listeners[type] = listener;
      return { unsubscribe: () => {} };
    },
  };
  const settled = vi.fn();
  whenSettled(map as unknown as MaplibreMap, settled);

  // A map that has been removed may still report a move, without a size.
  container.clientWidth = 0;
  listeners.move({});
  container.clientWidth = 393;

  // First the addresses of the tiles fail, then a tile.
  listeners.error({ sourceId: "streets" });
  listeners.idle({});
  source.tiles = ["https://example.org/{z}/{x}/{y}"];
  const tile = { state: "errored" };
  listeners.error({ sourceId: "streets", tile });
  listeners.idle({});
  expect(settled).not.toHaveBeenCalled();

  // It arrives at the second attempt, before other tiles.
  tile.state = "loaded";
  loaded = false;
  listeners.idle({});
  expect(settled).not.toHaveBeenCalled();

  loaded = true;
  listeners.idle({});
  expect(settled).toHaveBeenCalledOnce();
});
