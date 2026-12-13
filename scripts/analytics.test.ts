import { afterEach, expect, it, vi } from "vitest";
import { metric } from "../lib/atlas";
import { pageOnly } from "../components/PageAnalytics";

it("drops searches, map state, fragments and individual property identifiers", () => {
  const origin = "https://example.org";
  for (const [path, expected] of [
    ["/?date=2026-06-30&q=private&id=123#place", "/"],
    ["/property/prop_123", "/property/[id]"],
    ["/city/rome?ref=share", "/city/rome"],
  ]) {
    expect(pageOnly({ type: "pageview", url: origin + path })?.url).toBe(
      origin + expected,
    );
  }
  expect(pageOnly({ type: "event", url: origin })).toBeNull();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("sends nothing without an endpoint and only a fixed event when configured", () => {
  const request = vi.fn().mockRejectedValue(new Error("offline"));
  vi.stubGlobal("fetch", request);
  vi.stubEnv("NEXT_PUBLIC_METRICS_URL", "");
  metric("property_opened");
  expect(request).not.toHaveBeenCalled();
  const endpoint = "https://metrics.example.org/events";
  vi.stubEnv("NEXT_PUBLIC_METRICS_URL", endpoint);
  metric("search_used");
  expect(request).toHaveBeenCalledExactlyOnceWith(endpoint, {
    method: "POST",
    body: "search_used",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    keepalive: true,
  });
});
