export type Holding = {
  id: string;
  nbim: [string, string];
  address: string;
  city: string;
  country: string;
  sector: string;
  partner: string;
  ownership: number;
  lat: number;
  lng: number;
};
export type Snapshot = {
  date: string;
  points: Holding[];
  totals: Record<string, number>;
};
export const nameOf = (p: Holding) => p.address.split(",")[0].trim();
// Building Intl formatters and collators is expensive, so share them.
const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const numberFormat = new Intl.NumberFormat("en-US");
const addressCollator = new Intl.Collator("en", { numeric: true });
export const period = (date: string) =>
  dateFormat.format(new Date(date + "T00:00:00Z"));
export const count = (n: number) => numberFormat.format(n);
export const byAddress = (
  a: Pick<Holding, "address">,
  b: Pick<Holding, "address">,
) => addressCollator.compare(a.address, b.address);
export const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
export const slug = (s: string) =>
  fold(s)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
const assetPath = {
  overview: "",
  equities: "/0-equity",
  bonds: "/1-fixed_income",
  property: "/2-real_estate",
  renewables: "/3-renewable_energy_infrastructure",
};
export const source = (
  date: string,
  asset: keyof typeof assetPath = "property",
) =>
  "https://www.nbim.no/en/investments/all-investments/#/" +
  date +
  assetPath[asset];
export function changes(now: Holding[], before: Holding[]) {
  const old = new Map(before.map((p) => [p.id, p]));
  const ids = new Set(now.map((p) => p.id));
  return {
    added: now.filter((p) => !old.has(p.id)),
    removed: before.filter((p) => !ids.has(p.id)),
    changed: now.filter(
      (p) => old.has(p.id) && old.get(p.id)?.ownership !== p.ownership,
    ),
  };
}
export function metric(
  event:
    | "map_ready"
    | "map_error"
    | "property_opened"
    | "filter_used"
    | "search_used"
    | "near_me_used"
    | "period_changed"
    | "share_clicked"
    | "history_opened",
) {
  const endpoint = process.env.NEXT_PUBLIC_METRICS_URL;
  if (!endpoint) return;
  void fetch(endpoint, {
    method: "POST",
    body: event,
    credentials: "omit",
    referrerPolicy: "no-referrer",
    keepalive: true,
  }).catch(() => {});
}

const flags: Record<string, string> = {
  "United Kingdom": "🇬🇧",
  "United States": "🇺🇸",
  France: "🇫🇷",
  Germany: "🇩🇪",
  Spain: "🇪🇸",
  Poland: "🇵🇱",
  Italy: "🇮🇹",
  "Czech Republic": "🇨🇿",
  Netherlands: "🇳🇱",
  Hungary: "🇭🇺",
  Japan: "🇯🇵",
  Belgium: "🇧🇪",
  Switzerland: "🇨🇭",
  Sweden: "🇸🇪",
};
export function flag(country: string) {
  return flags[country] ?? "🌐";
}

export type Mode = "all" | "added" | "removed" | "changed";
export type SearchPoint = Holding & { reported?: string };
export type Series = {
  dates: string[];
  history: Record<string, (number | null)[]>;
};
