// Read the static portfolio snapshots described in docs/portfolio.md.
// Portfolio amounts are in millions of NOK unless a field specifies otherwise.
import { count, fold } from "./atlas";
import { type Currency, bareSum, fullSum } from "./finance";
import { getJson } from "./json";

/** Shares, bonds, properties and renewable energy, in fixed order. */
export const parts = ["eq", "fi", "re", "ri"] as const;
export type Part = (typeof parts)[number];
// Checked for colour blindness with every pair side by side. The ochre is weak
// against white, so it never carries meaning without a label.
export const look: Record<Part, { name: string; color: string; ink: string }> =
  {
    eq: { name: "Equities", color: "#235a8c", ink: "#fff" },
    fi: { name: "Bonds", color: "#c9851f", ink: "#241602" },
    re: { name: "Real estate", color: "#12938a", ink: "#021917" },
    ri: { name: "Renewables", color: "#7a4fc4", ink: "#fff" },
  };

/** People in Norway at the end of June 2026 (Statistics Norway, table 01222). */
export const PEOPLE = 5_636_904;
/** The US national debt on 30 June 2026 in million dollars (US Treasury, Debt to the Penny). */
export const US_DEBT = 39_462_398;
/** Kroner for one dollar on 30 September 2026, the day of the latest value (Norges Bank). */
export const LATEST_RATE = 9.6006;

export type Company = {
  id: string;
  name: string;
  short: string;
  cc: string;
  sector: number;
  value: number;
  own: number;
  since: number;
  bonds: number;
  before: number;
  ownBefore: number;
  /** What the share is called on its exchange: "NVDA", "HSBA", "7203". */
  ticker: string;
  /** 1 is the largest on its list. */
  rank: number;
};
export type Borrower = {
  id: string;
  name: string;
  short: string;
  cc: string;
  kind: number;
  value: number;
  before: number;
  rank: number;
};
export type Building = {
  id: string;
  street: string;
  city: string;
  cc: string;
  sector: string;
  own: number;
  name: string;
};
export type Plant = {
  name: string;
  partner: string;
  cc: string;
  kind: "Wind" | "Solar" | "Grid" | "Fund";
  own: number;
  lat: number | null;
  lng: number | null;
};
type Sum = [value: number, n: number];
type Raw = {
  points: string[];
  rate: number[];
  fund: Record<Part, number[]>;
  capital: number[];
  /** Annual values and the latest quarterly update. Independent of holdings dates. */
  growthDates: string[];
  exact: [nok: number, usd: number];
  ret: number[];
  paid: number[];
  worth: number[];
  counts: number[];
  sectors: string[];
  kinds: string[];
  rows: [
    string,
    string,
    string,
    string,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    string,
  ][];
  bySector: Record<string, Sum[]>;
  byCountry: Record<string, Sum[]>;
  bonds: [string, string, string, string, number, number, number][];
  byKind: Record<string, Sum[]>;
  bondsByCountry: Record<string, Sum[]>;
  re: Record<string, number[]>;
  ri: Record<string, number[]>;
  buildings: [string, string, string, string, string, number, string][];
  power: [
    string,
    string,
    string,
    Plant["kind"],
    number,
    number | null,
    number | null,
  ][];
  offices: Record<string, [number, number, string]>;
  centres: Record<string, [number, number]>;
  /** What the map of a country shows, where that is more than one place. */
  frames: Record<
    string,
    [west: number, south: number, east: number, north: number]
  >;
  gains: {
    periods: [string, string][];
    rows: Record<string, (number | null)[]>;
  };
  brands: Record<string, string[]>;
  /** Name, reason, the date it was published and the country. */
  excluded: [string, string, string, string][];
  extraReasons: Record<string, string[]>;
  /** What the fund had in some of them before: shares or bonds, and the id. */
  owned: Record<string, ["eq" | "fi", string]>;
  /** The date of that list. */
  excludedOn: string;
  norwegian: string[];
  /** What the companies the fund does not own make, by the name of the company. */
  refusedBrands: Record<string, string[]>;
  /** Why some of the best known were shut out: text and source. */
  refusedFor: Record<string, [string, string]>;
  /** A vote or a story about a company the fund owns: heading, text and source. */
  facts: Record<string, [string, string, string]>;
  /** Current business description and direct company source, keyed by issuer. */
  profiles: Record<string, [summary: string, source: string]>;
  reviews: Record<string, Record<string,
    | { kind: "stake" | "value"; source: string }
    | { kind: "uncertain"; source: string; reason: string; original: number }
  >>;
  left: [string, string, number, number][];
  /** Date, text, source and country. */
  news: [string, string, string, string][];
  /** What happened in one country, told by the fund itself. */
  events: [string, string, string, string][];
};
/** A company the fund does not own, because it is shut out or because it is Norwegian. */
export type Refused = {
  id: string;
  name: string;
  /** Key of the reason, or NORWEGIAN. */
  why: string;
  reasons: string[];
  date: string;
  cc: string;
  brands: string[];
  /** Text and source. */
  story?: [string, string];
  /** Where to find what the fund had in it before. */
  owned?: ["eq" | "fi", string];
};
export const NORWEGIAN = "norwegian";
export type Totals = Record<Part, number> & {
  cc: string;
  total: number;
  companies: number;
  borrowers: number;
};

