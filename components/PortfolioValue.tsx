import { period, type Snapshot } from "@/lib/atlas";

function billions(nok: number) {
  return (
    "NOK " +
    (nok / 1e9).toLocaleString("en-GB", { maximumFractionDigits: 2 }) +
    "bn"
  );
}

export function PortfolioValue({
  snapshot,
  country,
}: {
  snapshot: Snapshot;
  country: string;
}) {
  const fund = snapshot.totals["International fund"] ?? 0;
  const total = Object.values(snapshot.totals).reduce(
    (sum, value) => sum + value,
    0,
  );
  const value = country ? snapshot.totals[country] : total;
  return (
    <details className="value">
      <summary>
        {country || "Unlisted real estate"} ·{" "}
        {value == null ? "Not reported" : billions(value)}
      </summary>
      <p>
        {country
          ? "NBIM’s total for this country"
          : "NBIM’s worldwide total for unlisted real estate"}{" "}
        on {period(snapshot.date)}. Search and property filters do not change
        this amount.
      </p>
      {!country && fund > 0 && (
        <dl>
          <div>
            <dt>Country totals</dt>
            <dd>{billions(total - fund)}</dd>
          </div>
          <div>
            <dt>Fund outside the map</dt>
            <dd>{billions(fund)}</dd>
          </div>
        </dl>
      )}
    </details>
  );
}
