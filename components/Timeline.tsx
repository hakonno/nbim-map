import { ArrowLeft, ArrowRight } from "lucide-react";
import releases from "@/data/releases.json";
import { count, period } from "@/lib/atlas";

const maxCount = Math.max(...releases.map((r) => r.count));

// Index zero is the newest release. Only reverse the rendered bars so the
// time axis reads left to right and each button keeps its manifest index.
export function Timeline({
  allDates,
  index,
  changeDate,
}: {
  allDates: boolean;
  index: number;
  changeDate: (i: number) => void;
}) {
  return (
    <section className="timeline" aria-label="Portfolio timeline">
      <button
        disabled={allDates || index < 0 || index === releases.length - 1}
        onClick={() => changeDate(index + 1)}
        aria-label="Previous disclosure"
      >
        <ArrowLeft />
      </button>
      <div className="date">
        <span>Disclosure</span>
        <DisclosureSelect {...{ index, allDates, changeDate }} />
      </div>
      <div className="bars">
        {releases
          .map((r, i) => (
            <button
              key={r.date}
              title={period(r.date) + " · " + count(r.count) + " properties"}
              aria-label={
                period(r.date) + " · " + count(r.count) + " properties"
              }
              aria-pressed={!allDates && i === index}
              onClick={() => changeDate(i)}
            >
              <i
                style={{
                  height: Math.max(7, (100 * r.count) / maxCount) + "%",
                }}
              />
              {[0, 5, 10, releases.length - 1].includes(i) && (
                <small>{r.date.slice(0, 4)}</small>
              )}
            </button>
          ))
          .reverse()}
      </div>
      <button
        disabled={allDates || index <= 0}
        onClick={() => changeDate(index - 1)}
        aria-label="Next disclosure"
      >
        <ArrowRight />
      </button>
    </section>
  );
}

export function DisclosureSelect({
  index,
  allDates,
  changeDate,
  label = "Disclosure date",
}: {
  index: number;
  allDates: boolean;
  changeDate: (index: number) => void;
  label?: string;
}) {
  return (
    <select
      aria-label={label}
      value={allDates ? "all" : Math.max(index, 0)}
      onChange={(e) => changeDate(Number(e.target.value))}
    >
      {allDates && (
        <option value="all" disabled>
          All dates
        </option>
      )}
      {releases.map((r, i) => (
        <option value={i} key={r.date}>
          {period(r.date)}
        </option>
      ))}
    </select>
  );
}
