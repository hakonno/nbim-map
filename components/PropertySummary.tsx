import { Building2, Store, Warehouse, House } from "lucide-react";
import { distanceLabel } from "@/lib/proximity";
import { nameOf, period, type Holding } from "@/lib/atlas";

const icons: Record<string, typeof Building2> = {
  Office: Building2,
  Retail: Store,
  Industrial: Warehouse,
  Residential: House,
};

// The row and the popup share the same identity and stake. Only list rows
// need comparison values, disclosure badges and navigation history.
export function PropertySummary({
  point,
  distance,
  lastViewed,
  previousStake,
  firstListed,
  reported,
}: {
  point: Holding;
  distance?: number;
  reported?: string;
  lastViewed?: boolean;
  previousStake?: number;
  firstListed?: string;
}) {
  const Icon = icons[point.sector] ?? Building2;
  const date = reported ?? firstListed;
  return (
    <span className="property-summary">
      <span className="property-type">
        <Icon aria-hidden="true" />
        {point.sector}
      </span>
      <b title={nameOf(point)}>{nameOf(point)}</b>
      <small className="property-location">
        <span>{point.city}</span>
        {distance != null && (
          <span className="distance">{distanceLabel(distance)} away</span>
        )}
        {lastViewed && <span className="last-viewed">Last viewed</span>}
      </small>
      <span className="stake">
        <strong>
          {previousStake != null && (
            <span className="previous-stake">{previousStake}% → </span>
          )}
          {point.ownership}% stake
        </strong>
        {date && (
          <time dateTime={date} title={period(date)}>
            {reported ? period(date) : "First listed " + date.slice(0, 4)}
          </time>
        )}
      </span>
    </span>
  );
}
