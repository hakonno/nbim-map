import { test, expect, type Page } from "@playwright/test";
import releases from "../data/releases.json";
async function mobileTab(page: Page, name: "Map" | "Properties") {
  const nav = page.getByRole("navigation", { name: "Mobile" });
  if (await nav.isVisible())
    await nav.getByRole("button", { name, exact: true }).click();
}
function disclosure(page: Page) {
  return page
    .locator(
      'select[aria-label="Active disclosure"]:visible, .timeline select:visible',
    )
    .first();
}

test("map 403 leaves a searchable, linked portfolio with history", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("https://tiles.openfreemap.org/**", (r) =>
    r.fulfill({ status: 403, headers: { "access-control-allow-origin": "*" } }),
  );
  await page.goto("/?date=2026-06-30");
  await expect(page.getByText("Map unavailable")).toBeVisible({
    timeout: 16000,
  });
  await mobileTab(page, "Properties");
  await page.getByLabel("Search holdings").fill("Americas Tower");
  await page.locator(".property").first().click();
  await expect(
    page.getByRole("heading", { name: "Americas Tower" }),
  ).toBeVisible();
  await expect(
    page.locator(".history a").filter({ hasText: "30 Jun 2026" }),
  ).toContainText("95%");
  await expect(page.getByText("Google Maps")).toHaveAttribute(
    "href",
    /-73.98285/,
  );
  await expect(page.getByText("Full property page")).toHaveCount(0);
  await page.goto("/property/prop_f223a4f4ee1d7d");
  await expect(page).toHaveURL(/property\/prop_f223a4f4ee1d7d/);
  await page.getByText("Show on map").click();
  await expect(page.locator("h1")).toHaveText("Americas Tower");
  expect(errors).toEqual([]);
});
test("inspect a fixed period, compare disclosures and open removed assets", async ({
  page,
}) => {
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
  await page.goto("/?date=2026-06-30");
  await mobileTab(page, "Properties");
  await expect(page.locator(".stats")).toContainText("1,624");
  await page.getByRole("button", { name: "Changes", exact: true }).click();
  await expect(page.locator(".deltas b")).toHaveText(["240", "4", "0"]);
  await page.getByText("No longer listed").click();
  await expect(page.locator(".property")).toHaveCount(4);
  await page.locator(".property").first().click();
  await expect(page.locator("dl")).toContainText("31 Dec 2025");
  await page.getByRole("button", { name: "Back" }).click();
  await page.getByLabel("Compare from").selectOption({ label: "31 Dec 2024" });
  await page.getByText("Stake changed").click();
  await expect(page.locator(".property strong").first()).toContainText("→");
});
test("filters, date controls and a delayed basemap", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("https://tiles.openfreemap.org/**", async (route) => {
    if (route.request().url().includes("styles/")) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      await route.fulfill({
        json: {
          version: 8,
          sources: {},
          glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
          layers: [],
        },
        headers: { "access-control-allow-origin": "*" },
      });
    } else
      await route.fulfill({
        status: 403,
        headers: { "access-control-allow-origin": "*" },
      });
  });
  await page.goto("/?date=2026-06-30");
  await mobileTab(page, "Properties");
  await expect(page.locator(".country").first()).toBeVisible();
  await page.getByLabel("Filters", { exact: true }).click();
  await page.getByLabel("Country", { exact: true }).selectOption("Japan");
  await expect(page.locator(".property")).toHaveCount(6);
  await page.getByLabel("Search holdings").fill("Otemachi");
  await expect(page.locator(".property")).toHaveCount(1);
  await mobileTab(page, "Map");
  await expect(page.locator("canvas")).toBeVisible();
  await mobileTab(page, "Properties");
  await expect(page.locator(".loading")).toHaveCount(0);
  await page.locator(".property").first().click();
  await expect(page.locator(".history")).toContainText("First listed");
  const canvas = await page.locator("canvas").elementHandle();
  await page.locator(".history a").filter({ hasText: "31 Dec 2025" }).click();
  await expect(page.locator("dl")).toContainText("31 Dec 2025");
  expect(await canvas?.evaluate((node) => node.isConnected)).toBe(true);
  expect(errors).toEqual([]);
});
test("browse without WebGL, reset and follow a country link", async ({
  page,
}) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto("/country/united-kingdom");
  await page.getByText("View on map").click();
  await expect(page.locator(".canvas")).toBeVisible();
  await mobileTab(page, "Properties");
  await expect(page.locator(".property").first()).toBeVisible();
  await page.getByText("Clear all").click();
  await expect(page.locator(".country").first()).toBeVisible();
  await disclosure(page).selectOption(String(releases.length - 1));
  await expect(page.locator(".stats")).toContainText("120");
});
test("a manual zoom and pan survive a disclosure change", async ({ page }) => {
  let styles = 0;
  await page.route("https://tiles.openfreemap.org/**", async (route) => {
    if (!route.request().url().includes("/styles/")) return route.abort();
    styles++;
    await route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: {
        version: 8,
        glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
        sources: {},
        layers: [
          {
            id: "level",
            type: "background",
            paint: {
              "background-color": [
                "interpolate",
                ["linear"],
                ["zoom"],
                0,
                "#000000",
                18,
                "#ffffff",
              ],
            },
          },
        ],
      },
    });
  });
  await page.goto("/?date=2026-06-30&id=prop_f223a4f4ee1d7d");
  await expect(page.locator(".history")).toBeVisible();
  await expect(page.locator(".loading")).toHaveCount(0);
  await mobileTab(page, "Map");
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  const canvas = page.locator("canvas");
  const box = await canvas.boundingBox();
  if (!box) throw Error("Missing canvas");
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 40, y - 30, { steps: 10 });
  await page.waitForTimeout(250);
  await page.mouse.up();
  await page.waitForTimeout(550);
  // Only compare the central map, excluding the changing disclosure controls.
  const capture = () =>
    page.screenshot({
      clip: { x: x - 95, y: y - 85, width: 190, height: 170 },
    });
  const before = await capture();
  await mobileTab(page, "Properties");
  await mobileTab(page, "Map");
  expect((await capture()).equals(before)).toBe(true);
  await page.getByRole("button", { name: "Previous disclosure" }).click();
  await expect(page.locator("dl")).toContainText("31 Dec 2025");
  await page.waitForTimeout(500);
  expect(styles).toBe(1);
  expect((await capture()).equals(before)).toBe(true);
});

