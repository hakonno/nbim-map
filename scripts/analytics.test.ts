import { expect, it } from "vitest";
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
