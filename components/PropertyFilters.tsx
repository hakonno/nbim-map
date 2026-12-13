import { useRef } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import releases from "@/data/releases.json";
import { metric, count, flag, period } from "@/lib/atlas";
import type { Stake } from "@/lib/stakes";
export function PropertyFilters({
  compare,
  query,
  onQuery,
  filters,
  setFilters,
  sector,
  setSector,
  country,
  setCountry,
  stake,
  onStake,
  allDates,
  index,
  date,
  searchDates,
  countries,
  sectors,
  choices,
}: {
  compare: boolean;
  query: string;
  onQuery: (value: string) => void;
  filters: boolean;
  setFilters: (open: boolean) => void;
  sector: string;
  setSector: (value: string) => void;
  country: string;
  setCountry: (value: string) => void;
  stake: Stake;
  onStake: (value: Stake) => void;
  allDates: boolean;
  index: number;
  date: string;
  searchDates: (value: string) => void;
  countries: string[];
  sectors: string[];
  choices: { value: Stake; label: string; total: number }[];
}) {
  const filtersRef = useRef<HTMLDivElement>(null);
  return (
    <>
      <div className="search">
        <label>
          <Search />
          <input
            aria-label="Search holdings"
            aria-describedby={compare ? "search-scope" : undefined}
            placeholder="City, property or partner"
            value={query}
            onChange={(e) => {
              if (!query && e.target.value) metric("search_used");
              onQuery(e.target.value);
            }}
          />
          {query && (
            <button aria-label="Clear search" onClick={() => onQuery("")}>
              <X />
            </button>
          )}
        </label>
        <button
          className={filters || sector || stake ? "filled" : ""}
          aria-label="Filters"
          aria-expanded={filters}
          onClick={() => {
            setFilters(!filters);
          }}
        >
          <SlidersHorizontal />
        </button>
      </div>
      <div id="search-scope" className="scope">
        {compare ? (
          <span>Searching holdings as of {period(date)}</span>
        ) : (
          <>
            <label htmlFor="search-date">Search in</label>
            <select
              id="search-date"
              value={allDates ? "all" : Math.max(index, 0)}
              onChange={(e) => searchDates(e.target.value)}
            >
              <option value="all">All disclosures</option>
              {releases.map((r, i) => (
                <option value={i} key={r.date}>
                  {period(r.date)}
                </option>
              ))}
            </select>
            {!allDates && (
              <button
                aria-label="Search all disclosures"
                title="Search all disclosures"
                onClick={() => searchDates("all")}
              >
                <X />
              </button>
            )}
          </>
        )}
      </div>
      {filters && (
        <>
          <div ref={filtersRef} className="filters">
            <select
              aria-label="Country"
              value={country}
              onChange={(e) => {
                setCountry(e.target.value);
                if (e.target.value) metric("filter_used");
              }}
            >
              <option value="">All countries</option>
              {countries.map((c) => (
                <option key={c} value={c}>
                  {flag(c)} {c}
                </option>
              ))}
            </select>
            <select
              aria-label="Property type"
              value={sector}
              onChange={(e) => {
                setSector(e.target.value);
                if (e.target.value) metric("filter_used");
              }}
            >
              <option value="">All types</option>
              {sectors.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          <div className="stake-picker">
            <select
              aria-label="Ownership"
              value={stake}
              onChange={(e) => {
                onStake(e.target.value as Stake);
                if (e.target.value) metric("filter_used");

                const controls = filtersRef.current;
                const panel = controls?.closest<HTMLElement>(".scroll");
                if (
                  controls &&
                  panel &&
                  panel.scrollTop > controls.offsetTop + controls.offsetHeight
                )
                  panel.scrollTop = controls.offsetTop;
              }}
            >
              {choices.map((c) => (
                <option value={c.value} key={c.value}>
                  {c.label} ({count(c.total)})
                </option>
              ))}
            </select>
          </div>
        </>
      )}
    </>
  );
}
