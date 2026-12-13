import { useState } from "react";
import { ChevronRight, Download, X } from "lucide-react";
import releases from "@/data/releases.json";
import { count, period } from "@/lib/atlas";
import { amount, breakdown, type Currency, type Group } from "@/lib/finance";

const signed = (v: number) => (v > 0 ? "+" : "") + amount(v);
const percent = (v: number) => (100 * v).toFixed(1) + "%";

export function PortfolioValue({
  date,
  country,
  baseline,
  currency,
  setCurrency,
}: {
  date: string;
  country: string;
  baseline?: string;
  currency: Currency;
  setCurrency: (c: Currency) => void;
}) {
  const [open, setOpen] = useState(false);
  const current = releases.find((r) => r.date === date)!;
  const value = country
    ? current.finance.areas.find((a) => a.country === country)?.[currency]
    : current.finance.market[currency];
  return (
    <>
      <div className="value-row">
        <button
          className="value"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
        >
          {country || "Unlisted real estate"} ·{" "}
          {value == null ? "Not reported" : amount(value)}
          <ChevronRight />
        </button>
        <select
          aria-label="Display currency"
          value={currency}
          onChange={(e) => setCurrency(e.target.value as Currency)}
        >
          <option>NOK</option>
          <option>USD</option>
        </select>
      </div>
      {open && (
        <ValueReport
          currency={currency}
          setCurrency={setCurrency}
          date={date}
          country={country}
          baseline={baseline}
          close={() => setOpen(false)}
        />
      )}
    </>
  );
}

