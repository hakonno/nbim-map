import { useEffect } from "react";
import { Marker, type Map as MapLibreMap } from "maplibre-gl";
import type { Proximity } from "@/lib/proximity";

// The location is transient. The marker is rendered
// locally, outside the clustered source and the shareable property URL.
export function LocationOverlay({
  map,
  near,
}: {
  map: MapLibreMap;
  near: Proximity;
}) {
  useEffect(() => {
    const { origin, target } = near;
    const el = document.createElement("div");
    el.className = "user-position";
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", "Your approximate location");
    const marker = new Marker({ element: el, anchor: "center" })
      .setLngLat([origin.lng, origin.lat])
      .addTo(map);
    // At street zoom the user's dot can cover the very pin they came to
    // inspect. Switch to a hollow ring while the two symbols overlap.
    const updateMarker = () => {
      const start = map.project(marker.getLngLat());
      const end = map.project(target);
      el.classList.toggle("on-property", start.dist(end) < 18);
      el.classList.toggle(
        "label-below",
        end.y < start.y && start.dist(end) < 55,
      );
    };
    updateMarker();
    const movement = map.on("move", updateMarker);
    return () => {
      movement.unsubscribe();
      marker.remove();
    };
  }, [map, near]);
  return null;
}
