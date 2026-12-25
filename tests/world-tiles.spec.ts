import { test, expect, type Page } from "@playwright/test";

// The other suites reduce motion, which turns every flight into a jump. A
// flight downloads the tiles of its destination itself (lib/flyover.ts).
test.use({ contextOptions: { reducedMotion: "no-preference" } });

const PROVIDER = "https://tiles.openfreemap.org";

/** The zoom level of a tile address. */
const level = (url: string) => Number(url.split("/").at(-3));

/**
 * A provider with a version in its tile addresses, as the real one has. Its
 * tiles are empty, and its style paints the sea red on white.
 */
async function openMap(page: Page) {
  const provider: string[] = [];
  const site: string[] = [];
  await page.route(`${PROVIDER}/**`, (route) => {
    const url = route.request().url();
    const headers = { "access-control-allow-origin": "*" };
    if (url.includes("/styles/"))
      return route.fulfill({
        headers,
        json: {
          version: 8,
          glyphs: `${PROVIDER}/fonts/{fontstack}/{range}.pbf`,
          sources: {
            streets: {
              type: "vector",
              tiles: [`${PROVIDER}/planet/20260101_000000_pt/{z}/{x}/{y}.pbf`],
              maxzoom: 14,
            },
          },
          layers: [
            {
              id: "land",
              type: "background",
              paint: { "background-color": "#ffffff" },
            },
            {
              id: "sea",
              type: "fill",
              source: "streets",
              "source-layer": "water",
              paint: { "fill-color": "#ff0000" },
            },
          ],
        },
      });
    if (url.includes("/planet/")) provider.push(url);
    return route.fulfill({ headers, body: "" });
  });
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/world/"))
      site.push(request.url());
  });
  await page.goto("/?date=2026-06-30");
  await expect(page.locator(".loading")).toHaveCount(0);
  return { provider, site };
}

async function mobileTab(page: Page, name: "Map" | "Properties") {
  const nav = page.getByRole("navigation", { name: "Mobile" });
  if (await nav.isVisible())
    await nav.getByRole("button", { name, exact: true }).click();
}

/** The share of the map that is pure red. */
async function sea(page: Page) {
  const shot = await page.locator("canvas").screenshot();
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = "data:image/png;base64," + data;
    await image.decode();
    const { width, height } = image;
    const context = new OffscreenCanvas(width, height).getContext("2d")!;
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, width, height).data;
    let red = 0;
    for (let i = 0; i < pixels.length; i += 4)
      if (pixels[i] > 250 && pixels[i + 1] < 5 && pixels[i + 2] < 5) red++;
    return red / (width * height);
  }, shot.toString("base64"));
}

test("the opening map is drawn from this site's world tiles", async ({
  page,
}) => {
  const { provider, site } = await openMap(page);
  await mobileTab(page, "Map");
  // Oceans, with land between them.
  await expect.poll(() => sea(page)).toBeGreaterThan(0.3);
  expect(await sea(page)).toBeLessThan(0.9);
  expect(site.length).toBeGreaterThan(0);
  expect(provider).toEqual([]);
});

test("a flight loads the world from this site and streets from the provider", async ({
  page,
}) => {
  const { provider, site } = await openMap(page);
  await expect.poll(() => site.length).toBeGreaterThan(0);
  const opening = Math.max(...site.map(level));
  await mobileTab(page, "Properties");
  await page.locator(".country", { hasText: "United States" }).first().click();
  await mobileTab(page, "Map");
  await expect
    .poll(() => Math.max(...site.map(level)))
    .toBeGreaterThan(opening);
  expect(provider).toEqual([]);
  await mobileTab(page, "Properties");
  await page.getByLabel("Search holdings").fill("Americas Tower");
  await page.locator(".property").first().click();
  await mobileTab(page, "Map");
  await expect.poll(() => provider.map(level)).toContain(14);
  expect(Math.min(...provider.map(level))).toBeGreaterThan(3);
});
