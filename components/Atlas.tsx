"use client";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState, useRef } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Building2,
  Check,
  ChevronRight,
  Compass,
  Info,
  LocateFixed,
  Search,
  Share2,
  SlidersHorizontal,
  X,
  Store,
  Warehouse,
  House,
  Globe2,
  ChartNoAxesColumn,
  Layers,
} from "lucide-react";
import "maplibre-gl/dist/maplibre-gl.css";
import releases from "@/data/releases.json";
import {
  type Snapshot,
  type Holding,
  nameOf,
  metric,
  period,
  changes,
  count,
  source,
} from "@/lib/atlas";
import { Facts, History } from "./History";
import { flag } from "@/lib/atlas";
import { Brand } from "./Brand";
const AtlasMap = dynamic(() => import("./AtlasMap"), { ssr: false });
type Bounds = [number, number, number, number];
type Camera = { lat: number; lng: number; zoom: number };
type Mode = "all" | "added" | "removed" | "changed";
type Series = { dates: string[]; history: Record<string, (number | null)[]> };
const labels = {
  added: "Newly listed",
  removed: "No longer listed",
  changed: "Stake changed",
};
const icons: Record<string, typeof Building2> = {
  Office: Building2,
  Retail: Store,
  Industrial: Warehouse,
  Residential: House,
};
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
const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const contains = (b: Bounds, p: Holding) =>
  p.lat >= b[1] &&
  p.lat <= b[3] &&
  [p.lng, p.lng + 360, p.lng - 360].some((v) => v >= b[0] && v <= b[2]);
