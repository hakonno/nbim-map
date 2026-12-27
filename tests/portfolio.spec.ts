import { expect, test, type Page } from "@playwright/test";
import { blankBasemap } from "./basemap";

const feedUrl = "https://www.nbim.no/LiveNavHandler/**";
const rateUrl = "https://data.norges-bank.no/api/**";
const headers = { "access-control-allow-origin": "*" };
const quote = (values: string[], paused = true) => ({
  d: {
    liveNavParams: { jobExcluded: paused },
    liveNavList: [
      {
        startSecond: 0,
        values: values.map((Value, i) => ({
          Date: `25/12/2026 22:28:${String(i % 60).padStart(2, "0")}`,
          Value,
        })),
      },
    ],
  },
});
const date = (page: Page) =>
  page.getByRole("combobox", { name: "Date of the list", exact: true });
const tab = (page: Page, name: string) =>
  page
    .locator("header nav:visible, .main-nav:visible")
    .getByRole("button", { name, exact: true });
const heading = (page: Page) => page.locator(".band .exact");
const paused = quote(["22 336 976 905 971"]);
test.beforeEach(async ({ page }) => {
  await blankBasemap(page);
  await page.route(feedUrl, (route) =>
    route.fulfill({ json: paused, headers }),
  );
  await page.route(rateUrl, (route) =>
    route.fulfill({
      headers,
      body: "BASE_CUR;QUOTE_CUR;TIME_PERIOD;OBS_VALUE\nUSD;NOK;2026-12-23;9.9504",
    }),
  );
});

test("a paused counter and a dated exchange rate stay separate from holdings and reports", async ({
  page,
}) => {
  await page.goto("/");
  await expect(heading(page)).toHaveText("22 336 976 905 971 kr");
  await expect(page.locator(".quote-state")).toHaveText("Latest estimate");
  await expect(page.locator(".quote-state")).toHaveAttribute(
    "title",
    "NBIM · 25 Dec 2026, 22:28",
  );
  await expect(page.locator("[data-quote] p")).toHaveText(
    "About 3 962 632 kr per person in Norway.",
  );
  await expect(page.locator("[data-quote] a")).toHaveCount(0);
  await expect(page.locator(".mix-heading")).toContainText("30 Jun 2026");
  await expect(page.locator(".mix-cells b")).toHaveText([
    "72.1%",
    "25.8%",
    "1.6%",
    "0.5%",
  ]);
  await page.locator("header select:visible").first().selectOption("USD");
  await expect(heading(page)).toHaveText("$2,244,832,057,603");
  await expect(page.locator(".quote-rate")).toContainText("23 Dec 2026");
  await page.locator("header select:visible").first().selectOption("NOK");
  await date(page).selectOption({ label: "30 Jun 2025" });
  await expect(page.locator(".band h1")).toHaveText("19 586 mrd. kr");
  await expect(page.locator(".band")).toContainText("First-half return +5.7%");
  await expect(page.locator(".quote-state")).toHaveCount(0);
  await expect(page.locator(".mix-heading")).toContainText("30 Jun 2025");
  await page.goBack();
  await expect(heading(page)).toHaveText("22 336 976 905 971 kr");
});

test("a running counter follows real samples up and down, pauses and resumes", async ({
  page,
}) => {
  let requests = 0;
  await page.route(feedUrl, (route) => {
    requests++;
    return route.fulfill({
      headers,
      json: quote(
        ["22 000 000 000 000", "22 000 005 000 000", "21 000 000 000 000"],
        false,
      ),
    });
  });
  await page.goto("/");
  await expect(heading(page)).toHaveText("22 000 000 000 000 kr");
  await expect(heading(page)).toHaveText("22 000 005 000 000 kr");
  await expect(heading(page)).toHaveText("21 000 000 000 000 kr");
  await expect(page.locator(".quote-state")).toHaveText("Live estimate");
  await page.getByRole("button", { name: "Pause live value" }).click();
  await expect(page.locator(".quote-state")).toHaveText("Paused");
  await page.getByRole("button", { name: "Resume live value" }).click();
  await expect.poll(() => requests, { timeout: 11500 }).toBe(2);
  await expect(heading(page)).toHaveText("22 000 000 000 000 kr");
});