test("browse the directory in place and open directory links on the map", async ({
  page,
}) => {
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
  await page.goto("/?date=2026-06-30");
  await mobileTab(page, "Properties");
  await expect(
    page.locator(".country").filter({ hasText: "United Kingdom" }),
  ).toContainText("🇬🇧");
  await page.getByRole("button", { name: "All properties" }).click();
  await page.locator(".property").first().click();
  await expect(page).toHaveURL(/\?date=2026-06-30&id=/);
  await expect(page.locator(".history")).toBeVisible();
  const directory = page.getByRole("link", {
    name: "Skip map and browse all properties",
  });
  await directory.focus();
  await expect(directory).toBeInViewport();
  await directory.press("Enter");
  await expect(page).toHaveURL(/\/properties$/);
  await expect(page.locator(".record-link").first()).toHaveAttribute(
    "href",
    /^\/property\//,
  );
  const first = page.locator(".row").first();
  await expect(first.locator("strong")).toHaveText(/% stake$/);
  const name = await first.locator("b").innerText();
  await first.click();
  await expect(page.locator("h1")).toHaveText(name);
  await expect(page.locator(".history")).toBeVisible();
});

test("holdings stay mounted while the next disclosure loads", async ({
  page,
}) => {
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
  await page.goto("/?date=2026-06-30");
  await mobileTab(page, "Properties");
  const row = await page.locator(".country").first().elementHandle();
  // Hold the response until we have inspected the intermediate render.
  const request = page.waitForRequest("**/holdings/2025-12-31-*.json");
  let resume!: () => void;
  const gate = new Promise<void>((resolve) => {
    resume = resolve;
  });
  await page.route("**/holdings/2025-12-31-*.json", async (route) => {
    await gate;
    await route.continue();
  });
  try {
    await disclosure(page).selectOption({ label: "31 Dec 2025" });
    await request;
    expect(await row?.evaluate((node) => node.isConnected)).toBe(true);
    await expect(page.locator(".stats")).toContainText("1,624");
  } finally {
    resume();
  }
  await expect(page.locator(".stats")).toContainText("1,388");
  await expect(page.locator(".country").first()).toBeVisible();
});

test("one disclosure step reads the next one ahead in the same direction", async ({
  page,
}) => {
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
  const asked: string[] = [];
  await page.route(/\/holdings\/2\d{3}-.*\.json$/, async (route) => {
    asked.push(route.request().url());
    await route.continue();
  });
  await page.goto("/?date=2026-06-30");
  await mobileTab(page, "Properties");
  await expect(page.locator(".stats")).toContainText("1,624");
  // A first visit requests only the opening snapshot.
  expect(asked).toHaveLength(1);
  await page.getByRole("button", { name: "Previous disclosure" }).click();
  await expect(page.locator(".stats")).toContainText("1,388");
  // The step fetched 31 Dec 2025, then read ahead to 30 Jun 2025.
  await expect.poll(() => asked.length).toBe(3);
  expect(
    asked.map((url) => url.match(/holdings\/(\d{4}-\d{2}-\d{2})-/)?.[1]),
  ).toEqual(["2026-06-30", "2025-12-31", "2025-06-30"]);
});

