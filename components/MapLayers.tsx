import { aerialAt } from "@/lib/aerial";
import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import type {
  Map as MapLibreMap,
  RasterSourceSpecification,
} from "maplibre-gl";

// The provider publishes annual composites, not dated photographs.
// Check the WMTS catalogue for coverage and license before extending this range.
const latestYear = 2025;
function mosaicLabel(year: number) {
  return year === 2018 ? "2017–18" : String(year);
}

function sources(year: number, aerial?: ReturnType<typeof aerialAt>) {
  const suffix = year === 2016 ? "" : "-" + year;
  const license = year <= 2017 ? "by" : "by-nc-sa";
  const imagery: Record<string, RasterSourceSpecification> = {
    [`sentinel-${year}`]: {
      type: "raster",
      tiles: [
        `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless${suffix}_3857/default/g/{z}/{y}/{x}.jpg`,
      ],
      tileSize: 256,
      maxzoom: 14,
      attribution: `<a href="https://maps.eox.at/">EOX::Maps</a> · <a href="https://cloudless.eox.at/">EOxCloudless</a> by EOX IT Services GmbH (Contains modified Copernicus Sentinel data ${year === 2018 ? "2017 &amp; 2018" : year}) · <a href="https://creativecommons.org/licenses/${license}/4.0/">CC ${license.toUpperCase()} 4.0</a>`,
    },
  };
  if (aerial)
    imagery.aerial = {
      type: "raster",
      tiles: [aerial.tile],
      bounds: aerial.bounds,
      tileSize: 256,
      minzoom: 14,
      maxzoom: aerial.maxzoom ?? 18,
      attribution: aerial.attribution,
    };
  return imagery;
}

export function isImagery(id: unknown) {
  return (
    typeof id === "string" && (id === "aerial" || id.startsWith("sentinel-"))
  );
}

export function MapLayers({
  map,
  before,
  year,
  onSatellite,
}: {
  year: number;
  map: MapLibreMap;
  before: string;
  onSatellite: () => void;
}) {
  const [regional, setRegional] = useState<ReturnType<typeof aerialAt>>();
  const [closeUp, setCloseUp] = useState<string>();
  const [street, setStreet] = useState(false);
  const [satellite, setSatellite] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  const [outlines, setOutlines] = useState(true);
  const [follow, setFollow] = useState(false);
  const aerial = follow ? undefined : regional;
  const imageYear = follow ? year : latestYear;
  const covered = imageYear >= 2016 && imageYear <= latestYear;

  useEffect(() => {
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

    return () => {
      observer.disconnect();
      pane?.style.removeProperty("--credits-height");
    };
  }, [map]);

  useEffect(() => {
    if (!satellite || !covered) return;
    const imagery = sources(imageYear, aerial);
    // Insert imagery below street names and property markers. Switching the
    // whole style would discard the GeoJSON source while a date is loading.
    const anchor = map
      .getStyle()
      .layers.find((l) => l.type === "symbol" || l.id === before)?.id;
    let recentErrors: number[] = [];
    const subscription = map.on("error", (event) => {
      if (!("sourceId" in event) || event.sourceId !== `sentinel-${imageYear}`)
        return;
      const now = Date.now();
      recentErrors = recentErrors.filter((time) => now - time < 5000);
      recentErrors.push(now);
      if (recentErrors.length < 3 || aerial) return;
      setSatellite(false);
      setUnavailable(true);
    });
    for (const [id, source] of Object.entries(imagery)) {
      map.addSource(id, source);
      // The global 10 m mosaic is useful at neighbourhood scale. At
      // street scale let the vector map show through gaps in aerial coverage.
      map.addLayer(
        {
          id,
          type: "raster",
          source: id,
          ...(!follow && id !== "aerial" ? { maxzoom: 15 } : {}),
        },
        anchor,
      );
    }
    // The 10 m imagery cannot resolve individual roofs. Reuse the vector
    // tiles already loaded for labels to show current footprints at street
    // zoom. Put them below regional aerial photos, which have real roof detail.
    const building = map
      .getStyle()
      .layers.find((layer) => layer.id === "building");
    if (building?.type === "fill" && building["source-layer"]) {
      map.addLayer(
        {
          id: "current-footprints",
          type: "line",
          source: building.source,
          "source-layer": building["source-layer"],
          minzoom: 14,
          paint: {
            "line-color": "#f5fcff",
            "line-width": [
              "interpolate",
              ["linear"],
              ["zoom"],
              14,
              0.5,
              17,
              1.4,
            ],
            "line-opacity": [
              "interpolate",
              ["linear"],
              ["zoom"],
              14,
              0,
              15,
              0.42,
            ],
          },
        },
        aerial ? "aerial" : anchor,
      );
    }
    return () => {
      subscription.unsubscribe();
      // Parent teardown can dispose the map before this child unmounts.
      if (!map.style) return;
      if (map.getLayer("current-footprints"))
        map.removeLayer("current-footprints");
      for (const id of Object.keys(imagery)) {
        if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource(id)) map.removeSource(id);
      }
    };
  }, [map, before, satellite, covered, imageYear, follow, aerial]);

  useEffect(() => {
    if (satellite && covered && map.getLayer("current-footprints")) {
      map.setLayoutProperty(
        "current-footprints",
        "visibility",
        outlines ? "visible" : "none",
      );
    }
  }, [map, satellite, covered, imageYear, follow, aerial, outlines]);

  useEffect(() => {
    if (!satellite) return;
    function updateLink() {
      const { lat, lng } = map.getCenter().wrap();
      setRegional(map.getZoom() >= 13 ? aerialAt(lng, lat) : undefined);
      const url = follow
        ? `https://livingatlas.arcgis.com/wayback/#mapCenter=${lng},${lat},18&mode=explore`
        : `https://www.google.com/maps/@?api=1&map_action=map&center=${lat},${lng}&zoom=19&basemap=satellite`;
      setCloseUp(map.getZoom() >= 14 ? url : undefined);
      setStreet(map.getZoom() >= 15);
    }
    updateLink();
    const listener = map.on("moveend", updateLink);
    return () => listener.unsubscribe();
  }, [map, satellite, follow]);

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
            onSatellite();
          }}
        >
          Satellite
        </button>
      </div>
      {unavailable && <small role="status">Satellite unavailable</small>}
      {satellite && (
        <div className="imagery-options">
          <label>
            <input
              type="checkbox"
              checked={follow}
              onChange={(e) => setFollow(e.target.checked)}
            />{" "}
            Follow year
          </label>
          <small role="status">
            {!follow
              ? aerial
                ? aerial.label
                : street
                  ? "No aerial · street map"
                  : "Imagery dates vary"
              : covered
                ? `Mosaic · ${mosaicLabel(imageYear)}`
                : `No imagery · ${year}`}
          </small>
          {closeUp && (
            <>
              {covered && (follow || !street) && (
                <label>
                  <input
                    type="checkbox"
                    checked={outlines}
                    onChange={(e) => setOutlines(e.target.checked)}
                  />
                  Current outlines
                </label>
              )}
              <a href={closeUp} target="_blank" rel="noreferrer">
                {follow ? "Esri Wayback" : "Google satellite"} <ExternalLink />
              </a>
            </>
          )}
        </div>
      )}
    </div>
  );
}
