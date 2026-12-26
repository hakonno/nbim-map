import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  type Fund,
  type Lists,
  type Past,
  inThe,
  listsNow,
  loadFund,
  loadLists,
  loadPast,
  place as nameOf,
} from "@/lib/fund";
import { minima, orders, type Order } from "@/lib/holdingOrder";
import { propertyKeys } from "@/lib/link";

export type Tab = "overview" | "equities" | "bonds" | "property";
/** How the canvas is divided, or the map with the head offices. */
export type By = "sector" | "country" | "kind" | "map";
/** Optional subset of companies on the latest disclosure. */
export type List = "up" | "down" | "new" | "out";
export type Open = {
  type: "company" | "borrower" | "plant" | "refused";
  id: string;
};
/** Where the reader is. Everything here is in the address, so it can be shared. */
export type Place = {
  tab: Tab;
  /** ISO code of the country in focus, or "" for the world. */
  cc: string;
  open: Open | null;
  by: By | "";
  list: List | "";
  /** An empty sort keeps the default order for the current list. */
  sort: Order | "";
  minStake: number;
  /** Sector, type of borrower or reason in focus: "health-care", or "". */
  group: string;
  /** How many of the largest groups are left out, to see the "others" alone. */
  after: number;
  /** The date of the list on screen, or "" for the newest. */
  date: string;
};
export const home: Place = {
  tab: "overview",
  cc: "",
  open: null,
  by: "",
  list: "",
  sort: "",
  minStake: 0,
  group: "",
  after: 0,
  date: "",
};
const tabs: Tab[] = ["overview", "equities", "bonds", "property"];
const keys = {
  company: "co",
  borrower: "bo",
  plant: "re",
  refused: "no",
} as const;

const equityOrders = [...orders.name, ...orders.stake, ...orders.value];
const bondOrders = [...orders.name, ...orders.change, ...orders.value];

export function readPlace(search: string): Place {
  const u = new URLSearchParams(search);
  const tab = tabs.find((t) => t === u.get("tab"));
  const type = (["company", "borrower", "plant", "refused"] as const).find(
    (t) => u.get(keys[t]),
  );
  const list =
    (["up", "down", "new", "out"] as const).find((l) => l === u.get("list")) ??
    "";
  // There is only one list of what is shut out, and it has no map.
  const excluded = tab === "equities" && (list === "out" || type === "refused");
  if (excluded)
    for (const key of ["by", "y"]) u.delete(key);
  // The view that each part starts with goes without saying.
  if (u.get("by") === (tab === "bonds" ? "map" : "sector")) u.delete("by");
  // Wind farms are only known from the newest list.
  if (type === "plant") u.delete("y");
  const equities = tab === "equities" && !excluded;
  const sort = u.get("sort");
  const allowed = type === "plant"
    ? orders.stake
    : equities
      ? equityOrders
      : tab === "bonds"
        ? bondOrders
        : [];
  return {
    tab:
      tab ?? (propertyKeys.some((key) => u.has(key)) ? "property" : "overview"),
    cc: /^[A-Z]{2,3}$/.test(u.get("cc") ?? "") ? u.get("cc")! : "",
    open: type ? { type, id: u.get(keys[type])! } : null,
    by:
      (["sector", "country", "kind", "map"] as const).find(
        (b) => b === u.get("by"),
      ) ?? "",
    list,
    sort: allowed.find((key) => key === sort) ?? "",
    minStake: equities
      ? minima.find((n) => String(n) === u.get("minStake")) ?? 0
      : 0,
    group: u.get("in") ?? "",
    after: Math.max(0, parseInt(u.get("after") ?? "") || 0),
    date: u.get("y") ?? "",
  };
}
export function addressOf(p: Place) {
  const u = new URLSearchParams();
  if (p.tab !== "overview") u.set("tab", p.tab);
  if (p.tab !== "property") {
    if (p.cc) u.set("cc", p.cc);
    if (p.open) u.set(keys[p.open.type], p.open.id);
    if (p.by) u.set("by", p.by);
    if (p.list) u.set("list", p.list);
    if (p.group) u.set("in", p.group);
    if (p.after) u.set("after", String(p.after));
    if (p.date) u.set("y", p.date);
    if (p.sort) u.set("sort", p.sort);
    if (p.minStake) u.set("minStake", String(p.minStake));
  }
  return u.size ? "/?" + u : "/";
}

/** What decides which groups there are. */
const DIVIDES = ["tab", "cc", "by", "list", "group", "minStake"] as const;

/** What the view is called in the browser's tab and history. */
export function titleOf(
  { tab, cc, open, by, list }: Place,
  fund?: Fund,
  /** Of a company or borrower that is only on an earlier list. */
  before = "",
) {
  const within = cc && ` in ${inThe(cc)}`;
  if (open?.type === "company")
    return fund?.company.get(open.id)?.short ?? before;
  if (open?.type === "borrower")
    return `Bonds from ${fund?.borrower.get(open.id)?.short ?? (before || "one borrower")}`;
  if (open?.type === "refused")
    return fund?.refused.get(open.id)?.name ?? "Not owned";
  if (open) return fund?.power[+open.id]?.name ?? "Renewables" + within;
  if (tab === "equities" && list === "out")
    return "What the fund refuses to own" + within;
  if (tab === "equities") return "Equities" + within;
  if (tab === "bonds") return "Bonds" + within;
  if (tab === "property") return "Real estate";
  return cc ? nameOf(cc) : by === "map" ? "All countries" : "";
}

