import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  Store,
  Warehouse,
  House,
  ChevronRight,
  X,
  Layers,
} from "lucide-react";
import {
  count,
  period,
  flag,
  nameOf,
  metric,
  source,
  type SearchPoint,
  type Series,
  type Snapshot,
  type Mode,
} from "@/lib/atlas";
const icons: Record<string, typeof Building2> = {
  Office: Building2,
  Retail: Store,
  Industrial: Warehouse,
  Residential: House,
};

export function PropertyList({
  lastViewed,
  listActive,
  visible,
  country,
  ranking,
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
  lastViewed: string | null;
  listActive: boolean;
  visible: SearchPoint[];
  country: string;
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
  return (
    <>
      <div className="split results">
        <h3>
          {listActive
            ? count(visible.length) +
              " " +
              (country ? flag(country) + " " + country : "properties")
            : "By country"}
        </h3>
        <button onClick={listActive ? onClear : onLocal}>
          {listActive ? "Clear all" : "In map view"}
          {listActive ? <X /> : <Layers />}
        </button>
      </div>
      {!listActive ? (
        ranking.map((r) => (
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
        ))
      ) : (
        <>
          {loading ? (
            <p role="status">Loading disclosures…</p>
          ) : (
            visible.length === 0 && (
              <p>No properties match. Try a wider area or clear the filters.</p>
            )
          )}
          {visible.slice(0, limit).map((p) => {
            const observations = series?.history[p.id];
            const first =
              observations &&
              series?.dates[observations.findLastIndex((v) => v !== null)];
            const Icon = icons[p.sector] ?? Building2;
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
                <span className="property-type">
                  <Icon aria-hidden="true" />
                  {p.sector}
                </span>
                <div>
                  <b>{nameOf(p)}</b>
                  <small className="property-location">
                    <span>{p.city}</span>
                    {lastViewed === p.id && (
                      <span className="last-viewed">Last viewed</span>
                    )}
                  </small>
                </div>
                <div className="stake">
                  <strong>
                    {old && old.ownership + "% → "}
                    {p.ownership}%
                  </strong>
                  {p.reported ? (
                    <time dateTime={p.reported}>{period(p.reported)}</time>
                  ) : (
                    first && (
                      <time dateTime={first} title={period(first)}>
                        First listed {first.slice(0, 4)}
                      </time>
                    )
                  )}
                </div>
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