export type Fund = ReturnType<typeof decode>;
function decode(raw: Raw) {
  const companies = raw.rows.map(
    (
      [
        id,
        name,
        short,
        cc,
        sector,
        value,
        own,
        since,
        bonds,
        before,
        ownBefore,
        ticker,
      ],
      i,
    ): Company => ({
      id,
      name,
      short,
      cc,
      sector,
      value,
      own,
      since,
      bonds,
      before,
      ownBefore,
      ticker,
      rank: i + 1,
    }),
  );
  const borrowers = raw.bonds.map(
    ([id, name, short, cc, kind, value, before], i): Borrower => ({
      id,
      name,
      short,
      cc,
      kind,
      value,
      before,
      rank: i + 1,
    }),
  );
  const refused = [
    ...raw.excluded,
    ...raw.norwegian.map((name) => [name, NORWEGIAN, "", "NO"]),
  ].map(([name, why, date, cc]): Refused => ({
    id: slug(name),
    name,
    why,
    reasons: [why, ...(raw.extraReasons[name] ?? [])],
    date,
    cc,
    brands: raw.refusedBrands[name] ?? [],
    story: raw.refusedFor[name],
    owned: raw.owned[name],
  }));
  return {
    ...raw,
    last: raw.points.length - 1,
    companies,
    borrowers,
    company: new Map(companies.map((c) => [c.id, c])),
    /** Where two share a name, the largest. */
    named: new Map(companies.toReversed().map((c) => [c.short, c])),
    borrower: new Map(borrowers.map((b) => [b.id, b])),
    buildings: raw.buildings.map(
      ([id, street, city, cc, sector, own, name]): Building => ({
        id,
        street,
        city,
        cc,
        sector,
        own,
        name,
      }),
    ),
    power: raw.power.map(([name, partner, cc, kind, own, lat, lng]): Plant => ({
      name,
      partner,
      cc,
      kind,
      own,
      lat,
      lng,
    })),
    refused: new Map(refused.map((r) => [r.id, r])),
  };
}

let request: Promise<Fund> | undefined;
/** One request for every part of the page. A failed one can be tried again. */
export function loadFund() {
  request ??= getJson("/portfolio/fund.json")
    .then((raw: Raw) => decode(raw))
    .catch((error) => {
      request = undefined;
      throw error;
    });
  return request;
}

// ---------- the list of one date, and one name through the years
/** Everything on one list, the largest first. A few rows are worth nothing, and
 *  some from 2002 to 2008 are below zero: sold without being owned. */
