"use client";
import { MapEdges } from "./MapEdges";

import { LocationOverlay } from "./LocationOverlay";
import { skipFlyoverTiles } from "@/lib/flyover";
import type { Proximity } from "@/lib/proximity";
import { PropertyPopup } from "./PropertyPopup";
import type { Holding } from "@/lib/atlas";
import {
  CLUSTERS,
  CLUSTER_SIZES,
  openingView,
  whenSettled,
} from "@/lib/opening";
import { MapLayers, isImagery } from "./MapLayers";
import { recoverMap } from "@/lib/recover";
import maplibregl, {
  type FilterSpecification,
  type GeoJSONSource,
  type LayerSpecification,
  type Map as MaplibreMap,
  type MapLayerMouseEvent,
} from "maplibre-gl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

/**
 * Self-contained world map for the atlas: every host-supplied point is one
 * dot, near-by dots cluster, and the host drives the camera through `focus`
 * while staying in charge of everything around the map (list, filters,
 * fallbacks).
 *
 * The component is deliberately freestanding — it owns one fixed style for its
 * whole lifetime (never swapped, so no style races to defend against), keeps
 * properties inside a single clustered GeoJSON source, delegates imagery to MapLayers,
 * needs no API keys, and reports everything that happens through callbacks.
 * The host (page) imports the maplibre-gl stylesheet itself.
 */
export type AtlasPoint = {
  country: string;
  id: string;
  lat: number;
  lng: number;
  name: string;
};

/** Camera command: the map flies to this center/zoom on every new object. */
export type AtlasFocus = {
  lat: number;
  lng: number;
  zoom: number;
};

/** [west, south, east, north] — `LngLatBounds#toArray()` flattened. */
export type AtlasBounds = [number, number, number, number];

export type AtlasMapProps = {
  vicinity: Proximity | null;
  disclosureDate: string;
  /** A date change replaces points without reframing the camera. */
  points: AtlasPoint[];
  filterKey: string;
  /** The selected point id (painted coral); null paints none. */
  selection?: Holding;
  onDetails: () => void;
  onDismiss: () => void;
  /** Point marker clicked (clusters zoom instead of selecting). */
  onSelect: (id: string) => void;
  /** Current viewport, reported on every moveend (and once right after ready). */
  onBounds: (bounds: AtlasBounds, zoom: number) => void;
  /** Persistent basemap failure (style unreachable, WebGL gone) — no retries. */
  onError: () => void;
  /** Style loaded; the map is ready for data and camera commands. */
  onReady: () => void;
  /** The opening view is complete, or the reader has moved on from it. */
  onSettled: () => void;
  /** Camera command; null means "no request", never a move back. */
  focus: AtlasFocus | null;
};

// OpenFreeMap serves vector tiles, styles, glyphs and sprites with no API
// key, no quota and no signup (https://openfreemap.org). Positron is the
// light, neutral Carto style — the markers carry the colour, the basemap
// stays out of the way.
const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";

const MIN_ZOOM = 0.4;

// A stylesheet that has neither loaded nor errored in this window is hung.
const STYLE_LOAD_TIMEOUT_MS = 12_000;

const SOURCE_ID = "atlas-points";
const CLUSTER_LAYER_ID = "atlas-clusters";
const CLUSTER_COUNT_LAYER_ID = "atlas-cluster-count";
const POINT_LAYER_ID = "atlas-points";
const SELECTED_LAYER_ID = "atlas-selected-point";

// Marker palette — each distinct from the others and from positron's grays
// at any zoom: navy clusters, teal dots ringed white, coral selection.
const CLUSTER_FILL_COLOR = "#174568"; // navy
const POINT_FILL_COLOR = "#0d9488"; // teal
const SELECTED_FILL_COLOR = "#ff7f50"; // coral
const MARKER_RING_COLOR = "#ffffff";

// OpenFreeMap serves discrete Noto Sans glyph stacks (no composites); the
// positron style itself labels with them, so this stack always resolves.
const CLUSTER_COUNT_FONT = ["Noto Sans Bold"];

