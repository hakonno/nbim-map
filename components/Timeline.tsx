import { ArrowLeft, ArrowRight } from "lucide-react";
import { DateTrace } from "./fund/DateTrace";
import releases from "@/data/releases.json";
import { count, period } from "@/lib/atlas";

// Pass an index to list only the disclosures before it.
export const releaseOptions = (after = -1) =>
  releases.map(
    (r, i) =>
      i > after && (
        <option key={r.date} value={i}>
          {period(r.date)}
        </option>
      ),
  );
const maxCount = Math.max(...releases.map((r) => r.count));

export function DisclosureStep({
  index,
  changeDate,
  step,
  disabled = false,
}: {
  index: number;
  changeDate: (index: number) => void;
  step: 1 | -1;
  disabled?: boolean;
}) {
  const target = index + step;
  const label = step === 1 ? "Previous disclosure" : "Next disclosure";
  return (
    <button
      className="disclosure-step"
      disabled={disabled || index < 0 || !releases[target]}
      onClick={() => changeDate(target)}
      aria-label={label}
      title={
        releases[target] ? label + " · " + period(releases[target].date) : label
      }
    >
      {step === 1 ? <ArrowLeft /> : <ArrowRight />}
    </button>
  );
}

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
      <DisclosureStep
        index={index}
        changeDate={changeDate}
        step={1}
        disabled={allDates}
      />
      <div className="date">
        <span>As of</span>
        <DisclosureSelect {...{ index, allDates, changeDate }} />
      </div>
      <div className="trend">
        <b>
          {allDates
            ? "Properties worldwide by disclosure"
            : count(releases[index]?.count ?? releases[0].count) +
              " properties worldwide"}
        </b>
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
          {!allDates && releases[index] && (
            <DateTrace
              at={releases.length - 1 - index}
              count={releases.length}
            />
          )}
        </div>
      </div>
      <DisclosureStep
        index={index}
        changeDate={changeDate}
        step={-1}
        disabled={allDates}
      />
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
      {releaseOptions()}
    </select>
  );
}