test("a broken feed keeps the reported value and the rest of the site usable", async ({
  page,
}) => {
  const failed = page.waitForResponse(feedUrl);
  await page.route(feedUrl, (route) =>
    route.fulfill({ headers, status: 503, body: "Unavailable" }),
  );
  await page.goto("/");
  await failed;
  await expect(heading(page)).toHaveText("22 683 427 000 000 kr");
  await expect(page.locator('[data-quote="reported"]')).toContainText(
    "30 Jun 2026",
  );
  await page.locator(".mix-cells button").first().click();
  await expect(page.locator(".explorer h1")).toHaveText("Equities");
});

test("source links follow the chosen disclosure, and opening a draft leaks no query", async ({
  page,
}) => {
  await page.goto("/?y=2025-06-30");
  await page.locator(".mix-heading button").click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("link", { name: /NBIM holdings/ }),
  ).toHaveAttribute("href", /all-investments\/#\/2025-06-30$/);
  await expect(dialog.getByRole("link", { name: "NBIM counter" })).toHaveAttribute(
    "href",
    "https://www.nbim.no/en/",
  );
  await expect(dialog).toContainText("Press releases");
  await expect(dialog).toContainText("Half-year report");
  await dialog.getByRole("button", { name: "Close" }).click();
  await tab(page, "Bonds").click();
  // An issue draft must never copy search terms, coordinates or the page URL.
  await page.evaluate(() => {
    const url = new URL(location.href);
    url.searchParams.set("q", "private-query");
    url.searchParams.set("lat", "12.3456");
    url.searchParams.set("lng", "34.5678");
    history.replaceState(history.state, "", url);
  });
  await page.getByRole("button", { name: "About", exact: true }).click();
  await expect(dialog.getByRole("link", { name: /View NBIM/ })).toHaveAttribute(
    "href",
    /2025-06-30\/1-fixed_income$/,
  );
  const issue = new URL(
    (await dialog
      .getByRole("link", { name: /Report a problem/ })
      .getAttribute("href"))!,
  );
  expect(issue.origin + issue.pathname).toBe(
    "https://github.com/hakonno/nbim-portfolio/issues/new",
  );
  expect(issue.searchParams.get("body")).toContain(
    "Section: bonds\nHoldings date: 2025-06-30",
  );
  expect([...issue.searchParams.keys()]).toEqual(["body"]);
  expect(issue.searchParams.get("body")).not.toMatch(
    /https?:|localhost|[?&]y=|private-query|12\.3456|34\.5678/,
  );
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("tab percentages follow the date, stay global and leave the front page uncluttered", async ({
  page,
}) => {
  const weights = page.locator(
    "header nav:visible .tab-weight, .main-nav:visible .tab-weight",
  );
  await page.goto("/");
  await expect(page.locator(".mix-cells b")).toHaveCount(4);
  await expect(weights).toHaveCount(0);
  await tab(page, "Equities").click();
  await expect(weights).toHaveText(["72.1%", "25.8%", "1.6%"]);
  await expect(tab(page, "Equities")).toHaveAccessibleDescription(
    "72.1% of all investments on 30 Jun 2026",
  );
  await date(page).selectOption({ label: "30 Jun 2025" });
  await expect(weights).toHaveText(["70.6%", "27.1%", "1.9%"]);
  await tab(page, "Real estate").click();
  await expect(weights).toHaveText(["70.6%", "27.1%", "1.9%"]);
  await page
    .getByRole("button", { name: "Previous disclosure", exact: true })
    .first()
    .click();
  await expect(weights).toHaveText(["71.4%", "26.6%", "1.8%"]);
  await tab(page, "Overview").click();
  await expect(weights).toHaveCount(0);
  await expect(page.locator(".mix-cells b")).toHaveText([
    "71.4%",
    "26.6%",
    "1.8%",
    "0.1%",
  ]);
  await page.goto("/?cc=JP&y=2025-06-30");
  await expect(weights).toHaveText(["70.6%", "27.1%", "1.9%"]);
  await expect(tab(page, "Overview").locator(".tab-weight")).toHaveCount(0);
});

test("the front page hands its percentages to the navigation only after scrolling past them", async ({
  page,
}) => {
  await page.goto("/?y=2025-06-30");
  const front = page.locator(".front");
  const weights = page.locator(
    "header nav:visible .tab-weight, .main-nav:visible .tab-weight",
  );
  const last = page.locator(".mix-cells b").last();
  await expect(last).toHaveText("0.4%");
  const start = await tab(page, "Real estate").boundingBox();
  await expect(weights).toHaveCount(0);
  await last.evaluate((el) => {
    const panel = el.closest(".front")!;
    panel.scrollTop +=
      el.getBoundingClientRect().bottom - panel.getBoundingClientRect().top - 6;
  });
  await expect(last).toBeInViewport();
  await expect(weights).toHaveCount(0);
  await front.evaluate((el) => el.scrollBy(0, 40));
  await expect(last).not.toBeInViewport();
  await expect(weights).toHaveText(["70.6%", "27.1%", "1.9%"]);
  expect(await tab(page, "Real estate").boundingBox()).toEqual(start);
  await tab(page, "Bonds").click();
  await expect(page.locator(".explorer h1")).toHaveText("Bonds");
  await page.goBack();
  await expect(front).toBeVisible();
  await expect(weights).toHaveText(["70.6%", "27.1%", "1.9%"]);
  await front.evaluate((el) => el.scrollTo(0, 0));
  await expect(last).toBeInViewport();
  await expect(weights).toHaveCount(0);
});

test("property, shares and bonds display the same actual midyear list", async ({
  page,
}) => {
  await page.goto("/?tab=property&date=2025-06-30");
  await expect(page.locator("[data-placed][data-tab=property]")).toBeVisible();
  for (const [name, count] of [
    ["Equities", "8,374 companies"],
    ["Bonds", "1,583 borrowers"],
  ]) {
    await tab(page, name).click();
    await expect(date(page).locator("option:checked")).toHaveText(
      "30 Jun 2025",
    );
    await expect(page.locator(".explorer .holding.head")).toContainText(count);
    await expect(page).toHaveURL(/y=2025-06-30/);
  }
  await tab(page, "Real estate").click();
  await expect(page).toHaveURL(/date=2025-06-30/);
});

test("a date before the property archive explains the fallback and preserves the way back", async ({
  page,
}) => {
  await page.goto("/?tab=equities&y=2005-12-31");
  await expect(date(page).locator("option:checked")).toHaveText("31 Dec 2005");
  await tab(page, "Real estate").click();
  await expect(page).toHaveURL(/\?tab=property$/);
  const notice = page.locator('.workspace > [role="status"]');
  await expect(notice).toContainText(
    "Property records start in 2011. Showing the latest list, dated 30 Jun 2026.",
  );
  await notice.getByRole("button", { name: "Dismiss" }).click();
  await expect(notice).toHaveCount(0);
  await page.goBack();
  await expect(date(page).locator("option:checked")).toHaveText("31 Dec 2005");
});

test("global search opens the advertised disclosure and Back restores the earlier date", async ({
  page,
}) => {
  await page.goto("/?tab=equities&y=2008-12-31");
  await expect(date(page).locator("option:checked")).toHaveText("31 Dec 2008");
  await page.keyboard.press("/");
  const search = page.getByRole("combobox", { name: /Search companies/ });
  await search.fill("oreo");
  await expect(page.locator(".found .as-of")).toContainText("30 Jun 2026");
  await search.press("Enter");
  await expect(page).toHaveURL(/co=1r5gwp64dzti$/);
  await expect(page.locator(".explorer .address").first()).toContainText("30 Jun 2026");
  await page.goBack();
  await expect(date(page).locator("option:checked")).toHaveText("31 Dec 2008");
});

test("Israel company counts follow each date, including both June lists", async ({
  page,
}) => {
  await page.goto("/?cc=IL");
  for (const [when, n] of [
    ["30 Jun 2024", "77"],
    ["31 Dec 2024", "65"],
    ["30 Jun 2025", "61"],
    ["31 Dec 2025", "29"],
    ["30 Jun 2026", "29"],
  ]) {
    await date(page).selectOption({ label: when });
    await expect(page.locator(".explorer .address").first()).toContainText(
      when,
    );
    await expect(page.locator(".country-parts:not(.sectors)")).toContainText(
      n + " companies",
    );
  }
  await expect(page.locator(".few .news")).toContainText("NBIM letter");
  await expect(page.locator(".few .news")).toContainText("Caterpillar");
});

test("Japan stays selected for bonds, then Back and Forward restore the country", async ({
  page,
}) => {
  await page.goto("/?cc=JP");
  await page
    .locator(".country-parts:not(.sectors)")
    .getByRole("button", { name: /Bonds/ })
    .click();
  await expect(page.locator(".explorer h1")).toHaveText("Bonds in Japan");
  await expect(page.locator(".explorer .holding.head")).toContainText(
    "26 borrowers",
  );
  await expect(page.locator(".explorer .tiles")).toBeVisible();
  await expect(page).toHaveURL(/cc=JP/);
  await page.goBack();
  await expect(page.locator(".explorer h1")).toContainText("Japan");
  await expect(page.locator(".country-parts:not(.sectors)")).toBeVisible();
  await page.goForward();
  await expect(page.locator(".explorer h1")).toHaveText("Bonds in Japan");
});

test("a company detail has a usable date picker even when tiles are hidden", async ({
  page,
}) => {
  await page.goto("/?tab=equities&co=5rc7ty8jc4vk");
  await expect(date(page)).toHaveCount(1);
  await expect(page.locator(".explorer .address")).toContainText("30 Jun 2026");
  await date(page).selectOption({ label: "30 Jun 2025" });
  await expect(page.locator(".explorer .address")).toContainText(
    "of 8,374 on 30 Jun 2025",
  );
  await expect(page).toHaveURL(/y=2025-06-30/);
  await page.goBack();
  await expect(page.locator(".explorer .address")).toContainText(
    "of 7,077 on 30 Jun 2026",
  );
});

test("a company explains its business, opens peers and keeps the date on return", async ({
  page,
}) => {
  await page.goto("/?tab=equities&co=5rc7ty8jc4vk");
  const peers = page
    .locator(".explorer .crosslink")
    .filter({ hasText: "Technology in the United States" });
  await expect(page.locator(".company-profile")).toContainText(
    "computer graphics",
  );
  await expect(page.locator(".company-profile a")).toHaveAttribute(
    "href",
    "https://www.nvidia.com/en-us/about-nvidia/",
  );
  await expect(
    page.getByRole("link", { name: /Search NBIM’s votes/ }),
  ).toHaveAttribute("href", /\?st=Ticker&votingquery=NVDA$/);
  await expect(peers).toContainText("No. 1 of 183 by value held");
  await peers.click();
  await expect(page).toHaveURL(/tab=equities&cc=US&in=technology/);
  await expect(page.locator(".explorer .holding.head")).toContainText(
    "183 companies",
  );
  await page.goBack();
  await expect(page.locator(".explorer h1")).toHaveText("NVIDIA Corp");
  await date(page).selectOption({ label: "31 Dec 2008" });
  await expect(page.locator(".explorer .address")).toContainText("31 Dec 2008");
  await expect(page.locator(".company-profile")).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: /Search NBIM’s votes/ }),
  ).toHaveAttribute("href", /our-voting-records\/$/);
  await peers.click();
  await expect(page).toHaveURL(/y=2008-12-31/);
  await expect(page.locator(".explorer .holding.head")).toContainText(
    "31 Dec 2008",
  );
  await page.goBack();
  await expect(page.locator(".explorer .address")).toContainText("31 Dec 2008");
});

