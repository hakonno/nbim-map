import { ChevronRight, X } from "lucide-react";
import releases from "@/data/releases.json";
import { count, period, nameOf, type Mode, type Holding } from "@/lib/atlas";

const changeNames = {
  added: "newly listed",
  removed: "no longer listed",
  changed: "with a changed stake",
};

// Only compare global counts when the map represents the whole portfolio.
// A filtered count cannot be compared with last period's global total.
export function MapSummary({
  index,
  allDates,
  chosen,
  missingTitle,
  reported,
  total,
  filtered,
  local,
  mode,
  compare,
  baseline,
  onOpen,
  onDismiss,
}: {
  index: number;
  allDates: boolean;
  chosen?: Holding;
  missingTitle?: string;
  reported: string;
  total: number;
  filtered: boolean;
  local: boolean;
  mode: Mode;
  compare: boolean;
  baseline?: string;
  onOpen: () => void;
  onDismiss: () => void;
}) {
  const current = releases[index];
  const previous = releases[index + 1];
  const selected = !!(chosen || missingTitle);
  let action = "View list";
  let title = "Loading properties…",
    subtitle = "";
  if (chosen) {
    title = nameOf(chosen);
    subtitle = chosen.ownership + "% stake · " + period(reported);
    action = "Details";
  } else if (missingTitle) {
    title = missingTitle;
    subtitle = "Not listed · " + period(reported);
    action = "History";
  } else if (current) {
    const number = count(total);
    const properties = number + (total === 1 ? " property" : " properties");
    if (mode !== "all") {
      title = number + " " + changeNames[mode];
      subtitle = "Reported " + period(reported);
      action = total ? "Results" : "Filters";
    } else if (local && !filtered && !total) {
      title = "No properties in view";
      subtitle = "Zoom out or move the map";
      action = "World map";
    } else if (filtered || allDates || local) {
      title = local
        ? properties + " in view"
        : number +
          (total === 1 ? " match" : " matches") +
          (allDates ? " across dates" : "");
      subtitle = allDates ? "Latest match per property" : period(reported);
      action = total ? "Results" : "Filters";
    } else if (compare) {
      title = properties + " worldwide";
      action = "Compare";
      subtitle = baseline
        ? "Compare with " + period(baseline)
        : previous
          ? "Choose comparison dates"
          : "First disclosure";
    } else {
      title = properties + " worldwide";
      const delta = previous ? current.count - previous.count : 0;
      subtitle = previous
        ? (delta > 0 ? "+" : "") +
          count(delta) +
          " since " +
          period(previous.date)
        : "First disclosure";
    }
  }
  return (
    <section className="map-preview" aria-label="Map summary">
      <button className="map-summary" onClick={onOpen}>
        <span aria-live="polite">
          <b>{title}</b>
          <small>{subtitle}</small>
        </span>
        <strong>
          {action}
          <ChevronRight />
        </strong>
      </button>
      {selected && (
        <button aria-label="Dismiss property" onClick={onDismiss}>
          <X />
        </button>
      )}
    </section>
  );
}
