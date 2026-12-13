import { expect, it } from "vitest";
import { distanceMetres, distanceLabel, proximity } from "../lib/proximity";

const origin = { lat: 0, lng: 0, accuracy: 5 };
const east = (id: string, m: number) => ({ id, lng: m / 111195, lat: 0 });

it("keeps a street's neighbours when the nearest property is at the user's position", () => {
  const result = proximity(origin, [
    east("far", 500),
    east("here", 0),
    east("across", -50),
    east("next", 30),
  ])!;
  expect(result.nearest.id).toBe("here");
  expect(result.frame.slice(1, -2)).toHaveLength(3);
  expect(distanceLabel(result.minimum)).toBe("<10 m");
  expect(proximity(origin, [])).toBeNull();
});
it("frames similar distances in opposite directions and excludes outliers", () => {
  const result = proximity(origin, [
    east("a", 300000),
    east("b", -333000),
    east("c", 380000),
  ])!;
  expect(result.frame.slice(1, -2)).toHaveLength(2);
  expect(distanceLabel(result.minimum)).toBe("300 km");
  expect(distanceMetres({ lat: 60, lng: 0 }, { lat: 60, lng: 1 })).toBeCloseTo(
    55600,
    -2,
  );
});
it("takes the short path across the date line and allows for imprecise readings", () => {
  const result = proximity({ ...origin, lng: 179.9 }, [
    { id: "west", lng: -179.9, lat: 0 },
  ])!;
  expect(result.target[0]).toBeCloseTo(180.1);
  expect(result.minimum).toBeLessThan(23000);
  const wide = proximity({ ...origin, accuracy: 1000 }, [east("a", 0)])!;
  expect(wide.frame.at(-1)![1]).toBeGreaterThan(0.008);
});