export type Lists = {
  at: number;
  companies: Company[];
  borrowers: Borrower[];
  company: Map<string, Company>;
  borrower: Map<string, Borrower>;
};
const listsOf = (
  at: number,
  companies: Company[],
  borrowers: Borrower[],
): Lists => ({
  at,
  companies,
  borrowers,
  company: new Map(companies.map((c) => [c.id, c])),
  borrower: new Map(borrowers.map((b) => [b.id, b])),
});
type Columns = [
  id: string[],
  /** 0 for the name on the newest list. */
  name: (string | 0)[],
  cc: string[],
  /** Sector or type of borrower. The lists used other sectors before 2021. */
  group: number[],
  value: number[],
  own?: number[],
];
const ready = new Map<number, Lists>();
const asked = new Map<number, Promise<Lists>>();
/** The list of one date, if it has arrived. */
export function listsNow(fund: Fund, at: number) {
  if (at === fund.last && !ready.has(at))
    ready.set(at, listsOf(at, fund.companies, fund.borrowers));
  return ready.get(at);
}
/** Each date is asked for once. A failed one can be tried again. */
export function loadLists(fund: Fund, at: number): Promise<Lists> {
  const here = listsNow(fund, at);
  if (here) return Promise.resolve(here);
  let one = asked.get(at);
  if (!one) {
    one = getJson(`/portfolio/lists/${fund.points[at]}.json`)
      .then(({ eq, fi }: { eq: Columns; fi: Columns }) => {
        const lists = listsOf(
          at,
          eq[0].map((id, i): Company => {
            const now = fund.company.get(id);
            const name = eq[1][i] || now!.short;
            return {
              id,
              name: now?.name ?? name,
              short: name,
              cc: eq[2][i],
              sector: eq[3][i],
              value: eq[4][i],
              own: eq[5]![i],
              since: now?.since ?? 0,
              bonds: 0,
              before: 0,
              ownBefore: 0,
              ticker: now?.ticker ?? "",
              rank: i + 1,
            };
          }),
          fi[0].map((id, i): Borrower => {
            const now = fund.borrower.get(id);
            const name = fi[1][i] || now!.short;
            return {
              id,
              name: now?.name ?? name,
              short: name,
              cc: fi[2][i],
              kind: fi[3][i],
              value: fi[4][i],
              before: 0,
              rank: i + 1,
            };
          }),
        );
        ready.set(at, lists);
        return lists;
      })
      .finally(() => asked.delete(at));
    asked.set(at, one);
  }
  return one;
}

/** A company or a borrower on every list. null where it was not on the list. */
export type Past = {
  name: string;
  cc: string;
  values: (number | null)[];
  /** Per cent of the company. Loans have none. */
  own?: (number | null)[];
};
type Shard = Record<
  "eq" | "fi",
  Record<
    string,
    [
      name: string,
      cc: string,
      group: number,
      from: number,
      values: (number | null)[],
      own?: (number | null)[],
    ]
  >
>;
const shards = new Map<string, Promise<Shard>>();
/** The history of one company or borrower, or null for an id nobody has. */
export async function loadPast(
  fund: Fund,
  part: "eq" | "fi",
  id: string,
): Promise<Past | null> {
  // The files are divided by the last letter of the id.
  const key = id.at(-1) ?? "";
  if (!/^[0-9a-z]$/.test(key)) return null;
  if (!shards.has(key))
    shards.set(
      key,
      getJson(`/portfolio/past/${key}.json`).catch((error) => {
        shards.delete(key);
        throw error;
      }),
    );
  const rows = (await shards.get(key)!)[part];
  if (!Object.hasOwn(rows, id)) return null;
  const [name, cc, , from, values, own] = rows[id];
  const spread = (list: (number | null)[]) =>
    fund.points.map((_, i) => list[i - from] ?? null);
  return { name, cc, values: spread(values), own: own && spread(own) };
}

// ---------- names
const regions = new Intl.DisplayNames("en", { type: "region" });
const special: Record<string, string> = {
  IX: "International organisations",
  IXF: "Several countries",
  HK: "Hong Kong",
  // Safari says "China mainland".
  CN: "China",
};
export function place(cc: string) {
  if (special[cc]) return special[cc];
  try {
    return regions.of(cc) ?? cc;
  } catch {
    return cc;
  }
}
/** Some rows of the lists belong to no country, or to several. */
export const isCountry = (cc: string) => /^[A-Z]{2}$/.test(cc) && cc !== "IX";
/** "in the United States", "in Japan". */
export const inThe = (cc: string) => {
  const name = place(cc);
  return /^(United|Nether|Cayman|Phil|Marshall|Falk|Faroe|Baham|Isle|Brit|U\.S)/.test(
    name,
  )
    ? "the " + name
    : name;
};
export const flagOf = (cc: string) =>
  isCountry(cc)
    ? String.fromCodePoint(...[...cc].map((c) => 127397 + c.charCodeAt(0)))
    : "🌐";