test("selecting a distant date fetches only that disclosure", async ({
  page,
}) => {
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
  const asked: string[] = [];
  await page.route(/\/holdings\/2\d{3}-.*\.json$/, async (route) => {
    asked.push(route.request().url());
    await route.continue();
  });
  await page.goto("/?date=2026-06-30");
  await mobileTab(page, "Properties");
  await expect(page.locator(".stats")).toContainText("1,624");
  await disclosure(page).selectOption({ label: "31 Dec 2011" });
  await expect(page.locator(".stats")).toContainText("120");
  expect(
    asked.map((url) => url.match(/holdings\/(\d{4}-\d{2}-\d{2})-/)?.[1]),
  ).toEqual(["2026-06-30", "2011-12-31"]);
});

test("a failed read-ahead stays silent and keeps the next step working", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
  await page.goto("/?date=2026-06-30");
  await mobileTab(page, "Properties");
  await expect(page.locator(".stats")).toContainText("1,624");
  // The read-ahead for 30 Jun 2025 fails once. It must stay silent, and the
  // step there must still fetch the snapshot.
  let failures = 0;
  await page.route(/2025-06-30/, async (route) => {
    if (failures++) await route.continue();
    else await route.abort();
  });
  const ahead = page.waitForEvent("requestfailed", {
    predicate: (request) => request.url().includes("2025-06-30"),
  });
  await page.getByRole("button", { name: "Previous disclosure" }).click();
  await expect(page.locator(".stats")).toContainText("1,388");
  await ahead;
  // Only the app's own messages count. Next.js keeps a hidden route
  // announcer with role=alert outside the workspace.
  await expect(page.locator(".workspace [role='alert']")).toHaveCount(0);
  await page.getByRole("button", { name: "Previous disclosure" }).click();
  await expect(page.locator(".stats")).toContainText("1,340");
  await expect(page.locator(".workspace [role='alert']")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a data saver skips the read-ahead", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "connection", {
      value: { saveData: true },
      configurable: true,
    });
  });
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
  const asked: string[] = [];
  await page.route(/\/holdings\/2\d{3}-.*\.json$/, async (route) => {
    asked.push(route.request().url());
    await route.continue();
  });
  await page.goto("/?date=2026-06-30");
  await mobileTab(page, "Properties");
  await expect(page.locator(".stats")).toContainText("1,624");
  await page.getByRole("button", { name: "Previous disclosure" }).click();
  await expect(page.locator(".stats")).toContainText("1,388");
  // A read-ahead would have been requested together with the panel update.
  await page.waitForTimeout(300);
  expect(
    asked.map((url) => url.match(/holdings\/(\d{4}-\d{2}-\d{2})-/)?.[1]),
  ).toEqual(["2026-06-30", "2025-12-31"]);
});

test("a retry after a failed step does not read ahead", async ({ page }) => {
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
  const asked: string[] = [];
  let failing = true;
  await page.route(/2025-12-31/, async (route) => {
    asked.push(route.request().url());
    if (failing) await route.abort();
    else await route.continue();
  });
  await page.goto("/?date=2026-06-30");
  await mobileTab(page, "Properties");
  await expect(page.locator(".stats")).toContainText("1,624");
  await page.getByRole("button", { name: "Previous disclosure" }).click();
  await expect(page.locator(".workspace [role='alert']")).toContainText(
    "Could not load 31 Dec 2025.",
  );
  failing = false;
  await page
    .locator(".workspace [role='alert']")
    .getByRole("button", { name: "Retry" })
    .click();
  await expect(page.locator(".stats")).toContainText("1,388");
  // The failed step consumed the prediction; the retry starts fresh.
  await page.waitForTimeout(300);
  expect(asked.filter((url) => url.includes("2025-06-30"))).toEqual([]);
});

