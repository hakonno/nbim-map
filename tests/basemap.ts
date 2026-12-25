import type { Page } from "@playwright/test";

// A style with no layers keeps tests off the network and off real tiles.
export const blankBasemap = (page: Page) =>
  page.route("https://tiles.openfreemap.org/**", (route) =>
    route.request().url().includes("/styles/")
      ? route.fulfill({
          json: {
            version: 8,
            sources: {},
            layers: [],
            glyphs:
              "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
          },
          headers: { "access-control-allow-origin": "*" },
        })
      : route.abort(),
  );