/** The property list names countries in full. */
export const propertyCountry: Record<string, string> = {
  US: "United States",
  GB: "United Kingdom",
  FR: "France",
  DE: "Germany",
  ES: "Spain",
  PL: "Poland",
  IT: "Italy",
  CZ: "Czech Republic",
  NL: "Netherlands",
  HU: "Hungary",
  SE: "Sweden",
  JP: "Japan",
  CH: "Switzerland",
  BE: "Belgium",
};
export const countryCode = new Map(
  Object.entries(propertyCountry).map(([cc, name]) => [name, cc]),
);

/** Where in a list of sectors or types an address points: "health-care". */
export const slug = (name: string) =>
  name.toLowerCase().replace(/[^a-z]+/g, "-");
export const indexOf = (names: string[], group: string) =>
  group ? names.findIndex((name) => slug(name) === group) : -1;

// ---------- numbers
/** "612bn", "12.1bn", "240m". Billions throughout, as the fund itself writes.
 *  Kroner are turned into "612 mrd." afterwards, see lib/finance.ts. */
export function short(millions: number) {
  const v = Math.abs(millions);
  const sign = millions < 0 ? "−" : "";
  if (v >= 99_950) return sign + count(Math.round(v / 1000)) + "bn";
  if (v >= 995) return sign + (v / 1000).toFixed(1) + "bn";
  if (v >= 1) return sign + Math.round(v) + "m";
  if (v >= 0.095) return sign + v.toFixed(1) + "m";
  // What is left of a few old loans: "6,704".
  return sign + count(Math.round(v * 1e6));
}
export type Money = {
  currency: Currency;
  /** Without the currency, for tables and tiles: "612 mrd." or "62bn". */
  bare: (millions: number, at?: number) => string;
  /** With the currency, for text: "612 mrd. kr" or "$62bn". */
  text: (millions: number, at?: number) => string;
  /** Difference between the two newest reports, in millions of the display currency. */
  change: (row: Pick<Borrower, "value" | "before">) => number | undefined;
  /** To the last krone or dollar. */
  exact: (whole: number) => string;
  /** For what is only told in kroner, whatever the reader has chosen. */
  kroner: (billions: number) => string;
};
/** Each amount is converted at the rate of its own date. */
export function moneyIn(fund: Fund, currency: Currency): Money {
  const convert = (millions: number, at = fund.last) =>
    currency === "USD" ? millions / fund.rate[at] : millions;
  return {
    currency,
    bare: (millions, at) => bareSum(short(convert(millions, at)), currency),
    text: (millions, at) => fullSum(short(convert(millions, at)), currency),
    change: ({ value, before }) =>
      before ? convert(value) - convert(before, fund.last - 1) : undefined,
    exact: (whole) => fullSum(count(whole), currency),
    kroner: (billions) => fullSum(count(billions) + "bn", currency, "NOK "),
  };
}
export const percent = (n: number, digits = Math.abs(n) < 10 ? 1 : 0) =>
  n > 0 && n < 0.5 * 10 ** -digits
    ? "<" + (10 ** -digits).toFixed(digits) + "%"
    : (n < 0 ? "−" : "") + Math.abs(n).toFixed(digits) + "%";
/** The lists have no stake for a few companies. It is too small or was left out. */
export function stake(own: number) {
  if (!own) return "–";
  if (own > 0 && own < 0.001) return "<0.001%";
  return own.toFixed(own === +own.toFixed(2) ? 2 : 3) + "%";
}

// ---------- the fund on one date
/** Owner’s capital, after liabilities. */
export function totalAt(fund: Fund, at: number) {
  return fund.capital[at];
}
/** Use the gross portfolio for allocation weights. */
export function investedAt(fund: Fund, at: number) {
  return parts.reduce((sum, p) => sum + fund.fund[p][at], 0);
}
/** Keep navigation and the front page on the same reported investment mix. */
export function allocation(fund: Fund, at: number, part: Part) {
  const value = fund.fund[part][at];
  return value ? percent((100 * value) / investedAt(fund, at), 1) : "–";
}
/** What the borrowers on the list owe on one date. The official total for bonds
 *  also counts cash and derivatives. */