test("review notes are date-specific and remain separate from NBIM's live estimate", async ({
  page,
}) => {
  await page.goto("/?tab=equities&co=1lyq9bhuu53r");
  const sheet = page.locator(".explorer");
  await expect(sheet.locator(".property-facts")).toContainText("Uncertain");
  await expect(sheet.locator(".here").first()).toContainText(
    "NBIM lists 0.63%",
  );
  await expect(sheet.locator(".property-facts")).not.toContainText(
    "Since 31 December",
  );
  await date(page).selectOption({ label: "31 Dec 2025" });
  await expect(sheet.locator(".property-facts")).toContainText("2.12%");
  await expect(sheet).not.toContainText("Uncertain · see note below");
  await page.goto("/?tab=equities&co=2oetaunvnudu&y=2005-12-31");
  await expect(sheet.locator(".ownership")).toContainText("0.587%");
  await expect(sheet.locator(".here").first()).toHaveAttribute(
    "href",
    /2005-annual-report-eng.pdf#page=42$/,
  );
  await page.goto("/?tab=equities&co=3tk1kkqrswkz&y=2007-12-31");
  await expect(sheet.locator(".property-facts")).toContainText("5 mill. kr");
  await expect(sheet.locator(".here").first()).toHaveAttribute(
    "href",
    /2007-holdings-equities.pdf#page=7$/,
  );
});

