import { propertyKeys } from "./link";

/**
 * The kind of page, never which company, property or search. Most views share
 * the address "/", so the view is read from the query string. The keys are
 * those of readPlace in components/fund/usePlace.ts.
 */
export function pageName(path: string, search: string) {
  if (path !== "/")
    return path.startsWith("/property/") ? "/property/[id]" : path;
  const u = new URLSearchParams(search);
  if (u.get("co")) return "/equities/company";
  if (u.get("bo")) return "/bonds/borrower";
  if (u.get("re")) return "/renewables";
  if (u.get("no") || u.get("list") === "out") return "/equities/excluded";
  const tab = u.get("tab");
  if (tab === "property" || (!tab && propertyKeys.some((key) => u.has(key))))
    return u.get("id") || u.get("sel")
      ? "/real-estate/property"
      : "/real-estate";
  const part = tab === "equities" || tab === "bonds" ? "/" + tab : "";
  return part + (u.get("cc") ? "/country" : "") || "/";
}

/** The site a visitor came from. Some, like ChatGPT, only say so in the link. */
export function cameFrom(referrer: string, search: string, host: string) {
  const site = URL.canParse(referrer) ? new URL(referrer).hostname : "";
  if (site && site !== host) return site;
  const named = new URLSearchParams(search).get("utm_source") ?? "";
  return /^[a-z0-9.-]+\.[a-z]+$/i.test(named) ? named.toLowerCase() : "";
}

/** How often a page still in use says so. */
const STILL_HERE = 2 * 60_000;
const SIGNS = ["pointerdown", "pointermove", "wheel", "keydown"] as const;

/**
 * Counts pages that someone uses. Nothing is sent until the first sign of use,
 * since most automatic visits only load the page. Nothing is stored in the
 * browser, and a page left open goes quiet.
 */
export function countVisits(endpoint: string, w: Window = window) {
  if (w.navigator.webdriver) return () => {};
  let from = cameFrom(
    w.document.referrer,
    w.location.search,
    w.location.hostname,
  );
  let page = "";
  let told = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const send = (visit: { page: string; from?: string; active?: true }) => {
    told = Date.now();
    // Plain text keeps this to one request, without a preflight.
    void fetch(endpoint, {
      method: "POST",
      body: JSON.stringify(visit),
      credentials: "omit",
      referrerPolicy: "no-referrer",
      keepalive: true,
    }).catch(() => {});
  };
  const look = () => {
    if (w.document.visibilityState !== "visible") return;
    const now = pageName(w.location.pathname, w.location.search);
    if (now !== page) {
      page = now;
      send(from ? { page, from } : { page });
      from = "";
    } else if (Date.now() - told >= STILL_HERE) send({ page, active: true });
  };
  const used = (event: Event) => {
    if (!event.isTrusted) return;
    if (!page) look();
    // The address changes after the tap that opens a page.
    timer ??= setTimeout(() => {
      timer = undefined;
      look();
    }, 1000);
  };
  const how = { capture: true, passive: true };
  for (const sign of SIGNS) w.addEventListener(sign, used, how);
  return () => {
    clearTimeout(timer);
    for (const sign of SIGNS) w.removeEventListener(sign, used, how);
  };
}