test("satellite is opt-in and tile errors preserve the map", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("https://tiles.openfreemap.org/**", (route) =>
    route.fulfill({
      json: {
        version: 8,
        sources: {},
        glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
        layers: [],
      },
      headers: { "access-control-allow-origin": "*" },
    }),
  );
  let tiles = 0;
  let denied = false;
  await page.route("https://tiles.maps.eox.at/**", (route) => {
    tiles++;
    return route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      ...(denied ? { status: 403 } : { path: "app/apple-icon.png" }),
    });
  });
  await page.route("https://basemap.nationalmap.gov/**", (route) =>
    route.fulfill({ status: 403 }),
  );
  await page.goto("/?date=2026-06-30");
  const satellite = page.getByRole("button", { name: "Satellite" });
  await expect(satellite).toBeVisible();
  const canvas = await page.locator("canvas").elementHandle();
  expect(tiles).toBe(0);
  await satellite.click();
  await expect.poll(() => tiles).toBeGreaterThan(0);
  await disclosure(page).selectOption({ label: "31 Dec 2025" });
  await expect(page.locator(".stats")).toContainText("1,388");
  await expect(satellite).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Follow year").check();
  await expect(page.getByText("Mosaic · 2025")).toBeVisible();
  const historicalTile = page.waitForRequest("**/s2cloudless-2018_3857/**");
  await disclosure(page).selectOption({ label: "31 Dec 2018" });
  await historicalTile;
  await expect(page.getByText("Mosaic · 2017–18")).toBeVisible();
  await disclosure(page).selectOption({ label: "31 Dec 2011" });
  await expect(page.getByText("No imagery · 2011")).toBeVisible();
  await page.getByLabel("Follow year").uncheck();
  await page
    .getByLabel("Map background")
    .getByRole("button", { name: "Map", exact: true })
    .click();
  denied = true;
  await satellite.click();
  await expect(page.getByText("Satellite unavailable")).toBeVisible();
  await expect(satellite).toHaveAttribute("aria-pressed", "false");
  expect(await canvas?.evaluate((node) => node.isConnected)).toBe(true);
  expect(errors).toEqual([]);
});

test("search shows its disclosure, first listing and portfolio scope", async ({
  page,
}) => {
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
  await page.goto("/?date=2026-06-30");
  await mobileTab(page, "Properties");
  await expect(page.locator(".value")).toContainText("372.81bn");
  await page.locator(".value").click();
  const report = page.getByRole("dialog");
  await expect(report.locator("dd")).toHaveText([
    "366.48bn",
    "4.72bn",
    /NOK 371,200,843,411/,
    "+1.6bn",
  ]);
  await expect(report.locator(".change")).toContainText("+428.34m");
  await expect(report).toContainText("84.1%");
  await expect(report).toContainText(
    "1,624 mapped properties compared with 1,388",
  );
  const csv = await page.request.get("/portfolio.csv");
  expect(await csv.text()).toContain(
    "2026-06-30,market,,,372805033083,37674198685,,",
  );
  await expect(report.locator("tbody tr").first()).toContainText("43.9%");
  await report.getByLabel("Currency").selectOption("USD");
  await expect(report.locator(".market")).toHaveText("USD 37.67bn");
  await report.getByLabel("Group values by").selectOption("region");
  await expect(report.locator("tbody tr")).toHaveCount(4);
  await report.getByLabel("Value date").selectOption({ label: "31 Dec 2011" });
  await expect(report.locator(".market")).toHaveText("USD 1.86bn");
  await expect(report.locator(".change")).toHaveCount(0);
  await report.getByLabel("Close report").click();
  const search = page.getByLabel("Search holdings");
  await search.fill("1 Heddon Street");
  await expect(page.locator("#search-date option:checked")).toContainText(
    "30 Jun 2026",
  );
  await expect(page.locator(".property time").first()).toHaveText(
    "First listed 2011",
  );
  await disclosure(page).selectOption({ label: "30 Jun 2025" });
  await expect(page.locator("#search-date option:checked")).toContainText(
    "30 Jun 2025",
  );
  await search.fill("1 Cork Street");
  await expect(page.locator(".property time").first()).toHaveText(
    "First listed 2014",
  );
});

test("a flat ownership history shows every disclosure and links to the dated NBIM property", async ({
  page,
}) => {
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
  await page.goto("/?date=2026-06-30&id=prop_bb15d247e5bfae");
  await expect(page.locator("h1")).toHaveText("2 Herald Square");
  await expect(page.locator(".address")).not.toContainText("2 Herald Square");
  await expect(page.getByText("NBIM listing")).toHaveAttribute(
    "href",
    /2026-06-30\/2-real_estate\/2q3cdazsah82\/6bm5njq9jvbx$/,
  );
  // The history also includes observations after the selected date. Only
  // the ten reports in this interval are known to have a flat stake.
  if (releases[0].date === "2026-06-30")
    await expect(page.locator(".history")).toContainText("unchanged");
  await expect(page.locator(".history details")).toHaveCount(0);
  const reports = releases.filter(
    (r) => r.date >= "2019-12-31" && r.date <= "2026-06-30",
  );
  expect(reports).toHaveLength(10);
  for (const { date } of reports) {
    await expect(
      page.locator(`.history a[href*="date=${date}&"] b`),
    ).toHaveText("49.9%");
  }
  await page.locator(".history a").filter({ hasText: "31 Dec 2019" }).click();
  await expect(page.locator(".ownership")).toContainText("31 Dec 2019");
  await expect(page.getByText("NBIM listing")).toHaveAttribute(
    "href",
    /2019-12-31\/2-real_estate\//,
  );
});