test("country controls leave the equity legend readable on small laptops", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "The phone puts the scale under the tiles.");
  await page.setViewportSize({ width: 821, height: 860 });
  await page.goto("/?tab=equities&by=country&cc=AE");
  const scale = page.locator(".stage .scale");
  await expect(scale).toContainText("Fund’s stake");
  for (const width of [821, 900, 1050, 1051]) {
    await page.setViewportSize({ width, height: 860 });
    const [controls, legend, tiles] = await Promise.all(
      [".stage .basemap", ".stage .scale", ".stage .tiles"].map((selector) =>
        page.locator(selector).boundingBox(),
      ),
    );
    if (!controls || !legend || !tiles) throw new Error("Missing chart");
    expect(
      Math.max(
        legend.x - controls.x - controls.width,
        legend.y - controls.y - controls.height,
      ),
    ).toBeGreaterThanOrEqual(6);
    expect(tiles.y - legend.y - legend.height).toBeGreaterThanOrEqual(6);
  }
});

test("an interrupted tab animation starts from the visible line and respects reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/?y=2025-06-30");
  await expect(page.locator("[data-placed] .mix-cells b")).toHaveCount(4);
  const nav = page.locator("header nav:visible, .main-nav:visible");
  const delta = await nav.evaluate(async (element) => {
    const buttons = element.querySelectorAll("button");
    const lineAt = async (index: number, ms: number) => {
      // Sample the committed selection even if WebKit queues the click
      // across a frame boundary. The animation must exist at that commit.
      const button = buttons[index];
      await new Promise<void>((resolve) => {
        const observer = new MutationObserver(() => {
          if (button.getAttribute("aria-current") !== "page") return;
          observer.disconnect();
          resolve();
        });
        observer.observe(button, { attributeFilter: ["aria-current"] });
        button.click();
      });
      const line = button.querySelector(".tab-line")!;
      const [animation] = line.getAnimations();
      if (!animation) throw new Error("No tab indicator animation");
      animation.pause();
      animation.currentTime = ms;
      const { left, right } = line.getBoundingClientRect();
      return { left, right };
    };
    const from = await lineAt(2, 80);
    const to = await lineAt(1, 0);
    return Math.max(
      Math.abs(to.left - from.left),
      Math.abs(to.right - from.right),
    );
  });
  expect(delta).toBeLessThan(1);
  await expect(tab(page, "Equities")).toHaveAttribute("aria-current", "page");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await tab(page, "Bonds").click();
  await expect(page.locator(".stage .dot").first()).toBeVisible();
  expect(
    await nav
      .locator(".tab-line")
      .evaluateAll(
        (lines) => lines.flatMap((line) => line.getAnimations()).length,
      ),
  ).toBe(0);
  await expect(tab(page, "Bonds").locator(".tab-weight")).toHaveText("27.1%");
  await page.goBack();
  await expect(tab(page, "Equities")).toHaveAttribute("aria-current", "page");
});

