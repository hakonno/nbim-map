import {
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import maplibregl, {
  type CameraOptions,
  type ExpressionSpecification,
  type GeoJSONSource,
  type Map as MaplibreMap,
  type MapMouseEvent,
  type PointLike,
} from "maplibre-gl";
import { type Holding, count, nameOf } from "@/lib/atlas";
import { mercator } from "@/lib/opening";
import {
  type Company,
  type Fund,
  type Money,
  look,
  stake,
} from "@/lib/fund";

const OFFICES = "fund-offices";
const NAMES = "fund-names";
const SPACE = "fund-space";
const CHOSEN = "fund-chosen";
const POWER = "fund-power";
const BUILDINGS = "fund-buildings";
const EDGE = "fund-edge";
const FONT = ["Noto Sans Bold"];
/** Circles closer than this, in px, become one. */
const NEAR = 56;
/** How far apart the empty pictures along the edge of the map are, in px. */
const STEP = 18;
/** Properties wait until this zoom on the map of all countries. */
const CLOSER = 3.4;
const ZOOMS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

const sum: ExpressionSpecification = [
  "coalesce",
  ["get", "sum"],
  ["get", "value"],
];
/** One px measure for each zoom. `k` turns the root of a value into a radius. */
const byZoom = (
  k: number[],
  make: (radius: ExpressionSpecification) => ExpressionSpecification,
  least = 3,
) =>
  [
    "interpolate",
    ["linear"],
    ["zoom"],
    ...ZOOMS.flatMap((z) => [
      z,
      make(["max", least, ["*", k[z], ["sqrt", sum]]]),
    ]),
  ] as ExpressionSpecification;

/** About the most that one circle holds at a zoom. The largest gets the full size. */
function most(
  offices: { x: number; y: number; value: number }[],
  zoom: number,
) {
  const cell = NEAR / (512 * 2 ** zoom);
  let top = 1;
  for (const shift of [0, 0.5]) {
    const cells = new Map<string, number>();
    for (const o of offices) {
      const key = `${Math.floor(o.x / cell + shift)} ${Math.floor(o.y / cell + shift)}`;
      const value = (cells.get(key) ?? 0) + o.value;
      cells.set(key, value);
      if (value > top) top = value;
    }
  }
  return top;
}

type Tip = { x: number; y: number; title: string; text: string };
type Found =
  | { kind: "office"; at: [number, number]; p: Record<string, unknown> }
  | { kind: "power"; at: [number, number]; index: number }
  | { kind: "building"; at: [number, number]; index: number; n: number };

const pointOf = (f: { geometry: GeoJSON.Geometry }) =>
  (f.geometry as GeoJSON.Point).coordinates as [number, number];
const none = { type: "FeatureCollection" as const, features: [] };
const pin = (o: { lng: number; lat: number; value: number; c: Company }) =>
  feature(o.lng, o.lat, {
    id: o.c.id,
    name: o.c.short,
    value: o.value,
    own: o.c.own,
  });
const feature = (
  lng: number,
  lat: number,
  properties: Record<string, unknown>,
) => ({
  type: "Feature" as const,
  geometry: { type: "Point" as const, coordinates: [lng, lat] },
  properties,
});

/**
 * Head offices, properties, wind and solar on the site's one map. Bonds have no
 * address and stay out: a country is not a point.
 */
export function FundLayers({
  map,
  home,
  fund,
  at,
  cc,
  sector,
  companies,
  power,
  buildings,
  money,
  selected,
  plant,
  phone,
  onCompany,
  onPlant,
  onBuilding,
}: {
  map: MaplibreMap;
  /** Where the property map was. A new map in the middle of this keeps it. */
  home: RefObject<CameraOptions | null>;
  fund: Fund;
  at: number;
  /** Country in focus, or "" for the world. */
  cc: string;
  /** Position in fund.sectors, or -1 for all of them. */
  sector: number;
  /** Everything on the list of that date, or nothing to leave it out. */
  companies: Company[];
  power: boolean;
  buildings: Holding[];
  money: Money;
  selected?: string;
  /** Position in fund.power, -2 for all of them, or -1 for none. */
  plant: number;
  phone: boolean;
  onCompany: (id: string) => void;
  onPlant: (index: number) => void;
  onBuilding: (building: Holding) => void;
}) {
  // The sources of the map cover much of a small one. They fold up after a
  // while, behind the button that opens them again.
  useEffect(() => {
    if (!phone) return;
    const fold = setTimeout(() => {
      const sources = map
        .getContainer()
        .querySelector(".maplibregl-ctrl-attrib");
      sources?.removeAttribute("open");
      sources?.classList.remove("maplibregl-compact-show");
    }, 5000);
    return () => clearTimeout(fold);
  }, [map, phone]);

  const [tip, setTip] = useState<Tip | null>(null);
  const [added, setAdded] = useState(false);

  const offices = useMemo(
    () =>
      companies
        .filter(
          (c) =>
            c.value > 0 &&
            (!cc || c.cc === cc) &&
            (sector < 0 || c.sector === sector) &&
            fund.offices[c.id],
        )
        .map((c, order) => {
          const [lat, lng, town] = fund.offices[c.id];
          return {
            ...mercator({ lat, lng }),
            lat,
            lng,
            town,
            order,
            value: c.value,
            c,
          };
        }),
    [fund, cc, sector, companies],
  );
  // Sizes are to scale within each zoom: twice the value is twice the area.
  const scale = useMemo(
    () => ZOOMS.map((z) => (phone ? 30 : 44) / Math.sqrt(most(offices, z))),
    [offices, phone],
  );

  // Leave the property map where the reader had it.
  useEffect(() => {
    const before = (home.current ??= {
      center: map.getCenter(),
      zoom: map.getZoom(),
      bearing: map.getBearing(),
      pitch: map.getPitch(),
    });
    return () => {
      home.current = null;
      map.stop();
      map.jumpTo(before);
    };
  }, [map, home]);

  useEffect(() => {
    map.addSource(OFFICES, {
      type: "geojson",
      data: none,
      cluster: true,
      clusterRadius: NEAR,
      clusterMaxZoom: 20,
      clusterProperties: {
        sum: ["+", ["get", "value"]],
        // "00001|NVIDIA": the first in the alphabet is the largest.
        top: [
          [
            "case",
            [
              "<",
              ["to-string", ["accumulated"]],
              ["to-string", ["get", "top"]],
            ],
            ["accumulated"],
            ["get", "top"],
          ],
          ["get", "top"],
        ],
        // The town, for as long as all of them are in the same one.
        town: [
          [
            "case",
            ["==", ["accumulated"], ["get", "town"]],
            ["accumulated"],
            "",
          ],
          ["get", "town"],
        ],
      },
    });
    for (const source of [CHOSEN, BUILDINGS, POWER, EDGE])
      map.addSource(source, { type: "geojson", data: none });
    if (!map.hasImage(SPACE))
      map.addImage(SPACE, { width: 1, height: 1, data: new Uint8Array(4) });
    map.addLayer({
      id: OFFICES,
      type: "circle",
      source: OFFICES,
      paint: {
        "circle-color": look.eq.color,
        "circle-opacity": 0.82,
        "circle-stroke-color": "#fff",
        "circle-stroke-width": 1.5,
      },
    });
    map.addLayer({
      id: CHOSEN,
      type: "circle",
      source: CHOSEN,
      paint: {
        "circle-color": "#ff7f50",
        "circle-stroke-color": "#fff",
        "circle-stroke-width": 2,
      },
    });
    map.addLayer({
      id: BUILDINGS,
      type: "circle",
      source: BUILDINGS,
      paint: {
        "circle-color": look.re.color,
        "circle-radius": [
          "interpolate",
          ["linear"],
          ["zoom"],
          1,
          2,
          5,
          3,
          10,
          6,
          14,
          8,
        ],
        "circle-stroke-color": "#fff",
        "circle-stroke-width": [
          "interpolate",
          ["linear"],
          ["zoom"],
          3,
          0.6,
          10,
          1.5,
          14,
          2,
        ],
      },
    });
    map.addLayer({
      id: POWER,
      type: "circle",
      source: POWER,
      paint: {
        "circle-color": look.ri.color,
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 5, 8, 9],
        "circle-stroke-color": "#fff",
        "circle-stroke-width": 2,
      },
    });
    const label = {
      paint: { "text-halo-color": "#fff", "text-halo-width": 1.6 },
      layout: { "text-font": FONT, "text-size": 12 },
    };
    map.addLayer({
      id: NAMES,
      type: "symbol",
      source: OFFICES,
      layout: {
        ...label.layout,
        "text-field": [
          "case",
          ["has", "point_count"],
          [
            "format",
            [
              "concat",
              ["slice", ["to-string", ["get", "top"]], 6],
              " +",
              ["to-string", ["-", ["get", "point_count"], 1]],
            ],
            {},
            // The circle hides the name of its town, so the label has it.
            [
              "case",
              ["==", ["get", "town"], ""],
              "",
              ["concat", "\n", ["get", "town"]],
            ],
            {
              "font-scale": 0.92,
              "text-font": ["literal", ["Noto Sans Regular"]],
            },
          ],
          ["get", "name"],
        ],
        "text-variable-anchor": ["top", "bottom", "right", "left"],
        "text-padding": 1,
        "symbol-sort-key": ["-", 0, sum],
      },
      paint: { ...label.paint, "text-color": "#143a5c" },
    });
    map.addLayer({
      id: POWER + "-names",
      type: "symbol",
      source: POWER,
      layout: {
        ...label.layout,
        "text-variable-anchor": ["left", "right", "top", "bottom"],
        "text-radial-offset": 0.9,
        "text-optional": true,
        "icon-image": SPACE,
        "icon-size": 16,
        "icon-allow-overlap": true,
        "icon-padding": 0,
      },
      paint: { ...label.paint, "text-color": "#4b2b8a" },
    });
    // An empty picture of each circle's size keeps other names off it.
    map.addLayer({
      id: SPACE,
      type: "symbol",
      source: OFFICES,
      layout: {
        "icon-image": SPACE,
        "icon-allow-overlap": true,
        "icon-padding": 0,
      },
    });
    // The company on screen is always named. The other names make room for it.
    map.addLayer({
      id: CHOSEN + "-name",
      type: "symbol",
      source: CHOSEN,
      layout: {
        ...label.layout,
        "text-field": ["get", "name"],
        "text-size": 14,
        "text-variable-anchor": ["bottom"],
        "text-allow-overlap": true,
      },
      paint: { ...label.paint, "text-color": "#9c3a12" },
    });
    map.addLayer({
      id: EDGE,
      type: "symbol",
      source: EDGE,
      layout: {
        "icon-image": SPACE,
        "icon-size": STEP,
        "icon-allow-overlap": true,
        "icon-padding": 0,
      },
    });
    const clear = () => setTip(null);
    map.on("movestart", clear);
    const init = requestAnimationFrame(() => setAdded(true));
    return () => {
      cancelAnimationFrame(init);
      // The map may be gone already, together with its layers.
      if (!map.style) return;
      map.off("movestart", clear);
      map.getCanvas().style.cursor = "";
      for (const layer of [
        EDGE,
        CHOSEN + "-name",
        SPACE,
        POWER + "-names",
        NAMES,
        POWER,
        BUILDINGS,
        CHOSEN,
        OFFICES,
      ])
        if (map.getLayer(layer)) map.removeLayer(layer);
      for (const source of [OFFICES, CHOSEN, BUILDINGS, POWER, EDGE])
        if (map.getSource(source)) map.removeSource(source);
    };
  }, [map]);

  useEffect(() => {
    if (!added) return;
    map.setPaintProperty(
      OFFICES,
      "circle-radius",
      byZoom(scale, (r) => r),
    );
    map.setPaintProperty(
      CHOSEN,
      "circle-radius",
      byZoom(scale, (r) => r, 8),
    );
    map.setLayoutProperty(
      CHOSEN + "-name",
      "text-radial-offset",
      byZoom(scale, (r) => ["+", 0.4, ["/", r, 14]], 8),
    );
    map.setLayoutProperty(
      SPACE,
      "icon-size",
      byZoom(scale, (r) => ["*", 2, r]),
    );
    // Names keep clear of the circle until the next whole zoom.
    map.setLayoutProperty(
      NAMES,
      "text-radial-offset",
      byZoom(
        scale.map((k, z) => Math.max(k, scale[z + 1] ?? k)),
        (r) => ["+", 0.62, ["/", r, 12]],
      ),
    );
    (map.getSource(OFFICES) as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: offices
        .filter((o) => o.c.id !== selected)
        .map((o) => {
          const f = pin(o);
          const top = String(o.order + 1).padStart(5, "0") + "|" + o.c.short;
          return { ...f, properties: { ...f.properties, top, town: o.town } };
        }),
    });
    // The company on screen stands on its own, outside the circles it would share.
    const own = offices.find((o) => o.c.id === selected);
    (map.getSource(CHOSEN) as GeoJSONSource).setData(
      own ? { type: "FeatureCollection", features: [pin(own)] } : none,
    );
  }, [map, added, offices, scale, selected]);

  // Names are never cut off, and never end up behind something. Empty pictures
  // take the room along the edges, under the buttons and under the years.
  useEffect(() => {
    if (!added) return;
    const source = map.getSource(EDGE) as GeoJSONSource;
    const clear = () => void source.setData(none);
    const draw = () => {
      const canvas = map.getContainer().getBoundingClientRect();
      const { width, height } = canvas;
      const taken = [
        [0, 0, width, 0],
        [0, height, width, height],
        [0, 0, 0, height],
        [width, 0, width, height],
      ];
      for (const e of document.querySelectorAll(
        ".stage .basemap, .stage .years, .maplibregl-ctrl",
      )) {
        const box = e.getBoundingClientRect();
        if (box.width && box.top < canvas.bottom)
          taken.push([
            box.left - canvas.left,
            box.top - canvas.top,
            box.right - canvas.left,
            box.bottom - canvas.top,
          ]);
      }
      const features = taken.flatMap(([left, top, right, bottom]) => {
        const spots = [];
        for (let x = left; x < right + STEP; x += STEP)
          for (let y = top; y < bottom + STEP; y += STEP) {
            const within = (v: number, end: number, size: number) =>
              Math.max(1, Math.min(v, end, size - 1));
            const { lng, lat } = map
              .unproject([within(x, right, width), within(y, bottom, height)])
              .wrap();
            spots.push(feature(lng, lat, {}));
          }
        return spots;
      });
      source.setData({ type: "FeatureCollection", features });
    };
    if (!map.isMoving()) draw();
    map.on("movestart", clear);
    map.on("moveend", draw);
    return () => {
      map.off("movestart", clear);
      map.off("moveend", draw);
    };
  }, [map, added]);

  // Four hundred dots in London and Paris would hide the head offices there,
  // and the names of wind farms would crowd them. On their own they have room.
  useEffect(() => {
    if (!added) return;
    map.setLayerZoomRange(BUILDINGS, cc ? 0 : CLOSER, 24);
    const name: ExpressionSpecification = ["get", "name"];
    map.setLayoutProperty(
      POWER + "-names",
      "text-field",
      companies.length ? ["step", ["zoom"], "", 3.6, name] : name,
    );
  }, [map, added, cc, companies]);

  useEffect(() => {
    if (!added) return;
    (map.getSource(BUILDINGS) as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: buildings.map((b, index) => feature(b.lng, b.lat, { index })),
    });
  }, [map, added, buildings]);

  useEffect(() => {
    if (!added) return;
    (map.getSource(POWER) as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: power
        ? fund.power.flatMap((p, index) =>
            p.lat !== null &&
            p.lng !== null &&
            (!cc || p.cc === cc) &&
            fund.ri[p.cc]?.[at] > 0
              ? [feature(p.lng, p.lat, { index, name: p.name })]
              : [],
          )
        : [],
    });
  }, [map, added, fund, power, cc, at]);

  /** What lies nearest to a finger or a pointer. Small things win over large. */
  const find = useCallback(
    ({ x, y }: { x: number; y: number }, reach: number): Found | null => {
      // A name leads to what it says, also where it stands for a whole circle.
      const [name] = map.queryRenderedFeatures([x, y], {
        layers: [NAMES, POWER + "-names"],
      });
      if (name?.layer.id === NAMES) {
        const o = offices[parseInt(name.properties.top) - 1];
        if (o)
          return { kind: "office", at: pointOf(name), p: pin(o).properties };
      } else if (name)
        return {
          kind: "power",
          at: pointOf(name),
          index: name.properties.index,
        };
      const box: [PointLike, PointLike] = [
        [x - reach, y - reach],
        [x + reach, y + reach],
      ];
      const near = (layer: string) =>
        map
          .queryRenderedFeatures(box, { layers: [layer] })
          .map((f) => {
            const p = map.project(pointOf(f));
            return { f, d: Math.hypot(p.x - x, p.y - y) };
          })
          .sort((a, b) => a.d - b.d);
      const farm = near(POWER)[0];
      if (farm)
        return {
          kind: "power",
          at: pointOf(farm.f),
          index: farm.f.properties.index,
        };
      const houses = near(BUILDINGS);
      const n = new Set(houses.map((h) => h.f.properties.index)).size;
      if (n)
        return {
          kind: "building",
          at: pointOf(houses[0].f),
          index: houses[0].f.properties.index,
          n,
        };
      const office = near(CHOSEN)[0] ?? near(OFFICES)[0];
      return office
        ? { kind: "office", at: pointOf(office.f), p: office.f.properties }
        : null;
    },
    [map, offices],
  );

  // Pointing and choosing.
  useEffect(() => {
    if (!added) return;
    const point = (e: MapMouseEvent) => {
      const found = map.isMoving() ? null : find(e.point, 3);
      map.getCanvas().style.cursor = found ? "pointer" : "";
      if (!found) return setTip(null);
      const { x, y } = map.project(found.at);
      if (found.kind === "power") {
        const p = fund.power[found.index];
        return setTip({
          x,
          y,
          title: p.name,
          text: `${p.kind} · ${p.own}% stake`,
        });
      }
      if (found.kind === "building") {
        const b = buildings[found.index];
        return setTip(
          found.n > 3
            ? {
                x,
                y,
                title: `${found.n} properties`,
                text: "Zoom in to tell them apart",
              }
            : {
                x,
                y,
                title: nameOf(b),
                text: `${b.sector} · ${b.ownership}% stake`,
              },
        );
      }
      const p = found.p;
      setTip(
        p.point_count
          ? {
              x,
              y,
              title: `${String(p.top).slice(6)} and ${count(+p.point_count - 1)} more`,
              text: `${money.text(+p.sum!, at)} in shares${p.town ? ` · ${p.town}` : ""}`,
            }
          : {
              x,
              y,
              title: String(p.name),
              text: `${money.text(+p.value!, at)}${p.own ? ` · ${stake(+p.own)} of the company` : ""}`,
            },
      );
    };
    const leave = () => setTip(null);
    const zoomTo = (center: [number, number], zoom: number) => {
      const to = { center, zoom };
      map.easeTo(to, { destination: to });
    };
    const choose = (e: MapMouseEvent) => {
      const touch = window.matchMedia("(pointer: coarse)").matches;
      const found = find(e.point, touch ? 12 : 4);
      if (!found) return;
      e.originalEvent?.preventDefault();
      if (found.kind === "power") return onPlant(found.index);
      if (found.kind === "building") {
        if (found.n > 3 && map.getZoom() < 15)
          return zoomTo(found.at, Math.min(16, map.getZoom() + 2.6));
        return onBuilding(buildings[found.index]);
      }
      const p = found.p;
      if (p.id === selected) return;
      if (!p.point_count) return onCompany(String(p.id));
      void (map.getSource(OFFICES) as GeoJSONSource)
        .getClusterExpansionZoom(+p.cluster_id!)
        .then((zoom) => zoomTo(found.at, Math.max(zoom, map.getZoom() + 1.2)))
        .catch(() => {});
    };
    map.on("mousemove", point);
    map.on("mouseout", leave);
    map.on("click", choose);
    return () => {
      map.off("mousemove", point);
      map.off("mouseout", leave);
      map.off("click", choose);
    };
  }, [
    map,
    added,
    find,
    fund,
    at,
    money,
    buildings,
    selected,
    onCompany,
    onPlant,
    onBuilding,
  ]);

  // Fly to the company, the wind farm, the country or the whole world.
  const office = selected ? fund.offices[selected] : undefined;
  const farm = plant >= 0 ? fund.power[plant] : undefined;
  const target = office
    ? `${office[0]},${office[1]}`
    : farm?.lat
      ? `${farm.lat},${farm.lng}`
      : cc || (plant === -2 ? "power" : "world");
  useEffect(() => {
    const height = map.getContainer().clientHeight;
    const width = map.getContainer().clientWidth;
    // Room for the buttons, the year control and the names at the edges.
    const side = phone ? (cc ? 60 : 34) : Math.min(74, width * 0.07);
    const padding = {
      top: phone ? 62 : Math.min(100, height * 0.14),
      // On phones the sources of the map are written along its lower edge.
      bottom: phone ? 58 : Math.min(200, height * 0.28),
      left: side,
      right: side,
    };
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const duration = still ? 0 : 1100;
    if (office || farm?.lat) {
      const to = {
        center: (office
          ? [office[1], office[0]]
          : [farm!.lng!, farm!.lat!]) as [number, number],
        zoom: office ? 9.5 : 7,
      };
      map.flyTo({ ...to, padding, duration }, { destination: to });
      return;
    }
    // A phone shows the Atlantic, where nine tenths of the money is.
    let corners: [number, number][] = phone
      ? [
          [-122, -8],
          [48, 58],
        ]
      : [
          [-128, -36],
          [152, 62],
        ];
    if (cc) {
      const [lat, lng] = fund.centres[cc] ?? [20, 0];
      const [west, south, east, north] = fund.frames[cc] ?? [
        lng,
        lat,
        lng,
        lat,
      ];
      corners = [
        [west, south],
        [east, north],
      ];
    } else if (plant === -2)
      corners = fund.power.flatMap((p) =>
        p.lat === null ? [] : [[p.lng!, p.lat]],
      );
    const bounds = new maplibregl.LngLatBounds();
    for (const corner of corners) bounds.extend(corner);
    const fit = { padding, maxZoom: 6.2 };
    map.fitBounds(
      bounds,
      { ...fit, duration },
      { destination: map.cameraForBounds(bounds, fit) },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, target, phone]);

  const room = map.getContainer().clientWidth;
  return (
    <>
      {tip && (
        <div
          className="tip"
          style={{
            left: Math.max(8, Math.min(room - 248, tip.x + 14)),
            top: Math.max(8, tip.y - 62),
          }}
        >
          <b>{tip.title}</b>
          <span>{tip.text}</span>
        </div>
      )}
    </>
  );
}