test("search past disclosures without duplicating properties or implying a sale", async ({
  page,
}) => {
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
  await page.goto("/?date=2026-06-30");
  await mobileTab(page, "Properties");
  await page.getByLabel("Display currency").selectOption("USD");
  await expect(page.locator(".value")).toContainText("37.67bn");
  await page.getByLabel("Search holdings").fill("Nuneaton Bermuda Park DC1");
  await expect(page.getByText(/No properties match/)).toBeVisible();
  await page.getByLabel("Search all disclosures").click();
  await expect(page.locator(".property")).toHaveCount(1);
  await expect(page.locator(".property")).toContainText("31 Dec 2025");
  await page.locator(".property").click();
  const missing = page
    .locator(".history > .missing")
    .filter({ hasText: "30 Jun 2026" });
  await expect(missing).toContainText("Not listed");
  await expect(page.locator(".ownership")).toContainText("50%");
  await expect(page).toHaveURL(/date=2025-12-31&id=prop_2c079886680d12/);
  await page.getByRole("button", { name: "Back" }).click();
  await page
    .getByLabel("Search in", { exact: true })
    .selectOption({ label: "31 Dec 2025" });
  await expect(page.locator(".property")).toHaveCount(1);
  await expect(page.locator(".value")).toContainText("36.92bn");
});

test("stepping into an absent period keeps the history but hides the stake", async ({
  page,
}) => {
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
  await page.goto("/?date=2025-12-31&sel=prop_2c079886680d12");
  await expect(page.locator(".ownership")).toContainText("50%");
  await disclosure(page).selectOption({ label: "30 Jun 2026" });
  await expect(page.getByText(/Not listed on 30 Jun 2026/)).toBeVisible();
  await expect(page).toHaveURL(/date=2026-06-30&id=prop_2c079886680d12/);
  await page.reload();
  await expect(page.getByText(/Not listed on 30 Jun 2026/)).toBeVisible();
  await expect(page.locator(".ownership")).toHaveCount(0);
  await page.locator(".history a").filter({ hasText: "31 Dec 2025" }).click();
  await expect(page.locator(".ownership")).toContainText("50%");
});

test("country values follow currency and sort independently of counts", async ({
  page,
}) => {
  await page.goto("/?date=2026-06-30");
  await mobileTab(page, "Properties");
  const rows = page.locator(".country.row");
  await expect(rows.first()).toContainText("162.88bn");
  const value = page.locator(".country-sort button").first();
  await value.click();
  await expect(rows.nth(4)).toContainText("Switzerland");
  await value.click();
  await expect(rows.first()).toContainText("Belgium");
  await page.getByLabel("Display currency").selectOption("USD");
  await expect(value).toContainText("USD");
  await expect(rows.first()).not.toContainText("378.51m");
  await page.locator(".country-sort button").last().click();
  await expect(rows.first()).toContainText("United States");
  await expect(rows.last()).toContainText("Switzerland");
  expect(
    await rows.evaluateAll((els) =>
      els.every((el) => el.scrollWidth <= el.clientWidth),
    ),
  ).toBeTruthy();
});

test("filter totals count unique properties across disclosures", async ({
  page,
}) => {
  await page.goto("/?date=2026-06-30");
  await mobileTab(page, "Properties");
  await page.getByLabel("Search all disclosures").click();
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  for (const label of ["Country", "Property type", "Ownership"]) {
    await expect(
      page.getByLabel(label, { exact: true }).locator("option").first(),
    ).toContainText("(1,823)");
  }
});