test("small countries have a clear press area even where the map is dense", async ({
  page,
  isMobile,
}) => {
  await page.goto("/");
  const dots = page.locator(".where .dot");
  await expect(dots.first()).toBeAttached();
  const sizes = isMobile
    ? [
        [320, 640],
        [390, 780],
      ]
    : [
        [1440, 900],
        [1280, 720],
      ];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    // Wait for the resize observer to place the new frame before testing it.
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    await expect
      .poll(async () =>
        dots.evaluateAll((nodes) => {
          if (!nodes.length) return ["No map"];
          const boxes = nodes.map((node) => node.getBoundingClientRect());
          return nodes.flatMap((node, index) => {
            const a = boxes[index];
            const name = node.getAttribute("aria-label");
            if (Math.min(a.width, a.height) < 24) return [name];
            if (a.width >= 34) return [];
            if (getComputedStyle(node).borderRadius !== "0px") return [name];
            return boxes.some(
              (b) =>
                a !== b &&
                Math.min(
                  a.bottom - b.top,
                  b.bottom - a.top,
                  a.right - b.left,
                  b.right - a.left,
                ) > 0.5,
            )
              ? [name]
              : [];
          });
        }),
      )
      .toEqual([]);
  }
});

test("scrubbing dates keeps the chart responsive and produces one usable history step", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/?y=2025-06-30");
  const bars = page.locator("[data-placed] .front .years .bars");
  await expect(bars.getByRole("button")).toHaveCount(31);
  const writes = await bars.evaluate(async (panel) => {
    const buttons = panel.querySelectorAll("button");
    const original = history.replaceState;
    let count = 0;
    history.replaceState = function (...args) {
      count++;
      return original.apply(this, args);
    };
    try {
      for (let i = 0; i < 64; i++) {
        const button = buttons[i % 25];
        button.click();
        await new Promise(requestAnimationFrame);
        if (button.getAttribute("aria-pressed") !== "true")
          throw new Error("Selection lagged behind the date bar");
      }
    } finally {
      history.replaceState = original;
    }
    return count;
  });
  expect(writes).toBeLessThan(32);
  await expect(page).toHaveURL(/y=2011-12-31/);
  await page.goBack();
  await expect(page).toHaveURL(/y=2025-06-30/);
  await expect(bars.locator('[aria-pressed="true"]')).toHaveAccessibleName(
    /30 Jun 2025/,
  );
  await page.goForward();
  await expect(bars.locator('[aria-pressed="true"]')).toHaveAccessibleName(
    /31 Dec 2011/,
  );
  expect(errors).toEqual([]);
});

