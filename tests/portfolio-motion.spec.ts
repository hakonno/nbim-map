import { expect, test, type Page } from "@playwright/test";
import { blankBasemap } from "./basemap";

const sector = "/?tab=equities&in=technology&y=2025-06-30";
const company = '.tile[data-pick="tile:5rc7ty8jc4vk"]';
async function expectStaticMark(page: Page) {
  const mark = page.locator(".selection-mark");
  await expect(mark).toBeVisible();
  await expect(mark).toHaveCSS("opacity", "1");
  expect(await mark.evaluate((el) => el.getAnimations().length)).toBe(0);
  await expect(page.locator(".selection-flight")).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
  await blankBasemap(page);
  await page.route("https://www.nbim.no/LiveNavHandler/**", (route) =>
    route.abort(),
  );
  await page.route("https://data.norges-bank.no/api/**", (route) =>
    route.abort(),
  );
});

// Read the newly committed frame, independent of machine speed. Let the
// presentation run normally afterwards so navigation can interrupt it.
async function capture(page: Page, selector: string) {
  await page.evaluate((selector) => {
    const observer = new MutationObserver(() => {
      const items = Array.from(document.querySelectorAll(selector));
      if (!items.some((el) => el.getAnimations().length)) return;
      observer.disconnect();
      document.documentElement.dataset.captured = String(
        items.filter((el) => el.getAnimations().length).length,
      );
    });
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
    });
  }, selector);
}

test("a keyboard selection opens a static heading mark and Back restores the dated grid", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(sector);
  const tile = page.locator(company);
  await tile.focus();
  await page.keyboard.press("Enter");
  await expectStaticMark(page);
  await expect(page.locator(".explorer h1")).toContainText("NVIDIA");
  await expect(page.locator(".explorer .address")).toContainText("30 Jun 2025");
  await page.goBack();
  await expect(tile).toBeVisible();
  await expect(page).toHaveURL(sector);
  await page.goForward();
  await expectStaticMark(page);
});

test("the heading mark stays still on direct links and with reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(sector + "&co=5rc7ty8jc4vk");
  await expectStaticMark(page);
  await page.goto(sector);
  await page.locator(company).click();
  await expectStaticMark(page);
  await page.goBack();
  await expect(page.locator(company)).toBeVisible();
  await expect(page.locator(".selection-flight")).toHaveCount(0);
});

test("the date rule aligns with both ends and follows the chosen list", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/?y=2025-06-30");
  const bars = page.locator(".front .years .bars");
  await expect(bars.locator(".date-slot")).toBeVisible();
  for (const button of [
    bars.getByRole("button").first(),
    bars.getByRole("button").last(),
  ]) {
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    const difference = await bars.evaluate(async (root) => {
      const line = root.querySelector(".date-slot > span")!;
      await Promise.all(line.getAnimations().map((a) => a.finished));
      return Math.abs(
        line.getBoundingClientRect().left -
          root.querySelector('[aria-pressed="true"]')!.getBoundingClientRect()
            .left,
      );
    });
    expect(difference).toBeLessThan(1);
  }
});