test("stake counts follow other filters and remain usable after scrolling", async ({
  page,
}) => {
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
  await page.goto("/?date=2026-06-30");
  await mobileTab(page, "Properties");
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  const select = page.getByLabel("Ownership", { exact: true });
  const countries = page
    .getByLabel("Country", { exact: true })
    .locator("option");
  const types = page.getByLabel("Property type").locator("option");
  await expect(countries.first()).toHaveText("All countries (1,624)");
  await expect(types.first()).toHaveText("All types (1,624)");
  const choices = select.locator("option");
  await expect(choices).toHaveText([
    "All stakes (1,624)",
    "Below 50% (1,263)",
    "50% to <100% (337)",
    "100% (24)",
  ]);
  await page
    .getByLabel("Country", { exact: true })
    .selectOption("United Kingdom");
  await page.getByLabel("Property type").selectOption("Office");
  await expect(choices).toHaveText([
    "All stakes (153)",
    "Below 50% (127)",
    "50% to <100% (22)",
    "100% (4)",
  ]);
  const panel = page.locator(".scroll");
  await panel.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await expect(select).toBeInViewport({ ratio: 0.95 });
  await select.selectOption("full");
  await expect(countries.filter({ hasText: "United Kingdom" })).toContainText(
    "(4)",
  );
  await expect(types.filter({ hasText: "Office" })).toHaveText("Office (4)");
  await expect(page.locator(".property")).toHaveCount(4);
  await expect(page.locator(".property").first()).toBeInViewport();
  await select.selectOption("");
  await page.getByRole("button", { name: "Show more" }).click();
  const row = page.locator(".property").nth(42);
  await row.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const offset = await panel.evaluate((el) => el.scrollTop);
  await row.click();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(row).toBeInViewport();
  expect(await panel.evaluate((el) => el.scrollTop)).toBe(offset);
  await expect(row.getByText("Last viewed")).toBeVisible();
  await expect(row.locator(".property-type")).toHaveText("Office");
  await expect(row.locator("strong")).toHaveText(/% stake$/);
  const next = page.locator(".property").nth(43);
  await next.click();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(next.getByText("Last viewed")).toBeVisible();
  await expect(page.getByText("Last viewed")).toHaveCount(1);
  await expect(row.locator("time")).toBeVisible();
});

test("phone tabs keep the full history reachable by touch", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "Phone navigation only");
  await page.setViewportSize({ width: 320, height: 568 });
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
  await page.goto("/?date=2026-06-30&id=prop_460250634a8f34");
  const last = page.locator(".history a").last();
  await expect(last).not.toBeInViewport();
  const session = await page.context().newCDPSession(page);
  // Simulate a finger on the content. Setting scrollTop would skip gesture handling.
  for (let swipe = 0; swipe < 5; swipe++) {
    for (let step = 0; step <= 10; step++) {
      await session.send("Input.dispatchTouchEvent", {
        type: step ? "touchMove" : "touchStart",
        touchPoints: [{ x: 163, y: 455 - step * 25 }],
      });
    }
    await session.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    if (await last.evaluate((el) => el.getBoundingClientRect().bottom < 500))
      break;
  }
  await expect(last).toBeInViewport({ ratio: 1 });
  await expect(last).toContainText("2011");
  const nav = page.getByRole("navigation", { name: "Mobile" });
  for (const tab of ["Map", "Changes"]) {
    await nav.getByText(tab, { exact: true }).tap();
    if (tab === "Map")
      await expect(page.locator(".map-preview")).toContainText(
        "1 Heddon Street",
      );
    else await expect(page.locator(".deltas")).toBeVisible();
    await nav.getByText("Properties").tap();
    await expect(last).toBeInViewport({ ratio: 1 });
    expect(
      await last.evaluate(
        (el) =>
          el.getBoundingClientRect().bottom <=
          document.querySelector(".mobile-nav")!.getBoundingClientRect().top,
      ),
    ).toBe(true);
  }
  await page.getByRole("button", { name: "Back", exact: true }).tap();
  await expect(page.getByLabel("Search holdings")).toBeVisible();
});

test("a marker opens an anchored property card and a clear route to details", async ({
  page,
  isMobile,
}) => {
  await page.route("https://tiles.openfreemap.org/**", (route) =>
    route.request().url().includes("/styles/")
      ? route.fulfill({
          headers: { "access-control-allow-origin": "*" },
          json: {
            version: 8,
            glyphs:
              "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
            sources: {},
            layers: [],
          },
        })
      : route.abort(),
  );
  await page.goto("/?view=map&date=2026-06-30&id=prop_bb15d247e5bfae");
  const card = page.locator(".pin-card");
  await expect(card).toContainText("2 Herald Square");
  await card.getByLabel("Close map card").click();
  await expect(card).toHaveCount(0);
  if (isMobile) {
    const summary = page.locator(".map-summary");
    await expect(summary).toContainText("in view");
    const visible = Number.parseInt(await summary.locator("b").innerText());
    expect(visible).toBeGreaterThan(0);
    await summary.tap();
    await expect(page.locator(".property")).toHaveCount(visible);
    await expect(page.getByText("Last viewed")).toHaveCount(0);
    await mobileTab(page, "Map");
    await expect(page.locator(".bars")).not.toBeVisible();
  } else
    await expect(page.locator(".trend")).toContainText(
      "1,624 properties worldwide",
    );
  // Closing the card leaves the selected building at the camera center.
  await expect(async () => {
    if (!(await card.isVisible())) await page.locator("canvas").click();
    await expect(card).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 6000 });
  await expect(card).toContainText("49.9% stake");
  await expect(card.locator(".property-type")).toHaveText("Office");
  await expect(card.locator(".property-type svg")).toBeVisible();
  await expect(card.locator(".property-location")).toHaveText("New York");
  if (isMobile) {
    for (const viewport of [
      { width: 844, height: 390 },
      { width: 320, height: 568 },
    ]) {
      await page.setViewportSize(viewport);
      await expect(card).toBeInViewport({ ratio: 1 });
      await card.getByText("View details").tap({ trial: true });
    }
    await card.getByText("View details").tap();
  }
  await expect(page.locator("h1")).toHaveText("2 Herald Square");
  await expect(page.locator(".history")).toBeVisible();
  if (isMobile) {
    await mobileTab(page, "Map");
    await page.getByLabel("Dismiss property").tap();
    await mobileTab(page, "Properties");
    await expect(page.locator(".property[data-last-viewed] b")).toHaveText(
      "2 Herald Square",
    );
  }
});