test("stake order covers the full disclosure and survives opening a company, Back and a new date", async ({
  page,
  isMobile,
}) => {
  await page.goto("/?tab=equities&y=2026-06-30");
  const rows = page.locator(".row.holding");
  const names = rows.locator("b");
  const stake = page.getByRole("button", { name: /^Sort by Stake/ });
  const minimum = page.getByRole("combobox", { name: "Minimum stake" });
  if (isMobile) await page.locator(".to-list").click();
  await expect(names.first()).toHaveText("NVIDIA");
  await expect(minimum.locator("option[value='5']")).toHaveText(
    "At least 5% (71)",
  );
  await expect(minimum.locator("option[value='20']")).toHaveText(
    "At least 20% (1)",
  );
  await expect
    .poll(() =>
      minimum.evaluate((el) => {
        const wrapper = el.parentElement!;
        return wrapper.scrollWidth - wrapper.clientWidth;
      }),
    )
    .toBeLessThanOrEqual(1);
  await stake.press("Enter");
  await expect(stake).toHaveAttribute("aria-pressed", "true");
  await expect(stake).toBeInViewport();
  await expect(names.first()).toHaveText("Shaftesbury Capital");
  await expect(rows.first()).toContainText("23.45%");
  await expect(page.locator(".intro")).toContainText(
    "23.45% of Shaftesbury Capital",
  );
  await stake.click();
  await expect(rows.first()).toContainText("0.01%");
  await stake.click();
  await minimum.selectOption("5");
  await expect(rows).toHaveCount(40);
  await page.locator(".explorer .more").click();
  await expect(rows).toHaveCount(71);
  await expect(names.nth(40)).toHaveText("Rayonier");
  await minimum.selectOption("10");
  await expect(names).toHaveText(["Shaftesbury Capital", "Vonovia"]);
  await expect(page).toHaveURL(/sort=stake&minStake=10/);
  const tiles = page.locator(".tile[data-pick]");
  await expect(tiles).toHaveCount(2);
  await expect(tiles.first()).toHaveAccessibleName(/Vonovia.*12.21% stake/);
  await expect(tiles.last()).toHaveAccessibleName(
    /Shaftesbury Capital.*23.45% stake/,
  );
  await rows.first().click();
  await expect(page.locator(".explorer h1")).toContainText(
    "Shaftesbury Capital PLC",
  );
  await page.goBack();
  await expect(names.first()).toHaveText("Shaftesbury Capital");
  await expect(minimum).toHaveValue("10");
  await page.reload();
  await expect(names).toHaveText(["Shaftesbury Capital", "Vonovia"]);
  await date(page).selectOption({ label: "30 Jun 2025" });
  await expect(rows.first()).toContainText("25.19%");
  await page.getByRole("button", { name: /^Sort by Value/ }).click();
  await expect(names).toHaveText(["Vonovia", "Shaftesbury Capital"]);
  await page.getByRole("button", { name: /^Sort by Company/ }).click();
  await expect(names).toHaveText(["Shaftesbury Capital", "Vonovia"]);
});

