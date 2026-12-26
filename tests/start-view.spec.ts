import { readFileSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import releases from "../data/releases.json";
import { count, type Snapshot } from "../lib/atlas";
import { amount, fullSum } from "../lib/finance";

// The opening view on `/`: the country list and the market value ship in the
// HTML, a query string must not show them, and the loaded disclosure must
// replace them without a visible difference. `/` follows the newest
// disclosure, so the expected numbers come from the archive.
const newest: Snapshot = JSON.parse(
  readFileSync("public" + releases[0].file, "utf8"),
);
const properties = new Map<string, number>();
for (const { country } of newest.points)
  properties.set(country, (properties.get(country) ?? 0) + 1);
const [largest] = [...properties].sort((a, b) => b[1] - a[1]);

async function propertiesTab(page: Page) {
  const nav = page.getByRole("navigation", { name: "Mobile" });
  if (await nav.isVisible())
    await nav.getByRole("button", { name: "Properties", exact: true }).click();
}

function quietTiles(page: Page) {
  // An empty style and empty fonts keep the map and the console quiet.
  return page.route("https://tiles.openfreemap.org/**", (route) => {
    const headers = { "access-control-allow-origin": "*" };
    if (!route.request().url().includes("/styles/"))
      return route.fulfill({ headers, body: "" });
    return route.fulfill({
      headers,
      json: {
        version: 8,
        sources: {},
        glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
        layers: [],
      },
    });
  });
}

// Hold every dated disclosure until the test releases it.
function holdDisclosures(page: Page) {
  let resume!: () => void;
  const gate = new Promise<void>((resolve) => {
    resume = resolve;
  });
  const release = () => resume();
  void page.route(
    /\/holdings\/\d{4}-\d{2}-\d{2}-[0-9a-f]+\.json$/,
    async (route) => {
      await gate;
      await route.continue();
    },
  );
  return release;
}

const rowTexts = (page: Page) =>
  page
    .locator(".country.row")
    .evaluateAll((rows) =>
      rows.map((row) => (row.textContent ?? "").replace(/\s+/g, " ").trim()),
    );

test("the opening list and value are readable without scripts", async ({
  browser,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.locator(".band h1")).toHaveText("22 683 427 000 000 kr");
  await expect(page.locator(".band")).toContainText("30 Jun 2026");
  const rows = page.locator(".country.row");
  await expect(rows).toHaveCount(properties.size);
  await expect(rows.first()).toBeVisible();
  await expect(rows.first()).toContainText(largest[0]);
  await expect(rows.first()).toContainText(count(largest[1]));
  await expect(page.locator(".stats")).toContainText(
    `${properties.size} Countries`,
  );
  const value = page.locator(".value");
  await expect(value).toBeVisible();
  await expect(value).toContainText("Unlisted real estate");
  await expect(value).toContainText(
    fullSum(amount(releases[0].finance.market.NOK), "NOK"),
  );
  await context.close();
});

test("query links stay empty of the opening list while their data loads", async ({
  browser,
  isMobile,
}) => {
  test.skip(isMobile, "The opening flash is only visible on the desktop panel");
  const cases: [string, (page: Page) => Promise<void>][] = [
    [
      "/?date=2026-06-30&country=France",
      async (page: Page) => {
        await expect(page.locator(".split.results h2")).toHaveText(
          "100 🇫🇷 France",
        );
        await expect(page.locator(".property")).toHaveCount(30);
        await expect(page.locator(".value")).toContainText(
          "France · 62,47 mrd. kr",
        );
      },
    ],
    [
      "/?date=2020-12-31",
      async (page: Page) => {
        await expect(page.locator(".stats")).toContainText("866");
        await expect(page.locator(".country.row").first()).toBeVisible();
      },
    ],
  ];
  for (const [url, afterData] of cases) {
    // A fresh context keeps the app scripts out of the cache, so each
    // navigation can be observed exactly as the server sent it.
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();
    await quietTiles(page);
    const releaseData = holdDisclosures(page);
    let releaseChunks!: () => void;
    {
      let resume!: () => void;
      const gate = new Promise<void>((resolve) => {
        resume = resolve;
      });
      releaseChunks = resume;
      await page.route("**/_next/static/chunks/*.js", async (route) => {
        await gate;
        await route.continue();
      });
    }
    await page.goto(url, { waitUntil: "domcontentloaded" });
    // No script has run yet: what is hidden here is hidden by the guard
    // the server sent, not by React.
    // Before hydration, the fund and property headings share the HTML.
    await expect(page.locator(".workspace .title")).toHaveText("Real estate holdings");
    await expect(page.locator(".workspace .title")).toBeVisible();
    await expect(page.locator(".band h1")).toBeHidden();
    await expect(page.locator(".country.row").first()).toBeHidden();
    await expect(page.locator(".value")).toBeHidden();
    releaseChunks();
    // React keeps the linked view empty until its own data arrives.
    await expect(page.locator(".country.row")).toHaveCount(0);
    releaseData();
    await expect(page.locator("h1")).toHaveText("Real estate holdings");
    await afterData(page);
    await context.close();
  }
});

test("the opening rows match the loaded list without console or page errors", async ({
  page,
}) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push("pageerror: " + e.message));
  page.on("console", (m) => {
    // Chrome's own GPU driver messages are unrelated to the page.
    if (
      (m.type() === "error" || m.type() === "warning") &&
      !m.text().includes("GL Driver Message")
    )
      problems.push(m.type() + ": " + m.text());
  });
  await quietTiles(page);
  const release = holdDisclosures(page);
  const requested = page.waitForRequest(/\/holdings\/\d{4}-.*\.json$/);
  await page.goto("/?tab=property");
  await propertiesTab(page);
  await expect(page.locator(".country.row")).toHaveCount(properties.size);
  // The request is out, so React is attached and the rows below are the ones
  // hydration left in place.
  await requested;
  const openingRows = await rowTexts(page);
  const openingStats = await page.locator(".stats").innerText();
  const openingValue = await page.locator(".value").innerText();
  expect(openingRows.length).toBe(properties.size);
  expect(openingRows[0]).toContain(largest[0]);
  release();
  await expect(page.locator("#atlas-panel")).toHaveAttribute(
    "aria-busy",
    "false",
  );
  expect(await rowTexts(page)).toEqual(openingRows);
  expect(await page.locator(".stats").innerText()).toBe(openingStats);
  expect(await page.locator(".value").innerText()).toBe(openingValue);
  expect(problems).toEqual([]);
  // A client navigation through the logo renders the same opening rows.
  await page.goto("/properties");
  // Leaving aborted what the map was still loading, which logs warnings.
  problems.length = 0;
  await page.locator(".brand").click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator(".front .mix-heading")).toContainText("Holdings");
  await page.locator("header nav:visible, .main-nav:visible").getByRole("button", {name: "Real estate", exact:true}).click();
  await propertiesTab(page);
  await expect(page.locator(".country.row")).toHaveCount(properties.size);
  await expect(page.locator(".country.row").first()).toBeVisible();
  expect(problems).toEqual([]);
});