test("map summary distinguishes filtered results from the global change", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "Mobile map summary only");
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
  await page.goto("/?view=map&date=2026-06-30&country=Japan");
  const summary = page.locator(".map-summary");
  await expect(summary).toContainText("6 matches");
  await expect(summary).not.toContainText("worldwide");
  await summary.tap();
  await expect(page.locator(".property")).toHaveCount(6);
  await page.getByText("Clear all").tap();
  await mobileTab(page, "Map");
  await expect(summary).toContainText("1,624 properties worldwide");
  await expect(summary).toContainText("+236 since 31 Dec 2025");
  await page.getByRole("button", { name: "Previous disclosure" }).tap();
  await expect(summary).toContainText("1,388 properties worldwide");
  await summary.tap();
  await expect(page.locator(".property").first()).toBeVisible();
});

test("About describes the disclosure controls visible at this width", async ({
  page,
  isMobile,
}) => {
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
  await page.goto("/");
  await expect(
    page.getByText("Disclosure", { exact: true }).filter({ visible: true }),
  ).toHaveCount(1);
  await page.getByRole("button", { name: "About" }).click();
  const help = page.getByRole("dialog");
  await expect(help.getByText(/Tap the date/)).toBeVisible({
    visible: isMobile,
  });
  await expect(help.getByText(/Each bar shows/)).toBeVisible({
    visible: !isMobile,
  });
  await expect(help).toContainText("We don’t save your location");
  await expect(help.getByRole("link", { name: /GitHub/ })).toHaveAttribute(
    "href",
    "https://github.com/hakonno/nbim-map",
  );
  await help.getByRole("link", { name: /NBIM/ }).scrollIntoViewIfNeeded();
  const close = help.getByRole("button", { name: "Close" });
  await expect(close).toBeInViewport();
  await close.click();
  await expect(help).toHaveCount(0);
});

test("browse the Rome campus and return without needing a map", async ({
  page,
}) => {
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
  await page.goto("/?date=2026-06-30&id=prop_be52815df202cf");
  const neighbours = page.locator(".neighbours");
  await neighbours.locator("summary").click();
  const rows = neighbours.getByRole("button");
  await expect(rows).toHaveCount(5);
  await expect(rows.first()).toContainText("DC1");
  await expect(rows.first()).toContainText("100 m");
  await rows.first().click();
  await expect(page.locator("h1")).toHaveText("Rome La Rustica DC1");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.locator("h1")).toHaveText("Rome La Rustica DC6 (Office)");
  await page.goto("/?date=2026-06-30&id=prop_59929e5d082494");
  await expect(page.locator("h1")).toContainText("Cadiz");
  await expect(neighbours).toHaveCount(0);
});

test("archive links advertise their own address and the shared preview image", async ({
  page,
}) => {
  const path = "/property/prop_be52815df202cf";
  await page.goto(path);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    new RegExp(path + "$"),
  );
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
    "content",
    new RegExp(path + "$"),
  );
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    "content",
    /\/opengraph-image/,
  );
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
    "content",
    "summary_large_image",
  );
});

