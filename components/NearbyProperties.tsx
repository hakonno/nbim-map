import { useMemo } from "react";
import { nameOf, type Holding } from "@/lib/atlas";
import { distanceLabel, distanceMetres } from "@/lib/proximity";

export function NearbyProperties({
  point,
  points,
  onOpen,
}: {
  point: Holding;
  points: Holding[];
  onOpen: (point: Holding) => void;
}) {
  // A campus can straddle a municipal boundary. Use the disclosure's
  // coordinates, independent of the current map zoom and search text.
  const neighbours = useMemo(
    () =>
      points
        .filter((p) => p.id !== point.id)
        .map((p) => ({ p, metres: distanceMetres(point, p) }))
        .filter((item) => item.metres <= 10000)
        .sort((a, b) => a.metres - b.metres)
        .slice(0, 5),
    [point, points],
  );
  if (!neighbours.length) return null;
  return (
    <details className="neighbours" key={point.id}>
      <summary>Nearby properties · {neighbours.length}</summary>
      <small>
        Closest within 10 km of this property · straight-line distance
      </small>
      {neighbours.map(({ p, metres }) => (
        <button key={p.id} className="row" onClick={() => onOpen(p)}>
          <b>{nameOf(p)}</b>
          <span>{distanceLabel(metres)}</span>
        </button>
      ))}
    </details>
  );
}