/** Which list or page the panel shows, on any date and beside any canvas. */
export const pageOf = ({ tab, cc, list, group, after, open }: Place) =>
  [tab, cc, list, group, after, open?.type, open?.id].join();

/** Changes of one kind that come one after the other: dates, letters in a
 *  search, buildings chosen on the map or beside another. They are one page. */
export type Run = "date" | "words" | "building" | "near";
/** What the browser keeps with each page, so that it holds after Forward and a
 *  reload too. */
export type Step = {
  /** How many pages of this site lie before this one. */
  depth: number;
  /** The kind of change that led here, and the address before the first one. */
  run?: Run;
  from?: string;
  /** How much of a long list is open. */
  rows?: number;
  /** What the property part shows beside what is in the address, as JSON. */
  view?: string;
  /** The country the reader came from, where it has no properties. */
  without?: string;
  /** The requested date is earlier than the first property disclosure. */
  beforeProperties?: boolean;
};
export const stepNow = (): Step => {
  const { depth, run, from, rows, view, without, beforeProperties } =
    window.history.state ?? {};
  return { depth: depth ?? 0, run, from, rows, view, without, beforeProperties };
};
const here = () => window.location.pathname + window.location.search;
/** How far down the reader was on each page, by the number of pages before it. */
const tops = new Map<number, number>();

/** Scrolls to a place, and again while what is on its way makes the page longer. */
function scrollBack(el: HTMLElement, top: number) {
  el.scrollTo(0, top);
  const watch = new ResizeObserver(() => {
    if (el.scrollTop < top - 1) el.scrollTo(0, top);
  });
  const stop = () => watch.disconnect();
  if (el.scrollTop >= top - 1) return stop;
  for (const child of el.children) watch.observe(child);
  setTimeout(stop, 3000);
  for (const type of ["wheel", "touchmove", "keydown"])
    el.addEventListener(type, stop, { once: true, passive: true });
  return stop;
}
/** Finds the reader's place on a page again after Back and Forward. */
export function useTop(
  find: () => HTMLElement | null,
  depth: number,
  /** Set where every new page starts at the top. */
  page?: string,
) {
  const scroller = useEffectEvent(find);
  useLayoutEffect(() => {
    const el = scroller();
    if (!el) return;
    const top = tops.get(depth) ?? (page === undefined ? undefined : 0);
    const stop = top === undefined ? undefined : scrollBack(el, top);
    // Before anything the reader does changes the page.
    const keep = () => tops.set(depth, scroller()?.scrollTop ?? 0);
    const types = ["pointerdown", "click", "change", "keydown", "popstate"];
    for (const type of types) window.addEventListener(type, keep, true);
    return () => {
      stop?.();
      for (const type of types) window.removeEventListener(type, keep, true);
    };
  }, [depth, page]);
}

