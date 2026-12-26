import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, ChevronRight, Search } from "lucide-react";
import { count, period } from "@/lib/atlas";
import { fullSum } from "@/lib/finance";
import {
  type Company,
  type Fund,
  type Money,
  type Part,
  type Totals,
  LATEST_RATE,
  US_DEBT,
  countriesAt,
  flagOf,
  inThe,
  allocation,
  isCountry,
  listedAbove,
  look,
  moves,
  noteOf,
  parts,
  percent,
  place,
  reason,
  reasonsOf,
  short,
  siliconValley,
  stake,
  totalAt,
} from "@/lib/fund";
import { LiveValue } from "./LiveValue";
import { Growth } from "./Growth";
import { openSearch } from "./Search";
import type { Place } from "./usePlace";
import { World } from "./World";
import { Years } from "./Years";

/** Amounts from one or more parts of the fund, drawn to the same scale. */
function Scale({
  rows,
  money,
}: {
  rows: {
    name: string;
    value: Partial<Record<Part, number>>;
    soft?: boolean;
  }[];
  money: Money;
}) {
  const sums = rows.map((r) =>
    Object.values(r.value).reduce((sum, v) => sum + v, 0),
  );
  const top = Math.max(...sums);
  return (
    <span className="to-scale">
      {rows.map((r, i) => (
        <span key={r.name}>
          <small>{r.name}</small>
          <span
            style={{
              width: (100 * sums[i]) / top + "%",
              opacity: r.soft ? 0.45 : 1,
            }}
          >
            {parts.map(
              (p) =>
                r.value[p] && (
                  <i
                    key={p}
                    style={{ flexGrow: r.value[p], background: look[p].color }}
                  />
                ),
            )}
          </span>
          <em>{money.bare(sums[i])}</em>
        </span>
      ))}
    </span>
  );
}

function Moves({
  title,
  list,
  open,
  note,
}: {
  title: string;
  list: Company[];
  open: (id: string) => void;
  note: (c: Company) => string;
}) {
  return (
    <div>
      <h3>{title}</h3>
      {list.map((c) => (
        <button className="row" key={c.id} onClick={() => open(c.id)}>
          <b>{c.short}</b>
          <span>{note(c)}</span>
        </button>
      ))}
    </div>
  );
}

/** Height of one country in the list, in px. The styles set the same. */
const RANK = 42;