// Never let a refit slam the camera to street level (single tight cluster).
const FIT_MAX_ZOOM = 12;
const FIT_PADDING_PX = 64;

// The selected layer's resting filter — matches nothing.
const NO_SELECTION_FILTER: FilterSpecification = [
  "==",
  ["get", "id"],
  "__atlas-no-selection__",
];

type AtlasFeatureCollection = GeoJSON.FeatureCollection<
  GeoJSON.Point,
  { id: string; name: string }
>;

const EMPTY_COLLECTION: AtlasFeatureCollection = {
  type: "FeatureCollection",
  features: [],
};

function toFeatureCollection(points: AtlasPoint[]): AtlasFeatureCollection {
  return {
    type: "FeatureCollection",
    features: points.map((point) => ({
      type: "Feature" as const,
      geometry: {
        type: "Point" as const,
        coordinates: [point.lng, point.lat],
      },
      properties: { id: point.id, name: point.name },
    })),
  };
}

/** Camera work honours the OS "reduce motion" preference — moves become snaps. */
function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** WebGL is required by MapLibre; without it there is no map to be had. */
function isWebglSupported(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }
  try {
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl2") ||
      canvas.getContext("webgl") ||
      canvas.getContext("experimental-webgl");
    return Boolean(gl);
  } catch {
    return false;
  }
}

function viewportBounds(map: MaplibreMap): AtlasBounds {
  const [[west, south], [east, north]] = map.getBounds().toArray();
  return [west, south, east, north];
}

// The provider prints the local-script name under the Latin one ("Japan" /
// "日本"), so one view can download glyph fonts for up to twenty writing
// systems. The app is in English, so place labels keep only the Latin name;
// other text layers (road shields, this app's own) keep the provider's text.
type SymbolLayerSpecification = Extract<LayerSpecification, { type: "symbol" }>;
const LATIN_ONLY_TEXT_FIELD: NonNullable<
  SymbolLayerSpecification["layout"]
>["text-field"] = [
  "case",
  ["has", "name:nonlatin"],
  ["coalesce", ["get", "name:latin"], ["get", "name_en"], ["get", "name"]],
  ["coalesce", ["get", "name_en"], ["get", "name"]],
];

function keepLatinLabels(map: MaplibreMap): void {
  for (const layer of map.getStyle().layers) {
    if (layer.type !== "symbol") continue;
    const field = layer.layout?.["text-field"];
    if (field === undefined || !JSON.stringify(field).includes("name:nonlatin"))
      continue;
    map.setLayoutProperty(layer.id, "text-field", LATIN_ONLY_TEXT_FIELD);
  }
}

