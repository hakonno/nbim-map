import { expect, it } from "vitest";
import { openingView } from "../lib/opening";

it.each([1024, 1440, 1920, 3840])(
  "opens a %i px map on the light world tiles",
  (width) => {
    // MapLibre asks for the zoom 2 tiles as soon as the camera reaches zoom 2.
    expect(Math.floor(openingView(width).zoom)).toBe(1);
  },
);

it("fits both continents on a phone", () => {
  expect(openingView(393).zoom).toBeCloseTo(0.68, 2);
  expect(openingView(320).zoom).toBe(0.5);
});
