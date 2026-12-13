import { ArrowRight } from "lucide-react";
import {
  count,
  period,
  type changes,
  type Mode,
  type Snapshot,
} from "@/lib/atlas";
import releases from "@/data/releases.json";
const labels = {
  added: "Newly listed",
  removed: "No longer listed",
  changed: "Stake changed",
};

export function PortfolioChanges({
  index,
  from,
  previous,
  mode,
  delta,
  changeDate,
  onBaseline,
  onMode,
}: {
  index: number;
  from: number;
  previous: Snapshot | undefined;
  mode: Mode;
  delta: ReturnType<typeof changes>;
  changeDate: (i: number) => void;
  onBaseline: (i: number) => void;
  onMode: (m: Mode) => void;
}) {
  return (
    <>
      {index === releases.length - 1 ? (
        <p>First available disclosure.</p>
      ) : (
        <div className="comparison">
          <select
            aria-label="Compare from"
            value={from}
            onChange={(e) => {
              onBaseline(Number(e.target.value));
            }}
          >
            {releases.map(
              (r, i) =>
                i > index && (
                  <option key={r.date} value={i}>
                    {period(r.date)}
                  </option>
                ),
            )}
          </select>
          <ArrowRight />
          <select
            aria-label="Compare to"
            value={index}
            onChange={(e) => changeDate(Number(e.target.value))}
          >
            {releases.map((r, i) => (
              <option key={r.date} value={i}>
                {period(r.date)}
              </option>
            ))}
          </select>
        </div>
      )}
      {previous && (
        <>
          <div className="deltas">
            {(Object.keys(labels) as (keyof typeof labels)[]).map((k) => (
              <button
                key={k}
                aria-pressed={mode === k}
                onClick={() => {
                  onMode(mode === k ? "all" : k);
                }}
              >
                <b>{count(delta[k].length)}</b>
                {labels[k]}
              </button>
            ))}
          </div>
          <p className="note">
            Changes in reported holdings can include corrections. They do not
            confirm purchases or sales.
          </p>
        </>
      )}
    </>
  );
}