/** The reader's place, kept in step with the address and the Back button. */
export function usePlace(
  /** Called when a page is opened by its address: the first one, and those that
   *  Back and Forward lead to. */
  arrive: () => void,
) {
  // The HTML holds the front page. Links to other views wait for the browser.
  const [place, setPlace] = useState<Place | null>(null);
  const [step, setStep] = useState<Step>({ depth: 0 });
  // A drag can cross all 31 bars in under a second. WebKit rate-limits
  // history changes, and the Next router also writes to the same entry.
  const lastDate = useRef(-Infinity);
  const queued = useRef<{
    timer: number;
    depth: number;
    before: string;
    address: string;
  } | null>(null);
  const finishDate = useCallback(() => {
    const pending = queued.current;
    if (!pending) return;
    clearTimeout(pending.timer);
    if (pending.depth !== stepNow().depth || pending.before !== here()) return;
    queued.current = null;
    window.history.replaceState(stepNow(), "", pending.address);
  }, []);
  const read = useEffectEvent(() => {
    // If the browser went Back during a drag, only complete the change
    // when Forward restores this very entry.
    finishDate();
    lastDate.current = -Infinity;
    arrive();
    setPlace(readPlace(window.location.search));
    setStep(stepNow());
  });
  useEffect(() => {
    const again = () => read();
    const init = requestAnimationFrame(again);
    window.addEventListener("popstate", again);
    window.addEventListener("pagehide", finishDate);
    return () => {
      cancelAnimationFrame(init);
      clearTimeout(queued.current?.timer);
      window.removeEventListener("popstate", again);
      window.removeEventListener("pagehide", finishDate);
    };
  }, [finishDate]);
  /** Gives the page on screen another address, or something to remember. */
  const note = useCallback((more: Partial<Step>, address = here()) => {
    window.history.replaceState({ ...stepNow(), ...more }, "", address);
    setStep(stepNow());
  }, []);
  /** Adds a page, for Back to leave again. */
  const move = useCallback(
    (address: string, run?: Run, more?: Partial<Step>) => {
      const now = stepNow();
      if (run && run === now.run) {
        // Where the run began is a page already.
        if (address === now.from) return window.history.back();
        return note(more ?? {}, address);
      }
      const depth = now.depth + 1;
      for (const k of tops.keys()) if (k >= depth) tops.delete(k);
      const from = run && here();
      window.history.pushState({ depth, run, from, ...more }, "", address);
      setStep(stepNow());
    },
    [note],
  );
  /** Moves the reader. Back leads to what was on screen before. */
  const go = useCallback(
    (next: Partial<Place>, how?: Run | "replace") => {
      if (how !== "date") finishDate();
      clearTimeout(queued.current?.timer);
      queued.current = null;
      const now = readPlace(window.location.search);
      const wanted = addressOf({
        ...now,
        // A jump to another part leaves the sector and the list behind.
        ...(next.tab && { group: "", list: "", sort: "", minStake: 0 } as const),
        ...(DIVIDES.some((key) => key in next) && { after: 0 }),
        ...next,
      });
      // The reader gets what a link would give, without what does not belong there.
      const to = readPlace(wanted.slice(1));
      const address = addressOf(to);
      setPlace(to);
      const { depth, rows, run } = stepNow();
      const same = pageOf(to) === pageOf(now);
      if (how === "date") {
        const time = performance.now();
        const rapid = time - lastDate.current < 320;
        lastDate.current = time;
        // The first date creates the Back step immediately. Subsequent
        // rapid changes update the chart now and settle the URL together.
        if (rapid && run === "date" && address !== here()) {
          const timer = window.setTimeout(() => {
            if (queued.current?.timer !== timer) return;
            queued.current = null;
            move(address, "date");
          }, 320);
          queued.current = { timer, depth, before: here(), address };
          return;
        }
      }
      if (how === "replace") {
        if (!same) tops.delete(depth);
        note(same ? {} : { rows: undefined }, address);
      }
      // Like a link, the page on screen chosen again leaves no step for Back.
      else if (address !== here()) {
        const top = tops.get(depth);
        const reordered = now.sort !== to.sort || now.minStake !== to.minStake;
        move(address, how, same && !reordered ? { rows } : undefined);
        // Another date, or another canvas beside the same list.
        if (same && top !== undefined) tops.set(stepNow().depth, top);
      }
    },
    [finishDate, move, note],
  );
  /** The page before this one, or one level up for a reader who came by a link. */
  const back = useCallback(
    (up: Partial<Place>) => {
      finishDate();
      if (stepNow().depth) window.history.back();
      else go(up, "replace");
    },
    [finishDate, go],
  );
  return { place: place ?? home, ready: !!place, step, go, move, note, back };
}

export function useFund() {
  const [fund, setFund] = useState<Fund>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    loadFund().then(
      (data) => live && setFund(data),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [attempt]);
  const retry = () => {
    setFailed(false);
    setAttempt((n) => n + 1);
  };
  return { fund, failed, retry };
}

/**
 * Everything on the list of one date. The newest is always there. Until another
 * arrives, the reader keeps the one before it.
 */
export function useLists(
  /** Nothing while the lists are not on screen. */
  fund: Fund | undefined,
  at: number,
) {
  const [kept, setKept] = useState<Lists>();
  const [failed, setFailed] = useState(-1);
  const [attempt, setAttempt] = useState(0);
  const here = fund && listsNow(fund, at);
  if (here ? here !== kept : !fund && kept) setKept(here);
  const missing = !!fund && !here;
  useEffect(() => {
    if (!fund || !missing) return;
    let live = true;
    loadLists(fund, at).then(
      (lists) => live && setKept(lists),
      () => live && setFailed(at),
    );
    return () => {
      live = false;
    };
  }, [fund, at, missing, attempt]);
  const retry = () => {
    setFailed(-1);
    setAttempt((n) => n + 1);
  };
  return {
    lists: here ?? kept,
    waiting: missing,
    failed: missing && failed === at,
    retry,
  };
}

/** Undefined while it is on its way, null for an id that was never on a list. */
export type History = {
  past?: Past | null;
  failed: boolean;
  retry: () => void;
};
/** One company or borrower through the years. */
export function usePast(
  fund: Fund | undefined,
  part: "eq" | "fi",
  id: string | undefined,
): History {
  const key = id && part + id;
  const [found, setFound] = useState<{ key: string; past?: Past | null }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!fund || !id || !key) return;
    let live = true;
    loadPast(fund, part, id).then(
      (past) => live && setFound({ key, past }),
      () => live && setFound({ key }),
    );
    return () => {
      live = false;
    };
  }, [fund, part, id, key, attempt]);
  const here = found?.key === key ? found : undefined;
  return {
    past: here?.past,
    failed: !!here && here.past === undefined,
    retry: () => {
      setFound(undefined);
      setAttempt((n) => n + 1);
    },
  };
}