function ValueReport({
  date,
  country,
  baseline,
  currency,
  setCurrency,
  close,
}: {
  date: string;
  country: string;
  baseline?: string;
  currency: Currency;
  setCurrency: (c: Currency) => void;
  close: () => void;
}) {
  const [group, setGroup] = useState<Group>("country");
  const [end, setEnd] = useState(releases.findIndex((r) => r.date === date));
  const [start, setStart] = useState(
    Math.max(
      end + 1,
      releases.findIndex((r) => r.date === baseline),
    ),
  );
  const now = releases[end];
  const prior = releases[start];
  const market = now.finance.market[currency];
  const before = prior?.finance.market[currency];
  const { rows, total, gap } = breakdown(now, prior, currency, group);
  const fund = now.finance.areas.find(
    (a) => a.country === "International fund",
  )?.[currency];
  const peak = Math.max(...releases.map((r) => r.finance.market[currency]));
  const top = rows
    .filter((r) => r.share != null && r.name !== "International fund")
    .slice(0, 3);
  const largest = rows
    .filter((r) => r.change != null)
    .sort((a, b) => Math.abs(b.change!) - Math.abs(a.change!))[0];
  function choose(index: number) {
    setEnd(index);
    if (index >= start || start >= releases.length) setStart(index + 1);
  }

  return (
    <dialog
      className="report"
      aria-labelledby="report-title"
      ref={(node) => {
        if (node && !node.open) node.showModal();
      }}
      onClose={close}
    >
      <div className="split">
        <h2 id="report-title">Unlisted real estate</h2>
        <button aria-label="Close report" onClick={close}>
          <X />
        </button>
      </div>
      <div className="report-controls">
        <select
          aria-label="Value date"
          value={end}
          onChange={(e) => choose(Number(e.target.value))}
        >
          {releases.map((r, i) => (
            <option key={r.date} value={i}>
              {period(r.date)}
            </option>
          ))}
        </select>
        <select
          aria-label="Currency"
          value={currency}
          onChange={(e) => setCurrency(e.target.value as Currency)}
        >
          <option>NOK</option>
          <option>USD</option>
        </select>
      </div>
      <strong>Worldwide market value</strong>
      <div className="market">
        {currency} {amount(market)}
      </div>
      {prior && (
        <div className="change">
          <b>
            {signed(market - before)}{" "}
            {before !== 0 && "(" + percent((market - before) / before) + ")"}
          </b>{" "}
          since{" "}
          <select
            aria-label="Value comparison date"
            value={start}
            onChange={(e) => setStart(Number(e.target.value))}
          >
            {releases.map(
              (r, i) =>
                i > end && (
                  <option key={r.date} value={i}>
                    {period(r.date)}
                  </option>
                ),
            )}
          </select>
        </div>
      )}
      <div
        className="market-chart"
        role="group"
        aria-label="Market value by disclosure"
      >
        {releases
          .map((r, i) => {
            const v = r.finance.market[currency];
            const label = period(r.date) + " · " + currency + " " + amount(v);
            return (
              <button
                key={r.date}
                title={label}
                aria-label={label}
                aria-pressed={i === end}
                onClick={() => choose(i)}
              >
                <i style={{ height: (100 * v) / peak + "%" }} />
              </button>
            );
          })
          .reverse()}
      </div>
      <div className="split">
        <span>{period(releases.at(-1)!.date)}</span>
        <span>{period(releases[0].date)}</span>
      </div>
      <p className="report-insight">
        {count(now.count)} mapped properties
        {prior && (
          <>
            {" "}
            compared with {count(prior.count)} on {period(prior.date)}
          </>
        )}
        . Each bar shows market value at one disclosure. Currency movements,
        purchases and sales can change that value independently of investment
        returns.
      </p>
      <h3>What’s included?</h3>
      <dl>
        <div>
          <dt>Country totals</dt>
          <dd>{amount(total - (fund ?? 0))}</dd>
        </div>
        {fund != null && (
          <div>
            <dt>International fund</dt>
            <dd>{amount(fund)}</dd>
          </div>
        )}
        <div>
          <dt>Holdings subtotal</dt>
          <dd className="holdings-total" key={currency + now.date}>
            <span className="sr-only">
              {currency} {count(total)}
            </span>
            <span aria-hidden="true">
              {currency}{" "}
              {Array.from(count(total), (digit, i) => (
                <span key={i} style={{ animationDelay: i * 18 + "ms" }}>
                  {digit}
                </span>
              ))}
            </span>
          </dd>
        </div>
        <div>
          <dt>Difference to market value</dt>
          <dd>{signed(gap)}</dd>
        </div>
      </dl>
      <p>
        NBIM’s market value includes items such as bank deposits and
        receivables. The holdings file does not allocate the difference to
        individual properties.
      </p>
      <div className="split">
        <h3>Where is it invested?</h3>
        <select
          aria-label="Group values by"
          value={group}
          onChange={(e) => setGroup(e.target.value as Group)}
        >
          <option value="country">Country</option>
          <option value="region">Region</option>
        </select>
      </div>
      <p>
        {group === "country" && top.length === 3
          ? `The three largest countries account for ${percent(top.reduce((sum, r) => sum + r.share!, 0))} of the holdings subtotal. `
          : "Shares use the holdings subtotal. "}
        {largest && (
          <>
            {largest.name} had the largest absolute change among comparable
            entries ({signed(largest.change!)}).
          </>
        )}
      </p>
      <table>
        <thead>
          <tr>
            <th>{group === "country" ? "Country" : "Region"}</th>
            <th>{currency}</th>
            <th>Share</th>
            {prior && <th>Change</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className={country === r.name ? "highlight" : ""}>
              <th scope="row">{r.name}</th>
              <td>{r.current == null ? "—" : amount(r.current)}</td>
              <td>{r.share == null ? "—" : percent(r.share)}</td>
              {prior && <td>{r.change == null ? "—" : signed(r.change)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Amounts are rounded. A dash means a value is missing for at least one
        required date. Search and map filters do not change these totals.
      </p>
      <a href="/portfolio.csv" download>
        <Download />
        All dates in NOK and USD (CSV)
      </a>
    </dialog>
  );
}