test("minimum stakes respect country, sector and date and can be cleared on an empty list", async ({
  page,
}) => {
  await page.goto(
    "/?tab=equities&cc=US&in=technology&y=2026-06-30&sort=stake&minStake=5",
  );
  const minimum = page.getByRole("combobox", { name: "Minimum stake" });
  await expect(page.locator(".row.holding b")).toHaveText([
    "Tyler Technologies",
    "Rogers",
  ]);
  await expect(minimum.locator("option").first()).toHaveText(
    "All stakes (183)",
  );
  await minimum.selectOption("20");
  await expect(page.locator(".row.holding")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Show all stakes", exact: true })
    .click();
  await expect(page.locator(".holding.head")).toContainText("183 companies");
  await expect(page).toHaveURL(/cc=US&in=technology.*sort=stake$/);
  await tab(page, "Bonds").click();
  await expect(page).not.toHaveURL(/minStake|sort=stake/);
  await expect(minimum).toHaveCount(0);
  await page.goto("/?tab=equities&y=1998-12-31&minStake=5&sort=stake");
  await expect(page.locator(".no-stakes")).toContainText("5%");
  await minimum.selectOption("0.1");
  await expect(page.locator(".holding.head")).toContainText("69 companies");
  await expect(page.locator(".row.holding").first()).toContainText("0.43%");
});

test("borrowers sort by name, amount and comparable changes in the selected currency", async ({
  page,
}) => {
  await page.goto("/?tab=bonds&y=2026-06-30&minStake=5&sort=stake");
  const rows = page.locator(".row.holding");
  const change = page.getByRole("button", { name: /^Sort by Change/ });
  await expect(
    page.getByRole("button", { name: /^Sort by Stake/ }),
  ).toHaveCount(0);
  await expect(rows.first()).toContainText("United States");
  await change.click();
  await expect(rows.first()).toContainText("+67,2 mrd.");
  await change.click();
  await expect(rows.first()).toContainText("Germany");
  await expect(rows.first()).toContainText("−87,1 mrd.");
  await page.locator("header select:visible").first().selectOption("USD");
  await expect(rows.first()).toContainText("−8.3bn");
  await page.getByRole("button", { name: "Governments", exact: true }).click();
  await expect(rows.first()).toContainText("Germany");
  await page.getByRole("button", { name: /^Sort by Borrower/ }).click();
  await expect(rows.first()).toContainText("Australia");
  const value = page.getByRole("button", { name: /^Sort by Value/ });
  await value.click();
  await expect(rows.first()).toContainText("United States");
  await value.click();
  await expect(rows.first()).toContainText("Thailand");
  await date(page).selectOption({ label: "30 Jun 2025" });
  await expect(page.locator(".holding.head")).toContainText("30 Jun 2025");
  await expect(change).toHaveCount(0);
});

test("renewables sort across types and still open the original project", async ({
  page,
}) => {
  await page.goto("/?re=all");
  const stake = page.getByRole("button", { name: /^Sort by Stake/ });
  const projects = page.locator(".plant.row");
  await stake.click();
  await expect(projects.first()).toContainText("Borssele 1 & 2");
  await projects.first().click();
  await expect(page.locator(".explorer h1")).toHaveText("Borssele 1 & 2");
  await expect(page.locator(".explorer .ownership")).toContainText("50%");
  await page.goBack();
  await expect(stake).toHaveAttribute("aria-pressed", "true");
  await stake.click();
  await expect(projects.first()).toContainText("Copenhagen Infrastructure V");
  await page.getByRole("button", { name: "By type", exact: true }).click();
  await expect(page.locator(".few h2").first()).toHaveText("Wind farms");
});

test("property order survives Back and leaves the default address order available", async ({
  page,
}) => {
  await page.goto("/?country=United+States&date=2026-06-30");
  const rows = page.locator(".property.row");
  const first = rows.first();
  const stake = page.getByRole("button", { name: /^Sort by Stake/ });
  const address = page.getByRole("button", { name: /^Sort by Address/ });
  await expect(first).toContainText("2 Herald Square");
  await stake.click();
  await expect(first).toContainText("25 Massachusetts Avenue");
  await expect(first).toContainText("100% stake");
  await first.click();
  await expect(page.locator(".workspace h1")).toHaveText(
    "25 Massachusetts Avenue",
  );
  await page.goBack();
  await expect(stake).toHaveAttribute("aria-pressed", "true");
  await expect(first).toContainText("25 Massachusetts Avenue");
  await stake.click();
  await expect(first).toContainText("21.15% stake");
  await address.click();
  await expect(first).toContainText("2 Herald Square");
  await address.click();
  await expect(first).toContainText("World Park DC");
});

test("equity changes retain their own order until a column is chosen", async ({
  page,
}) => {
  await page.goto("/?tab=equities&y=2026-06-30&list=up");
  const rows = page.locator(".row.holding");
  const leading = rows.first().locator("b");
  const minimum = page.getByRole("combobox", { name: "Minimum stake" });
  await expect(leading).toHaveText("Celanese");
  await minimum.selectOption("5");
  await expect(rows).toHaveCount(22);
  await page.getByRole("button", { name: /^Sort by Stake/ }).click();
  await expect(leading).toHaveText("Umicore");
  await page.getByRole("button", { name: "Stake up", exact: true }).click();
  await expect(leading).toHaveText("Celanese");
  await page.getByRole("button", { name: "Shut out", exact: true }).click();
  await expect(minimum).toHaveCount(0);
  await expect(page).not.toHaveURL(/sort=|minStake=|y=/);
  await page.goBack();
  await expect(minimum).toHaveValue("5");
  await expect(leading).toHaveText("Celanese");
});
