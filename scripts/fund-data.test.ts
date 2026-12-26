import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import releases from "../data/releases.json";
import {
  type Fund,
  allocation,
  countriesAt,
  investedAt,
  loadFund,
  loadLists,
  moneyIn,
  moves,
  stake,
  totalAt,
} from "../lib/fund";

let fund: Fund;
beforeAll(async () => {
  vi.stubGlobal(
    "fetch",
    async (path: string) => new Response(readFileSync("public" + path, "utf8")),
  );
  fund = await loadFund();
});
afterAll(() => vi.unstubAllGlobals());

it("keeps the 31 holdings dates separate from net capital, gross weights and quarterly updates", () => {
  expect(fund.points).toHaveLength(31);
  expect(fund.points).toEqual([...new Set(fund.points)].sort());
  expect(fund.points.filter((d) => d >= "2011")).toEqual(
    releases.map((r) => r.date).reverse(),
  );
  expect(fund.points.at(-1)).toBe("2026-06-30");
  expect(fund.growthDates.at(-1)).toBe("2026-09-30");
  expect(totalAt(fund, fund.last)).toBe(22_683_427);
  expect(investedAt(fund, fund.last)).toBe(22_695_173);
  expect(fund.exact[0]).toBe(22_683_427_000_000);
  expect(allocation(fund, fund.last, "eq")).toBe("72.1%");
  expect(allocation(fund, 0, "re")).toBe("–");
  expect(fund.byCountry.IL.slice(-5).map((pair) => pair[1])).toEqual([
    77, 65, 61, 29, 29,
  ]);
  expect(
    countriesAt(fund, fund.last).find((c) => c.cc === "JP")?.borrowers,
  ).toBe(26);
});

it("agrees on every amount and ownership observation between the browser lists and the history files", async () => {
  type History = [
    string,
    string,
    number,
    number,
    (number | null)[],
    (number | null)[]?,
  ];
  const histories = {
    eq: new Map<string, History>(),
    fi: new Map<string, History>(),
  };
  let observations = 0;
  for (const key of "0123456789abcdefghijklmnopqrstuvwxyz") {
    const shard = JSON.parse(
      readFileSync(`public/portfolio/past/${key}.json`, "utf8"),
    ) as Record<"eq" | "fi", Record<string, History>>;
    for (const kind of ["eq", "fi"] as const) {
      for (const [id, history] of Object.entries(shard[kind])) {
        if (!id.endsWith(key) || histories[kind].has(id))
          throw Error("Bad history key " + id);
        histories[kind].set(id, history);
        observations += history[4].filter((value) => value !== null).length;
      }
    }
  }
  expect(histories.eq.size).toBe(22_016);
  expect(histories.fi.size).toBe(5_885);
  let seen = 0;
  for (const [i, day] of fund.points.entries()) {
    const list = await loadLists(fund, i);
    expect(list.companies.length).toBe(fund.counts[i]);
    expect(list.company.size).toBe(list.companies.length);
    expect(list.borrower.size).toBe(list.borrowers.length);
    expect(list.borrowers.length).toBe(
      Object.values(fund.byKind).reduce((n, items) => n + items[i][1], 0),
    );
    for (const rows of [list.companies, list.borrowers]) {
      let previous = Infinity;
      for (const row of rows) {
        const h = histories["own" in row ? "eq" : "fi"].get(row.id);
        if (
          !h ||
          !Number.isFinite(row.value) ||
          previous < row.value ||
          h[4][i - h[3]] !== row.value ||
          ("own" in row &&
            (h[5]?.[i - h[3]] !== row.own || !Number.isFinite(row.own)))
        ) {
          throw Error(
            `List/history mismatch on ${day} for ${row.id} (${row.short})`,
          );
        }
        previous = row.value;
        seen++;
      }
    }
  }
  expect(seen).toBe(247_472);
  expect(seen).toBe(observations);
});

it("uses the report for name digits, ownership and voting mix-ups, preserving small stakes", async () => {
  const equity = async (day: string, id: string) =>
    (await loadLists(fund, fund.points.indexOf(day))).company.get(id);
  for (const [year, amount] of [
    [2000, 156.15],
    [2001, 331.07],
    [2002, 184.65],
    [2007, 124.8],
  ]) {
    expect((await equity(year + "-12-31", "14tw3xky3x8d"))?.value).toBe(amount);
  }
  expect((await equity("2007-12-31", "3tk1kkqrswkz"))?.value).toBe(5.25);
  expect((await equity("2005-12-31", "2oetaunvnudu"))?.own).toBe(0.587);
  const southAfrica = await loadLists(fund, fund.points.indexOf("2007-12-31"));
  expect(
    southAfrica.company.get("2n6fzddp4vvl")?.own,
  ).toBe(1.348);
  expect(stake(0.0002)).toBe("<0.001%");
  expect(stake(0.007)).toBe("0.007%");
  expect(stake(0)).toBe("–");
  const notes = Object.values(fund.reviews).flatMap(Object.values);
  expect(notes.filter((n) => n.kind === "value").length).toBe(5);
  expect(notes.filter((n) => n.kind === "stake").length).toBe(104);
  for (const [id, byDate] of Object.entries(fund.reviews)) {
    for (const [day, note] of Object.entries(byDate)) {
      const row = await equity(day, id);
      expect(row).toBeDefined();
      expect(note.source).toMatch(/^https:\/\//);
      if (note.kind === "uncertain") {
        expect(row?.own).toBe(0);
        expect(note.original).toBeGreaterThan(0);
      } else {
        expect(note.source).toMatch(
          /^https:\/\/www\.nbim\.no\/.*\.pdf#page=\d+$/,
        );
      }
    }
  }
});

it("does not treat an uncertain percentage as an increase, exit or zero stake on other dates", async () => {
  const { up, down } = moves(fund);
  expect([up.length, down.length]).toEqual([452, 328]);
  const ids = new Set([...up, ...down].map((c) => c.id));
  for (const id of [
    "1lyq9bhuu53r",
    "51t0ttmfh6w1",
    "1420aoop08ag",
    "5hury8ho6131",
  ]) {
    expect(ids.has(id)).toBe(false);
  }
  const previous = await loadLists(fund, fund.last - 1);
  expect(previous.company.get("1lyq9bhuu53r")?.own).toBe(2.12);
  expect(fund.reviews["1lyq9bhuu53r"]["2026-06-30"].kind).toBe("uncertain");
  expect(fund.company.get("1lyq9bhuu53r")?.value).toBeGreaterThan(0);
});

it("compares only bonds matched by ID and converts each balance at its own rate", async () => {
  const june = fund.points.indexOf("2026-06-30");
  const december = await loadLists(fund, june - 1);
  const nok = moneyIn(fund, "NOK");
  const usd = moneyIn(fund, "USD");
  let matched = 0;
  for (const row of fund.borrowers) {
    const earlier = december.borrower.get(row.id);
    if (!earlier) {
      expect(nok.change(row)).toBeUndefined();
      expect(usd.change(row)).toBeUndefined();
      continue;
    }
    matched++;
    expect(nok.change(row)).toBe(row.value - earlier.value);
    expect(usd.change(row)).toBeCloseTo(
      row.value / fund.rate[june] - earlier.value / fund.rate[june - 1],
    );
  }
  expect(matched).toBe(1494);
});
