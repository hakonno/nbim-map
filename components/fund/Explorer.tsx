import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Share2,
  X,
} from "lucide-react";
import { count, period } from "@/lib/atlas";
import { bareSum } from "@/lib/finance";
import { orderedHoldings, type Order } from "@/lib/holdingOrder";
import { SortButton } from "../SortButton";
import { StakeFilter } from "./StakeFilter";
import {
  type Borrower,
  type Company,
  type Fund,
  type Lists,
  type Money,
  countriesAt,
  flagOf,
  inThe,
  indexOf,
  lentAt,
  listedAbove,
  look,
  moves,
  percent,
  place as nameOf,
  propertyCountry,
  reasonName,
  reasonsOf,
  short,
  slug,
  spoken,
  stake,
  totalAt,
} from "@/lib/fund";
import {
  BorrowerDetails,
  CompanyDetails,
  CountryDetails,
  PlantDetails,
  RefusedDetails,
  WorldDetails,
} from "./Details";
import { type Group, Tiles } from "./Tiles";
import {
  type By,
  type History,
  type List,
  type Place,
  type Step,
  addressOf,
  pageOf,
  useTop,
} from "./usePlace";
import { World } from "./World";
import { ListDate, Years } from "./Years";

/** Keep the scale stable across dates, including when all stakes exceed 3%. */
function shade(own: number, minimum: number, ceiling: number) {
  const t = Math.min(1, Math.max(0, (own - minimum) / (ceiling - minimum)));
  const a = [82, 120, 148];
  const b = [15, 47, 72];
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(" ")})`;
}
function changeLabel(value: number | undefined, currency: Money["currency"]) {
  if (value === undefined) return "–";
  return (value > 0 ? "+" : "") + bareSum(short(value), currency);
}

/** Blue where the fund owns more of the company than at New Year, red where it
 *  owns less. In points, the largest change first. */
const TURNS = [
  { above: 0.25, color: "#235a8c", ink: "#fff" },
  { above: 0.05, color: "#78a4c8", ink: "#122d48" },
  { above: -0.05, color: "#cbd6de", ink: "#122d48" },
  { above: -0.25, color: "#e0917f", ink: "#122d48" },
  { above: -Infinity, color: "#b4372f", ink: "#fff" },
];
/** What the fund does not own has no colour of its own. */
const REFUSED = { color: "#fff", ink: "#122d48" };
/** For tiles without room for the whole name. */
const brief: Record<string, string> = {
  "Basic Materials": "Materials",
  "Consumer Discretionary": "Discretionary",
  "Consumer Staples": "Staples",
  Financials: "Finance",
  "Health Care": "Health",
  Industrials: "Industry",
  Technology: "Tech",
  Telecommunications: "Telecoms",
  "Arms sales": "Arms",
  "Cluster munitions": "Cluster",
  "Military sales": "Military",
  "Nuclear weapons": "Nuclear",
  "Other ethical norms": "Other",
  "War and conflict": "War",
  "Grand Pharmaceutical Group": "Grand Pharma",
  "Freeport-McMoRan": "Freeport",
  AE: "UAE",
  GB: "UK",
  US: "US",
};
const companyLists: [List | "", string][] = [
  ["", "All holdings"],
  ["up", "Stake up"],
  ["down", "Stake down"],
  ["new", "New in 2026"],
  ["out", "Shut out"],
];
const views: Record<"equities" | "bonds", [By, string][]> = {
  equities: [
    ["sector", "Sector"],
    ["country", "Country"],
    ["map", "Map"],
  ],
  bonds: [
    ["map", "Map"],
    ["kind", "Type"],
  ],
};
/** The ways to divide what is on the canvas. One country has no countries in
 *  it, and its loans have no address, so they only go by type. */
const viewsOf = (tab: "equities" | "bonds", cc: string) =>
  !cc
    ? views[tab]
    : tab === "equities"
      ? views.equities.filter(([k]) => k !== "country")
      : [];
/** Whether the page is about what the fund does not own. */
const isOut = ({ tab, list, open }: Place) =>
  tab === "equities" && (list === "out" || open?.type === "refused");
/** Whether the site's real map is the canvas. Bonds have a drawn one. */
export const usesMap = (p: Place) =>
  (p.tab === "overview" && !!(p.cc || p.open || p.by === "map")) ||
  (p.tab === "equities" && p.by === "map" && !isOut(p));

/** Whether the map holds wind and solar alone, as on the pages about them. A
 *  wind farm chosen on a map keeps its neighbours. */
export const onlyPower = ({ open, cc, by }: Place) =>
  open?.type === "plant" && (open.id === "all" || !(cc || by === "map"));

export type Shown = { companies: boolean; buildings: boolean; power: boolean };
/** What there is to show on the map of one country, or of the world. */
export const layersIn = (fund: Fund, cc: string): Shown => ({
  companies:
    !cc || fund.companies.some((c) => c.cc === cc && fund.offices[c.id]),
  buildings: !cc || fund.buildings.some((b) => b.cc === cc),
  power: !cc || fund.power.some((p) => p.cc === cc && p.lat !== null),
});
/** What the reader left on. A map with one thing on it has no buttons, so that
 *  one is always there. */
export function layersOn(fund: Fund, cc: string, shown: Shown): Shown {
  const all = layersIn(fund, cc);
  return Object.values(all).filter(Boolean).length > 1 ? shown : all;
}

export function Explorer({
  fund,
  place,
  step,
  note,
  go,
  back,
  up,
  lists,
  history,
  asked,
  waiting,
  setAt,
  money,
  shown,
  setShown,
  showProperties,
  phone,
  narrow,
}: {
  fund: Fund;
  place: Place;
  step: Step;
  note: (more: Partial<Step>) => void;
  go: (next: Partial<Place>) => void;
  back: () => void;
  /** Where Back leads for a reader whose first page this is. */
  up?: string;
  /** What is on screen. Until the list of another date arrives, the one before. */
  lists: Lists;
  /** The company or borrower that is open, through the years. */
  history: History;
  /** The date the reader has chosen. */
  asked: number;
  /** What to say while its list is on the way, or did not arrive. */
  waiting: ReactNode;
  setAt: (at: number) => void;
  money: Money;
  /** What the map shows on a country page. */
  shown: Shown;
  setShown: (shown: Shown) => void;
  showProperties: (country?: string) => void;
  phone: boolean;
  /** Also a small window on a computer. */
  narrow: boolean;
}) {
  const { tab, cc, open, minStake } = place;
  const { at, companies, borrowers } = lists;
  const bonds = tab === "bonds";
  const ceiling = minStake >= 10 ? 30 : minStake >= 1 ? 10 : 3;
  const out = isOut(place);
  // Loans have no address, so in one country they are tiles. The drawn map is
  // for finding the way between countries.
  const by: By = bonds
    ? cc || place.by === "kind"
      ? "kind"
      : "map"
    : !place.by || (cc && place.by === "country")
      ? "sector"
      : place.by;
  const now = at === fund.last;
  // Earlier snapshots contain only the values on that date.
  const compareBonds = bonds && now;
  const byChange = place.sort === "change" || place.sort === "change-asc";
  const sort = tab === "overview" || (byChange && !compareBonds) ? "" : place.sort;
  const change = byChange && compareBonds ? money.change : undefined;
  const reasons = useMemo(() => reasonsOf(fund).map(([key]) => key), [fund]);
  const names = out
    ? reasons.map(reasonName)
    : bonds
      ? fund.kinds
      : fund.sectors;
  const group = out
    ? reasons.indexOf(place.group)
    : indexOf(names, place.group);
  const setGroup = (i: number) =>
    go({
      group: i < 0 ? "" : out ? reasons[i] : slug(names[i]),
      open: null,
      ...(out && { list: "out" }),
    });
  const [shared, setShared] = useState("");
  const clearShare = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(clearShare.current), []);
  const [over, setOver] = useState<string | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  // On phones the whole page scrolls, on a wide screen only the panel.
  useTop(() => (phone ? root : panel).current, step.depth, pageOf(place));
  const limit = step.rows ?? 40;

  const changed = useMemo(() => moves(fund), [fund]);
  // The lists of changes only exist for the newest date.
  const since = now && !bonds ? place.list : "";
  const turned = since === "up" || since === "down";
  // The two change lists start in percentage-point order, the rest by value.
  const defaultOrder = turned ? "" : "value";
  const order = sort || defaultOrder;
  const sortBy = (next: Order) => go({ sort: next === defaultOrder ? "" : next });
  const here = <T extends { cc: string }>(list: T[]) =>
    cc ? list.filter((x) => x.cc === cc) : list;

  /** Shut out, the latest first. The Norwegian ones are examples, so they are not listed. */
  const refused = useMemo(
    () =>
      [...fund.refused.values()]
        .filter(
          (r) =>
            r.date &&
            (!cc || r.cc === cc) &&
            (group < 0 || r.reasons.includes(reasons[group])),
        )
        .sort(
          (a, b) =>
            b.date.localeCompare(a.date) || a.name.localeCompare(b.name),
        ),
    [fund, reasons, group, cc],
  );

  // The same things as tiles. Sums include what is too small for a tile.
  const keyOf = useCallback(
    (x: Company | Borrower) =>
      by === "country" ? x.cc : String("sector" in x ? x.sector : x.kind),
    [by],
  );
  const all: Group[] = useMemo(() => {
    if (out)
      return [...Map.groupBy(refused, (r) => reasons[group] ?? r.why)].map(
        ([why, rows]) => ({
          key: String(reasons.indexOf(why)),
          name: reasonName(why),
          brief: brief[reasonName(why)],
          value: rows.length,
          n: rows.length,
          tiles: rows.map((r) => ({
            id: r.id,
            name: r.name,
            brief: brief[r.name],
            value: 1,
            ...REFUSED,
            text: r.date.slice(0, 4),
            note: reasonName(why),
          })),
        }),
      );
    // A wide screen shows every company in the colour of its change. A phone has
    // no room for that, so it shows the ones on the list.
    const rows = bonds
      ? borrowers
      : since === "new"
        ? changed.fresh
        : phone && turned
          ? changed[since]
          : companies;
    const inside = rows.filter(
      (x) =>
        x.value > 0 &&
        (!minStake || ("own" in x && x.own >= minStake)) &&
        (!cc || x.cc === cc) &&
        (group < 0 || ("sector" in x ? x.sector : x.kind) === group),
    );
    const countries = by === "country";
    const sums = countries
      ? fund.byCountry
      : bonds
        ? fund.byKind
        : fund.bySector;
    const complete =
      !minStake && !cc && group < 0 && (rows === companies || rows === borrowers);
    const grouped = Map.groupBy(inside, keyOf);
    return [...grouped].map(([k, items]) => {
      const drawn = items.reduce((s, x) => s + x.value, 0);
      const [value, n] = complete && sums[k] ? sums[k][at] : [drawn, 0];
      const name = countries
        ? nameOf(k)
        : (bonds ? fund.kinds : fund.sectors)[+k];
      return {
        key: k,
        name,
        brief: countries ? (brief[k] ?? k) : brief[name],
        // What is below zero on some old lists has no tile, but counts here.
        value: Math.max(value, drawn),
        net: value,
        n: Math.max(n, items.length),
        tiles: items.slice(0, 160).map((x) => {
          const own = "own" in x ? x.own : 0;
          const before = own && "ownBefore" in x ? x.ownBefore : 0;
          const turn = turned && before > 0 && TURNS.find((t) => own - before > t.above);
          return {
            id: x.id,
            name: x.short,
            // A country by its code, a company by its ticker.
            brief:
              x.short === nameOf(x.cc)
                ? (brief[x.cc] ?? x.cc)
                : spoken(
                    "ticker" in x ? x.ticker : fund.named.get(x.short)?.ticker,
                  ),
            value: x.value,
            color: bonds ? "#e2b668" : turn ? turn.color : shade(own, minStake, ceiling),
            stake: minStake && own ? stake(own) : undefined,
            ink: bonds ? look.fi.ink : turn ? turn.ink : "#fff",
            note: bonds
              ? nameOf(x.cc)
              : turn && before
                ? `${stake(own)}, was ${stake(before)} on 31 December`
                : own
                  ? `${stake(own)} of the company`
                  : undefined,
          };
        }),
      };
    });
  }, [
    fund,
    bonds,
    out,
    refused,
    reasons,
    borrowers,
    companies,
    changed,
    since,
    turned,
    by,
    keyOf,
    cc,
    minStake,
    ceiling,
    group,
    at,
    phone,
  ]);
  // The small ones that share a tile have the canvas to themselves when the
  // reader chooses them.
  const { after } = place;
  const others = useMemo(
    () =>
      all
        .filter((g) => after && g.value > 0)
        .sort((a, b) => b.value - a.value)
        .slice(after),
    [all, after],
  );
  const groups = others.length ? others : all;

  const candidates: (Company | Borrower)[] = useMemo(() => {
    const source = bonds
      ? borrowers
      : since === "up"
        ? changed.up
        : since === "down"
          ? changed.down
          : since === "new"
            ? changed.fresh
            : companies;
    const some = others.length && new Set(others.map((g) => g.key));
    return source.filter(
      (x) =>
        (!cc || x.cc === cc) &&
        (group < 0 || ("sector" in x ? x.sector : x.kind) === group) &&
        (!some || some.has(keyOf(x))),
    );
  }, [bonds, borrowers, companies, changed, since, others, keyOf, group, cc]);
  const list = useMemo(() => {
    const matches = minStake
      ? candidates.filter((x) => "own" in x && x.own >= minStake)
      : candidates;
    return orderedHoldings(matches, sort, change);
  }, [candidates, minStake, sort, change]);
  /** Where the loans of the type the reader has chosen are. */
  const lent = useMemo(() => {
    if (!bonds || group < 0) return;
    const sums: Record<string, number> = {};
    for (const x of candidates) sums[x.cc] = (sums[x.cc] ?? 0) + x.value;
    return sums;
  }, [bonds, group, candidates]);

  // What the year control measures: the country, the sector or all of it. A
  // phone has no room for the name, which stands right above or below.
  const series = useMemo(() => {
    const over = (value: (i: number) => number, label: string) => ({
      values: fund.points.map((_, i) => value(i)),
      label: narrow && (cc || group >= 0) ? "here" : label,
    });
    if (tab === "overview")
      return cc
        ? over(
            (i) => countriesAt(fund, i).find((t) => t.cc === cc)?.total ?? 0,
            `in ${inThe(cc)}`,
          )
        : over((i) => totalAt(fund, i), "in all");
    const word = bonds ? "bonds" : "shares";
    const country = (bonds ? fund.bondsByCountry : fund.byCountry)[cc];
    if (cc)
      return over((i) => country?.[i][0] ?? 0, `in ${word} in ${inThe(cc)}`);
    const one = group >= 0 && (bonds ? fund.byKind : fund.bySector)[group];
    if (one)
      return over(
        (i) => one[i][0],
        `· ${bonds ? fund.kinds[group] : fund.sectors[group]}`,
      );
    return over(
      (i) => (bonds ? lentAt(fund, i) : fund.fund.eq[i]),
      `in ${word}`,
    );
  }, [fund, tab, cc, bonds, group, narrow]);

  const onMap = usesMap(place);
  const amount = useCallback(
    (v: number) =>
      out
        ? `${count(v)} ${v === 1 ? "company" : "companies"}`
        : money.bare(v, at),
    [out, money, at],
  );
  const openRow = (id: string) =>
    go({
      open: { type: out ? "refused" : bonds ? "borrower" : "company", id },
    });
  async function share() {
    let answer = "Link copied";
    try {
      // A quick scrub may still be settling the address bar.
      await navigator.clipboard.writeText(new URL(addressOf(place), location.origin).href);
    } catch {
      answer = "Copy the URL in your address bar";
    }
    setShared(answer);
    clearTimeout(clearShare.current);
    clearShare.current = setTimeout(() => setShared(""), 2500);
  }
  // On a phone the list is a long way below the tiles.
  function toList() {
    const list = panel.current!.querySelector<HTMLElement>(
      ".chips, .orders, .holding.head",
    )!;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.scrollIntoView({ behavior: still ? "auto" : "smooth" });
    list.tabIndex = -1;
    list.focus({ preventScroll: true });
  }
  /** Leads to the first one in the list that has no tile. */
  function toRow(n: number) {
    // A tile index only identifies a list row in the original value order.
    if (turned || sort) return toList();
    note({ rows: Math.max(limit, n + 40) });
    requestAnimationFrame(() => {
      const row =
        panel.current!.querySelectorAll<HTMLElement>(".row.holding")[n];
      row?.scrollIntoView({ block: "center" });
      row?.focus({ preventScroll: true });
    });
  }
  // How much of the value the map of head offices has a place for.
  const placed = useMemo(() => {
    const sum = (rows: Company[]) => rows.reduce((s, c) => s + c.value, 0);
    const all = companies.filter(
      (c) => (!cc || c.cc === cc) && (group < 0 || c.sector === group) && c.own >= minStake,
    );
    return percent(
      (100 * sum(all.filter((c) => fund.offices[c.id]))) / (sum(all) || 1),
      0,
    );
  }, [companies, fund, group, cc, minStake]);
  const common = { fund, lists, at: asked, setAt, money, go, showProperties };
  const homes = fund.buildings.filter((b) => b.cc === cc).length;
  const filtered = !!cc || group >= 0 || others.length > 0;
  const layers = layersIn(fund, cc);
  // A phone has no room for names inside eleven groups. It shows the groups
  // first, and the names in the one the reader chooses.
  const flat = phone && groups.length > 1;
  const kind = out
    ? "reasons"
    : by === "country"
      ? "countries"
      : bonds
        ? "types"
        : "sectors";
  const rest = `${others.length} other ${kind}`;
  const rows = out ? refused.length : list.length;
  const noStakes = !!minStake && !rows && candidates.length > 0;
  const listDate = out ? fund.excludedOn : fund.points[at];
  // Why the canvas is empty, for a country or a sector the reader has chosen.
  const within = cc && ` in ${inThe(cc)}`;
  const empty = out
    ? `No company${within} is shut out${group >= 0 ? " for that reason" : ""}.`
    : since
      ? `No such change${within} since 31 December.`
      : !bonds && group >= 0 && fund.points[at] < "2021"
        ? "The fund’s lists used other sectors before 2021."
        : `The fund ${now ? "has" : "had"} no ${bonds ? "bonds" : "shares"}${group >= 0 ? " of this kind" : ""}${within} on ${period(fund.points[at])}.`;
  function introduction() {
    if (out)
      return `${fund.excluded.length} companies are shut out, for what they make or how they act. New decisions have been on hold since November 2025, while the rules are reviewed. Those from 2026 were made before that. Norwegian companies are left out too.`;
    if (bonds)
      return `Bonds are loans to governments, public agencies and companies. These are worth ${money.text(lentAt(fund, at), at)}. The official total, ${money.text(fund.fund.fi[at], at)}, includes cash and derivatives, which can be negative.`;
    if (onMap)
      return `Head offices, sized by what the fund’s shares are worth. Neighbours share a circle. The map holds ${placed} of the value. Most offices are placed by town, not by street.`;
    if (turned)
      return `What the fund owns a ${since === "up" ? "larger" : "smaller"} part of than on 31 December${sort ? "" : ", the largest change first"}. The list has holdings above ${listedAbove(money)}.${phone ? "" : " Blue tiles show increases and red tiles show decreases."}`;
    if (since === "new")
      return "Companies that have come onto the list since 31 December.";
    const first = list[0];
    if (order === "stake" && first && "own" in first && first.own)
      return `The fund held ${stake(first.own)} of ${first.short} on ${period(listDate)}. Tile size shows market value.`;
    if (minStake)
      return `Only companies where the fund held at least ${minStake}% are shown. The timeline includes all stakes.`;
    return `The fund ${now ? "owns" : "owned"} a small part of ${count(fund.counts[at])} companies${now ? ", almost 1.5% of all listed shares in the world" : ""}.`;
  }
  const choices = tab === "bonds" || tab === "equities" ? viewsOf(tab, cc) : [];
  return (
    <div
      className="explorer"
      ref={root}
      data-map={onMap || undefined}
      data-out={out || undefined}
      data-compare-bonds={compareBonds || undefined}
      data-page={open || tab === "overview" || undefined}
      data-late={waiting ? "" : undefined}
    >
      <aside>
        {(open || tab === "overview") && (
          <div className="sheet-nav">
            <button onClick={back}>
              <ArrowLeft /> <span>{up ?? "Back"}</span>
            </button>
            {phone &&
              !onMap &&
              (open?.type === "company" || open?.type === "borrower") && (
                <ListDate fund={fund} at={asked} choose={setAt} />
              )}
            <span role="status" className="share-answer">{shared}</span>
            <button onClick={share}>
              {shared === "Link copied" ? <Check /> : <Share2 />}
              <span>Share</span>
            </button>
          </div>
        )}
        <div className="scroll" ref={panel}>
          {phone && !onMap && open && waiting && <p role="status">{waiting}</p>}
          {open?.type === "company" ? (
            <CompanyDetails
              {...common}
              id={open.id}
              history={history}
              onMap={() =>
                go({ by: "map", tab: tab === "overview" ? tab : "equities" })
              }
            />
          ) : open?.type === "borrower" ? (
            <BorrowerDetails {...common} id={open.id} history={history} />
          ) : open?.type === "refused" ? (
            <RefusedDetails {...common} id={open.id} history={history} />
          ) : open?.type === "plant" ? (
            <PlantDetails {...common} id={open.id} cc={cc} sort={place.sort} />
          ) : tab === "overview" && !cc ? (
            <WorldDetails {...common} />
          ) : tab === "overview" ? (
            <CountryDetails
              {...common}
              cc={cc}
              companies={here(companies)}
              borrowers={here(borrowers)}
            />
          ) : (
            <>
              <span className="kicker">Norway’s oil fund</span>
              <h1>
                {out
                  ? "What it refuses to own"
                  : bonds
                    ? look.fi.name
                    : look.eq.name}
                {cc && <small> in {inThe(cc)}</small>}
              </h1>
              {!cc && <p className="intro">{introduction()}</p>}
              {filtered && (
                <div className="chips">
                  {cc && (
                    <button className="in" onClick={() => go({ cc: "" })}>
                      {flagOf(cc)} {nameOf(cc)} <X aria-label="Remove" />
                    </button>
                  )}
                  {group >= 0 && (
                    <button onClick={() => setGroup(-1)}>
                      {names[group]} <X aria-label="Remove" />
                    </button>
                  )}
                  {others.length > 0 && (
                    <button onClick={() => go({ after: 0 })}>
                      {rest} <X aria-label="Remove" />
                    </button>
                  )}
                </div>
              )}
              {!bonds && now && (
                <div
                  className="orders"
                  role="group"
                  aria-label="Which companies"
                >
                  {companyLists.map(([k, label]) => (
                    <button
                      key={k}
                      aria-pressed={k === place.list}
                      onClick={() =>
                        // The shut out go by reason and not by sector.
                        go({
                          list: k,
                          sort: "",
                          ...(out !== (k === "out") && { group: "" }),
                        })
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
              {bonds && (
                <div
                  className="orders"
                  role="group"
                  aria-label="Type of borrower"
                >
                  {["All", ...fund.kinds].map((k, i) => (
                    <button
                      key={k}
                      aria-pressed={group === i - 1}
                      onClick={() => setGroup(i - 1)}
                    >
                      {k}
                    </button>
                  ))}
                </div>
              )}
              {compareBonds && (
                <p className="change-note">
                  Change in value since {period(fund.points[at - 1])} includes
                  price and currency movements. A dash means no match.
                </p>
              )}
              <div className="holding head">
                <div className="holding-summary">
                  <span role="status">
                    {count(rows)}{" "}
                    {
                      (bonds
                        ? ["borrower", "borrowers"]
                        : ["company", "companies"])[+(rows !== 1)]
                    }
                    {" · "}
                    <time dateTime={listDate}>{period(listDate)}</time>
                  </span>
                  {!bonds && !out && (
                    <StakeFilter
                      rows={candidates}
                      minimum={minStake}
                      onChange={(value) => go({ minStake: value })}
                    />
                  )}
                  {out && <span>Shut out</span>}
                </div>
                {!out && (
                  <div
                    className="holding"
                    role="group"
                    aria-label="Sort holdings"
                  >
                    <SortButton column="name" order={order} onSort={sortBy}>
                      {bonds ? "Borrower" : "Company"}
                    </SortButton>
                    {!bonds && (
                      <SortButton column="stake" order={order} onSort={sortBy}>
                        Stake
                      </SortButton>
                    )}
                    {compareBonds && (
                      <SortButton column="change" order={order} onSort={sortBy}>
                        Change
                      </SortButton>
                    )}
                    <SortButton column="value" order={order} onSort={sortBy}>
                      {`Value (${money.currency})`}
                    </SortButton>
                  </div>
                )}
              </div>
              {noStakes && !waiting && (
                <p className="no-stakes">
                  No reported stake reaches {minStake}% in this selection.
                  <button onClick={() => go({ minStake: 0 })}>
                    Show all stakes
                  </button>
                </p>
              )}
              {out
                ? refused.slice(0, limit).map((r) => (
                    <button
                      className="row holding"
                      key={r.id}
                      onClick={() => openRow(r.id)}
                    >
                      <span>
                        <b>{r.name}</b>
                        <small>{r.reasons.map(reasonName).join(" · ")}</small>
                      </span>
                      <strong>{r.date.slice(0, 4)}</strong>
                    </button>
                  ))
                : list.slice(0, limit).map((x) => (
                    <button
                      className="row holding"
                      key={x.id}
                      onClick={() => openRow(x.id)}
                    >
                      <span>
                        <b>{x.short}</b>
                        <small>
                          {flagOf(x.cc)}{" "}
                          {"sector" in x
                            ? place.list && now && x.ownBefore
                              ? `was ${stake(x.ownBefore)} on 31 December`
                              : fund.sectors[x.sector]
                            : fund.kinds[x.kind]}
                        </small>
                      </span>
                      {"own" in x && (
                        <span
                          className={
                            order === "stake" || order === "stake-asc"
                              ? "sorted-metric"
                              : undefined
                          }
                        >
                          {stake(x.own)}
                        </span>
                      )}
                      {compareBonds && (
                        <span
                          className={byChange ? "sorted-metric" : undefined}
                        >
                          {changeLabel(money.change(x), money.currency)}
                        </span>
                      )}
                      <strong>{money.bare(x.value, at)}</strong>
                    </button>
                  ))}
              {rows > limit && (
                <button
                  className="more"
                  onClick={() => note({ rows: limit + 80 })}
                >
                  Show more
                </button>
              )}
              {out && (
                <div className="actions">
                  <a
                    href="https://www.nbim.no/en/responsible-investment/exclusion-of-companies/"
                    target="_blank"
                    rel="noreferrer"
                  >
                    The list on nbim.no <ExternalLink />
                  </a>
                </div>
              )}
              {propertyCountry[cc] && fund.re[cc]?.[at] > 0 && (
                <button
                  className="crosslink"
                  onClick={() => showProperties(propertyCountry[cc])}
                >
                  <Building2 />
                  <span>
                    {/* The number is that of the newest list. */}
                    <b>
                      {!now
                        ? "Properties"
                        : homes === 1
                          ? "One property"
                          : `${count(homes)} properties`}
                    </b>{" "}
                    in {inThe(cc)}
                    <small>See them on the map</small>
                  </span>
                  <ChevronRight />
                </button>
              )}
            </>
          )}
        </div>
      </aside>
      <section
        className="stage"
        aria-label={
          onMap
            ? "What the map shows"
            : out
              ? "Companies by reason"
              : "The holdings to scale"
        }
      >
        {tab !== "overview"
          ? (cc || !out) && (
              <div className="basemap">
                {cc && (
                  <button className="in" onClick={() => go({ cc: "" })}>
                    <span aria-hidden>{flagOf(cc)}</span>
                    <b>{phone ? (brief[cc] ?? nameOf(cc)) : nameOf(cc)}</b>
                    <X aria-label="Show all countries" />
                  </button>
                )}
                {!out && choices.length > 0 && (
                  <div role="group" aria-label="Show by">
                    {choices.map(([k, label]) => (
                      <button
                        key={k}
                        aria-pressed={by === k}
                        onClick={() => go({ by: k })}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )
          : !onlyPower(place) &&
            Object.values(layers).filter(Boolean).length > 1 && (
              <div
                className="basemap layers"
                role="group"
                aria-label="On the map"
              >
                {(
                  [
                    ["companies", "Head offices", look.eq.color],
                    ["buildings", "Properties", look.re.color],
                    ["power", "Wind and solar", look.ri.color],
                  ] as const
                )
                  .filter(([k]) => layers[k])
                  .map(([k, label, color]) => (
                    <button
                      key={k}
                      aria-pressed={shown[k]}
                      onClick={() => setShown({ ...shown, [k]: !shown[k] })}
                    >
                      <i style={{ background: color }} /> {label}
                    </button>
                  ))}
              </div>
            )}
        {phone && tab !== "overview" && !out && (
          <button className="to-list" onClick={toList}>
            View list <ChevronDown aria-hidden />
          </button>
        )}
        {!onMap && bonds && by === "map" && (
          <World
            fund={fund}
            at={at}
            part="fi"
            only={lent}
            money={money}
            over={over}
            onOver={setOver}
            onOpen={(c) => go({ cc: c, open: null, by: "" })}
          />
        )}
        {!onMap && (out || !(bonds && by === "map")) && (
          <>
            {!bonds && !out && !flat && (
              <div
                className="scale"
                data-steps={turned || undefined}
                aria-hidden
              >
                <span>
                  {turned ? (
                    <>
                      Change in stake <em>since 31 December</em>
                    </>
                  ) : (
                    "Fund’s stake"
                  )}
                </span>
                <small>{turned ? "−0.25" : `${minStake}%`}</small>
                {turned ? (
                  TURNS.map((t) => (
                    <i key={t.color} style={{ background: t.color }} />
                  )).reverse()
                ) : (
                  <i />
                )}
                <small>{turned ? "+0.25 points" : `${ceiling}%+`}</small>
              </div>
            )}
            <Tiles
              groups={groups}
              kind={kind}
              flat={
                flat
                  ? out
                    ? REFUSED.color
                    : bonds
                      ? "#e2b668"
                      : since === "down"
                        ? TURNS[4].color
                        : look.eq.color
                  : undefined
              }
              ink={out ? REFUSED.ink : bonds ? look.fi.ink : "#fff"}
              soft={bonds ? "#f0dfbf" : turned || out ? undefined : "#a9bac7"}
              up={
                others.length || (groups.length === 1 && group >= 0)
                  ? `All ${kind}`
                  : undefined
              }
              title={others.length ? rest : undefined}
              selected={open?.id}
              amount={amount}
              onOpen={openRow}
              onGroup={(k) =>
                by === "country" ? go({ cc: k, open: null }) : setGroup(+k)
              }
              onUp={() => (others.length ? go({ after: 0 }) : setGroup(-1))}
              onOthers={(n) => go({ after: after + n, open: null })}
              onMore={toRow}
            />
          </>
        )}
        {!rows && !waiting && tab !== "overview" && !open && (
          <div className="nothing">
            <p>{noStakes ? `No stake of ${minStake}% or more here.` : empty}</p>
            {noStakes && (
              <button onClick={() => go({ minStake: 0 })}>Clear minimum stake</button>
            )}
            {cc && (
              <>
                <button onClick={() => go({ cc: "" })}>All countries</button>
                <button onClick={() => go({ tab: "overview", cc, open: null })}>
                  {flagOf(cc)} {nameOf(cc)}
                </button>
              </>
            )}
            {group >= 0 && (
              <button onClick={() => setGroup(-1)}>All {kind}</button>
            )}
          </div>
        )}
        {waiting && (
          <p className="late" role="status">
            {waiting}
          </p>
        )}
        {open?.type !== "plant" && !out && (
          <Years
            fund={fund}
            at={asked}
            setAt={setAt}
            money={money}
            value={(i) => series.values[i]}
            label={minStake ? "· all stakes" : series.label}
            busy={!!waiting}
          />
        )}
      </section>
    </div>
  );
}
