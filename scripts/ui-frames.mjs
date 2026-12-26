// Run serially against an idle preview or a static build. No external requests.
// Start the export locally with npm start, then run node scripts/ui-frames.mjs --details.
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
const browser = await chromium.launch(
  process.platform === "darwin" ? { channel: "chromium" } : {},
);
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({
      viewport: { width, height: width === 390 ? 812 : 900 },
      hasTouch: width === 390,
      timezoneId: "Europe/Oslo",
      reducedMotion: "no-preference",
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const origin =
      process.env.SITE ??
      "http://127.0.0.1:" + (process.env.PLAYWRIGHT_PORT ?? 3000);
    await page.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort(),
    );
    await page.goto(origin + "/?y=2025-06-30");
    await page.waitForSelector("[data-placed] .mix-cells");
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Performance.enable");
    const metrics = async () =>
      Object.fromEntries(
        (await cdp.send("Performance.getMetrics")).metrics.map((m) => [
          m.name,
          m.value,
        ]),
      );
    await page.evaluate(async () => {
      const nav = document.querySelector("header nav").offsetWidth
        ? "header nav"
        : ".main-nav";
      window.tab = (i) => document.querySelectorAll(nav + " button")[i].click();
      const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      for (const i of [1, 2, 0]) {
        window.tab(i);
        await sleep(400);
      }
    });
    const actions = ["scroll", "tabs", "tiles", "map"];
    if (process.argv.includes("--details")) {
      actions.push("company");
      if (width === 390) actions.push("sector");
    }
    for (const action of actions) {
      if (action === "company" || action === "sector") {
        await page.goto(origin + "/?tab=equities");
        await page.waitForSelector("[data-placed] .tiles .tile");
        if (width === 390 && action === "company") {
          await page.locator('.tile[aria-label^="Technology,"]').click();
          await page.waitForSelector('.tile[aria-label^="NVIDIA"]');
        }
        await page.waitForTimeout(600);
      }
      if (action === "tiles" || action === "map") {
        await page.evaluate((i) => window.tab(i), action === "tiles" ? 1 : 2);
        await page.waitForSelector(
          action === "tiles" ? ".explorer .tile" : ".explorer .dot",
        );
        await page.waitForTimeout(500);
      }
      const start = await metrics();
      const samples = await page.evaluate(async (action) => {
        const intervals = [];
        const frames = [];
        const supported = PerformanceObserver.supportedEntryTypes.includes(
          "long-animation-frame",
        );
        const observer = new PerformanceObserver((list) =>
          frames.push(...list.getEntries()),
        );
        if (supported) observer.observe({ type: "long-animation-frame" });
        let previous,
          done = false;
        const tick = (t) => {
          if (previous) intervals.push(t - previous);
          previous = t;
          if (!done) requestAnimationFrame(tick);
        };
        await new Promise((resolve) =>
          requestAnimationFrame((t) => {
            tick(t);
            resolve();
          }),
        );
        const panel = document.querySelector(".front");
        const boundary =
          action === "scroll"
            ? [...panel.querySelectorAll(".mix-cells b")]
                .at(-1)
                .getBoundingClientRect().bottom -
              panel.getBoundingClientRect().top +
              panel.scrollTop
            : 0;
        const selection =
          action === "company"
            ? '.tile[aria-label^="NVIDIA"]'
            : action === "sector"
              ? '.tile[aria-label^="Technology,"]'
              : "";
        const dates = document.querySelector(".explorer .years select");
        const initial = dates?.selectedIndex;
        const nav = document.querySelector("header nav").offsetWidth
          ? "header nav"
          : ".main-nav";
        for (let i = 0; i < 6; i++) {
          if (action === "scroll") panel.scrollTop = i % 2 ? 0 : boundary + 25;
          else if (action === "tabs") window.tab([1, 2, 1, 0, 2, 0][i]);
          else if (selection) {
            if (i % 2) history.back();
            else document.querySelector(selection).click();
          } else {
            dates.selectedIndex = i % 2 ? initial : initial + 1;
            dates.dispatchEvent(new Event("change", { bubbles: true }));
          }
          await new Promise((resolve) =>
            setTimeout(
              resolve,
              selection
                ? 610
                : action === "scroll"
                  ? 160
                  : action === "tabs"
                    ? 130
                    : 260,
            ),
          );
          if (action === "scroll") {
            const weights = document.querySelectorAll(nav + " .tab-weight");
            if (weights.length !== (i % 2 ? 0 : 3))
              throw Error("Missed allocation change");
          } else if (action === "tabs") {
            const current = document.querySelector(
              nav + " button[aria-current]",
            );
            if (
              current !==
              document.querySelectorAll(nav + " button")[[1, 2, 1, 0, 2, 0][i]]
            )
              throw Error("Missed tab change");
          } else if (selection) {
            const open =
              action === "company"
                ? document
                    .querySelector(".explorer h1")
                    ?.textContent.includes("NVIDIA")
                : location.search.includes("in=technology") &&
                  !!document.querySelector('.tile[aria-label^="NVIDIA"]');
            if (
              open !== (i % 2 === 0) ||
              (i % 2 && !document.querySelector(selection))
            )
              throw Error("Missed selection or browser Back on " + action);
          } else if (dates.selectedIndex !== (i % 2 ? initial : initial + 1)) {
            throw Error("Missed date change");
          }
        }
        await new Promise((resolve) => setTimeout(resolve, 450));
        done = true;
        intervals.sort((a, b) => a - b);
        frames.push(...observer.takeRecords());
        observer.disconnect();
        return {
          loaf: supported ? frames.length : null,
          blocking: supported
            ? Math.round(frames.reduce((t, f) => t + f.blockingDuration, 0))
            : null,
          n: intervals.length,
          p95: +intervals[Math.floor(intervals.length * 0.95)].toFixed(1),
          max: +intervals.at(-1).toFixed(1),
          long: intervals.filter((t) => t > 50).length,
          tiles: document.querySelectorAll(".explorer .tile").length,
        };
      }, action);
      const end = await metrics();
      const ms = (name) => Math.round(1000 * (end[name] - start[name]));
      console.log(
        JSON.stringify({
          width,
          action,
          ...samples,
          layout: ms("LayoutDuration"),
          style: ms("RecalcStyleDuration"),
          script: ms("ScriptDuration"),
        }),
      );
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}
