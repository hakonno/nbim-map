import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route("https://tiles.openfreemap.org/**", (route) =>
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
});

test("Near me fits Oslo with Swedish neighbours and recentres at street level", async ({
  page,
  context,
  isMobile,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({
    latitude: 59.91,
    longitude: 10.75,
    accuracy: 8,
  });
  await page.goto("/?view=map&country=Japan&date=2026-06-30");
  const near = page.getByRole("button", { name: "Near me" });
  const location = page.locator(".user-position");
  const distance = page.locator(".near-distance");
  const rows = page.locator(".property");
  await near.click();
  await expect(location).toBeInViewport({ ratio: 1 });
  await expect(distance).toContainText("314 km");
  await expect(distance.locator("b")).toHaveText("Jonkoping DC1");
  await expect(rows.locator("b").first()).toHaveText("Jonkoping DC1");
  await expect(rows.locator(".distance").first()).toHaveText("314 km away");
  await expect(rows.filter({ hasText: "Norrkoping" })).toHaveCount(2);
  await expect(page).not.toHaveURL(/59\.91|10\.75|Japan/);
  await context.setGeolocation({
    latitude: 51.511,
    longitude: -0.139,
    accuracy: 6,
  });
  await near.click();
  await expect(distance).toContainText("10 m");
  await expect(location).toBeInViewport({ ratio: 1 });
  await expect(rows.locator("b").first()).toHaveText("Keith House");
  await expect(rows.filter({ hasText: "1 Heddon Street" }).first()).toHaveCount(
    1,
  );
  await context.setGeolocation({
    latitude: 50.052013,
    longitude: 9.046574,
    accuracy: 5,
  });
  await near.click();
  await expect(distance).toContainText("<10 m");
  await expect(location).toHaveClass(/on-property/);
  await expect(rows.locator("b").first()).toHaveText("Alzenau DC2");
  await distance.click();
  await expect(page.locator("h1")).toHaveText("Alzenau DC2");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  if (isMobile)
    await page.locator(".mobile-nav").getByText("Map", { exact: true }).click();
  await page.getByLabel("Reset map and filters").click();
  await expect(location).toHaveCount(0);
  await expect(distance).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("denied location keeps the current map and filters intact", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "geolocation", {
      value: {
        getCurrentPosition: (_: unknown, deny: (e: { code: number }) => void) =>
          deny({ code: 1 }),
      },
    }),
  );
  await page.goto("/?view=map&date=2026-06-30&country=Japan");
  await page.getByRole("button", { name: "Near me" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Location access denied",
  );
  await page.getByLabel("Dismiss location message").click();
  await expect(page.locator(".property")).toHaveCount(6);
  await expect(page.locator(".user-position")).toHaveCount(0);
  await expect(page.locator("canvas")).toBeVisible();
});

test("reset cancels a pending location request", async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "geolocation", {
      value: {
        getCurrentPosition: (success: PositionCallback) =>
          window.addEventListener(
            "location-ready",
            () =>
              success({
                coords: { latitude: 59.91, longitude: 10.75, accuracy: 8 },
              } as GeolocationPosition),
            { once: true },
          ),
      },
    }),
  );
  await page.goto("/?view=map&date=2026-06-30");
  await page.getByRole("button", { name: "Near me" }).click();
  await expect(page.getByText("Locating…")).toBeVisible();
  await page.getByLabel("Reset map and filters").click();
  await page.evaluate(() => window.dispatchEvent(new Event("location-ready")));
  await expect(page.getByRole("button", { name: "Near me" })).toBeEnabled();
  await expect(page.locator(".user-position")).toHaveCount(0);
  await expect(page.locator(".near-distance")).toHaveCount(0);
});

test("offscreen navigation reveals Japan and nearby pins without filtering", async ({
  page,
}) => {
  await page.goto("/?date=2026-06-30");
  await page
    .getByRole("button", { name: /Show 6 properties in Japan beyond/ })
    .click();
  await expect(page.locator(".map-edge")).toHaveCount(0);
  await expect(page).not.toHaveURL(/country=/);
  await page.getByLabel("Reset map and filters").click();
  await expect(
    page.getByRole("button", { name: /Show 6 properties in Japan beyond/ }),
  ).toBeVisible();
  await page.goto("/?view=map&date=2026-06-30&id=prop_be52815df202cf");
  await expect(page.locator(".pin-card")).toBeVisible();
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect(page.locator(".map-edge").first()).toBeVisible();
});

test("Rome uses local aerial photos only in undated satellite mode", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let requests = 0;
  await page.route("https://geoportale.agea.gov.it/**", (route) => {
    requests++;
    return route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      path: "app/apple-icon.png",
    });
  });
  await page.route("https://tiles.maps.eox.at/**", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      path: "app/apple-icon.png",
    }),
  );
  await page.goto("/?view=map&date=2025-12-31&id=prop_be52815df202cf");
  await expect(page.locator(".pin-card")).toBeVisible();
  expect(requests).toBe(0);
  await page.getByRole("button", { name: "Satellite" }).click();
  await expect.poll(() => requests).toBeGreaterThan(0);
  await expect(page.locator(".basemap")).toContainText("Rome · 2023");
  await page.getByLabel("Follow year").check();
  await expect(page.locator(".basemap")).toContainText("Mosaic · 2025");
  await expect(page.locator(".maplibregl-ctrl-attrib")).not.toContainText(
    "AGEA",
  );
  await page.getByLabel("Follow year").uncheck();
  await expect(page.locator(".maplibregl-ctrl-attrib")).toContainText("AGEA");
  expect(errors).toEqual([]);
});