test("a Rome deep link keeps the bottom tabs on screen through rotation and browser chrome changes", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "Phone navigation only");
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
  await page.setViewportSize({ width: 956, height: 460 });
  await page.goto("/?date=2026-06-30&id=prop_be52815df202cf");
  const nav = page.getByRole("navigation", { name: "Mobile" });
  const properties = nav.getByRole("button", { name: "Properties" });
  await expect(page.locator("h1")).toHaveText("Rome La Rustica DC6 (Office)");
  for (const [width, height] of [
    [956, 460],
    [956, 390],
    [956, 460],
    [390, 744],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(nav).toBeInViewport({ ratio: 1 });
    await expect(properties).toHaveAttribute("aria-current", "page");
    await expect
      .poll(async () => nav.evaluate((el) => el.getBoundingClientRect().bottom))
      .toBe(height);
  }
  // Model a browser toolbar covering part of an unchanged layout viewport.
  await page.evaluate(() => {
    const viewport = window.visualViewport!;
    Object.defineProperty(viewport, "height", {
      configurable: true,
      value: 654,
    });
    viewport.dispatchEvent(new Event("resize"));
  });
  await expect
    .poll(async () => nav.evaluate((el) => el.getBoundingClientRect().bottom))
    .toBe(654);
  await page.locator(".history a").last().scrollIntoViewIfNeeded();
  await nav.getByRole("button", { name: "Map", exact: true }).tap();
  await expect(page.locator(".map-preview")).toContainText("Rome La Rustica");
  await properties.tap();
  await expect(page.locator("h1")).toBeVisible();
  await expect(nav).toBeInViewport({ ratio: 1 });
});

test("value report uses the selected dates before comparison pins arrive", async ({
  page,
}) => {
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
  await page.goto("/?date=2026-06-30");
  await page.getByRole("button", { name: "Changes", exact: true }).click();
  await expect(page.locator(".deltas")).toBeVisible();
  let resume!: () => void;
  const gate = new Promise<void>((resolve) => {
    resume = resolve;
  });
  const pattern = "**/holdings/2024-12-31-*.json";
  await page.route(pattern, async (route) => {
    await gate;
    await route.continue();
  });
  const requested = page.waitForRequest(pattern);
  try {
    await page
      .getByLabel("Compare from")
      .selectOption({ label: "31 Dec 2024" });
    await requested;
    await page.locator(".value").click();
    const report = page.getByRole("dialog");
    await expect(
      report.getByLabel("Value date").locator("option:checked"),
    ).toHaveText("30 Jun 2026");
    await expect(
      report.getByLabel("Value comparison date").locator("option:checked"),
    ).toHaveText("31 Dec 2024");
  } finally {
    resume();
  }
});

test("place labels fetch Latin glyphs only, not the local script", async ({
  page,
}) => {
  const fontRanges: string[] = [];
  await page.route("https://tiles.openfreemap.org/**", async (route) => {
    const url = route.request().url();
    if (!url.includes("/styles/")) {
      const range = url.match(/\/fonts\/[^/]+\/(\d+-\d+)\.pbf$/);
      if (range) fontRanges.push(range[1]);
      await route.fulfill({
        status: 403,
        headers: { "access-control-allow-origin": "*" },
      });
      return;
    }
    // A provider-like style: places whose labels print the Latin name above
    // the local script. MapLibre asks the glyph endpoint for every code-point
    // range a label needs, so each non-Latin line costs extra font downloads.
    // Greek is downloaded as a glyph range, while CJK is rendered locally by
    // MapLibre's ideograph fallback, so the Greek point is what fails without
    // the fix.
    await route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: {
        version: 8,
        glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
        sources: {
          places: {
            type: "geojson",
            data: {
              type: "FeatureCollection",
              features: [
                {
                  type: "Feature",
                  properties: {
                    name: "日本",
                    name_en: "Japan",
                    "name:latin": "Japan",
                    "name:nonlatin": "日本",
                  },
                  geometry: { type: "Point", coordinates: [-60, 43] },
                },
                {
                  type: "Feature",
                  properties: {
                    name: "Αθήνα",
                    name_en: "Athens",
                    "name:latin": "Athens",
                    "name:nonlatin": "Αθήνα",
                  },
                  // The opening center, so both labels are in view at any
                  // window size.
                  geometry: { type: "Point", coordinates: [-47, 43] },
                },
              ],
            },
          },
        },
        layers: [
          {
            id: "place",
            type: "symbol",
            source: "places",
            layout: {
              "text-font": ["Noto Sans Regular"],
              "text-size": 16,
              "text-allow-overlap": true,
              "text-field": [
                "case",
                ["has", "name:nonlatin"],
                [
                  "concat",
                  ["get", "name:latin"],
                  "\n",
                  ["get", "name:nonlatin"],
                ],
                ["coalesce", ["get", "name_en"], ["get", "name"]],
              ],
            },
          },
        ],
      },
    });
  });
  const latinRange = page.waitForRequest(/\/fonts\/.+\/0-255\.pbf/);
  await page.goto("/?view=map&date=2026-06-30");
  await expect(page.locator("canvas")).toBeVisible();
  await latinRange;
  await page.waitForTimeout(1500);
  expect(fontRanges).toContain("0-255");
  expect(fontRanges.filter((range) => range !== "0-255")).toEqual([]);
});
