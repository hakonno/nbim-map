import { useEffect, useState } from "react";
import type { Map as MapLibreMap } from "maplibre-gl";
import type { AtlasPoint } from "./AtlasMap";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from "lucide-react";

const arrows = {
  left: ArrowLeft,
  right: ArrowRight,
  top: ArrowUp,
  bottom: ArrowDown,
};
type Side = keyof typeof arrows;
type Group = {
  side: Side;
  points: AtlasPoint[];
  distance: number;
  offset?: number;
  label: string;
};

// Use the nearest wrapped copy so a property across the date line doesn't
// send the reader on a trip around the world. Work only when motion stops.
function groups(map: MapLibreMap, points: AtlasPoint[]) {
  const { clientWidth: w, clientHeight: h } = map.getContainer();
  if (!w || h < 270) return [];
  const centre = map.getCenter().lng;
  const world = map.getZoom() < 3;
  const groups = new Map<Side, Group>();
  const visible: { x: number; y: number }[] = [];
  for (const point of points) {
    const lng = point.lng + 360 * Math.round((centre - point.lng) / 360);
    const { x, y } = map.project([lng, point.lat]);
    const dx = Math.max(-x, x - w, 0),
      dy = Math.max(-y, y - h, 0);
    if (!dx && !dy) {
      visible.push({ x, y });
      continue;
    }
    const distance = Math.hypot(dx / w, dy / h);
    if (!world && distance > 0.45) continue;
    const side: Side =
      dx / w >= dy / h ? (x < 0 ? "left" : "right") : y < 0 ? "top" : "bottom";
    const group = groups.get(side) ?? {
      side,
      points: [],
      distance,
      label: world ? point.country : "",
    };
    if (group.label !== point.country) group.label = "";
    group.points.push({ ...point, lng });
    group.distance = Math.min(group.distance, distance);
    groups.set(side, group);
  }
  // Prefer a clear stretch of edge over covering a visible pin or cluster.
  for (const group of groups.values()) {
    const horizontal = group.side === "left" || group.side === "right";
    const offset = [0.5, 0.66, 0.34, 0.73, 0.27].find((f) => {
      const x = horizontal ? (group.side === "left" ? 0 : w) : f * w;
      const y = horizontal
        ? f * h
        : group.side === "top"
          ? w < 580
            ? 78
            : 28
          : h - 112;
      return !visible.some(
        (p) =>
          Math.abs(p.x - x) < (group.label ? 125 : 72) &&
          Math.abs(p.y - y) < 45,
      );
    });
    group.offset = offset ?? 0.5;
  }
  return [...groups.values()]
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 2);
}

export function MapEdges({
  map,
  points,
  frame,
}: {
  map: MapLibreMap;
  points: AtlasPoint[];
  frame: (points: AtlasPoint[]) => void;
}) {
  const [edges, setEdges] = useState<Group[]>([]);
  useEffect(() => {
    function refresh() {
      setEdges(map.isMoving() ? [] : groups(map, points));
    }
    const start = map.on("movestart", () => setEdges([]));
    const end = map.on("moveend", refresh);
    const resize = map.on("resize", refresh);
    const initial = requestAnimationFrame(refresh);
    return () => {
      cancelAnimationFrame(initial);
      start.unsubscribe();
      end.unsubscribe();
      resize.unsubscribe();
    };
  }, [map, points]);
  return edges.map(({ side, points, label, offset }) => {
    const Arrow = arrows[side];

    const count = points.length;
    const description = `Show ${count} ${count === 1 ? "property" : "properties"} ${label ? "in " + label + " " : ""}beyond the ${side} edge`;
    return (
      <button
        key={side}
        style={{
          [side === "left" || side === "right" ? "top" : "left"]:
            (offset ?? 0.5) * 100 + "%",
        }}
        className={"map-edge edge-" + side}
        aria-label={description}
        title={description}
        onClick={() => frame(points)}
      >
        <Arrow aria-hidden="true" size={15} />
        {label} {count}
      </button>
    );
  });
}
