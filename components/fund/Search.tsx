import {
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import {
  Ban,
  Building2,
  ChartNoAxesCombined,
  Globe2,
  Landmark,
  MapPin,
  Search,
  X,
} from "lucide-react";
import { period } from "@/lib/atlas";
import {
  type Fund,
  type Hit,
  type Money,
  countriesAt,
  flagOf,
  search,
} from "@/lib/fund";

const icons = {
  company: ChartNoAxesCombined,
  borrower: Landmark,
  country: Globe2,
  where: MapPin,
  building: Building2,
  refused: Ban,
  reason: Ban,
};
const ideas = ["Oreo", "NVIDIA", "Japan", "Regent Street", "Equinor"];

const OPEN = "fund-search";
export const openSearch = () => window.dispatchEvent(new Event(OPEN));

/** One search for the whole fund. "/" opens it from anywhere. */
export function FundSearch({
  fund,
  money,
  waiting,
  onOpen,
}: {
  fund?: Fund;
  money?: Money;
  /** What to say until the fund is there. */
  waiting: ReactNode;
  onOpen: (hit: Hit) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  const countries = useMemo(
    () => (fund ? countriesAt(fund, fund.last) : []),
    [fund],
  );
  const hits = useMemo(
    () => (fund && money ? search(fund, query, money, countries) : []),
    [fund, money, query, countries],
  );
  useEffect(() => {
    const show = () => {
      // On phones the field is only there once the search is open, and the
      // keyboard only follows a focus in the same tap.
      flushSync(() => setOpen(true));
      input.current?.focus();
    };
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as Element).closest?.("input, textarea, select");
      if (e.key !== "/" || typing || e.metaKey || e.ctrlKey) return;
      e.preventDefault();
      show();
    };
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", key);
    window.addEventListener("pointerdown", away);
    window.addEventListener(OPEN, show);
    return () => {
      window.removeEventListener(OPEN, show);
      window.removeEventListener("keydown", key);
      window.removeEventListener("pointerdown", away);
    };
  }, []);
  const close = () => {
    setOpen(false);
    setQuery("");
    setAt(0);
    input.current?.blur();
  };
  const choose = (hit?: Hit) => {
    if (!hit) return;
    close();
    onOpen(hit);
  };
  const long = query.trim().length > 1;
  const some = long && hits.length > 0;
  const newest = fund && period(fund.points[fund.last]);
  return (
    <div
      className="finder"
      ref={root}
      data-open={open || undefined}
      onBlur={(e) => {
        // The next stop on the keyboard is outside the search.
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))
          setOpen(false);
      }}
    >
      <button
        className="finder-open"
        aria-label="Search the fund"
        onClick={openSearch}
      >
        <Search />
      </button>
      <label>
        <Search aria-hidden />
        <input
          ref={input}
          role="combobox"
          aria-expanded={open && some}
          aria-controls={id}
          aria-activedescendant={open && hits[at] ? `${id}-${at}` : undefined}
          aria-label="Search companies, brands, countries and properties"
          placeholder="Company, brand, country or street"
          autoComplete="off"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setAt(0);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") close();
            if (e.key === "Enter") choose(hits[at]);
            const step =
              e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
            if (!step || !hits.length) return;
            e.preventDefault();
            setAt((at + step + hits.length) % hits.length);
          }}
        />
        {(query || open) && (
          <button
            aria-label="Close search"
            className="finder-close"
            onClick={close}
          >
            <X />
          </button>
        )}
      </label>
      {open && (
        <div className="found">
          {!long && (
            <div className="ideas">
              <span>Try</span>
              {ideas.map((idea) => (
                <button
                  key={idea}
                  onClick={() => {
                    setQuery(idea);
                    setAt(0);
                    input.current?.focus();
                  }}
                >
                  {idea}
                </button>
              ))}
            </div>
          )}
          <div role="status">
            {long && !fund && <p>{waiting}</p>}
            {long && fund && !hits.length && (
              <p>
                Nothing by that name. Only listed companies, borrowers and
                properties on the list of {newest} are here.
              </p>
            )}
            {some && (
              <p className="as-of">
                <span className="sr-only">
                  {hits.length} {hits.length === 1 ? "result" : "results"}.{" "}
                </span>
                Holdings on {newest}
              </p>
            )}
          </div>
          <ul id={id} role="listbox" aria-label="Results" hidden={!some}>
            {long &&
              hits.map((hit, i) => {
                const Icon = icons[hit.type];
                return (
                  <li
                    key={hit.type + hit.id}
                    id={`${id}-${i}`}
                    role="option"
                    aria-selected={i === at}
                    data-type={hit.type}
                    onPointerEnter={() => setAt(i)}
                    onClick={() => choose(hit)}
                  >
                    {hit.type === "country" ? (
                      <span className="flag" aria-hidden>
                        {flagOf(hit.id)}
                      </span>
                    ) : (
                      <Icon aria-hidden />
                    )}
                    <span>
                      <b>{hit.name}</b>
                      <small>{hit.note}</small>
                    </span>
                  </li>
                );
              })}
          </ul>
        </div>
      )}
    </div>
  );
}
