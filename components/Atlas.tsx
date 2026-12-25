"use client";
import { useEffect, useLayoutEffect, useMemo, useState, useRef } from "react";
import { preconnect, preload } from "react-dom";
import {
  ArrowLeft,
  ChevronRight,
  Check,
  Compass,
  Info,
  LocateFixed,
  Share2,
  X,
  Globe2,
  ChartNoAxesColumn,
} from "lucide-react";
import "maplibre-gl/dist/maplibre-gl.css";
import releases from "@/data/releases.json";
import {
  type Snapshot,
  type Holding,
  nameOf,
  type Mode,
  type SearchPoint,
  type Series,
  metric,
  period,
  changes,
  count,
} from "@/lib/atlas";
import { openingView } from "@/lib/opening";
import { proximity, distanceLabel, type UserPosition } from "@/lib/proximity";
import { AboutMap } from "./AboutMap";
import { MapSummary } from "./MapSummary";
import { PropertyDetails } from "./PropertyDetails";
import { PropertyFilters } from "./PropertyFilters";
import { PropertyList } from "./PropertyList";
import { PortfolioChanges } from "./PortfolioChanges";
import { MobileNavigation } from "./MobileNavigation";
import type { MobileTab } from "./MobileNavigation";
import type { Stake } from "@/lib/stakes";
import type { Currency } from "@/lib/finance";
import { PortfolioValue } from "./PortfolioValue";
import { Timeline, DisclosureSelect, DisclosureStep } from "./Timeline";
import { Brand } from "./Brand";
import type {
  AtlasBounds as Bounds,
  AtlasFocus as Camera,
  AtlasMapProps,
  AtlasStart,
} from "./AtlasMap";
import { useHoldings, contains } from "./useHoldings";
// A new map that loses its memory this soon would probably lose the next one
// too. Long enough for a slow phone to draw the map, short enough that two
// unrelated losses seldom fall within it.
const LOSS_LOOP_MS = 10_000;
// Share in-flight requests across comparison and map views. Evict failures
// so a retry can fetch the same content-hashed URL again.
const cache = new Map<string, Promise<Snapshot>>();
function load(index: number) {
  const r = releases[index];
  if (!cache.has(r.file))
    cache.set(
      r.file,
      fetch(r.file)
        .then(async (res) => {
          if (!res.ok) throw Error();
          return res.json();
        })
        .catch((error) => {
          cache.delete(r.file);
          throw error;
        }),
    );
  return cache.get(r.file)!;
}
// The file with the font of the cluster numbers, as MapLibre asks for it.
const NUMBERS_FONT =
  "https://tiles.openfreemap.org/fonts/Noto%20Sans%20Bold/0-255.pbf";
