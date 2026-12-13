import { useEffect, useState } from "react";
import type {
  Map as MapLibreMap,
  RasterSourceSpecification,
} from "maplibre-gl";

const imagery: Record<string, RasterSourceSpecification> = {
  sentinel: {
    type: "raster",
    tiles: [
      "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2025_3857/default/g/{z}/{y}/{x}.jpg",
    ],
    tileSize: 256,
    maxzoom: 14,
    attribution:
      '<a href="https://maps.eox.at/">EOX::Maps</a> · <a href="https://cloudless.eox.at/">EOxCloudless</a> by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2025) · <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/">CC BY-NC-SA 4.0</a>',
  },
  usgs: {
    type: "raster",
    tiles: [
      "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}",
    ],
    bounds: [-125, 24, -66, 49.5],
    tileSize: 256,
    minzoom: 14,
    maxzoom: 16,
    attribution:
      '<a href="https://www.usgs.gov/programs/national-geospatial-program/national-map">USDA, USGS The National Map: Orthoimagery</a>',
  },
};

export function isImagery(id: unknown) {
  return typeof id === "string" && Object.hasOwn(imagery, id);
}

export function MapLayers({
  map,
  before,
}: {
  map: MapLibreMap;
  before: string;
}) {
  const [satellite, setSatellite] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    if (!satellite) return;
    // Insert imagery below street names and property markers. Switching the
    // whole style would discard the GeoJSON source while a date is loading.
    const anchor = map
      .getStyle()
      .layers.find((l) => l.type === "symbol" || l.id === before)?.id;
    // Credits can wrap to several lines on phones. Reserve only the space
    // they actually use, including when the attribution control collapses.
    const credits = map.getContainer().querySelector(".maplibregl-ctrl-attrib");
    const pane = map.getContainer().parentElement;
    const observer = new ResizeObserver(([entry]) => {
      pane?.style.setProperty(
        "--credits-height",
        entry.target.clientHeight + "px",
      );
    });
    if (credits) observer.observe(credits);

    const subscription = map.on("error", (event) => {
      if (!("sourceId" in event) || event.sourceId !== "sentinel") return;
      setSatellite(false);
      setUnavailable(true);
    });
    for (const [id, source] of Object.entries(imagery)) {
      map.addSource(id, source);
      map.addLayer({ id, type: "raster", source: id }, anchor);
    }
    return () => {
      observer.disconnect();
      pane?.style.removeProperty("--credits-height");
      subscription.unsubscribe();
      // Parent teardown can dispose the map before this child unmounts.
      if (!map.style) return;
      for (const id of Object.keys(imagery)) {
        if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource(id)) map.removeSource(id);
      }
    };
  }, [map, before, satellite]);

  return (
    <div className="basemap">
      <div role="group" aria-label="Map background">
        <button aria-pressed={!satellite} onClick={() => setSatellite(false)}>
          Map
        </button>
        <button
          aria-pressed={satellite}
          onClick={() => {
            setUnavailable(false);
            setSatellite(true);
          }}
        >
          Satellite
        </button>
      </div>
      {unavailable && <small role="status">Satellite unavailable</small>}
      {satellite && <small>Imagery dates vary</small>}
    </div>
  );
}
