import {
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  X,
  Layers,
} from "lucide-react";
import {
  count,
  flag,
  metric,
  source,
  type SearchPoint,
  type Series,
  type Snapshot,
  type Mode,
} from "@/lib/atlas";
import { useState } from "react";
import releases from "@/data/releases.json";
import { allocations, amount, bareSum, type Currency } from "@/lib/finance";
import { PropertySummary } from "./PropertySummary";
import { SortButton } from "./SortButton";
import type { Order } from "@/lib/holdingOrder";
export function PropertyList({
  distances,
  lastViewed,
  listActive,
  visible,
  order,
  onSort,
  country,
  ranking,
  date,
  currency,
  allDates,
  loading,
  series,
  mode,
  previous,
  limit,
  displayDate,
  onClear,
  onLocal,
  setCountry,
  open,
  onMore,
  onDirectory,
}: {
  distances?: ReadonlyMap<string, number>;
  lastViewed: string | null;
  listActive: boolean;
  visible: SearchPoint[];
  order: Order;
  onSort: (order: Order) => void;
  country: string;
  date: string;
  currency: Currency;
  ranking: { name: string; n: number }[];
  allDates: boolean;
  loading: boolean;
  series: Series | undefined;
  mode: Mode;
  previous: Snapshot | undefined;
  limit: number;
  displayDate: string;
  onClear: () => void;
  onLocal: () => void;
  setCountry: (name: string) => void;
  open: (id: string) => void;
  onMore: () => void;
  onDirectory: () => void;
}) {
  const [sort, setSort] = useState<{ key: "value" | "n"; descending: boolean }>(
    { key: "n", descending: true },
  );
  const values = allocations(
    releases.find((r) => r.date === date)!,
    currency,
    "country",
  );
  const rows = ranking
    .map((r) => ({ ...r, value: values.get(r.name) }))
    .sort((a, b) => {
      const x = a[sort.key],
        y = b[sort.key];
      if (x == null || y == null) return Number(x == null) - Number(y == null);
      return sort.descending ? y - x : x - y;
    });
  return (
    <>
      <div className="split results">
        <h2 className="result-title">
          {listActive
            ? count(visible.length) +
              " " +
              (country
                ? flag(country) + " " + country
                : visible.length === 1
                  ? "property"
                  : "properties")
            : "By country"}
        </h2>
        <button onClick={listActive ? onClear : onLocal}>
          {listActive ? "Clear all" : "In map view"}
          {listActive ? <X /> : <Layers />}
        </button>
      </div>
      {!listActive ? (
        <>
          <div className="country-sort">
            {(["value", "n"] as const).map((key) => (
              <button
                key={key}
                aria-pressed={sort.key === key}
                onClick={() =>
                  setSort({
                    key,
                    descending: key !== sort.key || !sort.descending,
                  })
                }
              >
                {key === "value" ? "Value (" + currency + ")" : "Properties"}
                {key === sort.key && (sort.descending ? " ↓" : " ↑")}
              </button>
            ))}
          </div>
          {rows.map((r) => (
            <button
              className="country row"
              key={r.name}
              onClick={() => {
                setCountry(r.name);

                metric("filter_used");
              }}
            >
              <b>
                <span className="flag" aria-hidden="true">
                  {flag(r.name)}
                </span>
                {r.name}
              </b>
              <small>
                {r.value == null ? (
                  <span title="Not reported">–</span>
                ) : (
                  bareSum(amount(r.value), currency)
                )}
              </small>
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
          ))}
        </>
      ) : (
        <>
          {loading ? (
            <p role="status">Loading disclosures…</p>
          ) : (
            visible.length === 0 && (
              <p>No properties match. Try a wider area or clear the filters.</p>
            )
          )}
          {visible.length > 1 && (
            <div className="list-sort" role="group" aria-label="Sort properties">
              <SortButton column="name" order={order} onSort={onSort}>
                {distances ? "Distance" : "Address"}
              </SortButton>
              <SortButton column="stake" order={order} onSort={onSort}>
                Stake
              </SortButton>
            </div>
          )}
          {visible.slice(0, limit).map((p) => {
            const observations = series?.history[p.id];
            const first =
              observations &&
              series?.dates[observations.findLastIndex((v) => v !== null)];
            const old =
              mode === "changed"
                ? previous?.points.find((v) => v.id === p.id)
                : null;
            return (
              <button
                className="property row"
                data-last-viewed={lastViewed === p.id || undefined}
                key={p.id}
                onClick={() => open(p.id)}
              >
                <PropertySummary
                  point={p}
                  distance={distances?.get(p.id)}
                  lastViewed={lastViewed === p.id}
                  previousStake={old?.ownership}
                  firstListed={first}
                  reported={p.reported}
                />
              </button>
            );
          })}
          {limit < visible.length && (
            <button className="primary" onClick={onMore}>
              Show more
            </button>
          )}
        </>
      )}
      <footer>
        {!listActive && (
          <button onClick={onDirectory}>
            All properties <ArrowRight />
          </button>
        )}
        <a
          href={
            allDates
              ? "https://www.nbim.no/en/investments/all-investments/"
              : source(displayDate)
          }
          target="_blank"
          rel="noreferrer"
        >
          NBIM data <ArrowUpRight />
        </a>
      </footer>
    </>
  );
}