// The Network Information API is not part of TypeScript's DOM types yet.
function saveDataRequested() {
  return (
    navigator as Navigator & { connection?: { saveData?: boolean } }
  ).connection?.saveData;
}
function params() {
  const u = new URLSearchParams(window.location.search);
  return {
    index: Math.max(
      0,
      releases.findIndex((r) => r.date === u.get("date")),
    ),
    id: u.get("id") ?? u.get("sel"),
    map: u.get("view") === "map",
    allDates: u.get("scope") === "all" && !u.has("id") && !u.has("sel"),
    query: u.get("q") ?? "",
    country: u.get("country") ?? "",
    sector: u.get("type") ?? "",
  };
}
export default function Atlas({
  opening,
  openingMap,
}: {
  opening: { name: string; n: number }[];
  openingMap: React.ReactNode;
}) {
  const [index, setIndex] = useState(-1),
    [snapshot, setSnapshot] = useState<Snapshot>(),
    [previous, setPrevious] = useState<Snapshot>(),
    [series, setSeries] = useState<Series>();
  const [country, setCountry] = useState(""),
    [sector, setSector] = useState(""),
    [query, setQuery] = useState(""),
    [share, setShare] = useState(""),
    [stake, setStake] = useState<Stake>("");
  const [mode, setMode] = useState<Mode>("all"),
    [compare, setCompare] = useState(false),
    [filters, setFilters] = useState(false),
    [info, setInfo] = useState(false);
  const [lastViewed, setLastViewed] = useState<string | null>(null);
  const [lastTitle, setLastTitle] = useState("");
  const [selection, select] = useState<string | null>(null),
    [focus, setFocus] = useState<Camera | null>(null),
    [zoom, setZoom] = useState(0),
    [bounds, setBounds] = useState<Bounds | null>(null);
  // Shows nothing until its code has arrived (effect below).
  const [AtlasMap, setAtlasMap] = useState<React.ComponentType<AtlasMapProps>>(
    () => () => null,
  );
  const [showMap, setShowMap] = useState(true),
    [limit, setLimit] = useState(30),
    [failed, setFailed] = useState(false),
    [ready, setReady] = useState(false),
    [settled, setSettled] = useState(false),
    [error, setError] = useState(""),
    [local, setLocal] = useState(false),
    [locating, setLocating] = useState(false);
  const [position, setPosition] = useState<UserPosition | null>(null);
  const [locationError, setLocationError] = useState("");
  const locationRequest = useRef(0);
  const [currency, setCurrency] = useState<Currency>("NOK");
  const [allDates, setAllDates] = useState(false);
  const [archive, setArchive] = useState<SearchPoint[]>();
  const [directory, setDirectory] = useState(false);
  const [baseline, setBaseline] = useState<number | null>(null);
  // Raised to ask for the data or the map again. They are apart so that a
  // failed disclosure does not cost the reader the map and its position.
  const [version, setVersion] = useState(0),
    [mapVersion, setMapVersion] = useState(0);
  // Set when the map loses its graphics memory, for the map that replaces it.
  const resume = useRef<AtlasStart | null>(null);
  const restarted = useRef(-Infinity);
  // A hidden page waits with its new map until the reader is back.
  const [lost, setLost] = useState(false);
  const initialId = useRef<string | null>(null);
  // Direction of the reader's last single disclosure step: +1 one disclosure
  // back, -1 one forward, 0 for no prediction. changeDate records it, the
  // load effect consumes it, and everything in between clears it.
  const direction = useRef(0);

  const listOffset = useRef(0);
  const restoreList = useRef(false);

  const atlas = useRef<HTMLElement>(null);
  // Some embedded browsers update the visual viewport before CSS viewport
  // units. Cap the shell there, but leave pinch zoom under browser control.
  useLayoutEffect(() => {
    const element = atlas.current;
    const viewport = window.visualViewport;
    if (!element || !viewport) return;
    const resize = () => {
      if (viewport.scale !== 1 || viewport.height <= 0) return;
      element.style.setProperty(
        "--visible-height",
        Math.floor(viewport.height) + "px",
      );
    };
    resize();
    viewport.addEventListener("resize", resize);
    window.addEventListener("pageshow", resize);
    return () => {
      viewport.removeEventListener("resize", resize);
      window.removeEventListener("pageshow", resize);
    };
  }, []);

  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const init = requestAnimationFrame(() => {
      const p = params();
      setIndex(p.index);
      initialId.current = p.id;
      select(p.id);
      setCountry(p.country);
      setSector(p.sector);
      setQuery(p.query);
      setAllDates(p.allDates);
      setShowMap(
        p.map || !(p.id || p.country || p.query || p.sector || p.allDates),
      );
    });
    return () => cancelAnimationFrame(init);
  }, []);
  useEffect(() => {
    if (index < 0) return;
    let live = true;
    const r = releases[index];
    load(index)
      .then((s) => {
        if (!live) return;
        setSnapshot(s);
        const initial = s.points.find((p) => p.id === initialId.current);
        if (initial) setFocus({ lat: initial.lat, lng: initial.lng, zoom: 15 });
        // Every other view has clusters. MapLibre draws none of them before it
        // has the font of the numbers, and it asks for that file last.
        else preload(NUMBERS_FONT, { as: "fetch", crossOrigin: "anonymous" });
        initialId.current = null;
        // A date switch may remove the marker. Retain the inspected ID so
        // the user can read its history and step back to an observed date.
        setError("");
        // A reader who steps one disclosure at a time usually takes one
        // more in the same direction. Fetch that snapshot now so the next
        // step renders from the cache instead of waiting for the network.
        // Consume the prediction here and in the catch below: a Retry must
        // start fresh instead of reading ahead with a stale direction. A
        // failed read-ahead stays silent, because load() evicts it and the
        // step itself fetches again. Data saver asks for restraint.
        const step = direction.current;
        direction.current = 0;
        if (step && releases[index + step] && !saveDataRequested())
          load(index + step).catch(() => {});
      })
      .catch(() => {
        if (live) {
          setError("Could not load " + period(r.date) + ".");
          direction.current = 0;
        }
      });
    return () => {
      live = false;
    };
  }, [index, version]);
  const from = baseline ?? index + 1;
  // The map's first request goes to this host, without cookies. Connect while
  // the app downloads.
  preconnect("https://tiles.openfreemap.org", { crossOrigin: "anonymous" });
  // Load the map's code with import(), not next/dynamic: React keeps a
  // Suspense fallback (even an empty one) for 300 ms, delaying the map after
  // its code has arrived, and a failed download would take the whole page
  // down instead of the map's own "Retry".
  const dataLoaded = !!snapshot;
  useEffect(() => {
    if (!dataLoaded) return;
    let live = true;
    import("./AtlasMap").then(
      (module) => {
        if (live) setAtlasMap(() => module.default);
      },
      () => {
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, [dataLoaded, mapVersion]);
  function retryData() {
    setError("");
    setVersion((v) => v + 1);
  }
  function retryMap() {
    setFailed(false);
    setReady(false);
    setMapVersion((v) => v + 1);
  }
  function failMap() {
    setFailed(true);
    metric("map_error");
  }
  function restartMap() {
    if (document.hidden) return;
    restarted.current = performance.now();
    setLost(false);
    setMapVersion((v) => v + 1);
  }
  function recoverLostMap() {
    setReady(false);
    // The browser would take the memory of a hidden page again.
    if (document.hidden) setLost(true);
    else if (performance.now() - restarted.current > LOSS_LOOP_MS) restartMap();
    else failMap();
  }
  useEffect(() => {
    if (!lost) return;
    document.addEventListener("visibilitychange", restartMap);
    return () => document.removeEventListener("visibilitychange", restartMap);
  }, [lost]);
  // Press Retry for the reader as soon as the connection is back.
  useEffect(() => {
    if (!error && !failed) return;
    const online = () => {
      if (error) retryData();
      if (failed) retryMap();
    };
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [error, failed]);
  useEffect(() => {
    if (!compare || from >= releases.length || index < 0) return;
    let live = true;
    load(from)
      .then((s) => {
        if (live) setPrevious(s);
      })
      .catch(() => {
        if (live) setError("Comparison unavailable.");
      });
    return () => {
      live = false;
    };
  }, [compare, index, from, version]);
  const delta = useMemo(
    () => changes(snapshot?.points ?? [], previous?.points ?? []),
    [snapshot, previous],
  );
  const active = index >= 0 && snapshot?.date === releases[index].date;
  // Older bookmarks can refer to a property absent at the requested date.
  // Only fetch the archive for these links or an explicit all-date search.
  const lookupMissing =
    selection &&
    !lastTitle &&
    !allDates &&
    active &&
    !snapshot.points.some((p) => p.id === selection);
  const needsArchive = allDates || !!lookupMissing;
  useEffect(() => {
    if (!needsArchive || archive) return;
    const controller = new AbortController();
    fetch("/search.json", { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then(setArchive)
      .catch(() => {
        if (!controller.signal.aborted) setError("Could not load all dates.");
      });
    return () => controller.abort();
  }, [archive, needsArchive, version]);
  const pool: SearchPoint[] | undefined = allDates
    ? archive
    : mode === "all"
      ? snapshot?.points
      : delta[mode];
  const options = allDates
    ? archive
    : mode === "removed"
      ? previous?.points
      : snapshot?.points;
  const {
    countries,
    sectors,
    filtered,
    visible,
    ranking,
    counts,
    facets,
  } = useHoldings(
    pool,
    options,
    { country, sector, stake, query },
    local && !failed ? bounds : null,
  );
  const vicinity = useMemo(
    () => (position && !failed ? proximity(position, filtered) : null),
    [position, failed, filtered],
  );
  const ordered = useMemo(
    () =>
      vicinity
        ? visible.toSorted(
            (a, b) =>
              vicinity.distances.get(a.id)! - vicinity.distances.get(b.id)!,
          )
        : visible,
    [visible, vicinity],
  );
  const hasFilters = !!(country || query || sector || stake || local);
  const listActive = allDates || directory || hasFilters || mode !== "all";
  // At city zoom, offer a list of the buildings on screen. The regular
  // Properties tab stays global until the reader explicitly opens this list.
  const nearby =
    !bounds || failed || zoom < 7 || hasFilters || compare || allDates
      ? null
      : filtered.filter((p) => contains(bounds, p)).length;
  const chosen: SearchPoint | undefined =
    filtered.find((p) => p.id === selection) ??
    (lastTitle && !allDates
      ? snapshot?.points.find((p) => p.id === selection)
      : undefined);
  const archived = lookupMissing && archive?.find((p) => p.id === selection);
  const title = lastTitle || (archived ? nameOf(archived) : "");
  const missing = !chosen && selection && title && !allDates;
  const detailId = chosen?.id ?? (missing ? selection : null);
  const selectedDate =
    chosen?.reported ?? (mode === "removed" ? previous : snapshot)?.date;
  const needsHistory = !!detailId || listActive;
  useEffect(() => {
    // Fetch once when a property list or detail needs dates. Keystrokes and
    // changes in selection must not trigger a new request.
    if (!needsHistory || series) return;
    let live = true;
    fetch("/holdings/history.json")
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((data) => {
        if (live) setSeries(data);
      })
      .catch(() => {
        if (live) setError("History unavailable.");
      });
    return () => {
      live = false;
    };
  }, [needsHistory, series, version]);
  useEffect(() => {
    if (!active || (lookupMissing && !archive)) return;
    const search = new URLSearchParams();
    if (index > 0 || detailId)
      search.set("date", chosen ? selectedDate! : releases[index].date);
    if (detailId) search.set("id", detailId);
    else {
      if (allDates) search.set("scope", "all");
      if (query) search.set("q", query);
      if (country) search.set("country", country);
      if (sector) search.set("type", sector);
    }
    const encoded = search.toString();
    window.history.replaceState(null, "", encoded ? "/?" + encoded : "/");
  }, [
    active,
    chosen,
    index,
    selectedDate,
    country,
    query,
    sector,
    allDates,
    detailId,
    lookupMissing,
    archive,
  ]);
  // Restore after the list has its real height, including any “Show more”
  // rows. Resetting the scroll offset on the shorter detail view loses it.
  useLayoutEffect(() => {
    if (!detailId && restoreList.current) {
      scroll.current?.scrollTo(0, listOffset.current);
      restoreList.current = false;
    }
  }, [detailId]);
  // The details panel stays mounted behind the mobile map. Record only
  // details the reader could see, even if they return via the map card.
  const inspected = useRef<string | null>(null);
  useLayoutEffect(() => {
    const panel = scroll.current;
    if (detailId && panel && getComputedStyle(panel).visibility === "visible")
      inspected.current = detailId;
  }, [detailId, showMap]);

  // One return point keeps a chain of nearby visits easy to leave.
  const neighbourhoodOrigin = useRef<Holding | null>(null);
  function visitNeighbour(point: Holding) {
    neighbourhoodOrigin.current ??= chosen ?? null;
    open(point.id, false, point);
  }
  function backToList() {
    const origin = neighbourhoodOrigin.current;
    if (origin && origin.id !== selection) {
      open(origin.id, false, origin);
      neighbourhoodOrigin.current = null;
      return;
    }
    neighbourhoodOrigin.current = null;
    setLastViewed(inspected.current);
    restoreList.current = true;
    select(null);
    setLastTitle("");
    setFocus(null);
  }
  function clearDetail() {
    neighbourhoodOrigin.current = null;
    cancelLocationRequest();
    setLastTitle("");
    select(null);
    setFocus(null);
    setLimit(30);
    scroll.current?.scrollTo(0, 0);
  }
  function cancelLocationRequest() {
    locationRequest.current++;
    setLocationError("");
    setLocating(false);
  }
  function clearFilters() {
    setPosition(null);
    explorer.current = null;
    clearDetail();
    setDirectory(false);
    setAllDates(false);
    setCountry("");
    setQuery("");
    setSector("");
    setStake("");
    setLocal(false);
    setMode("all");
    setCompare(false);
    setFilters(false);
  }
  function reset() {
    clearFilters();
    const { center, zoom } = openingView(
      document.querySelector(".canvas")?.clientWidth ?? 900,
    );
    setFocus({ ...center, zoom });
  }
  // Changing time must leave the camera alone. Reconcile the selected ID
  // only when the new snapshot arrives so the current map stays visible.
  function changeDate(i: number) {
    neighbourhoodOrigin.current = null;
    cancelLocationRequest();
    if (i < 0 || i >= releases.length) return;
    // Only a step of exactly one disclosure predicts the next one; any
    // other move clears the prediction. The bounds check above keeps a tap
    // at either end of the list from leaving a direction behind.
    direction.current = Math.abs(i - index) === 1 ? i - index : 0;
    if (chosen) setLastTitle(nameOf(chosen));
    setAllDates(false);
    if (i === index && mode === "all") return;
    setShare("");
    setBaseline(null);
    setPrevious(undefined);
    setIndex(i);
    setMode("all");
    metric("period_changed");
  }
  function searchDates(value: string) {
    clearDetail();
    if (value === "all") setAllDates(true);
    else changeDate(Number(value));
  }
  function open(id: string, fromMap = false, neighbour?: Holding) {
    if (!neighbour) neighbourhoodOrigin.current = null;
    cancelLocationRequest();
    if (!detailId) listOffset.current = scroll.current?.scrollTop ?? 0;
    setLastTitle(neighbour ? nameOf(neighbour) : "");
    setShare("");
    const p = neighbour ?? filtered.find((p) => p.id === id);
    if (p) setFocus({ lat: p.lat, lng: p.lng, zoom: 15 });
    scroll.current?.scrollTo(0, 0);
    setShowMap(fromMap);
    select(id);

    metric("property_opened");
  }
  function near() {
    if (!navigator.geolocation) {
      setLocationError("Location unavailable. Search by city instead.");
      return;
    }
    setLocationError("");
    setLocating(true);
    // Geolocation cannot be aborted. Ignore a late fix if the reader
    // selected a property, reset the map or changed disclosures meanwhile.
    const request = ++locationRequest.current;
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (locationRequest.current !== request) return;
        clearFilters();
        metric("near_me_used");
        setPosition({
          lat: coords.latitude,
          lng: coords.longitude,
          accuracy: coords.accuracy,
        });
        setLocal(true);
        setShowMap(true);
      },
      (e) => {
        if (locationRequest.current !== request) return;
        setLocating(false);
        setLocationError(
          e.code === 1
            ? "Location access denied. Search by city instead."
            : "Location unavailable. Try a city search.",
        );
      },
      { timeout: 10000, enableHighAccuracy: true, maximumAge: 0 },
    );
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(location.href);
      setShare("Copied");
      metric("share_clicked");
    } catch {
      setShare("Copy the URL in your address bar");
    }
  }
  // Switching the visible surface must not recreate MapLibre or run reset().
  // The comparison list shares the search filters but has its own scroll origin.
  const explorer = useRef<{
    id: string | null;
    title: string;
    offset: number;
    list: number;
    limit: number;
    archive: boolean;
  } | null>(null);
  const tab: MobileTab = showMap ? "Map" : compare ? "Changes" : "Properties";
  function navigate(next: MobileTab) {
    cancelLocationRequest();
    setShowMap(next === "Map");
    if (next === "Map" || (next === "Changes") === compare) return;
    if (next === "Changes") {
      explorer.current = {
        id: selection,
        title: chosen ? nameOf(chosen) : title,
        offset: scroll.current?.scrollTop ?? 0,
        list: listOffset.current,
        limit,
        archive: allDates,
      };
      clearDetail();
      setAllDates(false);
      setCompare(true);
      metric("history_opened");
    } else {
      setCompare(false);
      setMode("all");
      const saved = explorer.current;
      select(saved?.id ?? null);
      setLastTitle(saved?.title ?? "");
      setShare("");
      setAllDates(saved?.archive ?? false);
      setLimit(saved?.limit ?? 30);
      listOffset.current = saved?.list ?? 0;
    }
  }
  useLayoutEffect(() => {
    if (!compare && explorer.current) {
      scroll.current?.scrollTo(0, explorer.current.offset);
      explorer.current = null;
    }
  }, [compare]);
  const displayDate = snapshot?.date ?? releases[0].date;
  // The start view is server-rendered, so it can be read before the script
  // and the newest disclosure arrive (index is -1 until the URL is read,
  // then 0). Query links open other views; the script in app/page.tsx keeps
  // this preview off them while they load.
  const start =
    index < 1 &&
    displayDate === releases[0].date &&
    !listActive &&
    !compare &&
    !selection;
  const preview = start && !snapshot;
  return (
    <main ref={atlas} className="atlas" data-preview={preview || undefined}>
      <a className="skip-map" href="/properties">
        Skip map and browse all properties
      </a>
      <header>
        <Brand />
        <div className="mobile-date">
          {!allDates && (
            <DisclosureStep index={index} changeDate={changeDate} step={1} />
          )}
          <label>
            <span>Disclosure</span>
            <DisclosureSelect
              label="Active disclosure"
              index={index}
              allDates={allDates}
              changeDate={changeDate}
            />
          </label>
          {!allDates && (
            <DisclosureStep index={index} changeDate={changeDate} step={-1} />
          )}
        </div>
        <nav>
          <button
            className={!compare ? "active" : ""}
            onClick={() => {
              reset();
              setShowMap(true);
            }}
          >
            <Compass />
            Explore
          </button>
          <button
            className={compare ? "active" : ""}
            onClick={() => {
              reset();
              setCompare(true);
              metric("history_opened");
            }}
          >
            <ChartNoAxesColumn />
            Changes
          </button>
        </nav>
        <button
          aria-label="About"
          className="about"
          onClick={() => setInfo(true)}
        >
          <Info />
          <span>About</span>
        </button>
      </header>
      <div className="workspace" data-map={showMap}>
        {locationError && !error && (
          <div role="alert">
            {locationError}
            <button
              aria-label="Dismiss location message"
              onClick={() => setLocationError("")}
            >
              <X />
            </button>
          </div>
        )}
        {error && (
          <div role="alert">
            {error}
            <button onClick={retryData}>Retry</button>
          </div>
        )}

        <section className="canvas" aria-label="Property map">
          {start && !settled && openingMap}
          {!failed && !lost && snapshot && (
            <AtlasMap
              filterKey={
                local
                  ? ""
                  : [country, sector, stake, query].filter(Boolean).join("|")
              }
              key={mapVersion}
              disclosureDate={selectedDate ?? displayDate}
              points={filtered}
              selection={chosen}
              onDetails={() => setShowMap(false)}
              onDismiss={backToList}
              onSelect={(id) =>
                id === chosen?.id ? setShowMap(false) : open(id, true)
              }
              onBounds={(area, level) => {
                setBounds(area);
                setZoom(level);
              }}
              onReady={() => {
                setReady(true);
                metric("map_ready");
              }}
              onError={failMap}
              onLost={recoverLostMap}
              resume={resume}
              onSettled={() => setSettled(true)}
              vicinity={vicinity}
              focus={focus}
            />
          )}
          {!ready && !failed && <div className="loading">Loading map…</div>}
          {failed && (
            <div className="loading">
              Map unavailable <button onClick={retryMap}>Retry</button>
            </div>
          )}
          {!failed && (
            <div className="tools">
              <button
                onClick={near}
                disabled={locating || !active || !ready}
                className={vicinity ? "near-active" : undefined}
                aria-label="Near me"
                title="Show your location and the nearest properties"
              >
                <LocateFixed />
                {locating ? "Locating…" : "Near me"}
              </button>
              <button
                title="Reset map and filters"
                aria-label="Reset map and filters"
                onClick={reset}
              >
                <Globe2 />
              </button>
            </div>
          )}
          {vicinity && !chosen && (
            <button
              className="near-distance"
              onClick={() => open(vicinity.nearest.id)}
              title="Open nearest property"
              aria-label={
                "Open nearest property, " +
                nameOf(vicinity.nearest) +
                ", " +
                distanceLabel(vicinity.minimum) +
                " away"
              }
            >
              <span>
                <b>{nameOf(vicinity.nearest)}</b>
                Nearest · {distanceLabel(vicinity.minimum)}
                {vicinity.origin.accuracy > 100 && (
                  <small>
                    Location ±{distanceLabel(vicinity.origin.accuracy)}
                  </small>
                )}
              </span>
              <ChevronRight />
            </button>
          )}
          <Timeline allDates={allDates} index={index} changeDate={changeDate} />
        </section>
        <MapSummary
          index={releases.findIndex((r) => r.date === snapshot?.date)}
          allDates={allDates}
          chosen={chosen}
          missingTitle={missing ? title : undefined}
          reported={selectedDate ?? displayDate}
          total={nearby ?? visible.length}
          filtered={hasFilters}
          local={nearby !== null || (local && !failed)}
          mode={mode}
          compare={compare}
          baseline={previous?.date}
          onOpen={() => {
            if (!detailId && nearby === 0) {
              reset();
              return;
            }
            setShowMap(false);
            if (!detailId) {
              if (nearby !== null) setLocal(true);
              else if (!compare && !listActive) setDirectory(true);
              if (!visible.length) setFilters(true);
              scroll.current?.scrollTo(0, 0);
            }
          }}
          onDismiss={backToList}
        />
        <aside className={detailId ? "detail" : ""}>
          <div className="sheet-nav">
            {detailId && (
              <button onClick={backToList}>
                <ArrowLeft /> Back
              </button>
            )}
            {chosen && (
              <button onClick={copy}>
                {share ? <Check /> : <Share2 />}
                {share || "Share"}
              </button>
            )}
          </div>
          <div
            id="atlas-panel"
            className="scroll"
            ref={scroll}
            aria-busy={!active && !error}
            aria-label={
              allDates
                ? "All disclosures"
                : `Holdings as of ${period(selectedDate ?? displayDate)}`
            }
            role="region"
          >
            {detailId && selectedDate ? (
              <PropertyDetails
                chosen={chosen}
                neighbours={
                  !allDates && !compare ? snapshot?.points : undefined
                }
                onNearby={visitNeighbour}
                lastTitle={title}
                detailId={detailId}
                selectedDate={selectedDate}
                series={series}
                changeDate={changeDate}
              />
            ) : (
              <>
                <div className="kicker">
                  {compare
                    ? "Portfolio changes"
                    : "Norway’s sovereign wealth fund"}
                </div>
                <h1>{compare ? "What changed?" : "Real estate holdings"}</h1>
                {compare ? (
                  <PortfolioChanges
                    index={index}
                    from={from}
                    previous={previous}
                    mode={mode}
                    delta={delta}
                    changeDate={changeDate}
                    onBaseline={(i) => {
                      clearDetail();
                      setPrevious(undefined);
                      setMode("all");
                      setBaseline(i);
                    }}
                    onMode={(m) => {
                      clearDetail();
                      setMode(m);
                    }}
                  />
                ) : allDates ? (
                  <p className="note">
                    All disclosures · Each property appears once, at its most
                    recent matching date.
                  </p>
                ) : (
                  <div className="stats">
                    <div>
                      <b>
                        {count(snapshot?.points.length ?? releases[0].count)}
                      </b>{" "}
                      Properties
                    </div>
                    <div>
                      <b>{(preview ? opening : countries).length || "–"}</b>{" "}
                      Countries
                    </div>
                  </div>
                )}
                {/* Financial totals come from the manifest. The selected
                    dates are valid even while their map pins are loading. */}
                {(snapshot || preview) && !allDates && (
                  <PortfolioValue
                    currency={currency}
                    setCurrency={setCurrency}
                    country={country}
                    date={compare ? releases[index].date : displayDate}
                    baseline={compare ? releases[from]?.date : undefined}
                  />
                )}
                <PropertyFilters
                  compare={compare}
                  query={query}
                  onQuery={(value) => {
                    clearDetail();
                    setQuery(value);
                    setPosition(null);
                    setLocal(false);
                  }}
                  filters={filters}
                  setFilters={setFilters}
                  sector={sector}
                  setSector={setSector}
                  country={country}
                  setCountry={setCountry}
                  stake={stake}
                  onStake={(value) => {
                    setStake(value);
                    setLimit(30);
                  }}
                  allDates={allDates}
                  index={index}
                  date={selectedDate ?? displayDate}
                  searchDates={searchDates}
                  countries={countries}
                  sectors={sectors}
                  choices={counts}
                  facets={facets}
                />
                {/* Keep rows mounted during a date change. Removing them even
                    briefly collapses the panel and resets its scroll position. */}
                {(snapshot || preview) && (
                  <PropertyList
                    lastViewed={lastViewed}
                    listActive={listActive}
                    visible={ordered}
                    distances={vicinity?.distances}
                    country={country}
                    ranking={preview ? opening : ranking}
                    currency={currency}
                    date={compare ? releases[index].date : displayDate}
                    allDates={allDates}
                    loading={allDates && !archive}
                    series={series}
                    mode={mode}
                    previous={previous}
                    limit={limit}
                    displayDate={displayDate}
                    onClear={() => {
                      reset();
                      setCompare(compare);
                    }}
                    onLocal={() => setLocal(true)}
                    setCountry={setCountry}
                    open={open}
                    onMore={() => setLimit(limit + 40)}
                    onDirectory={() => {
                      setDirectory(true);
                      scroll.current?.scrollTo(0, 0);
                    }}
                  />
                )}
              </>
            )}
          </div>
        </aside>
      </div>
      <MobileNavigation tab={tab} navigate={navigate} />
      {info && <AboutMap date={displayDate} onClose={() => setInfo(false)} />}
    </main>
  );
}