export function lentAt(fund: Fund, at: number) {
  return Object.values(fund.byKind).reduce((s, dates) => s + dates[at][0], 0);
}
/** What the fund's lists place in each country on one date, largest first. */
export function countriesAt(fund: Fund, at: number): Totals[] {
  const all = new Map<string, Totals>();
  const add = (cc: string, part: Part, value: number, n = 0) => {
    if (!value && !n) return;
    let t = all.get(cc);
    if (!t)
      all.set(
        cc,
        (t = {
          cc,
          eq: 0,
          fi: 0,
          re: 0,
          ri: 0,
          total: 0,
          companies: 0,
          borrowers: 0,
        }),
      );
    t[part] += value;
    t.total += value;
    if (part === "eq") t.companies = n;
    if (part === "fi") t.borrowers = n;
  };
  for (const [cc, a] of Object.entries(fund.byCountry)) add(cc, "eq", ...a[at]);
  for (const [cc, a] of Object.entries(fund.bondsByCountry))
    add(cc, "fi", ...a[at]);
  for (const [cc, a] of Object.entries(fund.re)) add(cc, "re", a[at]);
  for (const [cc, a] of Object.entries(fund.ri)) add(cc, "ri", a[at]);
  return [...all.values()].sort((a, b) => b.total - a.total);
}
/** Years with a story of their own. They follow the return of that year. */
export const noteOf = (date: string, money: Money, at: number) =>
  ({
    "1998-12-31":
      "The first list: shares in 2,085 companies, but more money in bonds.",
    "2001-12-31": "The first year with a loss.",
    "2008-12-31": `The worst year of all: ${money.text(633_000, at)} lost. Its ${money.text(4897, at - 1)} in Lehman Brothers was down to ${money.text(176, at)}. The fund kept buying shares.`,
    "2009-12-31": "The best year of all.",
    "2011-12-31": "The first properties on the list, in London and Paris.",
    "2019-12-31": `The first year to end above ${money.kroner(10_000)}.`,
    "2021-12-31": "The first wind farm: Borssele 1 & 2 off the Dutch coast.",
    "2022-12-31": "The worst year since 2008.",
    "2025-12-31":
      "NVIDIA ends a year as the largest holding for the first time.",
  })[date];

// ---------- treemap
export type Box = { x: number; y: number; w: number; h: number };
/**
 * Squarified treemap (Bruls, Huizing and van Wijk, 2000). Expects largest first.
 * With `wide` above 1 the tiles aim to be that much wider than tall, like the
 * names in them.
 */
export function squarify<T extends { value: number }>(
  items: T[],
  box: Box,
  wide = 1,
) {
  const out: (T & Box)[] = [];
  let { y, h } = box;
  let x = box.x / wide;
  let w = box.w / wide;
  let rest = items.filter((i) => i.value > 0);
  let sum = rest.reduce((s, i) => s + i.value, 0);
  while (rest.length && w > 0 && h > 0) {
    const side = Math.min(w, h);
    const scale = (w * h) / sum;
    const worst = (total: number, k: number) => {
      const thick = total / side;
      const long = (rest[0].value * scale) / thick;
      const brief = (rest[k - 1].value * scale) / thick;
      return Math.max(long / thick, thick / long, thick / brief, brief / thick);
    };
    let n = 1;
    let area = rest[0].value * scale;
    while (n < rest.length) {
      const next = area + rest[n].value * scale;
      if (worst(next, n + 1) > worst(area, n)) break;
      area = next;
      n++;
    }
    const thick = area / side;
    let along = 0;
    for (const i of rest.slice(0, n)) {
      const long = (i.value * scale) / thick;
      out.push(
        w >= h
          ? { ...i, x: x * wide, y: y + along, w: thick * wide, h: long }
          : { ...i, x: (x + along) * wide, y, w: long * wide, h: thick },
      );
      along += long;
      sum -= i.value;
    }
    if (w >= h) {
      x += thick;
      w -= thick;
    } else {
      y += thick;
      h -= thick;
    }
    rest = rest.slice(n);
  }
  return out;
}

// ---------- search
export type Hit =
  | { type: "company"; id: string; name: string; note: string }
  | { type: "borrower"; id: string; name: string; note: string }
  | { type: "country"; id: string; name: string; note: string }
  /** A town or a street with properties in it. */
  | { type: "where"; id: string; name: string; note: string; country: string }
  | { type: "building"; id: string; name: string; note: string }
  /** A company the fund does not own, and a reason for shutting companies out. */
  | { type: "refused"; id: string; name: string; note: string }
  | { type: "reason"; id: string; name: string; note: string };

