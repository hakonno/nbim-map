type Coordinates = { lat: number; lng: number };
export type UserPosition = Coordinates & { accuracy: number };
type Point = Coordinates & { id: string };

const radians = Math.PI / 180;
const earth = 6371008.8;

// Use great-circle distance rather than degrees, especially at high latitudes.
export function distanceMetres(a: Coordinates, b: Coordinates) {
  const h =
    Math.sin(((a.lat - b.lat) * radians) / 2) ** 2 +
    Math.cos(a.lat * radians) *
      Math.cos(b.lat * radians) *
      Math.sin(((a.lng - b.lng) * radians) / 2) ** 2;
  return 2 * earth * Math.asin(Math.sqrt(Math.min(1, h)));
}

// Building Intl formatters is expensive, so share one per precision.
const tenthsFormat = new Intl.NumberFormat("en-GB", {
  maximumFractionDigits: 1,
});
const wholeFormat = new Intl.NumberFormat("en-GB", {
  maximumFractionDigits: 0,
});

export function distanceLabel(metres: number) {
  if (metres < 10) return "<10 m";
  if (metres < 995) return Math.round(metres / 10) * 10 + " m";
  const format = metres < 10000 ? tenthsFormat : wholeFormat;
  return format.format(metres / 1000) + " km";
}

// Keep the camera and markers on the same copy of the world near the date line.
function relativeLongitude(lng: number, origin: number) {
  return origin + ((lng - origin + 540) % 360) - 180;
}

export function proximity<T extends Point>(origin: UserPosition, points: T[]) {
  if (!points.length) return null;
  const distances = new Map<string, number>();
  let nearest = points[0];
  let minimum = Infinity;
  for (const p of points) {
    const d = distanceMetres(origin, p);
    distances.set(p.id, d);
    if (d < minimum) {
      minimum = d;
      nearest = p;
    }
  }
  // Include the immediate block even when standing on a pin. At long
  // distances cap the extra margin so a tie doesn't pull in a whole continent.
  const margin = Math.max(80, Math.min(minimum * 0.15, 50000));
  const radius =
    minimum + Math.max(margin, Math.min(origin.accuracy * 2, 50000));
  const frame: [number, number][] = [[origin.lng, origin.lat]];
  for (const p of points) {
    if (distances.get(p.id)! <= radius)
      frame.push([relativeLongitude(p.lng, origin.lng), p.lat]);
  }
  // Never zoom closer than street level or the location's accuracy allows.
  const uncertainty = Math.min(50000, origin.accuracy);
  const latSpan = uncertainty / earth / radians;
  const lngSpan = Math.min(180, latSpan / Math.cos(origin.lat * radians));
  frame.push(
    [origin.lng - lngSpan, origin.lat - latSpan],
    [origin.lng + lngSpan, origin.lat + latSpan],
  );
  const target: [number, number] = [
    relativeLongitude(nearest.lng, origin.lng),
    nearest.lat,
  ];
  return { origin, target, frame, distances, minimum, nearest };
}

export type Proximity = NonNullable<ReturnType<typeof proximity>>;
