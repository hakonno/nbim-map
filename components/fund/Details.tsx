import { DateTrace } from "./DateTrace";
import { SortButton } from "../SortButton";
import type { Order } from "@/lib/holdingOrder";
import {
  ArrowUpRight,
  Ban,
  ChartNoAxesCombined,
  ChevronRight,
  ExternalLink,
  Layers2,
  MapPin,
  Sun,
  UtilityPole,
  Wind,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { count, fold, period } from "@/lib/atlas";
import {
  type Borrower,
  type Company,
  type Fund,
  type Lists,
  type Money,
  type Totals,
  NORWEGIAN,
  countriesAt,
  flagOf,
  inThe,
  isCountry,
  lentAt,
  look,
  parts,
  percent,
  place,
  propertyCountry,
  reason,
  reasonName,
  slug,
  spoken,
  stake,
  totalAt,
} from "@/lib/fund";
import type { History, Place } from "./usePlace";

type Shared = {
  fund: Fund;
  /** The list on screen. For a moment it can be the one before `at`. */
  lists: Lists;
  /** The date the reader has chosen. */
  at: number;
  setAt: (at: number) => void;
  money: Money;
  go: (next: Partial<Place>) => void;
  showProperties: (country?: string) => void;
};

/** One value for every list since 1998. Choosing a bar changes the date. */
function Bars({
  fund,
  at,
  setAt,
  values,
  say,
  none = "Not on the list",
  title,
  color,
}: {
  fund: Fund;
  at: number;
  setAt: (at: number) => void;
  /** null where there is nothing to show. */
  values: (number | null)[];
  say: (value: number, i: number) => string;
  /** What null means. */
  none?: string;
  title: string;
  color?: string;
}) {
  const top = Math.max(...values.map((v) => v ?? 0));
  const text = (i: number) => {
    const v = values[i];
    return v === null ? none : say(v, i);
  };
  return (
    <section className="history">
      <h2>{title}</h2>
      <p className="change">
        <b>{text(at)}</b> {period(fund.points[at])}
      </p>
      <div className="market-chart">
        {values.map((v, i) => (
          <button
            key={i}
            title={`${period(fund.points[i])} · ${text(i)}`}
            aria-label={`${period(fund.points[i])}, ${text(i)}`}
            aria-pressed={i === at}
            onClick={() => setAt(i)}
          >
            <i
              style={{
                height: v && v > 0 ? Math.max(2, (100 * v) / top) + "%" : 0,
                background: i === at ? color : undefined,
              }}
            />
          </button>
        ))}
        <DateTrace at={at} count={values.length} />
      </div>
      <div className="chart-years">
        <span>1998</span>
        <span>2026</span>
      </div>
    </section>
  );
}

/** Stands in for the charts until the years before have arrived. */
function Late({ failed, retry }: History) {
  return (
    <p className="note" role="status">
      {failed ? (
        <>
          Could not load the years before.{" "}
          <button className="retry" onClick={retry}>
            Try again
          </button>
        </>
      ) : (
        "Loading the years before…"
      )}
    </p>
  );
}

/** The first and the last year on the list: "2001–2014". */
function yearsOn(fund: Fund, values: (number | null)[]) {
  const year = (i: number) => fund.points[i].slice(0, 4);
  const first = year(values.findIndex((v) => v !== null));
  const last = year(values.findLastIndex((v) => v !== null));
  return first === last ? first : `${first}–${last}`;
}

function Cross({
  icon,
  title,
  note,
  onClick,
}: {
  icon: ReactNode;
  title: ReactNode;
  note: string;
  onClick: () => void;
}) {
  return (
    <button className="crosslink" onClick={onClick}>
      {icon}
      <span>
        {title}
        <small>{note}</small>
      </span>
      <ChevronRight />
    </button>
  );
}

/** A short story with its source. */
function Told({
  title,
  text,
  url,
}: {
  title: string;
  text: string;
  url: string;
}) {
  return (
    <a className="here" href={url} target="_blank" rel="noreferrer">
      <span>
        <small>{title}</small>
        {text}
      </span>
      <ExternalLink />
    </a>
  );
}

export function CompanyDetails({
  id,
  history,
  onMap,
  ...shared
}: Shared & { id: string; history: History; onMap: () => void }) {
  const { fund, lists, at, setAt, money, go } = shared;
  const now = fund.company.get(id);
  const { past } = history;
  // The numbers of the date on screen, from whichever has arrived first.
  const row = lists.at === at ? lists.company.get(id) : undefined;
  if (!now && !row && !past)
    return past === null ? (
      <p>This company is not on any list we have.</p>
    ) : (
      <Late {...history} />
    );
  const known = lists.at === at || !!past;
  const on = !!row || (past?.values[at] ?? null) !== null;
  const value = row?.value ?? past?.values[at] ?? 0;
  const own = row?.own ?? past?.own?.[at] ?? 0;
  const name = now?.name ?? past?.name ?? row!.name;
  const cc = row?.cc ?? now?.cc ?? past!.cc;
  const sector = row?.sector ?? now?.sector;
  const notes = fund.reviews?.[id];
  const review = notes?.[fund.points[at]];
  const newest = at === fund.last;
  const one = own ? Math.round(100 / own) : 0;
  const gains = fund.gains.rows[id];
  const office = fund.offices[id];
  const change =
    now && newest && now.before > 0 && now.ownBefore && own
      ? own - now.ownBefore
      : 0;
  const familiar = fund.brands[id]?.filter(
    (b) => fold(b) !== fold(now?.short ?? name),
  );
  const story = fund.facts[id];
  const profile = newest && fund.profiles?.[id];
  const ticker = newest && spoken(now?.ticker);
  const votes = "https://www.nbim.no/en/responsible-investment/voting/our-voting-records/";
  const peers =
    row && value > 0 && isCountry(cc)
      ? lists.companies.filter((c) => c.cc === cc && c.sector === row.sector)
      : [];
  const industry = row && fund.sectors[row.sector];
  return (
    <>
      <span className="kicker">
        <span className="selection-mark" aria-hidden />
        {sector === undefined ? "Company" : fund.sectors[sector]}
      </span>
      <h1>{name}</h1>
      <p className="address">
        {flagOf(cc)} {place(cc)}
        {ticker && ` · ${ticker}`} ·{" "}
        {on && value > 0 && row
          ? `By value, no. ${count(row.rank)} of ${count(lists.companies.length)} on ${period(fund.points[at])}`
          : `${on || !known ? "" : "Not on the list of "}${period(fund.points[at])}`}
      </p>
      {profile && (
        <p className="company-profile">
          {profile[0]}{" "}
          <a href={profile[1]} target="_blank" rel="noreferrer">
            Company source <ExternalLink />
          </a>
        </p>
      )}
      <dl className="property-facts">
        {on &&
          (!own ? (
            <div>
              <dt>Fund’s stake</dt>
              <dd>
                {review?.kind === "uncertain"
                  ? "Uncertain · see note below"
                  : "None given. It is below 0.01%, or left out of the fund’s list"}
              </dd>
            </div>
          ) : (
            <div className="ownership">
              <dt>Fund’s stake</dt>
              <dd>{stake(own)}</dd>
              <dd>
                {one > 1
                  ? `About 1 in every ${count(one)} shares`
                  : one
                    ? "Most of the shares"
                    : "Of the company"}
              </dd>
              <dd className="ownership-track" aria-hidden="true">
                <i style={{ width: `max(3px, ${own}%)` }} />
              </dd>
            </div>
          ))}
        {on && (
          <div>
            <dt>Value of the shares</dt>
            <dd>
              {money.text(value, at)}
              {value < 0 && (
                <small>
                  Below zero, because the fund had sold more than it owned
                </small>
              )}
            </dd>
          </div>
        )}
        {value > 0 && (
          <div>
            <dt>Share of the whole fund</dt>
            <dd>{percent((100 * value) / totalAt(fund, at), 2)}</dd>
          </div>
        )}
        {now && Math.abs(change) > 0.004 && (
          <div>
            <dt>Since 31 December</dt>
            <dd>
              <span className={change < 0 ? "minus" : "plus"}>
                {change < 0 ? "−" : "+"}
                {Math.abs(change).toFixed(2)} points
              </span>{" "}
              from {stake(now.ownBefore)}
              <small>
                The stake also moves when the company issues or buys back shares
              </small>
            </dd>
          </div>
        )}
        {(now || past) && (
          <div>
            <dt>{now ? "First on the list" : "On the lists"}</dt>
            <dd>{now ? now.since : yearsOn(fund, past!.values)}</dd>
          </div>
        )}
        {now && newest && now.bonds > 0 && (
          <div>
            <dt>The fund also lends it</dt>
            <dd>{money.text(now.bonds)}</dd>
          </div>
        )}
        {newest && familiar?.length > 0 && (
          <div>
            <dt>Known for</dt>
            <dd>{familiar.slice(0, 6).join(", ")}</dd>
          </div>
        )}
      </dl>
      {review && (
        <Told
          title={review.kind === "uncertain" ? "Why the stake is uncertain" : "Source for this date"}
          text={
            review.kind === "uncertain"
              ? `NBIM lists ${stake(review.original)}. ${review.reason} We leave it out of comparisons.`
              : review.kind === "stake"
                ? "The stake comes from the ownership column in NBIM’s original report. The downloadable list gives a different figure."
                : "The value comes from NBIM’s original report. The downloadable list appears to include digits from the company name in the amount."
          }
          url={review.source}
        />
      )}
      {newest && story && (
        <Told title={story[0]} text={story[1]} url={story[2]} />
      )}
      {industry && peers.length > 1 && (
        <Cross
          icon={<ChartNoAxesCombined />}
          title={<><b>{industry}</b> in {inThe(cc)}</>}
          note={`No. ${count(peers.indexOf(row!) + 1)} of ${count(peers.length)} by value held`}
          onClick={() =>
            go({ tab: "equities", cc, open: null, by: "", group: slug(industry) })
          }
        />
      )}
      {office && (
        <Cross
          icon={<MapPin />}
          title={
            <>
              {newest ? "Head office" : "Current head office"} in{" "}
              <b>{office[2]}</b>
            </>
          }
          note="See what else is there"
          onClick={onMap}
        />
      )}
      <Cross
        icon={<span className="flag">{flagOf(cc)}</span>}
        title={
          <>
            Everything in <b>{inThe(cc)}</b>
          </>
        }
        note="All the fund has there"
        onClick={() => go({ tab: "overview", cc, open: null, by: "" })}
      />
      {past ? (
        <>
          <Bars
            fund={fund}
            at={at}
            setAt={setAt}
            title="Value over time"
            values={past.values}
            say={(v, i) => money.text(v, i)}
            color={look.eq.color}
          />
          {past.own && (
            <Bars
              fund={fund}
              at={at}
              setAt={setAt}
              title="Stake over time"
              values={past.own}
              say={(v, i) =>
                v ? stake(v) : notes?.[fund.points[i]]?.kind === "uncertain"
                  ? "Uncertain stake"
                  : "No stake given"
              }
              color={look.eq.color}
            />
          )}
        </>
      ) : (
        <Late {...history} />
      )}
      {gains?.some((g) => g !== null) && (
        <section className="history">
          <h2>What the fund made or lost on it</h2>
          <dl className="gains">
            {gains.map(
              (g, i) =>
                g !== null && (
                  <div key={i}>
                    <dt>
                      {fund.gains.periods[i][0].replace("H1", "First half of")}
                    </dt>
                    <dd className={g < 0 ? "minus" : undefined}>
                      {g > 0 ? "+" : "−"}
                      {money.kroner(Math.abs(g))}
                    </dd>
                  </div>
                ),
            )}
          </dl>
          <p className="note">
            From the fund’s own lists of its best and worst holdings. Years
            without a figure were not on them.
          </p>
        </section>
      )}
      <div className="actions">
        {now && (
          <a
            href={`https://www.nbim.no/en/investments/all-investments/#/${fund.points[fund.last]}/0-equity/${id}`}
            target="_blank"
            rel="noreferrer"
          >
            {newest ? "NBIM record" : "Latest NBIM record"} <ExternalLink />
          </a>
        )}
        <a
          href={ticker ? `${votes}?st=Ticker&votingquery=${encodeURIComponent(ticker)}` : votes}
          target="_blank"
          rel="noreferrer"
        >
          Search NBIM’s votes{ticker && ` · ${ticker}`} <ExternalLink />
        </a>
      </div>
    </>
  );
}

export function BorrowerDetails({
  id,
  history,
  ...shared
}: Shared & { id: string; history: History }) {
  const { fund, lists, at, setAt, money, go } = shared;
  const now = fund.borrower.get(id);
  const { past } = history;
  const row = lists.at === at ? lists.borrower.get(id) : undefined;
  if (!now && !row && !past)
    return past === null ? (
      <p>This borrower is not on any list we have.</p>
    ) : (
      <Late {...history} />
    );
  const known = lists.at === at || !!past;
  const on = !!row || (past?.values[at] ?? null) !== null;
  const value = row?.value ?? past?.values[at] ?? 0;
  const cc = row?.cc ?? now?.cc ?? past!.cc;
  const kind = row?.kind ?? now?.kind;
  const newest = at === fund.last;
  const all = lentAt(fund, at);
  const owned =
    now &&
    newest &&
    fund.companies.find(
      (c) =>
        c.cc === now.cc &&
        c.name.toLowerCase() === now.name.toLowerCase() &&
        c.bonds > 0,
    );
  return (
    <>
      <span className="kicker">
        <span className="selection-mark" aria-hidden />
        {kind === undefined ? "Borrower" : fund.kinds[kind]}
      </span>
      <h1>
        {now?.name.replace("United States of America", "the United States") ??
          past?.name ??
          row!.name}
      </h1>
      <p className="address">
        {flagOf(cc)} {place(cc)} ·{" "}
        {on && value > 0 && row
          ? `By value, no. ${count(row.rank)} of ${count(lists.borrowers.length)} on ${period(fund.points[at])}`
          : `${on || !known ? "" : "Not on the list of "}${period(fund.points[at])}`}
      </p>
      {on && (
        <dl className="property-facts">
          <div className="ownership loan">
            <dt>Lent by the fund</dt>
            <dd>{money.text(value, at)}</dd>
            <dd>
              {value < 0
                ? "Below zero, because the fund had sold more than it owned"
                : `${percent((100 * value) / all)} of the bonds on the list`}
            </dd>
            {value > 0 && (
              <dd className="ownership-track" aria-hidden="true">
                <i
                  style={{
                    width: `max(3px, ${(100 * value) / all}%)`,
                    background: look.fi.color,
                  }}
                />
              </dd>
            )}
          </div>
          {now && newest && (
            <div>
              <dt>On 31 December</dt>
              <dd>
                {now.before
                  ? money.text(now.before, fund.last - 1)
                  : "Not on the list"}
              </dd>
            </div>
          )}
        </dl>
      )}
      {!now && past && (
        <dl className="property-facts">
          <div>
            <dt>On the lists</dt>
            <dd>{yearsOn(fund, past.values)}</dd>
          </div>
        </dl>
      )}
      <p className="note">
        A bond is a loan that can be traded. The amount is what the bonds are
        worth, which also moves with interest rates and currencies.
      </p>
      {owned && (
        <Cross
          icon={<ChartNoAxesCombined />}
          title={
            <>
              The fund also{" "}
              <b>{owned.own ? `owns ${stake(owned.own)}` : "has shares"}</b>{" "}
              {owned.own ? "of" : "in"} {owned.short}
            </>
          }
          note={money.text(owned.value) + " in shares"}
          onClick={() =>
            go({
              tab: "equities",
              open: { type: "company", id: owned.id },
              cc: "",
              by: "",
            })
          }
        />
      )}
      {isCountry(cc) && (
        <Cross
          icon={<span className="flag">{flagOf(cc)}</span>}
          title={
            <>
              Everything in <b>{inThe(cc)}</b>
            </>
          }
          note="All the fund has there"
          onClick={() => go({ tab: "overview", cc, open: null, by: "" })}
        />
      )}
      {past ? (
        <Bars
          fund={fund}
          at={at}
          setAt={setAt}
          title="Value over time"
          values={past.values}
          say={(v, i) => money.text(v, i)}
          color={look.fi.color}
        />
      ) : (
        <Late {...history} />
      )}
    </>
  );
}

function Few<T extends Company | Borrower>({
  title,
  list,
  open,
  more,
  onMore,
  money,
  at,
}: {
  title: string;
  list: T[];
  open: (id: string) => void;
  more: string;
  onMore: () => void;
  money: Money;
  at: number;
}) {
  if (!list.length) return null;
  return (
    <section className="few">
      <h2>{title}</h2>
      {list.map((c) => (
        <button className="row" key={c.id} onClick={() => open(c.id)}>
          <b>{c.short}</b>
          <strong>{money.bare(c.value, at)}</strong>
        </button>
      ))}
      <button className="more" onClick={onMore}>
        {more}
      </button>
    </section>
  );
}

/** What the companies in a country do, against the fund as a whole. */
function Sectors({
  fund,
  at,
  cc,
  companies,
  go,
}: Pick<Shared, "fund" | "at" | "go"> & { cc: string; companies: Company[] }) {
  const owned = companies.filter((c) => c.value > 0);
  const sum = (rows: Company[]) => rows.reduce((s, c) => s + c.value, 0);
  const all = sum(owned);
  const everywhere = Object.values(fund.bySector).reduce(
    (s, dates) => s + dates[at][0],
    0,
  );
  const rows = [...Map.groupBy(owned, (c) => c.sector)]
    .map(([sector, list]) => ({
      sector,
      n: list.length,
      here: (100 * sum(list)) / all,
      usual: (100 * fund.bySector[sector][at][0]) / everywhere,
    }))
    .sort((a, b) => b.here - a.here);
  // A handful of companies says little about a country.
  if (owned.length < 3 || rows.length < 2) return null;
  const top = Math.max(rows[0].here, ...rows.slice(0, 5).map((r) => r.usual));
  return (
    <section className="few">
      <h2>Largest sectors</h2>
      <div className="country-parts sectors">
        {rows.slice(0, 5).map((r) => (
          <button
            key={r.sector}
            title={`${percent(r.here)} of the shares here, ${percent(r.usual)} of all the fund’s shares`}
            onClick={() =>
              go({
                tab: "equities",
                cc,
                open: null,
                by: "",
                group: slug(fund.sectors[r.sector]),
              })
            }
          >
            <span>
              <b>{fund.sectors[r.sector]}</b>
              <small>
                {count(r.n)} {r.n === 1 ? "company" : "companies"}
              </small>
            </span>
            <strong>{percent(r.here, 0)}</strong>
            <ChevronRight />
            <span className="part-bar">
              <i
                style={{
                  width: (100 * r.here) / top + "%",
                  background: look.eq.color,
                }}
              />
              <em style={{ left: (100 * r.usual) / top + "%" }} />
            </span>
          </button>
        ))}
      </div>
      <p className="note usual">
        <em aria-hidden /> The sector’s part of all the fund’s shares
      </p>
    </section>
  );
}

/** Everything the fund has in one country. */
export function CountryDetails({
  cc,
  companies,
  borrowers,
  ...shared
}: Shared & { cc: string; companies: Company[]; borrowers: Borrower[] }) {
  const { fund, lists, at, setAt, money, go, showProperties } = shared;
  const years = fund.points.map((_, i) => {
    const list = countriesAt(fund, i);
    const t = list.find((x) => x.cc === cc);
    return t ? (100 * t.total) / list.reduce((s, x) => s + x.total, 0) : null;
  });
  const numbers = fund.points.map((_, i) => fund.byCountry[cc]?.[i][1] || null);
  const t: Totals | undefined = countriesAt(fund, at).find((x) => x.cc === cc);
  const now = at === fund.last;
  const homes = fund.buildings.filter((b) => b.cc === cc).length;
  const farms = fund.power.filter((p) => p.cc === cc).length;
  const told = [...fund.news, ...fund.events]
    .filter((n) => n[3] === cc)
    .sort((a, b) => b[0].localeCompare(a[0]));
  const out = [...fund.refused.values()]
    .filter((r) => r.cc === cc && r.date)
    .sort((a, b) => b.date.localeCompare(a.date));
  const many = (n: number, one: string, more: string) =>
    `${count(n)} ${n === 1 ? one : more}`;
  const note = {
    eq: t && many(t.companies, "company", "companies"),
    fi: t && many(t.borrowers, "borrower", "borrowers"),
    re: now ? many(homes, "property", "properties") : "",
    ri: now ? many(farms, "investment", "investments") : "",
  };
  const show = {
    eq: () => go({ tab: "equities", cc, open: null, by: "" }),
    fi: () => go({ tab: "bonds", cc, open: null, by: "" }),
    re: () => showProperties(propertyCountry[cc]),
    ri: () =>
      go({ tab: "overview", cc, open: { type: "plant", id: "all" }, by: "" }),
  };
  return (
    <>
      <span className="kicker">
        <span className="selection-mark" aria-hidden />
        Norway’s oil fund in
      </span>
      <h1>
        <span className="flag" aria-hidden>
          {flagOf(cc)}
        </span>{" "}
        {place(cc)}
      </h1>
      {t ? (
        <p className="address">
          <b>{money.text(t.total, at)}</b> on {period(fund.points[at])},{" "}
          {percent(years[at]!)} of all its holdings.
        </p>
      ) : (
        <p className="address">Nothing here on {period(fund.points[at])}.</p>
      )}
      {t && (
        <div className="country-parts">
          {parts.map(
            (p) =>
              (t[p] !== 0 ||
                (p === "eq" && t.companies > 0) ||
                (p === "fi" && t.borrowers > 0)) && (
                <button key={p} onClick={show[p]}>
                  <i style={{ background: look[p].color }} />
                  <span>
                    <b>{look[p].name}</b>
                    <small>
                      {note[p]}
                      {t[p] < 0 && ", more sold than owned"}
                    </small>
                  </span>
                  <strong>{money.bare(t[p], at)}</strong>
                  <ChevronRight />
                  <span className="part-bar">
                    <i
                      style={{
                        width:
                          t[p] > 0 && t.total > 0
                            ? `max(2px, ${Math.min(100, (100 * t[p]) / t.total)}%)`
                            : 0,
                        background: look[p].color,
                      }}
                    />
                  </span>
                </button>
              ),
          )}
        </div>
      )}
      {told.length > 0 && (
        <section className="few">
          <h2>What has happened here</h2>
          <ul className="news">
            {told.map(([date, text, url]) => (
              <li key={url}>
                <a href={url} target="_blank" rel="noreferrer">
                  <time dateTime={date}>{period(date)}</time>
                  <span>
                    <small className="news-source">
                      {/submissions-to-ministry|brev-til-finansdepartementet/.test(
                        url,
                      )
                        ? "NBIM letter"
                        : "NBIM press release"}
                    </small>
                    {text}
                  </span>
                  <ArrowUpRight />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Sectors
        fund={fund}
        at={lists.at}
        cc={cc}
        companies={companies}
        go={go}
      />
      <Few
        title="Largest companies"
        list={companies.filter((c) => c.value > 0).slice(0, 6)}
        open={(id) => go({ open: { type: "company", id } })}
        more={
          companies.length > 6
            ? `All ${count(companies.length)} companies here`
            : "See them all"
        }
        onMore={show.eq}
        money={money}
        at={lists.at}
      />
      <Few
        title="Largest borrowers"
        list={borrowers.filter((b) => b.value > 0).slice(0, 4)}
        open={(id) => go({ open: { type: "borrower", id } })}
        more={
          borrowers.length > 4
            ? `All ${count(borrowers.length)} borrowers here`
            : "See them all"
        }
        onMore={show.fi}
        money={money}
        at={lists.at}
      />
      {out.length > 0 && (
        <section className="few">
          <h2>Shut out here</h2>
          {out.slice(0, 5).map((r) => (
            <button
              className="row"
              key={r.id}
              onClick={() => go({ open: { type: "refused", id: r.id } })}
            >
              <span>
                <b>{r.name}</b>
                <small>{r.reasons.map(reasonName).join(" · ")}</small>
              </span>
              <span>{r.date.slice(0, 4)}</span>
            </button>
          ))}
          <button
            className="more"
            onClick={() =>
              go({
                tab: "equities",
                cc: out.length > 5 ? cc : "",
                open: null,
                list: "out",
                by: "",
              })
            }
          >
            {out.length > 5
              ? `All ${out.length} here`
              : `All ${fund.excluded.length} the fund has shut out`}
          </button>
        </section>
      )}
      {numbers.some((n) => n) && (
        <Bars
          fund={fund}
          at={at}
          setAt={setAt}
          title="Companies on the list"
          values={numbers}
          none="None"
          say={(n) => many(n, "company", "companies")}
          color={look.eq.color}
        />
      )}
      <Bars
        fund={fund}
        at={at}
        setAt={setAt}
        title="Share of the holdings since 1998"
        values={years}
        none="Nothing here"
        say={(v) => percent(v)}
      />
    </>
  );
}

/** Every country, with all that has an address on the real map. */
export function WorldDetails({ ...shared }: Shared) {
  const { fund, lists, at, money, go } = shared;
  const countries = countriesAt(fund, at);
  const sum = countries.reduce((s, t) => s + t.total, 0);
  const placed = lists.companies.filter((c) => fund.offices[c.id]);
  const worth = (rows: Company[]) => rows.reduce((s, c) => s + c.value, 0);
  return (
    <>
      <span className="kicker">Norway’s oil fund</span>
      <h1>All countries</h1>
      <p className="intro">
        The map has the head offices of {count(placed.length)} of the{" "}
        {count(lists.companies.length)} companies, with{" "}
        {percent((100 * worth(placed)) / worth(lists.companies), 0)} of the
        value. {fund.fund.re[at] > 0 && "Properties show when you zoom in. "}
        Bonds have no address, so they are only in the list.
      </p>
      <div className="holding head">
        <span>
          {countries.filter((t) => isCountry(t.cc)).length} countries{" "}
          <small>{period(fund.points[at])}</small>
        </span>
        <span>Share</span>
        <span>{money.currency === "USD" ? "US dollars" : "Kroner"}</span>
      </div>
      {countries.map((t) => (
        <button
          className="row holding"
          key={t.cc}
          disabled={!isCountry(t.cc)}
          onClick={() => go({ cc: t.cc, by: "" })}
        >
          <b>
            <span className="flag" aria-hidden>
              {flagOf(t.cc)}
            </span>{" "}
            {place(t.cc)}
          </b>
          <span>{percent((100 * t.total) / sum)}</span>
          <strong>{money.bare(t.total, at)}</strong>
        </button>
      ))}
    </>
  );
}

/** A company the fund does not own, and why. */
export function RefusedDetails({
  id,
  history,
  ...shared
}: Shared & { id: string; history: History }) {
  const { fund, money, go } = shared;
  const one = fund.refused.get(id);
  const past = one?.owned ? history.past : null;
  const last = past ? past.values.findLastIndex((v) => v !== null) : -1;
  // These pages have no date, so the chart keeps its own.
  const [bar, setBar] = useState<{ id: string; at: number }>();
  if (!one) return <p>This company is not on any list we have.</p>;
  const norwegian = one.why === NORWEGIAN;
  // Those shut out for the same reason, the latest first.
  const same = [...fund.refused.values()]
    .filter((r) => r.reasons.includes(one.why) && r !== one)
    .sort((a, b) => b.date.localeCompare(a.date));
  const open = (next: string) => go({ open: { type: "refused", id: next } });
  const lent = one.owned?.[0] === "fi";
  const stood = past?.own?.[last];
  return (
    <>
      <span className="kicker">Not owned</span>
      <h1>{one.name}</h1>
      <p className="address">
        <Ban aria-hidden />{" "}
        {norwegian
          ? "A Norwegian company"
          : `On the list of those shut out since ${period(one.date)}`}
      </p>
      <dl className="property-facts">
        <div>
          <dt>Why</dt>
          <dd>
            {norwegian
              ? "The fund invests only outside Norway"
              : one.reasons
                  .map(
                    (key) =>
                      reason(key)[0].toUpperCase() + reason(key).slice(1),
                  )
                  .join(" · ")}
          </dd>
        </div>
        {one.brands.length > 0 && (
          <div>
            <dt>Known for</dt>
            <dd>{one.brands.join(", ")}</dd>
          </div>
        )}
        {past && (
          <div>
            <dt>Last on the fund’s list</dt>
            <dd>
              {period(fund.points[last])}
              <small>
                {money.text(past.values[last]!, last)}{" "}
                {lent ? "in bonds" : "in shares"}
                {stood ? `, ${stake(stood)} of the company` : ""}
                {fold(past.name) !== fold(one.name) && `, as ${past.name}`}
              </small>
            </dd>
          </div>
        )}
      </dl>
      {one.story && (
        <Told
          title="What was behind it"
          text={one.story[0]}
          url={one.story[1]}
        />
      )}
      {past ? (
        <Bars
          fund={fund}
          at={bar?.id === id ? bar.at : last}
          setAt={(at) => setBar({ id, at })}
          title={lent ? "What the fund lent it" : "What the fund had in it"}
          values={past.values}
          say={(v, i) => money.text(v, i)}
          color={look[lent ? "fi" : "eq"].color}
        />
      ) : (
        one.owned && <Late {...history} />
      )}
      {same.length > 0 && (
        <section className="few">
          <h2>
            {norwegian
              ? "Other Norwegian names"
              : "Shut out for the same reason"}
          </h2>
          {same.slice(0, 8).map((r) => (
            <button className="row" key={r.id} onClick={() => open(r.id)}>
              <b>{r.name}</b>
              <span>{r.date.slice(0, 4)}</span>
            </button>
          ))}
          <button
            className="more"
            onClick={() =>
              go({
                tab: "equities",
                cc: "",
                open: null,
                list: "out",
                group: norwegian ? "" : one.why,
              })
            }
          >
            {norwegian
              ? `The ${fund.excluded.length} companies shut out abroad`
              : `All ${same.length + 1} · ${reasonName(one.why)}`}
          </button>
        </section>
      )}
      {!norwegian && (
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
    </>
  );
}

const energy: Record<string, { name: string; Icon: typeof Wind }> = {
  Wind: { name: "Wind farms", Icon: Wind },
  Solar: { name: "Solar", Icon: Sun },
  Grid: { name: "Power grids", Icon: UtilityPole },
  Fund: { name: "Energy funds", Icon: Layers2 },
};

/** Wind, solar and grids: sixteen investments, some without a place on the map. */
export function PlantDetails({
  id,
  cc,
  sort,
  ...shared
}: Shared & { id: string; cc: string; sort: Order | "" }) {
  const { fund, money, go } = shared;
  const one = fund.power[+id];
  if (id !== "all" && one)
    return (
      <>
        <span className="kicker">
          {one.kind === "Fund" ? "Energy fund" : one.kind}
        </span>
        <h1>{one.name}</h1>
        <p className="address">
          {flagOf(one.cc)} {place(one.cc)}
        </p>
        <dl className="property-facts">
          <div className="ownership">
            <dt>Fund’s stake</dt>
            <dd>{one.own}%</dd>
            <dd>
              {one.kind === "Fund" ? "Of the energy fund" : "Of the project"}
            </dd>
            <dd className="ownership-track" aria-hidden="true">
              <i style={{ width: one.own + "%", background: look.ri.color }} />
            </dd>
          </div>
          <div>
            <dt>Together with</dt>
            <dd>{one.partner.replaceAll(" and ", ", ")}</dd>
          </div>
        </dl>
        <button
          className="more"
          onClick={() => go({ open: { type: "plant", id: "all" }, cc: "" })}
        >
          All {fund.power.length} investments
        </button>
      </>
    );
  const list = fund.power
    .map((p, i) => ({ ...p, i }))
    .filter((p) => !cc || p.cc === cc);
  // Keep each project's original index for map selection and shared links.
  function project(p: (typeof list)[number]) {
    const { Icon } = energy[p.kind];
    return (
      <button
        className="row plant"
        key={p.i}
        onClick={() => go({ open: { type: "plant", id: String(p.i) } })}
      >
        <Icon aria-hidden />
        <span>
          <b>{p.name}</b>
          <small>
            {flagOf(p.cc)} {place(p.cc)}
            {sort && " · " + (p.kind === "Fund" ? "Energy fund" : p.kind)}
            {p.lat === null && " · no place on the map"}
          </small>
        </span>
        <strong>{p.own}%</strong>
      </button>
    );
  }
  // Whatever year the reader came from.
  const newest = period(fund.points[fund.last]);
  const all = fund.fund.ri[fund.last];
  const here = fund.ri[cc]?.[fund.last] ?? 0;
  return (
    <>
      <span className="kicker">Norway’s oil fund</span>
      <h1>
        {look.ri.name}
        {cc && ` in ${inThe(cc)}`}
      </h1>
      <p className="address">
        {here > 0 &&
          `Worth ${money.text(here)} on ${newest}, of ${money.text(all)} in all ${fund.power.length} investments. `}
        {!cc &&
          `The youngest part of the fund: ${fund.power.length} investments, worth ${money.text(all)} on ${newest}. `}
        This category covers unlisted infrastructure, including the Borssele 1
        &amp; 2 wind farm. Shares in listed energy companies appear under
        Equities.
      </p>
      {list.length > 1 && (
        <div className="list-sort" role="group" aria-label="Sort renewables">
          <button aria-pressed={!sort} onClick={() => go({ sort: "" })}>
            By type
          </button>
          <SortButton
            column="stake"
            order={sort}
            onSort={(sort) => go({ sort })}
          >
            Stake
          </SortButton>
        </div>
      )}
      {sort
        ? list
            .toSorted((a, b) =>
              sort === "stake" ? b.own - a.own : a.own - b.own,
            )
            .map(project)
        : Object.entries(energy).map(([kind, { name }]) => {
            const some = list.filter((p) => p.kind === kind);
            return (
              some.length > 0 && (
                <section className="few" key={kind}>
                  <h2>{name}</h2>
                  {some.map(project)}
                </section>
              )
            );
          })}
    </>
  );
}