/** Why companies are shut out: in full, in short, and what readers may search for. */
const reasons: Record<string, [text: string, brief: string, words: string]> = {
  coal: ["production of coal or coal-based energy", "Coal", "coal"],
  tobacco: ["production of tobacco", "Tobacco", "tobacco cigarettes"],
  nuclear: [
    "production of nuclear weapons",
    "Nuclear weapons",
    "nuclear weapons",
  ],
  cannabis: ["production of cannabis", "Cannabis", "cannabis"],
  cluster: [
    "production of cluster munitions",
    "Cluster munitions",
    "cluster munitions weapons",
  ],
  war: [
    "serious violations of individuals’ rights in war or conflict",
    "War and conflict",
    "war conflict",
  ],
  arms: [
    "sales of weapons to states that break the rules of war",
    "Arms sales",
    "arms weapons",
  ],
  military: [
    "sales of military materiel to states the fund does not lend to",
    "Military sales",
    "military weapons",
  ],
  climate: [
    "unacceptable greenhouse gas emissions",
    "Climate",
    "climate emissions",
  ],
  corruption: [
    "gross corruption or other serious financial crime",
    "Corruption",
    "corruption",
  ],
  environment: [
    "severe environmental damage",
    "Environment",
    "environment pollution",
  ],
  rights: ["violation of human rights", "Human rights", "human rights"],
  ethics: [
    "particularly serious violations of ethical norms",
    "Other ethical norms",
    "ethics",
  ],
};
export const reason = (key: string) => reasons[key]?.[0] ?? key;
export const reasonName = (key: string) => reasons[key]?.[1] ?? key;
/** The reasons and how many companies each has shut out, the most common first. */
export function reasonsOf(fund: Fund) {
  const n = new Map<string, number>();
  for (const [name, primary] of fund.excluded) {
    for (const why of [primary, ...(fund.extraReasons[name] ?? [])])
      n.set(why, (n.get(why) ?? 0) + 1);
  }
  return [...n].sort((a, b) => b[1] - a[1]);
}

// A match at the start of a word counts. "apple" should not find "Pineapple".
const starts = (text: string, q: string) => {
  const t = fold(text);
  return t.startsWith(q)
    ? 2
    : t.includes(" " + q) || t.includes("(" + q)
      ? 1
      : 0;
};
/** "BRK.B" as people type it: brk.b, brk-b, brkb. "005930" also without its zeros. */
const plain = (ticker: string) =>
  ticker
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .replace(/^0+(?=\d)/, "");
/** A ticker that says something in a small space: "NVDA". Many in Asia are numbers. */
export const spoken = (ticker = "") =>
  /^[A-Z][A-Z.-]*$/.test(ticker) ? ticker : undefined;
/**
 * Companies, tickers, brands, countries, cities, properties, borrowers and what
 * the fund does not own. Amounts are from the newest list.
 */