test("the compact sector label lands in the matching company tile", async ({
  page,
  isMobile,
}) => {
  await page.setViewportSize({ width: 390, height: 812 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/?tab=equities&y=2025-06-30");
  const summary = page.locator('[data-leader="5rc7ty8jc4vk"]');
  await expect(summary).toHaveText("NVIDIA");
  const technology = page.locator(".tile").filter({ has: summary });
  await capture(page, company + " b");
  if (isMobile) await technology.tap();
  else await technology.click();
  await expect(page.locator("html")).toHaveAttribute("data-captured", "1");
  await expect(page.locator(company + " b")).toHaveText("NVIDIA");
  await page.goBack();
  await expect(summary).toBeVisible();
  await expect(
    page.locator(".explorer .years select option:checked"),
  ).toHaveText("30 Jun 2025");
});

test("the currency picker keeps its chevron centered and inside the header", async ({
  page,
  isMobile,
}) => {
  await page.setViewportSize({ width: isMobile ? 320 : 1121, height: 812 });
  await page.goto("/?y=2025-06-30");
  const select = page.getByLabel("Display currency");
  const icon = page.locator(".currency-control svg");
  const original = await select.boundingBox();
  for (const currency of ["USD", "NOK"]) {
    await select.selectOption(currency);
    await expect(select).toHaveValue(currency);
    const box = await select.boundingBox();
    expect(box).toEqual(original);
    const arrow = await icon.boundingBox();
    expect(
      Math.abs(arrow!.y + arrow!.height / 2 - box!.y - box!.height / 2),
    ).toBeLessThan(1);
    expect(
      box!.x + box!.width - arrow!.x - arrow!.width,
    ).toBeGreaterThanOrEqual(isMobile ? 0 : 8);
    expect(
      await page
        .locator("header")
        .evaluate((el) => el.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(0);
  }
});

test("currency changes keep the headline, allocation and map in place while the rate loads", async ({
  page,
  isMobile,
}) => {
  await page.setViewportSize({ width: isMobile ? 320 : 1640, height: 860 });
  const headers = { "access-control-allow-origin": "*" };
  await page.route("https://www.nbim.no/LiveNavHandler/**", (route) =>
    route.fulfill({
      headers,
      json: {
        d: {
          liveNavParams: { jobExcluded: true },
          liveNavList: [
            {
              startSecond: 0,
              values: [
                { Date: "25/12/2026 22:28:00", Value: "22 336 976 905 971" },
              ],
            },
          ],
        },
      },
    }),
  );
  const rate = Promise.withResolvers<void>();
  await page.route("https://data.norges-bank.no/api/**", async (route) => {
    await rate.promise;
    await route.fulfill({
      headers,
      body: "BASE_CUR;QUOTE_CUR;TIME_PERIOD;OBS_VALUE\nUSD;NOK;2026-12-23;9.9504",
    });
  });
  await page.goto("/");
  const select = page.getByLabel("Display currency");
  const positions = () =>
    page
      .locator(".band h1, .mix-heading, .mix-cells b, .where")
      .evaluateAll((els) =>
        els.map((el) => {
          const { x, y } = el.getBoundingClientRect();
          return [x, y];
        }),
      );
  await expect(page.locator(".quote-state")).toHaveText("Latest estimate");
  await expect(page.locator(".unit")).toContainText("kroner");
  const original = await positions();
  await select.selectOption("USD");
  await expect(page.locator('[data-quote="reported"]')).toBeVisible();
  const pending = await positions();
  rate.resolve();
  expect(pending).toEqual(original);
  await expect(page.locator(".quote-rate")).toContainText("23 Dec 2026");
  expect(await positions()).toEqual(original);
  await select.selectOption("NOK");
  await expect(page.locator(".unit")).toContainText("kroner");
  expect(await positions()).toEqual(original);
});

test("compact names stay above every tile and retrace a mid-flight Back", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 812 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/?tab=equities&y=2025-06-30");
  const leader = page.locator('[data-leader="5rc7ty8jc4vk"]');
  await expect(leader).toHaveText("NVIDIA");
  const result = await leader.evaluate(async (first) => {
    await document.fonts.ready;
    const sector = first.closest("button")!;
    const layer = sector.closest(".tiles")!.querySelector(".leader-flight")!;
    const bounds = (target: Element) => {
      const b = target.getBoundingClientRect();
      return [b.left, b.top + b.height / 2, b.right];
    };
    const origin = new Map(
      [...sector.querySelectorAll<HTMLElement>("[data-leader]")].map((e) => [
        e.dataset.leader,
        bounds(e),
      ]),
    );
    // Freeze the first painted positions, independent of browser speed.
    const freeze = (act: () => void) =>
      new Promise<HTMLElement[]>((resolve) => {
        const observer = new MutationObserver(() => {
          const words = Array.from(
            layer.querySelectorAll<HTMLElement>("[data-flight]"),
          );
          if (!words.length) return;
          observer.disconnect();
          for (const a of layer.getAnimations({ subtree: true })) {
            a.pause();
            a.currentTime = 0;
          }
          resolve(words);
        });
        observer.observe(layer, { childList: true });
        act();
      });
    const errors: number[] = [];
    const checkStart = (words: HTMLElement[]) => {
      for (const e of words) {
        const source = origin.get(e.dataset.flight)!;
        bounds(e).forEach((edge, i) => errors.push(Math.abs(edge - source[i])));
      }
    };
    const words = await freeze(() => sector.click());
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    checkStart(words);
    const blocked = new Set<string>();
    for (const t of [0, 0.08, 0.15, 0.25, 0.38, 0.52]) {
      for (const a of layer.getAnimations({ subtree: true })) {
        a.currentTime = Number(a.effect!.getTiming().duration) * t;
      }
      // Hit-test the actual painted order for the duration of the check.
      for (const el of words) el.style.pointerEvents = "auto";
      for (const el of words) {
        const [left, y, right] = bounds(el);
        for (const x of [left + 1, (left + right) / 2, right - 1]) {
          if (document.elementFromPoint(x, y) !== el) blocked.add(el.innerText);
        }
        origin.set(el.dataset.flight, bounds(el));
      }
      for (const el of words) el.style.removeProperty("pointer-events");
    }
    const returning = await freeze(() => history.back());
    checkStart(returning);
    return {
      forward: words.map((e) => e.textContent),
      back: returning.map((e) => e.textContent),
      blocked: [...blocked],
      max: Math.max(...errors),
    };
  });
  expect(result.forward).toEqual(["NVIDIA", "Microsoft", "Apple"]);
  expect(result.back).toEqual(result.forward);
  expect(result.blocked).toEqual([]);
  expect(result.max).toBeLessThan(1);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator("[data-flight]")).toHaveCount(0);
  await expect(leader).toBeVisible();
});
