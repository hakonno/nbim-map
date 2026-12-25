import { test, expect, type Page } from "@playwright/test";
import { blankBasemap } from "./basemap";

// A browser can take back a page's graphics memory at any time. The WebGL
// extension below does the same to one canvas, in every browser.

test.beforeEach(async ({ page }) => {
  await blankBasemap(page);
});

const mapCanvas = (page: Page) => page.locator("canvas.maplibregl-canvas");

const loseMemory = (page: Page) =>
  mapCanvas(page).evaluate((canvas: HTMLCanvasElement) =>
    canvas
      .getContext("webgl2")!
      .getExtension("WEBGL_lose_context")!
      .loseContext(),
  );

/** Lose the memory and wait for another canvas to take this one's place. */
async function replaceMap(page: Page) {
  const dead = await mapCanvas(page).elementHandle();
  await loseMemory(page);
  await expect
    .poll(() => dead!.evaluate((node) => node.isConnected))
    .toBe(false);
  await expect(mapCanvas(page)).toBeVisible();
}

/**
 * The share of pixels that differ clearly between two screenshots. Two maps at
 * the same camera differ by a few anti-aliased pixels, a moved map by far more.
 */
const difference = (page: Page, a: Buffer, b: Buffer) =>
  page.evaluate(
    async (images) => {
      const [first, second] = await Promise.all(
        images.map(async (base64) => {
          const image = new Image();
          image.src = "data:image/png;base64," + base64;
          await image.decode();
          const context = new OffscreenCanvas(
            image.width,
            image.height,
          ).getContext("2d")!;
          context.drawImage(image, 0, 0);
          return context.getImageData(0, 0, image.width, image.height).data;
        }),
      );
      if (first.length !== second.length) return 1;
      let count = 0;
      for (let i = 0; i < first.length; i += 4)
        if ([0, 1, 2].some((c) => Math.abs(first[i + c] - second[i + c]) > 48))
          count++;
      return count / (first.length / 4);
    },
    [a.toString("base64"), b.toString("base64")],
  );
const SAME = 0.0005;

/** The map as the reader sees it, once two looks in a row are the same. */
async function picture(page: Page) {
  await page.mouse.move(0, 0);
  await expect(page.locator(".canvas > .loading")).toHaveCount(0);
  let last = await mapCanvas(page).screenshot();
  await expect
    .poll(async () => {
      await page.waitForTimeout(400);
      const next = await mapCanvas(page).screenshot();
      const changed = await difference(page, last, next);
      last = next;
      return changed;
    })
    .toBeLessThan(SAME);
  return last;
}

const expectPicture = (page: Page, expected: Buffer) =>
  expect
    .poll(async () => difference(page, await picture(page), expected), {
      timeout: 15_000,
    })
    .toBeLessThan(SAME);

/** Pan by dragging the lower part of the map, clear of the property card. */
async function drag(page: Page) {
  const box = (await mapCanvas(page).boundingBox())!;
  const x = box.x + box.width / 2,
    y = box.y + box.height * 0.6;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 90, y + 60, { steps: 8 });
  // Rest before letting go, so that the map does not glide on.
  await page.waitForTimeout(300);
  await page.mouse.up();
}

/** A page cannot be hidden on request here, so say that it is. */
const setHidden = (page: Page, hidden: boolean) =>
  page.evaluate((hidden) => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => hidden,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);

const FRANCE = "/?view=map&date=2026-06-30&country=France";

test("a map that loses its graphics memory comes back at the same place", async ({
  page,
}) => {
  await page.goto(FRANCE);
  const framed = await picture(page);
  // Away from where the filter put the camera: the new map must not go back.
  await drag(page);
  const before = await picture(page);
  expect(await difference(page, before, framed)).toBeGreaterThan(SAME);

  await replaceMap(page);
  await expectPicture(page, before);
  await expect(page.getByText("Map unavailable")).toHaveCount(0);
});

test("a hidden page starts its new map when the reader is back", async ({
  page,
}) => {
  await page.goto("/?view=map&date=2026-06-30");
  const opening = await picture(page);
  await drag(page);
  await picture(page);

  await setHidden(page, true);
  await loseMemory(page);
  await expect(mapCanvas(page)).toHaveCount(0);
  await page.waitForTimeout(1_000);
  await expect(mapCanvas(page)).toHaveCount(0);
  await expect(page.getByText("Loading map…")).toBeVisible();
  await expect(page.getByText("Map unavailable")).toHaveCount(0);
  // A command given while there is no map reaches the new one.
  await page.getByRole("button", { name: "Reset map and filters" }).click();

  await setHidden(page, false);
  await expect(mapCanvas(page)).toBeVisible();
  await expectPicture(page, opening);
});

test("a second loss right after the first ends in Retry, which keeps the place", async ({
  page,
}) => {
  await page.goto("/?view=map&date=2026-06-30");
  await picture(page);
  await drag(page);
  const before = await picture(page);
  await replaceMap(page);
  await expectPicture(page, before);

  await loseMemory(page);
  await expect(page.getByText("Map unavailable")).toBeVisible();
  await expect(mapCanvas(page)).toHaveCount(0);
  await page.locator(".canvas").getByRole("button", { name: "Retry" }).click();
  await expect(mapCanvas(page)).toBeVisible();
  await expectPicture(page, before);
});

test("a selected property stays selected and the new map does not fly to it", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/?view=map&date=2026-06-30&id=prop_f223a4f4ee1d7d");
  const card = page.locator(".maplibregl-popup");
  await expect(card).toBeVisible();
  await picture(page);
  const centred = await card.boundingBox();
  await drag(page);
  const before = await picture(page);
  const at = await card.boundingBox();
  expect(at).not.toEqual(centred);

  await replaceMap(page);
  await expectPicture(page, before);
  expect(await card.boundingBox()).toEqual(at);
  expect(page.url()).toContain("id=prop_f223a4f4ee1d7d");
});

test("a flight cut short by the loss ends where it was going", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/?view=map&date=2026-06-30");
  const opening = await picture(page);
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await drag(page);
  await picture(page);

  // Lose the memory a third of the way back to the opening view.
  await page.getByRole("button", { name: "Reset map and filters" }).click();
  await page.waitForTimeout(300);
  await replaceMap(page);
  await expectPicture(page, opening);
});

test("the new map does not go back to the reader's location", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 48.86, longitude: 2.35 });
  await page.goto("/?view=map&date=2026-06-30");
  await picture(page);
  await page.getByRole("button", { name: "Near me" }).click();
  await expect(page.locator(".near-distance")).toBeVisible();
  const framed = await picture(page);
  await drag(page);
  const before = await picture(page);
  expect(await difference(page, before, framed)).toBeGreaterThan(SAME);

  await replaceMap(page);
  await expectPicture(page, before);
});