export function search(
  fund: Fund,
  query: string,
  money: Money,
  countries: Totals[],
): Hit[] {
  const q = fold(query.trim());
  if (q.length < 2) return [];
  const best = <T>(list: T[], score: (item: T) => number, limit: number) =>
    list
      .map((item) => [item, score(item)] as const)
      .filter(([, s]) => s > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([item]) => item);
  const hits: Hit[] = [];
  if (q.length > 2)
    for (const [key, n] of best(
      reasonsOf(fund),
      ([key]) => starts(reasons[key][2], q),
      2,
    ))
      hits.push({
        type: "reason",
        id: key,
        name: reasonName(key),
        note: `${count(n)} ${n === 1 ? "company" : "companies"} shut out`,
      });
  for (const t of best(countries, (t) => starts(place(t.cc), q), 3))
    hits.push({
      type: "country",
      id: t.cc,
      name: place(t.cc),
      note: `${money.text(t.total)} in all`,
    });
  // The lists are sorted by value, so equal matches keep the largest first.
  const brand = (c: Company) =>
    fund.brands[c.id]?.find((b) => fold(b).startsWith(q));
  // A short number is more likely a house than a share.
  const code = /^\d{0,3}$/.test(q) ? "" : plain(q);
  const traded = (c: Company) =>
    code &&
    (plain(c.ticker) === code || plain(c.ticker.split(".")[0]) === code);
  for (const c of best(
    fund.companies,
    (c) =>
      traded(c)
        ? 3
        : Math.max(starts(c.short, q), starts(c.name, q), brand(c) ? 1.5 : 0),
    7,
  )) {
    const named = starts(c.short, q) || starts(c.name, q);
    const why = named
      ? ""
      : traded(c)
        ? c.ticker + " · "
        : `Owns ${brand(c)} · `;
    hits.push({
      type: "company",
      id: c.id,
      name: c.short,
      note: why + money.text(c.value),
    });
  }
  const made = (r: Refused) => r.brands.find((b) => fold(b).startsWith(q));
  for (const r of best(
    [...fund.refused.values()],
    (r) => {
      const score = Math.max(starts(r.name, q), made(r) ? 1.5 : 0);
      // Those with brands people know come first.
      return score && r.brands.length ? score + 0.1 : score;
    },
    3,
  ))
    hits.push({
      type: "refused",
      id: r.id,
      name: r.name,
      note: `${starts(r.name, q) ? "" : `Makes ${made(r)} · `}Not owned. ${
        r.date
          ? `Shut out in ${r.date.slice(0, 4)}: ${r.reasons.map(reason).join(", ")}`
          : "The fund invests only outside Norway"
      }`,
    });
  // Towns, and streets with more than one property.
  const where = new Map<
    string,
    { n: number; name: string; in: string; cc: string }
  >();
  for (const b of fund.buildings) {
    const road = b.street.replace(/^\D{0,3}\d\S*\s+|\s+\d\S*$/g, "");
    for (const [name, within] of [
      [b.city, place(b.cc)],
      [road, b.city],
    ]) {
      if (starts(name, q) !== 2) continue;
      const key = name + "|" + within;
      const there = where.get(key);
      if (there) there.n++;
      else where.set(key, { n: 1, name, in: within, cc: b.cc });
    }
  }
  for (const w of [...where.values()]
    .filter((w) => w.n > 1 || w.in === place(w.cc))
    .sort((a, b) => b.n - a.n)
    .slice(0, 3))
    hits.push({
      type: "where",
      id: w.name + w.in,
      name: w.name,
      country: propertyCountry[w.cc],
      note: `${count(w.n)} ${w.n === 1 ? "property" : "properties"} in ${w.in}`,
    });
  for (const b of best(
    fund.buildings,
    (b) => Math.max(starts(b.street, q), b.name ? starts(b.name, q) : 0),
    3,
  ))
    hits.push({
      type: "building",
      id: b.id,
      name: b.name || b.street,
      note: b.name ? `${b.street}, ${b.city}` : `Property in ${b.city}`,
    });
  for (const b of best(
    fund.borrowers,
    (b) => Math.max(starts(b.short, q), starts(b.name, q)),
    3,
  ))
    hits.push({
      type: "borrower",
      id: b.id,
      name: b.short,
      note: `Loans of ${money.text(b.value)}`,
    });
  return hits;
}

// ---------- comparisons
/** A change in stake is listed for holdings above this, in millions of kroner. */
const LISTED = 3000;
export const listedAbove = (money: Money) =>
  money.text(LISTED).replace(/[.,]0(?=bn|\s)/, "");
/** Changes in stake since New Year. */
export function moves(fund: Fund) {
  const known = fund.companies;
  const held = known.filter(
    (c) => c.before > 0 && c.ownBefore && c.own && c.value > LISTED,
  );
  const change = (c: Company) => c.own - c.ownBefore;
  return {
    up: held
      .filter((c) => change(c) > 0.005)
      .sort((a, b) => change(b) - change(a)),
    down: held
      .filter((c) => change(c) < -0.005)
      .sort((a, b) => change(a) - change(b)),
    // Others without a value at New Year have been on an earlier list.
    fresh: known.filter((c) => !c.before && c.since === 2026),
  };
}
/** Companies with a head office between San Mateo, Fremont and Los Gatos. */
export function siliconValley(fund: Fund) {
  const there = fund.companies.filter((c) => {
    const [lat, lng] = fund.offices[c.id] ?? [0, 0];
    return lat > 37.2 && lat < 37.6 && lng > -122.36 && lng < -121.75;
  });
  return { n: there.length, value: there.reduce((s, c) => s + c.value, 0) };
}