export default function AtlasMap({
  disclosureDate,
  vicinity,
  points,
  filterKey,
  selection,
  onDetails,
  onDismiss,
  onSelect,
  onBounds,
  onError,
  onReady,
  onSettled,
  focus,
}: AtlasMapProps) {
  const selected = selection?.id;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [map, setMap] = useState<MaplibreMap | null>(null);
  // Flips once, from the style's own load callback — the single gate every
  // source/layer/data effect waits behind. The style is never swapped, so it
  // never flips back while mounted (only on teardown).
  const [styleReady, setStyleReady] = useState(false);

  // The map is created once, but host callbacks can change identity every
  // render — listeners registered at creation must always reach the latest.
  // Fit only in response to a new search or filter. Time travel replaces
  // the feature data without moving a camera positioned by the reader.
  const lastFilter = useRef("");
  const onSelectRef = useRef(onSelect);
  const onBoundsRef = useRef(onBounds);
  const onErrorRef = useRef(onError);
  const onReadyRef = useRef(onReady);
  const onSettledRef = useRef(onSettled);
  useEffect(() => {
    onSelectRef.current = onSelect;
    onBoundsRef.current = onBounds;
    onErrorRef.current = onError;
    onReadyRef.current = onReady;
    onSettledRef.current = onSettled;
  }, [onSelect, onBounds, onError, onReady, onSettled]);

  // --- Create the map exactly once per mount: one style, one camera.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // No WebGL, no map: hand the failure to the host instead of throwing
    // inside MapLibre's constructor.
    if (!isWebglSupported()) {
      console.warn("[atlas-map] WebGL is unavailable; not creating a map.");
      onErrorRef.current();
      return;
    }

    let disposed = false;
    let styleLoaded = false;
    let failed = false;
    let loadTimeout = 0;

    // Surface a persistent failure exactly once, then leave the map alone:
    // there is no second style to try and no swap will ever happen.
    const fail = (reason: string) => {
      if (disposed || failed) return;
      failed = true;
      window.clearTimeout(loadTimeout);
      console.warn(`[atlas-map] basemap unavailable (${reason}).`);
      onErrorRef.current();
    };

    let instance: MaplibreMap;
    try {
      instance = new maplibregl.Map({
        container,
        // The single style for the component's whole lifetime, set here in
        // the constructor. Sources and layers are only ever added after the
        // style's own load callback (below) — that is what rules out the
        // classic race where a source lands on a stylesheet that is still
        // loading, and it means the first tile requests are already for the
        // opening view. Pass no key: OpenFreeMap is open and keyless.
        style: STYLE_URL,
        ...openingView(container.clientWidth),
        minZoom: MIN_ZOOM,
        // The lowest zooms keep reading as a globe, not as a cropped strip.
        renderWorldCopies: true,
        attributionControl: { compact: true },
      });
    } catch (error) {
      console.warn("[atlas-map] map creation failed.", error);
      onErrorRef.current();
      return;
    }

    setMap(instance);
    // Camera commands below name their destination, so that a flight only
    // downloads tiles for the view where it stops.
    skipFlyoverTiles(instance);

    // Zoom buttons, bottom-right (the attribution stacks in the same corner).
    instance.addControl(
      new maplibregl.NavigationControl({ showCompass: false }),
      "bottom-right",
    );

    // Fires once per stylesheet load; with a never-swapped single style that
    // is exactly once per mount. Everything touching sources waits for it.
    const onStyleLoad = () => {
      if (disposed || styleLoaded) return;
      styleLoaded = true;
      if (instance.getLayer("water")?.type === "fill")
        instance.setPaintProperty("water", "fill-color", "#c9dfe9");
      keepLatinLabels(instance);
      window.clearTimeout(loadTimeout);
      setStyleReady(true);
      onReadyRef.current();
      // Hand the host the opening viewport without waiting for a first pan —
      // it filters from the same numbers it gets on every moveend.
      onBoundsRef.current(viewportBounds(instance), instance.getZoom());
    };

    const onMoveEnd = () => {
      onBoundsRef.current(viewportBounds(instance), instance.getZoom());
    };

    instance.on("style.load", onStyleLoad);
    instance.on("moveend", onMoveEnd);

    whenSettled(instance, () => onSettledRef.current());

    let rejectedTiles: number[] = [];
    instance.on("error", (event) => {
      // After the style is up, a failed tile is a transient hole, not a dead
      // map. Before it is up, the stylesheet itself never arrived (offline,
      // blocked, CORS) — that is persistent, so surface it.
      const status = (event?.error as { status?: number } | undefined)?.status;
      // Imagery is optional. Never count its errors against the street map.
      if ("sourceId" in event && isImagery(event.sourceId)) return;
      if (styleLoaded) {
        if ("tile" in event && status === 403) {
          const now = Date.now();
          rejectedTiles = rejectedTiles.filter((time) => now - time < 5000);
          rejectedTiles.push(now);
          if (rejectedTiles.length >= 4) fail("tile-403");
        }
        return;
      }
      fail(status ? `style-${status}` : "style-error");
    });

    recoverMap(instance);

    instance.on("webglcontextlost", () => {
      fail("webgl-context-lost");
    });

    // A style request that neither loaded nor errored is hung — give the
    // host the chance to render something else instead of a blank pane.
    loadTimeout = window.setTimeout(() => {
      if (!styleLoaded) fail("style-timeout");
    }, STYLE_LOAD_TIMEOUT_MS);

    return () => {
      disposed = true;
      window.clearTimeout(loadTimeout);
      instance.remove();
      setMap(null);
      setStyleReady(false);
    };
  }, []);

  // --- Sources, layers and interactions, added exactly once: only after the
  // style's load callback flipped `styleReady`, and never re-added because
  // the style is never swapped (nothing ever wipes them).
  useEffect(() => {
    if (!map || !styleReady) return;

    map.addSource(SOURCE_ID, {
      type: "geojson",
      data: EMPTY_COLLECTION,
      cluster: true,
      clusterRadius: CLUSTERS.radius,
      clusterMaxZoom: CLUSTERS.maxZoom,
    });

    map.addLayer({
      id: CLUSTER_LAYER_ID,
      type: "circle",
      source: SOURCE_ID,
      filter: ["has", "point_count"],
      paint: {
        "circle-color": CLUSTER_FILL_COLOR,
        "circle-radius": ["step", ["get", "point_count"], ...CLUSTER_SIZES],
        "circle-stroke-color": MARKER_RING_COLOR,
        "circle-stroke-width": 2,
        "circle-opacity": 0.95,
      },
    });

    map.addLayer({
      id: CLUSTER_COUNT_LAYER_ID,
      type: "symbol",
      source: SOURCE_ID,
      filter: ["has", "point_count"],
      layout: {
        "text-field": ["get", "point_count_abbreviated"],
        "text-font": CLUSTER_COUNT_FONT,
        "text-size": 13,
        "text-allow-overlap": true,
      },
      paint: {
        "text-color": "#ffffff",
      },
    });

    map.addLayer({
      id: POINT_LAYER_ID,
      type: "circle",
      source: SOURCE_ID,
      filter: ["!", ["has", "point_count"]],
      paint: {
        "circle-color": POINT_FILL_COLOR,
        "circle-radius": [
          "interpolate",
          ["linear"],
          ["zoom"],
          2,
          4,
          6,
          5,
          10,
          6.5,
          14,
          8,
        ],
        "circle-stroke-color": MARKER_RING_COLOR,
        "circle-stroke-width": 2,
        "circle-opacity": 0.95,
      },
    });

    // Coral copy of the selected dot, drawn on top and slightly larger —
    // filter-driven, so a selection change never rebuilds the data.
    map.addLayer({
      id: SELECTED_LAYER_ID,
      type: "circle",
      source: SOURCE_ID,
      filter: NO_SELECTION_FILTER,
      paint: {
        "circle-color": SELECTED_FILL_COLOR,
        "circle-radius": [
          "interpolate",
          ["linear"],
          ["zoom"],
          2,
          6.5,
          6,
          8,
          10,
          10,
          14,
          12,
        ],
        "circle-stroke-color": MARKER_RING_COLOR,
        "circle-stroke-width": 2.5,
        "circle-opacity": 1,
      },
    });

    const setPointer = () => {
      map.getCanvas().style.cursor = "pointer";
    };
    const clearPointer = () => {
      map.getCanvas().style.cursor = "";
    };

    // Cluster click: expand to the zoom that breaks the cluster apart.
    const onClusterClick = (event: MapLayerMouseEvent) => {
      const feature = event.features?.[0];
      const clusterId = feature?.properties?.cluster_id;
      const source = map.getSource(SOURCE_ID) as GeoJSONSource | undefined;
      if (feature == null || clusterId == null || !source) return;
      void source
        .getClusterExpansionZoom(clusterId)
        .then((zoom) => {
          if (feature.geometry.type !== "Point") return;
          const destination = {
            center: feature.geometry.coordinates as [number, number],
            zoom,
          };
          map.easeTo(
            { ...destination, duration: prefersReducedMotion() ? 0 : 500 },
            { destination },
          );
        })
        // The data may have been replaced between click and reply; there is
        // no cluster left to zoom to, and nothing useful to report.
        .catch(() => {});
    };

    // Point click: hand the id to the host.
    const onPointClick = (event: MapLayerMouseEvent) => {
      const id = event.features?.[0]?.properties?.id;
      if (typeof id === "string") {
        onSelectRef.current(id);
      }
    };

    // The selected ring overlaps its base point. Hit-test both in one
    // listener so tapping the center dispatches only one selection.
    const pointLayers = [SELECTED_LAYER_ID, POINT_LAYER_ID];

    map.on("click", CLUSTER_LAYER_ID, onClusterClick);
    map.on("mouseenter", CLUSTER_LAYER_ID, setPointer);
    map.on("mouseleave", CLUSTER_LAYER_ID, clearPointer);
    map.on("click", pointLayers, onPointClick);
    map.on("mouseenter", POINT_LAYER_ID, setPointer);
    map.on("mouseleave", POINT_LAYER_ID, clearPointer);

    map.on("mouseenter", SELECTED_LAYER_ID, setPointer);
    map.on("mouseleave", SELECTED_LAYER_ID, clearPointer);

    return () => {
      lastFilter.current = "";
      map.off("click", CLUSTER_LAYER_ID, onClusterClick);
      map.off("mouseenter", CLUSTER_LAYER_ID, setPointer);
      map.off("mouseleave", CLUSTER_LAYER_ID, clearPointer);
      map.off("click", pointLayers, onPointClick);
      map.off("mouseenter", POINT_LAYER_ID, setPointer);
      map.off("mouseleave", POINT_LAYER_ID, clearPointer);

      map.off("mouseenter", SELECTED_LAYER_ID, setPointer);
      map.off("mouseleave", SELECTED_LAYER_ID, clearPointer);

      // On unmount the map instance is removed first (its effect is declared
      // earlier and cleanups run in declaration order), which clears its
      // style — removeLayer/removeSource would throw, and remove() has
      // already disposed of them. Reading `style` directly is the cheap
      // "still has a style?" check.
      if (!(map as { style?: unknown }).style) return;
      for (const layer of [
        SELECTED_LAYER_ID,
        POINT_LAYER_ID,
        CLUSTER_COUNT_LAYER_ID,
        CLUSTER_LAYER_ID,
      ]) {
        if (map.getLayer(layer)) {
          map.removeLayer(layer);
        }
      }
      if (map.getSource(SOURCE_ID)) {
        map.removeSource(SOURCE_ID);
      }
    };
  }, [map, styleReady]);

  const features = useMemo(() => toFeatureCollection(points), [points]);

  // Frame the currently visible set. A single point settles at a city zoom;
  // multi-point refits never go past FIT_MAX_ZOOM.
  const framePoints = useCallback(
    (visible: AtlasPoint[], maxZoom = FIT_MAX_ZOOM) => {
      if (!map || visible.length === 0) return;
      const duration = prefersReducedMotion() ? 0 : 800;
      if (visible.length === 1) {
        const destination = {
          center: [visible[0].lng, visible[0].lat] as [number, number],
          zoom: maxZoom,
        };
        map.flyTo({ ...destination, duration }, { destination });
        return;
      }
      const bounds = new maplibregl.LngLatBounds();
      for (const point of visible) {
        bounds.extend([point.lng, point.lat]);
      }
      const fit = { padding: FIT_PADDING_PX, maxZoom };
      map.fitBounds(
        bounds,
        { ...fit, duration },
        { destination: map.cameraForBounds(bounds, fit) },
      );
    },
    [map],
  );

  useEffect(() => {
    if (!map || !styleReady) return;
    (map.getSource(SOURCE_ID) as GeoJSONSource | undefined)?.setData(features);
    if (lastFilter.current !== filterKey) {
      lastFilter.current = filterKey;
      if (filterKey) framePoints(points);
    }
  }, [map, styleReady, features, points, framePoints, filterKey]);

  // Selection paints through a layer filter — cheap, no data rebuild, and
  // it survives whatever the host does to `points`.
  useEffect(() => {
    if (!map || !styleReady) return;
    map.setFilter(
      SELECTED_LAYER_ID,
      selected ? ["==", ["get", "id"], selected] : NO_SELECTION_FILTER,
    );
  }, [map, styleReady, selected]);

  // Distinguish the closest building even on streets with many pins.
  const nearestId = vicinity?.nearest.id;
  useEffect(() => {
    if (!map || !styleReady) return;
    map.setPaintProperty(
      POINT_LAYER_ID,
      "circle-stroke-color",
      nearestId
        ? [
            "case",
            ["==", ["get", "id"], nearestId],
            "#2355c4",
            MARKER_RING_COLOR,
          ]
        : MARKER_RING_COLOR,
    );
  }, [map, styleReady, nearestId]);

  // Refit only on an explicit location request. A new disclosure can
  // change the nearest point, but should never override a manual pan.
  const framedOrigin = useRef<Proximity["origin"] | null>(null);
  useEffect(() => {
    if (!vicinity) {
      framedOrigin.current = null;
      return;
    }
    if (!map || !styleReady || framedOrigin.current === vicinity.origin) return;
    framedOrigin.current = vicinity.origin;
    const bounds = new maplibregl.LngLatBounds();
    for (const [lng, lat] of vicinity.frame)
      bounds.extend([lng, Math.max(-85.051129, Math.min(85.051129, lat))]);
    const container = map.getContainer();
    const height = container.clientHeight;
    const timeline =
      container.parentElement
        ?.querySelector(".timeline")
        ?.getBoundingClientRect().height ?? 0;
    // Keep both ends clear of controls, timeline and provider attribution.
    const credits =
      container.querySelector(".maplibregl-ctrl-attrib")?.clientHeight ?? 0;
    const fit = {
      padding: {
        left: 42,
        right: Math.min(85, container.clientWidth * 0.24),
        top: Math.min(118, height * 0.34),
        bottom: Math.min(height * 0.36, Math.max(105, timeline + credits + 46)),
      },
      maxZoom: 17,
    };
    map.fitBounds(
      bounds,
      { ...fit, duration: prefersReducedMotion() ? 0 : 850, linear: true },
      { destination: map.cameraForBounds(bounds, fit) },
    );
  }, [map, styleReady, vicinity]);

  // Host camera command: every new focus object flies exactly once; `null`
  // means "no request", never a move back. The camera is independent of the
  // stylesheet, so a command that lands before the style is honored anyway.
  useEffect(() => {
    if (!map || !focus) return;
    const destination = {
      center: [focus.lng, focus.lat] as [number, number],
      zoom: focus.zoom,
    };
    map.flyTo(
      { ...destination, duration: prefersReducedMotion() ? 0 : 900 },
      { destination },
    );
  }, [map, focus]);

  // MapLibre measures its container once, at creation — when the pane
  // resizes (layout toggles, device rotation) the canvas must be told to
  // re-measure or it keeps rendering at a stale width.
  useEffect(() => {
    if (!map) return;
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") {
      map.resize();
      return;
    }
    const observer = new ResizeObserver(() => map.resize());
    observer.observe(container);
    return () => observer.disconnect();
  }, [map, containerRef]);

  // The host mounts this inside a positioned parent; the map claims the full
  // pane, and the host owns the maplibre-gl stylesheet import.
  return (
    <>
      <div ref={containerRef} className="absolute inset-0" />
      {map && styleReady && (
        <MapEdges
          map={map}
          points={points}
          frame={(group) =>
            framePoints(group, Math.max(map.getZoom(), FIT_MAX_ZOOM))
          }
        />
      )}
      {map && styleReady && vicinity && (
        <LocationOverlay map={map} near={vicinity} />
      )}
      {map && styleReady && selection && (
        <PropertyPopup
          map={map}
          point={selection}
          onDetails={onDetails}
          onDismiss={onDismiss}
        />
      )}
      {map && styleReady && (
        <MapLayers
          map={map}
          before={CLUSTER_LAYER_ID}
          year={Number(disclosureDate.slice(0, 4))}
          onSatellite={onSettled}
        />
      )}
    </>
  );
}
