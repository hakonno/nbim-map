"use client";
import {
  type ReactNode,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  useRef,
} from "react";
import { preconnect, preload } from "react-dom";
import {
  ArrowLeft,
  ChevronRight,
  ChevronDown,
  Check,
  Info,
  LocateFixed,
  Share2,
  X,
  Globe2,
  ChartNoAxesCombined,
  Building2,
  Landmark,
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
import { markLink, propertyKeys } from "@/lib/link";
import { SITE_NAME } from "@/app/siteMetadata";
import { markTap, openingView } from "@/lib/opening";
import { proximity, distanceLabel, type UserPosition } from "@/lib/proximity";
import { getJson } from "@/lib/json";
import { AboutMap } from "./AboutMap";
import { MapSummary } from "./MapSummary";
import { PropertyDetails } from "./PropertyDetails";
import { PropertyFilters } from "./PropertyFilters";
import { PropertyList } from "./PropertyList";
import { PortfolioChanges } from "./PortfolioChanges";
import { MobileNavigation } from "./MobileNavigation";
import type { MobileTab } from "./MobileNavigation";
import type { Stake } from "@/lib/stakes";
import type { Order } from "@/lib/holdingOrder";
import type { Currency } from "@/lib/finance";
import { PortfolioValue } from "./PortfolioValue";
import { Timeline, DisclosureSelect, DisclosureStep } from "./Timeline";
import { Brand } from "./Brand";
import {
  type Fund,
  type Hit,
  type Part,
  allocation,
  countryCode,
  inThe,
  indexOf,
  loadLists,
  moneyIn,
  place as nameOfCountry,
  propertyCountry,
} from "@/lib/fund";
import { Explorer, type Shown, layersOn, onlyPower, usesMap } from "./fund/Explorer";
import { Front } from "./fund/Front";
import { FundSearch } from "./fund/Search";
import { useBuildings } from "./fund/useBuildings";
import {
  type Place,
  type Run,
  type Tab,
  home,
  readPlace,
  stepNow,
  titleOf,
  useFund,
  useLists,
  usePast,
  usePlace,
  useTop,
} from "./fund/usePlace";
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
      getJson(r.file).catch((error) => {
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
const tabs: { tab: Tab; name: string; part?: Part; Icon: typeof Globe2 }[] = [
  { tab: "overview", name: "Overview", Icon: Globe2 },
  { tab: "equities", name: "Equities", part: "eq", Icon: ChartNoAxesCombined },
  { tab: "bonds", name: "Bonds", part: "fi", Icon: Landmark },
  { tab: "property", name: "Real estate", part: "re", Icon: Building2 },
];

// Measure the moving line rather than the previous button so a second tap
// can redirect it mid-flight. Each line stays attached to its own button
// on resize and the inactive navigation has no layout to measure.
function useTabLine<T extends HTMLElement>(tab: Tab, placed: boolean) {
  const root = useRef<T>(null);
  const previous = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const line = root.current?.querySelector<HTMLElement>(
      "[aria-current] .tab-line",
    );
    const last = previous.current;
    previous.current = placed && line ? line : null;
    if (!last || !line || last === line) return;
    const from = last.getBoundingClientRect();
    last.getAnimations().forEach((motion) => motion.cancel());
    if (!from.width || matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
    const to = line.getBoundingClientRect();
    if (!to.width) return;
    const dx = from.left - to.left;
    line.animate(
      [
        { transform: `translateX(${dx}px) scaleX(${from.width / to.width})` },
        { transform: "none" },
      ],
      {
        duration: Math.min(340, 190 + Math.abs(dx) * 0.45),
        easing: "cubic-bezier(.2,.8,.2,1)",
      },
    );
  }, [tab, placed]);
  return root;
}

// The same observer drives both navigation bars. Scrolling past the last
// weight should not re-render the dashboard or the hidden property map.
function mixStore() {
  let passed = false;
  const listeners = new Set<() => void>();
  return {
    read: () => passed,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    update(value: boolean) {
      if (passed === value) return;
      passed = value;
      listeners.forEach((notify) => notify());
    },
  };
}

function TabButtons({
  visibility,
  fund,
  navAt,
  front,
  active,
  showTab,
}: {
  visibility: ReturnType<typeof mixStore>;
  fund?: Fund;
  navAt: number;
  front: boolean;
  active: Tab;
  showTab: (tab: Tab) => void;
}) {
  const pastMix = useSyncExternalStore(
    visibility.subscribe,
    visibility.read,
    visibility.read,
  );
  return tabs.map(({ tab: t, name, part, Icon }) => {
    const mix =
      fund && part && (!front || pastMix) && navAt >= 0
        ? allocation(fund, navAt, part)
        : null;
    const description =
      mix && fund
        ? `${mix === "–" ? "No allocation" : mix + " of all investments"} on ${period(fund.points[navAt])}`
        : undefined;
    return (
      <button
        key={t}
        className={active === t ? "active" : ""}
        aria-current={active === t ? "page" : undefined}
        title={description}
        onClick={() => showTab(t)}
      >
        <Icon aria-hidden />
        <span className="tab-name">{name}</span>
        {mix && <small className="tab-weight" aria-hidden>{mix}</small>}
        <span className="tab-line" aria-hidden />
      </button>
    );
  });
}

const NOTHING: never[] = [];
export default function Atlas({
  opening,
  openingMap,
  value,
}: {
  opening: { name: string; n: number }[];
  openingMap: React.ReactNode;
  /** What the fund was worth, for the first paint. */
  value: string;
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
    [info, setInfo] = useState<"about" | "sources" | null>(null);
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
  const [lastCompany, setLastCompany] = useState("");
  const [currency, setCurrency] = useState<Currency>("NOK"),
    [foreign, setForeign] = useState(false);
  // Which part of the fund is on screen, and where in it the reader is.
  const { place, ready: placed, step, go, move, note, back } = usePlace(arrive);
  const { fund, failed: fundFailed, retry: retryFund } = useFund();
  const property = place.tab === "property";
  const front = place.tab === "overview" && !place.cc && !place.open && place.by !== "map";
  const fundMap = usesMap(place);
  const powerMap = onlyPower(place);
  // All tabs share full disclosure dates. A year alone selects its last list.
  const at = fund
    ? place.date
      ? Math.max(0, fund.points.findLastIndex((p) => p <= place.date || p.startsWith(place.date)))
      : fund.last
    : -1;
  // The front page only has sums, so it waits for no list. The one the reader
  // will need next is fetched once they stay on a date.
  const { lists, waiting: listsWait, failed: listsFailed, retry: retryLists } =
    useLists(front || property || !placed ? undefined : fund, at);
  useEffect(() => {
    if (!fund || !front || at === fund.last || saveDataRequested()) return;
    const soon = setTimeout(() => loadLists(fund, at).catch(() => {}), 1500);
    return () => clearTimeout(soon);
  }, [fund, front, at]);
  const refused = place.open?.type === "refused" ? fund?.refused.get(place.open.id) : undefined;
  const history = usePast(
    fund,
    place.open?.type === "borrower" ? "fi" : (refused?.owned?.[0] ?? "eq"),
    place.open?.type === "company" || place.open?.type === "borrower"
      ? place.open.id
      : refused?.owned?.[1],
  );
  const name = titleOf(place, fund, history.past?.name);
  useEffect(() => {
    if (!placed) return;
    const title = name ? `${name} | ${SITE_NAME}` : SITE_NAME;
    const set = () => {
      if (document.title !== title) document.title = title;
    };
    set();
    // Next writes the title of the front page once more while the page starts.
    const watch = new MutationObserver(set);
    watch.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => watch.disconnect();
  }, [placed, name]);
  // Once seen, the front page stays in place behind the other views, so that
  // Back finds the reader where they were.
  const [toured, setToured] = useState(false);
  const [mixVisibility] = useState(mixStore);
  if (placed && front && !toured) setToured(true);
  // What the reader chose is often gone from the next view. Its heading takes
  // the focus then, so that a screen reader reads it out, and Back returns the
  // focus to where it was on the front page.
  const left = useRef<HTMLElement | null>(null);
  const seen = useRef("");
  const view = [
    place.tab,
    place.cc,
    place.list,
    place.group,
    place.open?.id,
    place.by === "map",
  ].join();
  useEffect(() => {
    if (!placed) return;
    const first = !seen.current;
    seen.current = view;
    if (first) return;
    const init = requestAnimationFrame(() => {
      const on = document.activeElement;
      if (on && on !== document.body && !on.closest("[inert]")) return;
      if (front) return left.current?.focus({ preventScroll: true });
      const heading = document.querySelector<HTMLElement>(
        property ? ".workspace h1" : ".explorer h1",
      );
      heading?.setAttribute("tabindex", "-1");
      heading?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(init);
  }, [placed, view, front, property]);
  const [shown, setShown] = useState<Shown>({
    companies: true,
    buildings: true,
    power: true,
  });
  const money = useMemo(
    () => (fund ? moneyIn(fund, currency) : undefined),
    [fund, currency],
  );
  const setAt = useCallback(
    (i: number) =>
      go({ date: fund && i !== fund.last ? fund.points[i] : "" }, "date"),
    [fund, go],
  );
  // Kroner for readers in Norway, dollars for everyone else, until they choose.
  useEffect(() => {
    const init = requestAnimationFrame(() => {
      const chosen = localStorage.getItem("currency");
      const norwegian =
        Intl.DateTimeFormat().resolvedOptions().timeZone === "Europe/Oslo" ||
        /^(nb|nn|no)\b/.test(navigator.language);
      setCurrency(chosen === "NOK" || chosen === "USD" ? chosen : norwegian ? "NOK" : "USD");
      setForeign(!/^(nb|nn|no|da|sv)\b/.test(navigator.language));
      setLastCompany(localStorage.getItem("company") ?? "");
    });
    return () => cancelAnimationFrame(init);
  }, []);
  const chooseCurrency = (next: Currency) => {
    setCurrency(next);
    localStorage.setItem("currency", next);
  };
  const company = place.open?.type === "company" ? place.open.id : "";
  useEffect(() => {
    if (company) localStorage.setItem("company", company);
  }, [company]);
  const [allDates, setAllDates] = useState(false);
  const [archive, setArchive] = useState<SearchPoint[]>();
  const [directory, setDirectory] = useState(false);
  const [propertyOrder, setPropertyOrder] = useState<Order>("name");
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
  // Everything the reader does in the property part is a page of its own for
  // Back, or a part of the same one while it is the same kind of change.
  const [turn, setTurn] = useState<{ run?: Run }>({});
  const taken = useRef(turn);
  const act = (run?: Run) => setTurn({ run });
  /** For what has no say in it. A building or a date said so on the way here. */
  const acted = () => setTurn((now) => (now === turn ? {} : now));
  const phone = useMedia(PHONE);
  /** What is on screen beside what the address holds. */
  const extra = { compare, mode, baseline, stake, directory, local, propertyOrder };
  const shows = JSON.stringify({ ...extra, map: phone ? showMap : undefined });
  /** Shows what the address asks the property map for. */
  function arrive() {
    const { search } = window.location;
    if (index >= 0 && readPlace(search).tab !== "property") return;
    taken.current = turn;
    const p = params();
    const { view, rows = 30 } = stepNow();
    const { map, ...rest } = JSON.parse(view ?? "{}");
    const same =
      index === p.index &&
      (p.id
        ? (neighbourhoodOrigin.current?.id ?? selection) === p.id
        : country === p.country &&
          sector === p.sector &&
          query === p.query &&
          allDates === p.allDates &&
          (!view || JSON.stringify(rest) === JSON.stringify(extra)));
    // The map and its list are often still as the reader left them. That is
    // more than the address holds. A building that was opened there closes.
    if (same) {
      if (selection !== p.id) backToList();
      setShowMap(map ?? showMap);
      return;
    }
    // From date to date a building keeps its name, also where it is not listed.
    const known = p.id && p.id === detailId && (chosen ? nameOf(chosen) : title);
    clearFilters();
    setShare("");
    setPrevious(undefined);
    setIndex(p.index);
    choose(p.id, p.index);
    if (known) setLastTitle(known);
    setCountry(p.country);
    setSector(p.sector);
    setQuery(p.query);
    setAllDates(p.allDates);
    setLimit(rows);
    setCompare(rest.compare ?? false);
    setMode(rest.mode ?? "all");
    setBaseline(rest.baseline ?? null);
    setStake(rest.stake ?? "");
    setPropertyOrder(rest.propertyOrder ?? "name");
    setDirectory(rest.directory ?? false);
    setLocal(rest.local ?? false);
    setShowMap(
      map ??
        (p.map || !(p.id || p.country || p.query || p.sector || p.allDates)),
    );
  }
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
    getJson("/search.json", controller.signal)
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
  const ordered = useMemo(() => {
    if (propertyOrder === "stake" || propertyOrder === "stake-asc") {
      const sign = propertyOrder === "stake" ? -1 : 1;
      return visible.toSorted((a, b) => sign * (a.ownership - b.ownership));
    }
    const byLocation = vicinity
      ? visible.toSorted(
          (a, b) =>
            vicinity.distances.get(a.id)! - vicinity.distances.get(b.id)!,
        )
      : visible;
    return propertyOrder === "name-desc" ? byLocation.toReversed() : byLocation;
  }, [visible, vicinity, propertyOrder]);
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
    getJson("/holdings/history.json")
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
    if (!placed || !property) return;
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
    if (!search.size) search.set("tab", "property");
    const address = "/?" + search;
    const now = window.location.pathname + window.location.search;
    const { view } = stepNow();
    const chose = turn !== taken.current && view;
    taken.current = turn;
    const more = { view: shows, rows: limit };
    if (chose && (address !== now || view !== shows)) move(address, turn.run, more);
    else note(more, address);
  }, [
    placed,
    property,
    active,
    turn,
    shows,
    limit,
    move,
    note,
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
  useTop(() => (property ? scroll.current : null), step.depth);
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
    act("near");
    open(point.id, false, point);
  }
  function choosePlace(id: string, fromMap = false) {
    act("building");
    open(id, fromMap);
  }
  /** Takes the card off the map, or the neighbour, to see what was there before. */
  function closePlace() {
    act(neighbourhoodOrigin.current ? "near" : "building");
    backToList();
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
    setPropertyOrder("name");
    setLocal(false);
    setMode("all");
    setCompare(false);
    setFilters(false);
  }
  function reset() {
    act();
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
    act("date");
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
        act();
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
  /** Leads to the property map, which writes its whole address once its list is
   *  here. Until then the address has what the reader asked for. */
  function toProperties(asked: Record<string, string>) {
    if (property) return act();
    go({ tab: "property" });
    const u = new URLSearchParams(asked);
    if (u.size) note({}, "/?" + u);
  }
  /** Opens the property map, in one country or as the reader left it. */
  function showProperties(name?: string) {
    // The newest list on or before the date in the address, which may be a year.
    const requested = place.date
      ? releases.findIndex((r) => r.date <= place.date || r.date.startsWith(place.date))
      : 0;
    const release = Math.max(0, requested);
    if (!property && release !== index) changeDate(release);
    // The rest is as the reader left it, for as long as the country is the same.
    if ((name ?? "") !== country) {
      clearFilters();
      setCountry(name ?? "");
      setShowMap(true);
    } else if (selection) clearDetail();
    toProperties({
      ...(release > 0 && { date: releases[release].date }),
      ...(name && { country: name }),
    });
    if (requested < 0 || (!name && place.cc)) {
      note({
        beforeProperties: requested < 0,
        without: name ? undefined : place.cc,
      });
    }
  }
  /** The country and the date on screen, also on the property map. */
  const hereCc = property ? (countryCode.get(country) ?? "") : place.cc;
  const hereDate = property ? (index > 0 ? releases[index].date : "") : place.date;
  /** Opens another part of the fund, on the country and date in view. The part
   *  on screen leads from a page to its list, and from there to its start. */
  function showTab(next: Tab) {
    if (next === "property") {
      if (!property) return showProperties(propertyCountry[place.cc]);
      if (detailId) return act(), clearDetail();
      reset();
      return setShowMap(true);
    }
    if (next === place.tab && place.open) return go({ open: null });
    go({
      tab: next,
      cc: next === place.tab ? "" : hereCc,
      open: null,
      by: "",
      date: hereDate,
    });
  }
  /** Chooses a building on one of the lists, or none. */
  function choose(id: string | null, release: number) {
    const here = snapshot?.date === releases[release].date;
    const p = here && snapshot.points.find((p) => p.id === id);
    if (p) setFocus({ lat: p.lat, lng: p.lng, zoom: 15 });
    // A list that is still on its way finds the building when it arrives.
    initialId.current = here ? null : id;
    select(id);
  }
  /** Opens one building, on the list it was chosen from. */
  function showBuilding(id: string, date = releases[0].date) {
    const release = Math.max(0, releases.findIndex((r) => r.date === date));
    if (release !== index) changeDate(release);
    clearFilters();
    choose(id, release);
    setShowMap(false);
    toProperties({ ...(release > 0 && { date: releases[release].date }), id });
    metric("property_opened");
  }
  /** The property map with the buildings in one town or street. */
  function showWhere(name: string, within: string) {
    if (index) changeDate(0);
    clearFilters();
    setCountry(within);
    setQuery(name);
    setShowMap(true);
    toProperties({ q: name, country: within });
  }
  function openHit(hit: Hit) {
    metric("search_used");
    // Search results and their amounts always refer to the newest disclosure.
    if (hit.type === "company" || hit.type === "borrower")
      go({
        tab: hit.type === "company" ? "equities" : "bonds",
        cc: "",
        open: { type: hit.type, id: hit.id },
        by: "",
        date: "",
      });
    else if (hit.type === "refused" || hit.type === "reason")
      go({
        tab: "equities",
        cc: "",
        list: "out",
        group: hit.type === "reason" ? hit.id : "",
        open: hit.type === "refused" ? { type: "refused", id: hit.id } : null,
        by: "",
        date: "",
      });
    else if (hit.type === "country")
      go({ tab: "overview", cc: hit.id, open: null, by: "", date: "" });
    else if (hit.type === "where") showWhere(hit.name, hit.country);
    else showBuilding(hit.id);
  }
  const openCompany = useCallback(
    (id: string) => go({ open: { type: "company", id } }),
    [go],
  );
  const openPlant = useCallback(
    (i: number) => go({ open: { type: "plant", id: String(i) } }),
    [go],
  );
  const narrow = useMedia(NARROW);
  const layers = fund ? layersOn(fund, place.cc, shown) : shown;
  const mapCompanies = useMemo(() => {
    if (!fundMap || !lists || (place.tab !== "equities" && (!layers.companies || powerMap)))
      return NOTHING;
    return place.minStake
      ? lists.companies.filter((c) => c.own >= place.minStake)
      : lists.companies;
  }, [fundMap, lists, place.tab, place.minStake, layers.companies, powerMap]);
  // Shown beside the head offices, on the date the reader has chosen.
  const houses = useBuildings(
    fundMap && place.tab === "overview" && layers.buildings && !powerMap
      ? fund?.points[at]
      : undefined,
    propertyCountry[place.cc] ?? (place.cc && "none"),
    index < 1 ? snapshot : undefined,
    load,
  );
  const tab: MobileTab = showMap ? "Map" : compare ? "Changes" : "Properties";
  function navigate(next: MobileTab) {
    act();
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
  // The property timeline has its own selection, including detail links to older lists.
  const navAt = property
    ? (fund?.points.indexOf(selectedDate ?? snapshot?.date ?? releases[index]?.date) ?? -1)
    : at;
  const desktopNav = useTabLine<HTMLElement>(place.tab, placed);
  const phoneNav = useTabLine<HTMLDivElement>(place.tab, placed);
  const navigation = (
    <TabButtons
      visibility={mixVisibility}
      fund={fund}
      navAt={navAt}
      front={front}
      active={place.tab}
      showTab={showTab}
    />
  );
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
  // Says so until the lists have arrived, and when they did not.
  const waiting = fundFailed || listsFailed ? (
    <>
      Could not load the lists.{" "}
      <button className="retry" onClick={fundFailed ? retryFund : retryLists}>
        Try again
      </button>
    </>
  ) : (
    "Loading the lists…"
  );
  // The page on screen has the one main heading.
  const Heading = property ? "h1" : "h2";
  return (
    <main
      ref={atlas}
      className="atlas"
      data-tab={place.tab}
      data-placed={placed || undefined}
      data-preview={preview || undefined}
      suppressHydrationWarning
    >
      <div
        hidden
        dangerouslySetInnerHTML={{
          __html: `<script>(${markLink})(${JSON.stringify(propertyKeys)})</script>`,
        }}
      />
      {/* The property map is there until the browser has read the address. */}
      {property || !placed ? (
        <a className="skip-map" href="/properties">
          Skip map and browse all properties
        </a>
      ) : (
        <button
          className="skip-map"
          onClick={() => {
            const heading = document.querySelector<HTMLElement>(
              front ? ".where h2" : ".explorer h1",
            );
            heading?.setAttribute("tabindex", "-1");
            heading?.focus();
          }}
        >
          Skip to the content
        </button>
      )}
      <header>
        <Brand
          onNavigate={(e) => {
            // This is the same page for the router, so it would only change the
            // address.
            e.preventDefault();
            go(home);
            document.querySelector(".front")?.scrollTo(0, 0);
          }}
        />
        <nav ref={desktopNav} aria-label="Parts of the fund">
          {navigation}
        </nav>
        <FundSearch
          fund={fund}
          money={money}
          waiting={waiting}
          onOpen={openHit}
        />
        <div className="currency-control">
          <select
            className="currency"
            aria-label="Display currency"
            value={currency}
            onChange={(e) => chooseCurrency(e.target.value as Currency)}
          >
            <option>NOK</option>
            <option>USD</option>
          </select>
          <ChevronDown aria-hidden />
        </div>
        <button
          aria-label="About"
          className="about"
          onClick={() => setInfo("about")}
        >
          <Info />
          <span>About</span>
        </button>
      </header>
      {(!property || toured) && (
        <div className="fund" data-front={front || undefined}>
          <div
            className="front"
            inert={!front}
            data-hidden={!front || undefined}
            onFocus={(e) => {
              left.current = e.target;
            }}
          >
            {fund && money ? (
              <Still still={!front}>
                <Front
                  fund={fund}
                  at={at}
                  setAt={setAt}
                  money={money}
                  go={go}
                  showProperties={showProperties}
                  showBuilding={showBuilding}
                  showWhere={showWhere}
                  resume={fund.company.get(lastCompany)}
                  explain={foreign}
                  showSources={() => setInfo("sources")}
                  onMixPassed={mixVisibility.update}
                />
              </Still>
            ) : (
              <section className="band">
                <div>
                  <span className="kicker">Norway’s oil fund · {period(releases[0].date)}</span>
                  <h1 className="exact">{value}</h1>
                  <noscript>
                    The interactive portfolio needs JavaScript. You can still{" "}
                    <a href="/properties">browse properties</a> or see{" "}
                    <a href="https://www.nbim.no/en/investments/all-investments/">NBIM’s holdings</a>.
                  </noscript>
                  <p role="status">{waiting}</p>
                </div>
              </section>
            )}
          </div>
          {!front &&
            !property &&
            (fund && money && lists ? (
              <Explorer
                key={place.tab}
                fund={fund}
                place={place}
                go={go}
                step={step}
                note={note}
                back={() => back(upFrom(place))}
                up={step.depth ? undefined : upName(place)}
                lists={lists}
                history={history}
                asked={at}
                waiting={listsWait && waiting}
                setAt={setAt}
                money={money}
                shown={shown}
                setShown={setShown}
                showProperties={showProperties}
                phone={phone}
                narrow={narrow}
              />
            ) : (
              <div className="fund-wait">
                <span className="kicker">Norway’s oil fund</span>
                <h1>{name || tabs.find((t) => t.tab === place.tab)?.name}</h1>
                <p role="status">{waiting}</p>
              </div>
            ))}
        </div>
      )}
      {(property || !placed) && (
        <div className="property-bar">
          <MobileNavigation tab={tab} navigate={navigate} />
          <div className="mobile-date">
            {!allDates && (
              <DisclosureStep index={index} changeDate={changeDate} step={1} />
            )}
            <label>
              <span>As of</span>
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
        </div>
      )}
      <div
        className="workspace"
        data-map={showMap || !property}
        // A wind farm has no year control below the map.
        data-fund-map={fundMap ? (place.open?.type === "plant" ? "whole" : "") : undefined}
        inert={placed && !property && !fundMap}
        onClick={acted}
        onChange={acted}
      >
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
        {property && (step.without || step.beforeProperties) && (
          <div role="status">
            <span>
              {step.beforeProperties &&
                `Property records start in ${releases[releases.length - 1].date.slice(0, 4)}. Showing the latest list, dated ${period(releases[0].date)}. `}
              {step.without &&
                `No properties are listed in ${inThe(step.without)}. Showing worldwide holdings.`}
            </span>
            <button
              aria-label="Dismiss"
              onClick={() => note({ without: undefined, beforeProperties: undefined })}
            >
              <X />
            </button>
          </div>
        )}

        <section
          className="canvas"
          aria-label="Property map"
          onClick={markTap}
        >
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
              points={property ? filtered : NOTHING}
              selection={property ? chosen : undefined}
              onDetails={() => setShowMap(false)}
              onDismiss={closePlace}
              onSelect={(id) =>
                id === chosen?.id ? setShowMap(false) : choosePlace(id, true)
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
              vicinity={property ? vicinity : null}
              // The map is shared. Behind another part it waits with the flight.
              focus={property ? focus : null}
              layers={
                fundMap && fund && money && lists
                  ? {
                      fund,
                      // The pages about wind and solar have the newest list only.
                      at: powerMap ? fund.last : lists.at,
                      cc: place.cc,
                      sector: place.tab === "equities" ? indexOf(fund.sectors, place.group) : -1,
                      companies: mapCompanies,
                      power: powerMap || (place.tab === "overview" && layers.power),
                      buildings: houses,
                      money,
                      selected: company,
                      plant:
                        place.open?.type !== "plant"
                          ? -1
                          : place.open.id === "all"
                            ? -2
                            : +place.open.id,
                      phone,
                      onCompany: openCompany,
                      onPlant: openPlant,
                      onBuilding: (p) => showBuilding(p.id, fund.points[lists.at]),
                    }
                  : undefined
              }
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
              onClick={() => choosePlace(vicinity.nearest.id)}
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
          <Still still={!property}>
            <Timeline allDates={allDates} index={index} changeDate={changeDate} />
          </Still>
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
          onDismiss={closePlace}
        />
        <aside className={detailId ? "detail" : ""}>
          <div className="sheet-nav">
            {detailId && (
              <button
                onClick={() =>
                  step.depth ? window.history.back() : backToList()
                }
              >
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
                    : "Norway’s oil fund"}
                </div>
                <Heading className="title">
                  {compare ? "What changed?" : "Real estate holdings"}
                </Heading>
                <div className="orders property-mode" role="group" aria-label="Show">
                  <button
                    aria-pressed={!compare}
                    onClick={() => compare && navigate("Properties")}
                  >
                    Holdings
                  </button>
                  <button
                    aria-pressed={compare}
                    onClick={() => !compare && navigate("Changes")}
                  >
                    Changes
                  </button>
                </div>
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
                    setCurrency={chooseCurrency}
                    country={country}
                    date={compare ? releases[index].date : displayDate}
                    baseline={compare ? releases[from]?.date : undefined}
                  />
                )}
                <PropertyFilters
                  compare={compare}
                  query={query}
                  onQuery={(value) => {
                    act("words");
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
                {countryCode.has(country) && (
                  <button
                    className="crosslink"
                    onClick={() =>
                      go({
                        tab: "overview",
                        cc: countryCode.get(country),
                        open: null,
                        by: "",
                        date: index > 0 ? releases[index].date : "",
                      })
                    }
                  >
                    <Globe2 />
                    <span>
                      <b>Everything</b> in {inThe(countryCode.get(country)!)}
                      <small>Shares, bonds and real estate together</small>
                    </span>
                    <ChevronRight />
                  </button>
                )}
                {(snapshot || preview) && (
                  <Still still={!property}>
                    <PropertyList
                      lastViewed={lastViewed}
                      listActive={listActive}
                      visible={ordered}
                      order={propertyOrder}
                      onSort={(next) => {
                        setPropertyOrder(next);
                        setLimit(30);
                      }}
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
                      setCountry={(name) => {
                        setCountry(name);
                        scroll.current?.scrollTo(0, 0);
                      }}
                      open={choosePlace}
                      onMore={() => setLimit(limit + 40)}
                      onDirectory={() => {
                        setDirectory(true);
                        scroll.current?.scrollTo(0, 0);
                      }}
                    />
                  </Still>
                )}
              </>
            )}
          </div>
        </aside>
      </div>
      <div ref={phoneNav} role="navigation" aria-label="Main" className="main-nav">
        {navigation}
      </div>
      {info && (
        <AboutMap
          date={property ? selectedDate ?? displayDate : fund?.points[at] ?? releases[0].date}
          section={place.open?.type === "plant" ? "renewables" : place.tab}
          start={info}
          excludedOn={fund?.excludedOn}
          onClose={() => setInfo(null)}
        />
      )}
    </main>
  );
}

/** Keeps what it last drew for as long as it is out of sight. */
const Still = memo(
  ({ children }: { still: boolean; children: ReactNode }) => children,
  (_, next) => next.still,
);
Still.displayName = "Still";

/** One level up, for a reader who came straight to a page. */
function upFrom(p: Place): Partial<Place> {
  if (p.open && (p.cc || p.by || p.tab !== "overview")) return { open: null };
  return { open: null, cc: "", by: "", group: "" };
}

/** The name of that level. */
function upName(p: Place) {
  if (p.open && p.cc) return nameOfCountry(p.cc);
  if (p.open && p.tab !== "overview") return tabs.find((t) => t.tab === p.tab)?.name;
  return p.open && p.by === "map" ? "All countries" : "Overview";
}

// The same breakpoints as the styles.
const PHONE = "(max-width: 820px), (any-pointer: coarse) and (max-width: 980px)";
const NARROW = "(max-width: 1120px)";
function useMedia(rule: string) {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const query = window.matchMedia(rule);
    const read = () => setMatches(query.matches);
    const init = requestAnimationFrame(read);
    query.addEventListener("change", read);
    return () => {
      cancelAnimationFrame(init);
      query.removeEventListener("change", read);
    };
  }, [rule]);
  return matches;
}
