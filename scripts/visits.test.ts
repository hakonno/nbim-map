import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cameFrom, countVisits, pageName } from "../lib/visits";

const endpoint = "https://visits.example.org/site";

it("names the kind of page without saying which one", () => {
  for (const [address, name] of [
    ["/", "/"],
    ["/?y=2025-12-31", "/"],
    ["/?cc=NO", "/country"],
    ["/?tab=equities", "/equities"],
    ["/?tab=equities&cc=US&in=technology", "/equities/country"],
    ["/?tab=equities&co=apple", "/equities/company"],
    ["/?tab=equities&list=out", "/equities/excluded"],
    ["/?tab=equities&no=acme", "/equities/excluded"],
    ["/?tab=bonds&bo=norway", "/bonds/borrower"],
    ["/?tab=property&re=1", "/renewables"],
    ["/?tab=property", "/real-estate"],
    ["/?q=private", "/real-estate"],
    ["/?date=2026-06-30&id=prop_123", "/real-estate/property"],
    ["/property/prop_123", "/property/[id]"],
    ["/city/rome", "/city/rome"],
    ["/properties", "/properties"],
  ]) {
    const url = new URL(address, "https://example.org");
    expect(pageName(url.pathname, url.search), address).toBe(name);
  }
});

it("only tells which site a visitor came from", () => {
  const here = "example.org";
  expect(cameFrom("https://www.google.com/search?q=x", "", here)).toBe("www.google.com");
  expect(cameFrom("https://example.org/properties", "", here)).toBe("");
  expect(cameFrom("", "?utm_source=chatgpt.com", here)).toBe("chatgpt.com");
  expect(cameFrom("", "?utm_source=someone@example.org", here)).toBe("");
  expect(cameFrom("", "?utm_source=newsletter", here)).toBe("");
});

class Page extends EventTarget {
  document = { referrer: "https://www.reddit.com/", visibilityState: "visible" };
  location = new URL("https://example.org/");
  navigator = { webdriver: false };
  /** Node marks its own events as untrusted. */
  use(type = "pointerdown", isTrusted = true) {
    this.dispatchEvent(Object.defineProperty(new Event(type), "isTrusted", { value: isTrusted }));
  }
}
const start = (page: Page) => countVisits(endpoint, page as unknown as Window);
const request = vi.fn();
const sent = () => request.mock.calls.map(([, { body }]) => JSON.parse(body));

beforeEach(() => {
  vi.useFakeTimers();
  request.mockReset().mockRejectedValue(new Error("offline"));
  vi.stubGlobal("fetch", request);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("waits for someone to use the page", () => {
  const page = new Page();
  start(page);
  vi.advanceTimersByTime(600_000);
  page.use("pointerdown", false);
  expect(request).not.toHaveBeenCalled();
  page.use();
  expect(request).toHaveBeenCalledExactlyOnceWith(endpoint, {
    method: "POST",
    body: '{"page":"/","from":"www.reddit.com"}',
    credentials: "omit",
    referrerPolicy: "no-referrer",
    keepalive: true,
  });
});

it("counts a new page once and the source only with the first", () => {
  const page = new Page();
  start(page);
  page.use();
  page.location = new URL("https://example.org/?tab=equities&co=apple");
  vi.advanceTimersByTime(1000);
  page.location = new URL("https://example.org/?tab=equities&co=tesla");
  page.use();
  vi.advanceTimersByTime(1000);
  expect(sent()).toEqual([{ page: "/", from: "www.reddit.com" }, { page: "/equities/company" }]);
});

it("says that a page is still in use, but not when left open or hidden", () => {
  const page = new Page();
  const stop = start(page);
  page.use();
  vi.advanceTimersByTime(3_600_000);
  expect(sent()).toHaveLength(1);
  page.use("wheel");
  vi.advanceTimersByTime(1000);
  page.use("wheel");
  vi.advanceTimersByTime(1000);
  expect(sent().slice(1)).toEqual([{ page: "/", active: true }]);
  page.document.visibilityState = "hidden";
  vi.advanceTimersByTime(3_600_000);
  page.use("keydown");
  vi.advanceTimersByTime(1000);
  expect(sent()).toHaveLength(2);
  page.document.visibilityState = "visible";
  stop();
  page.use();
  vi.advanceTimersByTime(1000);
  expect(sent()).toHaveLength(2);
});

it("leaves out browsers that say they are automated", () => {
  const page = new Page();
  page.navigator.webdriver = true;
  start(page);
  page.use();
  expect(request).not.toHaveBeenCalled();
});