function params() {
  const u = new URLSearchParams(window.location.search);
  return {
    index: Math.max(
      0,
      releases.findIndex((r) => r.date === u.get("date")),
    ),
    id: u.get("id"),
    query: u.get("q") ?? "",
    country: u.get("country") ?? "",
    sector: u.get("type") ?? "",
  };
}
export default function Atlas() {
  const [index, setIndex] = useState(-1),
    [snapshot, setSnapshot] = useState<Snapshot>(),
    [previous, setPrevious] = useState<Snapshot>(),
    [series, setSeries] = useState<Series>();
  const [country, setCountry] = useState(""),
    [sector, setSector] = useState(""),
    [query, setQuery] = useState(""),
    [share, setShare] = useState(""),
    [stake, setStake] = useState("");
  const [mode, setMode] = useState<Mode>("all"),
    [compare, setCompare] = useState(false),
    [filters, setFilters] = useState(false),
    [info, setInfo] = useState(false);
  const [selection, select] = useState<string | null>(null),
    [focus, setFocus] = useState<Camera | null>(null),
    [bounds, setBounds] = useState<Bounds | null>(null);
  const [expanded, setExpanded] = useState(false),
    [limit, setLimit] = useState(30),
    [failed, setFailed] = useState(false),
    [ready, setReady] = useState(false),
    [error, setError] = useState(""),
    [local, setLocal] = useState(false),
    [locating, setLocating] = useState(false);
  const [directory, setDirectory] = useState(false);
  const [baseline, setBaseline] = useState<number | null>(null);
  const [version, setVersion] = useState(0);
  const initialId = useRef<string | null>(null);
  const touch = useRef(0);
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
      setExpanded(!!p.id);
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
        initialId.current = null;
        select((id) => (id && s.points.some((p) => p.id === id) ? id : null));
        setError("");
      })
      .catch(() => {
        if (live) setError("Could not load " + period(r.date) + ".");
      });
    return () => {
      live = false;
    };
  }, [index, version]);
  const from = baseline ?? index + 1;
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
  const pool = mode === "all" ? snapshot?.points : delta[mode];
  const countries = useMemo(
    () => Array.from(new Set(snapshot?.points.map((p) => p.country))).sort(),
    [snapshot],
  );
  const sectors = useMemo(
    () => Array.from(new Set(snapshot?.points.map((p) => p.sector))).sort(),
    [snapshot],
  );
  const filtered = useMemo(() => {
    const tokens = normalize(query.trim()).split(/\s+/);
    return (pool ?? [])
      .filter(
        (p) =>
          (!country || country === p.country) &&
          (!sector || sector === p.sector) &&
          (!stake ||
            (stake === "full"
              ? p.ownership === 100
              : stake === "minority"
                ? p.ownership < 50
                : p.ownership >= 50 && p.ownership < 100)) &&
          (!query ||
            tokens.every((t) =>
              normalize(
                [p.address, p.country, p.partner, p.sector].join(" "),
              ).includes(t),
            )),
      )
      .sort((a, b) =>
        a.address.localeCompare(b.address, "en", { numeric: true }),
      );
  }, [pool, country, sector, stake, query]);
  const points = useMemo(
    () =>
      filtered.map((p) => ({
        id: p.id,
        name: nameOf(p),
        lat: p.lat,
        lng: p.lng,
      })),
    [filtered],
  );
  const visible = useMemo(
    () =>
      local && bounds && !failed
        ? filtered.filter((p) => contains(bounds, p))
        : filtered,
    [filtered, local, bounds, failed],
  );
  const chosen = filtered.find((p) => p.id === selection);
  const selectedDate = (mode === "removed" ? previous : snapshot)?.date;
  const active = index >= 0 && snapshot?.date === releases[index].date;
  useEffect(() => {
    if (!chosen) return;
    if (!series)
      fetch("/holdings/history.json")
        .then((r) => r.json())
        .then(setSeries)
        .catch(() => setError("History unavailable."));
  }, [chosen, series]);
  useEffect(() => {
    if (!active) return;
    const search = new URLSearchParams();
    if (index > 0 || chosen)
      search.set("date", chosen ? selectedDate! : releases[index].date);
    if (chosen) search.set("id", chosen.id);
    else {
      if (query) search.set("q", query);
      if (country) search.set("country", country);
      if (sector) search.set("type", sector);
    }
    window.history.replaceState(null, "", search.size ? "/?" + search : "/");
  }, [active, chosen, index, selectedDate, country, query, sector]);
  function clearDetail() {
    select(null);
    setFocus(null);
    setLimit(30);
    scroll.current?.scrollTo(0, 0);
  }
  function reset() {
    clearDetail();
    setDirectory(false);
    setCountry("");
    setQuery("");
    setSector("");
    setStake("");
    setLocal(false);
    setMode("all");
    setCompare(false);
    setFilters(false);
    setFocus({
      lat: 43,
      lng: -47,
      zoom: Math.max(
        0.5,
        Math.min(
          2.5,
          Math.log2(
            (document.querySelector(".canvas")?.clientWidth ?? 900) / 245,
          ),
        ),
      ),
    });
  }
  function changeDate(i: number) {
    if (i < 0 || i >= releases.length) return;
    if (i === index && mode === "all") return;
    setShare("");
    setBaseline(null);
    setPrevious(undefined);
    setIndex(i);
    setMode("all");
    metric("period_changed");
  }
  function open(id: string) {
    setShare("");
    const p = filtered.find((p) => p.id === id);
    if (p) setFocus({ lat: p.lat, lng: p.lng, zoom: 15 });
    scroll.current?.scrollTo(0, 0);
    select(id);
    setExpanded(true);
    metric("property_opened");
  }
  function near() {
    if (!navigator.geolocation) {
      setError("Location unavailable. Search by city instead.");
      return;
    }
    metric("near_me_used");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        reset();
        setLocating(false);
        setLocal(true);
        setFocus({ lat: coords.latitude, lng: coords.longitude, zoom: 10 });
        setExpanded(false);
      },
      () => {
        setLocating(false);
        setError("Location unavailable. Try a city search.");
      },
      { timeout: 8000 },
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
  const listActive = !!(
    directory ||
    country ||
    query ||
    sector ||
    stake ||
    local ||
    mode !== "all"
  );
  const ranking = useMemo(
    () =>
      countries
        .map((name) => ({
          name,
          n: filtered.filter((p) => p.country === name).length,
        }))
        .sort((a, b) => b.n - a.n),
    [countries, filtered],
  );
  const displayDate = snapshot?.date ?? releases[0].date;
  return (
    <main className="atlas">
      <header>
        <Brand />
        <nav>
          <button
            className={!compare ? "active" : ""}
            onClick={() => {
              reset();
              setExpanded(false);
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
              setExpanded(true);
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
      <div className="workspace">
        <section className="canvas" aria-label="Property map">
          {!failed && snapshot && (
            <AtlasMap
              filterKey={[country, sector, stake, query]
                .filter(Boolean)
                .join("|")}
              key={version}
              points={points}
              selected={chosen?.id ?? null}
              onSelect={open}
              onBounds={setBounds}
              onReady={() => {
                setReady(true);
                metric("map_ready");
              }}
              onError={() => {
                setFailed(true);
                setExpanded(true);
                metric("map_error");
              }}
              focus={focus}
            />
          )}
          {!ready && !failed && <div className="loading">Loading map…</div>}
          {failed && (
            <div className="loading">
              Map unavailable{" "}
              <button
                onClick={() => {
                  setFailed(false);
                  setReady(false);
                  setVersion((v) => v + 1);
                }}
              >
                Retry
              </button>
            </div>
          )}
          {!failed && (
            <div className="tools">
              <button onClick={near} disabled={locating}>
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
          <section className="timeline" aria-label="Portfolio timeline">
            <button
              disabled={index < 0 || index === releases.length - 1}
              onClick={() => changeDate(index + 1)}
              aria-label="Previous disclosure"
            >
              <ArrowLeft />
            </button>
            <div className="date">
              <span>Disclosure</span>
              <select
                aria-label="Disclosure date"
                value={Math.max(index, 0)}
                onChange={(e) => changeDate(Number(e.target.value))}
              >
                {releases.map((r, i) => (
                  <option value={i} key={r.date}>
                    {period(r.date)}
                  </option>
                ))}
              </select>
            </div>
            <div className="bars">
              {releases
                .map((r, i) => (
                  <button
                    key={r.date}
                    title={
                      period(r.date) + " · " + count(r.count) + " properties"
                    }
                    aria-label={
                      period(r.date) + " · " + count(r.count) + " properties"
                    }
                    aria-pressed={i === index}
                    onClick={() => changeDate(i)}
                  >
                    <i
                      style={{
                        height:
                          Math.max(
                            7,
                            (100 * r.count) /
                              Math.max(...releases.map((d) => d.count)),
                          ) + "%",
                      }}
                    />
                    {[0, 5, 10, releases.length - 1].includes(i) && (
                      <small>{r.date.slice(0, 4)}</small>
                    )}
                  </button>
                ))
                .reverse()}
            </div>
            <button
              disabled={index <= 0}
              onClick={() => changeDate(index - 1)}
              aria-label="Next disclosure"
            >
              <ArrowRight />
            </button>
          </section>
        </section>
        <aside className={expanded ? "expanded" : ""}>
          <button
            className="handle"
            onTouchStart={(e) => {
              touch.current = e.touches[0].clientY;
            }}
            onTouchEnd={(e) => {
              const distance = e.changedTouches[0].clientY - touch.current;
              if (Math.abs(distance) > 30) setExpanded(distance < 0);
            }}
            onClick={() => setExpanded(!expanded)}
          >
            <span />
            {expanded
              ? "View map"
              : chosen
                ? nameOf(chosen)
                : listActive
                  ? count(visible.length) + " properties"
                  : "Browse properties"}
          </button>
          {error && (
            <div role="alert">
              {error}
              <button
                onClick={() => {
                  setError("");
                  setVersion((v) => v + 1);
                }}
              >
                Retry
              </button>
            </div>
          )}
          <div className="scroll" ref={scroll}>
            {chosen && selectedDate ? (
              <>
                <div className="split">
                  <button onClick={clearDetail}>
                    <ArrowLeft />
                    Back
                  </button>
                  <button onClick={copy}>
                    {share ? <Check /> : <Share2 />}
                    {share || "Share"}
                  </button>
                </div>
                <h1>{nameOf(chosen)}</h1>
                <Facts point={chosen} date={selectedDate} />
                {series?.history[chosen.id] && (
                  <History
                    id={chosen.id}
                    onDate={changeDate}
                    dates={series.dates}
                    values={series.history[chosen.id]}
                    active={selectedDate}
                  />
                )}
              </>
            ) : (
              <>
                <div className="kicker">
                  {compare
                    ? "Portfolio changes"
                    : "Norway’s sovereign wealth fund"}
                </div>
                <h1>{compare ? "What changed?" : "Real estate holdings"}</h1>
                {compare ? (
                  <>
                    {index === releases.length - 1 ? (
                      <p>First available disclosure.</p>
                    ) : (
                      <div className="comparison">
                        <select
                          aria-label="Compare from"
                          value={from}
                          onChange={(e) => {
                            clearDetail();
                            setPrevious(undefined);
                            setMode("all");
                            setBaseline(Number(e.target.value));
                          }}
                        >
                          {releases.map(
                            (r, i) =>
                              i > index && (
                                <option key={r.date} value={i}>
                                  {period(r.date)}
                                </option>
                              ),
                          )}
                        </select>
                        <ArrowRight />
                        <select
                          aria-label="Compare to"
                          value={index}
                          onChange={(e) => changeDate(Number(e.target.value))}
                        >
                          {releases.map((r, i) => (
                            <option key={r.date} value={i}>
                              {period(r.date)}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    {previous && (
                      <>
                        <div className="deltas">
                          {(Object.keys(labels) as (keyof typeof labels)[]).map(
                            (k) => (
                              <button
                                key={k}
                                aria-pressed={mode === k}
                                onClick={() => {
                                  clearDetail();
                                  setMode(mode === k ? "all" : k);
                                }}
                              >
                                <b>{count(delta[k].length)}</b>
                                {labels[k]}
                              </button>
                            ),
                          )}
                        </div>
                        <p className="note">
                          Changes in reported holdings can include corrections.
                          They do not confirm purchases or sales.
                        </p>
                      </>
                    )}
                  </>
                ) : (
                  <div className="stats">
                    <div>
                      <b>
                        {count(snapshot?.points.length ?? releases[0].count)}
                      </b>{" "}
                      Properties
                    </div>
                    <div>
                      <b>{countries.length || "–"}</b> Countries
                    </div>
                  </div>
                )}
                {snapshot && !compare && (
                  <div className="value">
                    {country ? country + " total" : "Portfolio incl. funds"} ·
                    NOK{" "}
                    {(
                      (country
                        ? (snapshot.totals[country] ?? 0)
                        : Object.values(snapshot.totals).reduce(
                            (a, b) => a + b,
                            0,
                          )) / 1e9
                    ).toLocaleString("en-GB", { maximumFractionDigits: 2 })}
                    bn
                  </div>
                )}
                <div className="search">
                  <label>
                    <Search />
                    <input
                      aria-label="Search holdings"
                      placeholder="Search city, property or partner"
                      value={query}
                      onFocus={() => setExpanded(true)}
                      onChange={(e) => {
                        if (!query && e.target.value) metric("search_used");
                        clearDetail();
                        setQuery(e.target.value);
                        setLocal(false);
                      }}
                    />
                    {query && (
                      <button
                        aria-label="Clear search"
                        onClick={() => setQuery("")}
                      >
                        <X />
                      </button>
                    )}
                  </label>
                  <button
                    className={filters || sector || stake ? "filled" : ""}
                    aria-label="Filters"
                    aria-expanded={filters}
                    onClick={() => {
                      setFilters(!filters);
                      setExpanded(true);
                      metric("filter_used");
                    }}
                  >
                    <SlidersHorizontal />
                  </button>
                </div>
                {filters && (
                  <div className="filters">
                    <select
                      aria-label="Country"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                    >
                      <option value="">All countries</option>
                      {countries.map((c) => (
                        <option key={c} value={c}>
                          {flag(c)} {c}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Property type"
                      value={sector}
                      onChange={(e) => setSector(e.target.value)}
                    >
                      <option value="">All types</option>
                      {sectors.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                    <select
                      aria-label="Ownership"
                      value={stake}
                      onChange={(e) => setStake(e.target.value)}
                    >
                      <option value="">All stakes</option>
                      <option value="minority">Below 50%</option>
                      <option value="majority">50% to &lt;100%</option>
                      <option value="full">100%</option>
                    </select>
                  </div>
                )}
                {active && (
                  <>
                    <div className="split results">
                      <h3>
                        {listActive
                          ? count(visible.length) +
                            " " +
                            (country
                              ? flag(country) + " " + country
                              : "properties")
                          : "By country"}
                      </h3>
                      <button
                        onClick={
                          listActive
                            ? () => {
                                reset();
                                setCompare(compare);
                              }
                            : () => setLocal(true)
                        }
                      >
                        {listActive ? "Clear all" : "In map view"}
                        {listActive ? <X /> : <Layers />}
                      </button>
                    </div>
                    {!listActive ? (
                      ranking.map((r) => (
                        <button
                          className="country row"
                          key={r.name}
                          onClick={() => {
                            setCountry(r.name);
                            setExpanded(false);
                            metric("filter_used");
                          }}
                        >
                          <b>
                            <span className="flag" aria-hidden="true">
                              {flag(r.name)}
                            </span>
                            {r.name}
                          </b>
                          <span>
                            <i
                              style={{
                                width: (100 * r.n) / ranking[0].n + "%",
                              }}
                            />
                          </span>
                          {count(r.n)}
                          <ChevronRight />
                        </button>
                      ))
                    ) : (
                      <>
                        {visible.length === 0 && (
                          <p>
                            No properties match. Try a wider area or clear the
                            filters.
                          </p>
                        )}
                        {visible.slice(0, limit).map((p) => {
                          const Icon = icons[p.sector] ?? Building2;
                          const old =
                            mode === "changed"
                              ? previous?.points.find((v) => v.id === p.id)
                              : null;
                          return (
                            <button
                              className="property row"
                              key={p.id}
                              onClick={() => open(p.id)}
                            >
                              <span>
                                <Icon />
                              </span>
                              <div>
                                <b>{nameOf(p)}</b>
                                <small>
                                  {p.city} · {p.sector}
                                </small>
                              </div>
                              <strong>
                                {old && old.ownership + "% → "}
                                {p.ownership}%
                              </strong>
                            </button>
                          );
                        })}
                        {limit < visible.length && (
                          <button
                            className="primary"
                            onClick={() => setLimit(limit + 40)}
                          >
                            Show more
                          </button>
                        )}
                      </>
                    )}
                    <footer>
                      {!listActive && (
                        <button
                          onClick={() => {
                            setDirectory(true);
                            setExpanded(true);
                            scroll.current?.scrollTo(0, 0);
                          }}
                        >
                          All properties <ArrowRight />
                        </button>
                      )}
                      <a
                        href={source(displayDate)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        NBIM data <ArrowUpRight />
                      </a>
                    </footer>
                  </>
                )}
              </>
            )}
          </div>
        </aside>
      </div>
      {info && (
        <dialog
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onClose={() => setInfo(false)}
        >
          <div className="split">
            <h2>About this map</h2>
            <button aria-label="Close" onClick={() => setInfo(false)}>
              <X />
            </button>
          </div>
          <p>
            An independent explorer of unlisted real estate reported by Norges
            Bank Investment Management. It excludes fund vehicles without a
            physical location.
          </p>
          <p>
            Select a bar to explore a disclosure. Its height shows the global
            property count. Changes compare selected disclosures, which can be
            six or twelve months apart.
          </p>
          <p>
            Locations come from NBIM and may be approximate. Near me uses your
            location in this browser. OpenFreeMap serves map tiles for the area
            you view.
          </p>
          <a href={source(displayDate)}>Source · NBIM, {period(displayDate)}</a>
        </dialog>
      )}
    </main>
  );
}
