import type { CSSProperties } from "react";
import { Supercluster, type ClusterProperties } from "@maplibre/geojson-vt";
import { current } from "@/lib/archive";
import {
  CLUSTERS,
  CLUSTER_SIZES,
  mercator,
  openingCamera,
} from "@/lib/opening";

// MapLibre's own clustering, so the numbers are the ones it will show. They
// depend on the order of the points: sort them as the list does.
const index = new Supercluster({ ...CLUSTERS, extent: 512 });
index.load(
  current.points
    .toSorted((a, b) =>
      a.address.localeCompare(b.address, "en", { numeric: true }),
    )
    .map(({ lng, lat }) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [lng, lat] },
      properties: {},
    })),
);

function radius(n: number) {
  const [first, ...steps] = CLUSTER_SIZES;
  let r: number = first;
  for (let i = 0; i < steps.length; i += 2) if (n >= steps[i]) r = steps[i + 1];
  return r;
}

function dots(zoom: number, worlds: number[]) {
  const found = index.getClusters([-180, -85, 180, 85], zoom);
  // The last of two dots that overlap is on top. MapLibre draws clusters
  // before single properties, and both tile by tile from the north-west.
  const turn = ({ geometry, properties }: (typeof found)[number]) => {
    const [lng, lat] = geometry.coordinates;
    const { x, y } = mercator({ lng, lat });
    const tiles = 2 ** zoom;
    const tile = Math.floor(y * tiles) * tiles + Math.floor(x * tiles);
    return properties?.cluster ? tile : tiles ** 2 + tile;
  };
  return found
    .toSorted((a, b) => turn(a) - turn(b))
    .flatMap(({ geometry, properties }) => {
      const [lng, lat] = geometry.coordinates;
      const { x, y } = mercator({ lng, lat });
      const { point_count: n, point_count_abbreviated: label } =
        properties as Partial<ClusterProperties>;
      return worlds.map((world) => (
        <i
          key={`${world} ${x} ${y}`}
          style={
            {
              "--dx": (x + world).toFixed(5),
              "--dy": y.toFixed(5),
              "--r": `${n ? radius(n) : 4}px`,
            } as CSSProperties
          }
        >
          {label && <span>{label}</span>}
        </i>
      ));
    });
}

/**
 * A picture of the opening map, part of the HTML. It has the land and every
 * dot in its place, and covers the map until MapLibre has drawn the same view.
 */
export function OpeningMap() {
  return (
    <div className="opening-map" aria-hidden="true">
      <div style={openingCamera() as CSSProperties}>
        {/* MapLibre clusters by whole zoom levels. A phone opens below zoom 1.
            Wider maps also show parts of the next world on either side. */}
        <div data-level="0">{dots(0, [0])}</div>
        <div data-level="1">{dots(1, [0, -1, 1])}</div>
        <div data-level="2">{dots(2, [0, -1, 1])}</div>
      </div>
    </div>
  );
}