test("a country picked before the data arrives opens its list", async ({
  page,
}) => {
  await quietTiles(page);
  const release = holdDisclosures(page);
  const requested = page.waitForRequest(/\/holdings\/\d{4}-.*\.json$/);
  await page.goto("/?tab=property");
  await propertiesTab(page);
  await requested;
  await page.locator(".country.row").filter({ hasText: "France" }).click();
  // The opening view gives way at once; the filtered list waits for data.
  await expect(page.locator(".country.row")).toHaveCount(0);
  await expect(page.getByLabel("Search holdings")).toBeVisible();
  release();
  await expect(page.locator(".split.results h2")).toHaveText(
    `${properties.get("France")} 🇫🇷 France`,
  );
  await expect(page.locator(".property").first()).toBeVisible();
  await expect(page).toHaveURL(/country=France/);
});

test("a property view chosen before the scripts load opens on the first tap", async ({
  page,
}) => {
  await quietTiles(page);
  const scripts = Promise.withResolvers<void>();
  await page.route("**/_next/static/chunks/*.js", async (route) => {
    await scripts.promise;
    await route.continue();
  });
  try {
    await page.goto("/?date=2026-06-30", { waitUntil: "domcontentloaded" });
    await expect(page.locator("main")).not.toHaveAttribute("data-placed");
    await page.getByRole("button", { name: "Changes", exact: true }).click();
  } finally {
    scripts.resolve();
  }
  await expect(page.locator(".deltas")).toBeVisible();
  await expect(page.getByLabel("Compare from").locator("option:checked")).toHaveText(
    "31 Dec 2025",
  );
});