/** The largest countries, as many as there is room for. */
function Ranks({
  countries,
  sum,
  part,
  money,
  at,
  over,
  onOver,
  onOpen,
}: {
  countries: Totals[];
  sum: number;
  part: Part | null;
  money: Money;
  at: number;
  over: string | null;
  onOver: (cc: string | null) => void;
  onOpen: (cc: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(5);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const watch = new ResizeObserver(() =>
      setRoom(Math.max(1, Math.floor((el.clientHeight + 1) / RANK))),
    );
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const value = (t: Totals) => (part ? t[part] : t.total);
  const rows = countries
    .filter((t) => isCountry(t.cc) && value(t) > 0)
    .slice(0, room);
  const top = rows.length ? value(rows[0]) : 1;
  return (
    <div className="ranks" ref={box} onPointerLeave={() => onOver(null)}>
      {rows.map((t) => (
        <button
          key={t.cc}
          data-on={t.cc === over || undefined}
          onPointerEnter={(e) => e.pointerType === "mouse" && onOver(t.cc)}
          onClick={() => onOpen(t.cc)}
        >
          <b>
            <span className="flag" aria-hidden>
              {flagOf(t.cc)}
            </span>
            {place(t.cc)}
          </b>
          <em>{money.bare(value(t), at)}</em>
          <small>{percent((100 * value(t)) / sum)}</small>
          <span className="stack" aria-hidden>
            {parts.map(
              (p) =>
                t[p] > 0 &&
                (!part || part === p) && (
                  <i
                    key={p}
                    style={{
                      width: (100 * t[p]) / top + "%",
                      background: look[p].color,
                    }}
                  />
                ),
            )}
          </span>
        </button>
      ))}
    </div>
  );
}

/** Things most readers have met, from every part of the fund and outside it. */
function Known({
  fund,
  money,
  company,
  borrower,
  building,
  where,
  refused,
}: {
  fund: Fund;
  money: Money;
  company: (id: string) => void;
  borrower: (id: string) => void;
  building: (id: string) => void;
  where: (name: string, country: string) => void;
  refused: (id: string) => void;
}) {
  const rows = useMemo(() => {
    const maker = (brand: string) =>
      fund.companies.find((c) => fund.brands[c.id]?.some((b) => b === brand));
    const share = (name: string, brand: string) => {
      const c = maker(brand);
      return (
        c && {
          name,
          note: `Shares in ${c.short}`,
          value: stake(c.own),
          color: look.eq.color,
          open: () => company(c.id),
        }
      );
    };
    const regent = fund.buildings.filter(
      (b) => b.city === "London" && /Regent St/.test(b.street),
    );
    const square = fund.buildings.find((b) => b.street === "7 Times Square");
    const state = fund.borrowers[0];
    const not = [...fund.refused.values()];
    const equinor = not.find((r) => r.name === "Equinor");
    const tobacco = not.find(
      (r) => r.brands.includes("Marlboro") && r.date < "2011",
    );
    return [
      share("iPhone", "iPhone"),
      share("Oreo, Toblerone and Freia", "Oreo"),
      share("PlayStation", "PlayStation"),
      regent.length > 0 && {
        name: "Regent Street in London",
        note: `${regent.length} properties`,
        value: regent[0].own + "%",
        color: look.re.color,
        open: () => where("Regent Street", "United Kingdom"),
      },
      square && {
        name: "7 Times Square in New York",
        note: "An office tower",
        value: square.own + "%",
        color: look.re.color,
        open: () => building(square.id),
      },
      {
        name: "The US national debt",
        note: `${money.text(state.value)} lent to the government`,
        value: percent((100 * state.value) / fund.rate[fund.last] / US_DEBT),
        color: look.fi.color,
        open: () => borrower(state.id),
      },
      equinor && {
        name: "Equinor",
        note: "The fund invests only outside Norway",
        value: "Nothing",
        open: () => refused(equinor.id),
      },
      tobacco && {
        name: "Marlboro",
        note: `Tobacco makers were shut out in ${tobacco.date.slice(0, 4)}`,
        value: "Nothing",
        open: () => refused(tobacco.id),
      },
    ].filter((r) => !!r);
  }, [fund, money, company, borrower, building, where, refused]);
  return (
    <section>
      <div className="split">
        <h2>You may know these</h2>
        <button className="look-up" onClick={openSearch}>
          <Search /> Look up something else
        </button>
      </div>
      <div className="known">
        {rows.map((r) => (
          <button
            key={r.name}
            data-none={"color" in r ? undefined : ""}
            onClick={r.open}
          >
            <i style={"color" in r ? { background: r.color } : undefined} />
            <span>
              <b>{r.name}</b>
              <small>{r.note}</small>
            </span>
            <strong>{r.value}</strong>
            <ChevronRight />
          </button>
        ))}
      </div>
    </section>
  );
}

const subject: Record<Part, string> = {
  eq: "of the shares are",
  fi: "of the bonds are",
  re: "of the real estate is",
  ri: "of the renewables are",
};

export function Front({
  fund,
  at,
  setAt,
  money,
  go,
  showProperties,
  showBuilding,
  showWhere,
  resume,
  explain,
  showSources,
  onMixPassed,
}: {
  fund: Fund;
  at: number;
  setAt: (at: number) => void;
  money: Money;
  go: (next: Partial<Place>) => void;
  showProperties: (country?: string) => void;
  showBuilding: (id: string) => void;
  showWhere: (name: string, country: string) => void;
  /** The company this reader last looked at. */
  resume?: Company;
  /** Whether the reader may not know what "mrd." is. */
  explain: boolean;
  showSources: () => void;
  onMixPassed: (passed: boolean) => void;
}) {
  const lastWeight = useRef<HTMLElement>(null);
  useEffect(() => {
    const weight = lastWeight.current!;
    // Watch the last percentage, even when the cells wrap. Ignore a row that
    // starts below the fold on a short, landscape screen.
    const observer = new IntersectionObserver(
      ([entry]) =>
        onMixPassed(
          !entry.isIntersecting &&
            entry.boundingClientRect.bottom <= (entry.rootBounds?.top ?? 0),
        ),
      { root: weight.closest(".front"), rootMargin: "0px 0px 100% 0px" },
    );
    observer.observe(weight);
    return () => observer.disconnect();
  }, [onMixPassed]);
  const [part, setPart] = useState<Part | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const now = at === fund.last;
  const total = totalAt(fund, at);
  const paid = fund.paid.at(-1)!;
  const worth = fund.worth.at(-1)!;
  const all = useMemo(() => countriesAt(fund, at), [fund, at]);
  const newest = useMemo(() => countriesAt(fund, fund.last), [fund]);
  const sumOf = (list: Totals[]) => list.reduce((s, t) => s + t.total, 0);
  const { countries, sum } = useMemo(() => {
    const value = (t: Totals) => (part ? t[part] : t.total);
    return {
      countries: all.toSorted((a, b) => value(b) - value(a)),
      sum: all.reduce((s, t) => s + value(t), 0),
    };
  }, [all, part]);
  const first = useMemo(() => {
    const list = countriesAt(fund, 0);
    return (100 * (list.find((t) => t.cc === "US")?.total ?? 0)) / sumOf(list);
  }, [fund]);
  const { up, down, fresh } = useMemo(() => moves(fund), [fund]);
  const chips = useMemo(() => siliconValley(fund), [fund]);
  const eq = (cc: string) => fund.byCountry[cc][fund.last][0];
  const shares = fund.companies.reduce((s, c) => s + c.value, 0);
  const loans = fund.borrowers.reduce((s, b) => s + b.value, 0);
  const reasons = useMemo(() => reasonsOf(fund), [fund]);
  const sizes: Record<Part, string> = {
    eq: `${count(fund.counts[at])} companies`,
    fi: `${count(all.reduce((s, t) => s + t.borrowers, 0))} borrowers`,
    re: now ? `${count(fund.buildings.length)} properties` : "",
    ri: now ? `${fund.power.length} investments` : "",
  };
  const openPart = (p: Part) => {
    if (p === "eq") go({ tab: "equities", cc: "", open: null, by: "" });
    else if (p === "fi") go({ tab: "bonds", cc: "", open: null, by: "" });
    else if (p === "re") showProperties();
    else
      go({
        tab: "overview",
        cc: "",
        open: { type: "plant", id: "all" },
        by: "",
      });
  };
  const country = (cc: string) =>
    go({ tab: "overview", cc, open: null, by: "" });
  // The story below the map is about the newest list, and so are its links.
  const tell = { cc: "", by: "", date: "" } as const;
  const company = (id: string) =>
    go({ ...tell, tab: "equities", open: { type: "company", id } });
  const borrower = (id: string) =>
    go({ ...tell, tab: "bonds", open: { type: "borrower", id } });
  const refused = (id: string) =>
    go({
      ...tell,
      tab: "equities",
      list: "out",
      open: { type: "refused", id },
    });
  const refusals = (group = "") =>
    go({ ...tell, tab: "equities", list: "out", group, open: null });
  const lead = countries.find((t) => isCountry(t.cc)) ?? countries[0];
  const leading = part ? lead[part] : lead.total;
  const usd = money.currency === "USD";
  const latest = fullSum(
    short((worth * 1000) / (usd ? LATEST_RATE : 1)),
    money.currency,
  );
  return (
    <>
      <section className="band">
        {now ? (
          <LiveValue fund={fund} money={money} />
        ) : (
          <div>
            <span className="kicker">
              On {period(fund.points[at])}, Norway’s oil fund was worth
            </span>
            <h1>{money.text(total, at)}</h1>
            <p>
              {fund.points[at].endsWith("06-30")
                ? "First-half return"
                : "Annual return"}{" "}
              {fund.ret[at] < 0 ? "−" : "+"}
              {Math.abs(fund.ret[at]).toFixed(1)}%.{" "}
              <span className="latest">
                {noteOf(fund.points[at], money, at)}
              </span>
            </p>
          </div>
        )}
        <div
          className="mix"
          role="group"
          aria-label="The four parts of the fund"
        >
          <div className="mix-heading">
            <span>Holdings · {period(fund.points[at])}</span>
            <button onClick={showSources} aria-haspopup="dialog">
              Data sources <ChevronRight />
            </button>
          </div>
          <div className="mix-bar" aria-hidden>
            {parts.map(
              (p) =>
                fund.fund[p][at] > 0 && (
                  <i
                    key={p}
                    style={{
                      flexGrow: fund.fund[p][at],
                      background: look[p].color,
                      opacity: part && part !== p ? 0.3 : 1,
                    }}
                  />
                ),
            )}
          </div>
          <div className="mix-cells" onPointerLeave={() => setPart(null)}>
            {parts.map((p) => (
              <button
                key={p}
                disabled={!fund.fund[p][at]}
                onPointerEnter={(e) => e.pointerType === "mouse" && setPart(p)}
                onFocus={(e) =>
                  e.currentTarget.matches(":focus-visible") && setPart(p)
                }
                onBlur={() => setPart(null)}
                onClick={() => {
                  // The pointer may be elsewhere when the reader comes back.
                  setPart(null);
                  openPart(p);
                }}
              >
                <span>
                  <i style={{ background: look[p].color }} />
                  {look[p].name}
                </span>
                <b ref={p === "ri" ? lastWeight : undefined}>
                  {allocation(fund, at, p)}
                </b>
                <small>
                  {fund.fund[p][at] ? (
                    <>
                      <span>{money.bare(fund.fund[p][at], at)}</span>
                      <span>{sizes[p]}</span>
                    </>
                  ) : (
                    "Not yet"
                  )}
                </small>
                <ArrowRight aria-hidden />
              </button>
            ))}
          </div>
          {explain && (
            <p className="unit">
              {usd
                ? "$1bn is a billion US dollars"
                : "1 mrd. kr is a billion kroner"}
            </p>
          )}
        </div>
      </section>

      <section className="where" aria-label="Where the money is">
        <div className="where-head">
          <h2>
            {percent((100 * leading) / sum, 0)}{" "}
            {part ? subject[part] : "of its holdings are"} in {inThe(lead.cc)}
          </h2>
          <p>
            {part || !now
              ? `${money.text(leading, at)} of the ${money.bare(sum, at)} on the list.`
              : `In 1998 it was ${percent(first, 0)}. Choose a country to go there.`}
          </p>
        </div>
        <Ranks
          countries={countries}
          sum={sum}
          part={part}
          money={money}
          at={at}
          over={over}
          onOver={setOver}
          onOpen={country}
        />
        <button
          className="all-countries"
          onClick={() => go({ tab: "overview", cc: "", open: null, by: "map" })}
        >
          Browse all {all.filter((t) => isCountry(t.cc)).length} countries on a
          map <ArrowRight />
        </button>
        <div className="where-map">
          <World
            fund={fund}
            at={at}
            part={part}
            money={money}
            over={over}
            onOver={setOver}
            onOpen={country}
          />
          <Years
            fund={fund}
            at={at}
            setAt={setAt}
            money={money}
            value={(i) => totalAt(fund, i)}
            label="in all"
          />
        </div>
      </section>

      <div className="story">
        {!now && (
          <p className="newest">
            The examples below use the latest holdings, dated 30 June 2026.{" "}
            <button onClick={() => setAt(fund.last)}>Go back to it</button>
          </p>
        )}
        {resume && (
          <button className="resume" onClick={() => company(resume.id)}>
            Continue with {resume.short} <ArrowRight />
          </button>
        )}
        <Known
          fund={fund}
          money={money}
          company={company}
          borrower={borrower}
          building={showBuilding}
          where={showWhere}
          refused={refused}
        />

        <section className="wide">
          <div className="lead">
            <h2>
              {percent(100 * (1 - paid / worth), 0)} came from returns and
              currency changes
            </h2>
            <p>
              By 30 September 2026 the fund was worth {money.kroner(worth)}. Of
              that, {money.kroner(paid)} came from Norway’s deposits since 1996,
              after withdrawals and management costs.
            </p>
            <p>
              In the ten years to June 2026, the fund returned{" "}
              <b>9.39% a year</b> before management costs, measured in its
              currency basket. That was <b>0.24 percentage points</b> a year
              above the{" "}
              <a
                href="https://www.nbim.no/en/news-and-insights/reports/2026/half-year-report-2026/web-report-half-year-report-2026/"
                target="_blank"
                rel="noreferrer"
              >
                Ministry of Finance’s benchmark
              </a>
              .
            </p>
          </div>
          <Growth fund={fund} money={money} latest={usd ? latest : undefined} />
        </section>

        <section>
          <h2>To get a feel for the size</h2>
          <div className="cards">
            <button onClick={() => company(fund.companies[0].id)}>
              <h3>
                {fund.companies[0].short} outweighs all the real estate and
                renewables
              </h3>
              <Scale
                money={money}
                rows={[
                  {
                    name: `Shares in ${fund.companies[0].short}`,
                    value: { eq: fund.companies[0].value },
                  },
                  {
                    name: `${look.re.name} and ${look.ri.name.toLowerCase()}`,
                    value: {
                      re: fund.fund.re[fund.last],
                      ri: fund.fund.ri[fund.last],
                    },
                  },
                ]}
              />
              <span className="go">
                See {fund.companies[0].short} year by year <ArrowRight />
              </span>
            </button>
            <button
              onClick={() =>
                go({
                  tab: "equities",
                  cc: "US",
                  open: { type: "company", id: fund.companies[0].id },
                  by: "map",
                  date: "",
                })
              }
            >
              <h3>
                One valley holds {percent((100 * chips.value) / shares, 0)} of
                the shares
              </h3>
              <Scale
                money={money}
                rows={[
                  {
                    name: `${chips.n} companies in Silicon Valley`,
                    value: { eq: chips.value },
                  },
                  {
                    name: "All of Japan",
                    value: { eq: eq("JP") },
                    soft: true,
                  },
                  {
                    name: "All of the UK",
                    value: { eq: eq("GB") },
                    soft: true,
                  },
                  {
                    name: "All of Germany",
                    value: { eq: eq("DE") },
                    soft: true,
                  },
                ]}
              />
              <span className="go">
                See the head offices on the map <ArrowRight />
              </span>
            </button>
            <button onClick={() => borrower(fund.borrowers[0].id)}>
              <h3>
                {percent((100 * fund.borrowers[0].value) / loans, 0)} of what it
                lends goes to the US government
              </h3>
              <Scale
                money={money}
                rows={[
                  {
                    name: "US government",
                    value: { fi: fund.borrowers[0].value },
                  },
                  {
                    name: `The other ${count(fund.borrowers.length - 1)} borrowers`,
                    value: { fi: loans - fund.borrowers[0].value },
                    soft: true,
                  },
                ]}
              />
              <span className="go">
                See the loans year by year <ArrowRight />
              </span>
            </button>
          </div>
        </section>

        <section className="pair">
          <div>
            <h2>NBIM press releases</h2>
            <ul className="news">
              {fund.news.map(([date, text, url]) => (
                <li key={url}>
                  <a href={url} target="_blank" rel="noreferrer">
                    <time dateTime={date}>{period(date)}</time>
                    <span>{text}</span>
                    <ArrowUpRight />
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2>What it refuses to own</h2>
            <p>
              {fund.excluded.length} companies are shut out, {reasons[0][1]} of
              them for coal, according to{" "}
              <a
                href="https://www.nbim.no/en/responsible-investment/exclusion-of-companies/"
                target="_blank"
                rel="noreferrer"
              >
                NBIM’s list of {period(fund.excludedOn)}
              </a>
              . New decisions have been on hold since November 2025, while the
              rules are reviewed.
            </p>
            <div className="reasons">
              {reasons.slice(0, 6).map(([key, n]) => (
                <button key={key} onClick={() => refusals(key)}>
                  <span>
                    {reason(key)[0].toUpperCase() + reason(key).slice(1)}
                  </span>
                  <i style={{ width: (100 * n) / reasons[0][1] + "%" }} />
                  <b>{n}</b>
                </button>
              ))}
            </div>
            <button className="more" onClick={() => refusals()}>
              All {fund.excluded.length} companies
            </button>
          </div>
        </section>

        <section>
          <h2>Since 31 December</h2>
          <p>
            How much of each company the fund owned at the end of 2025 and on 30
            June 2026. Changes are for holdings above {listedAbove(money)}. New
            companies are listed by value.
          </p>
          <div className="moves">
            <Moves
              title="Owns more of"
              list={up.slice(0, 5)}
              open={company}
              note={(c) => `${stake(c.ownBefore)} → ${stake(c.own)}`}
            />
            <Moves
              title="Owns less of"
              list={down.slice(0, 5)}
              open={company}
              note={(c) => `${stake(c.ownBefore)} → ${stake(c.own)}`}
            />
            <Moves
              title="New on the list"
              list={fresh.slice(0, 5)}
              open={company}
              note={(c) => money.bare(c.value)}
            />
          </div>
          <button
            className="more"
            onClick={() =>
              go({ ...tell, tab: "equities", open: null, list: "up" })
            }
          >
            All changes
          </button>
        </section>

        <footer className="about-numbers">
          <h3>About the numbers</h3>
          <button className="more" onClick={showSources} aria-haspopup="dialog">
            Data sources <ChevronRight />
          </button>
          <p>
            Holdings are from the fund’s own lists, the newest dated 30 June
            2026. Country totals add up to {money.text(sumOf(newest))} on that
            date. The four investment categories also include cash and
            derivatives. The disclosed value of{" "}
            {money.text(totalAt(fund, fund.last))} deducts deferred tax and
            management fees due. It is rounded to the nearest million. The live
            estimate comes separately from NBIM. Its dollar equivalent uses the
            latest published Norges Bank exchange rate.
            {!usd &&
              " Kroner are written the Norwegian way: 1 mrd. is 1,000 million, a billion in English."}{" "}
            This site is unofficial and independent of Norges Bank Investment
            Management.
          </p>
        </footer>
      </div>
    </>
  );
}
