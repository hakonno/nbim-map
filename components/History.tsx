import { flag, nameOf, period, type Holding, source } from "@/lib/atlas";
import { ownershipEvents } from "@/lib/ownership";
import { ExternalLink, MapPinned } from "lucide-react";

export function History({
  onDate,
  id,
  dates,
  values,
  active,
}: {
  onDate?: (index: number) => void;
  id: string;
  dates: string[];
  values: (number | null)[];
  active: string;
}) {
  const events = ownershipEvents(values);
  const first = events.at(-1)?.i;
  if (first == null) return null;
  const unchanged = events.length === 1 && first > 0;
  const gap = values.slice(0, first + 1).includes(null);
  function row(i: number, label?: string) {
    const date = dates[i],
      stake = values[i];
    const content = (
      <>
        <time dateTime={date}>{period(date)}</time>
        <span>{label}</span>
        <b>{stake == null ? (label ? "—" : "Not listed") : stake + "%"}</b>
      </>
    );
    // A missing record has no detail target. Do not navigate away from the
    // building or imply a sale by rendering a zero-length ownership bar.
    if (stake == null)
      return (
        <div
          className="observation missing"
          key={date}
          aria-current={date === active ? "date" : undefined}
        >
          {content}
        </div>
      );
    return (
      <a
        className="observation"
        key={date}
        href={`/?date=${date}&id=${id}`}
        aria-current={date === active ? "date" : undefined}
        onClick={
          onDate
            ? (event) => {
                if (
                  event.metaKey ||
                  event.ctrlKey ||
                  event.shiftKey ||
                  event.altKey
                )
                  return;
                event.preventDefault();
                onDate(i);
              }
            : undefined
        }
      >
        {content}
      </a>
    );
  }
  return (
    <section className="history">
      <h3>Ownership history</h3>
      {unchanged ? (
        <p>
          First listed {period(dates[first])}. The stake was unchanged across
          all {first + 1} disclosures through {period(dates[0])}.
        </p>
      ) : (
        <>
          {events.map(({ i, label }) => row(i, label))}
          {events.some((e) => e.label.endsWith(" pp")) && (
            <p>pp = percentage points since the previous disclosure.</p>
          )}
          {gap && (
            <p>
              Missing from a disclosure does not confirm a sale. NBIM may also
              change a property’s ID.
            </p>
          )}
        </>
      )}
      {first > 0 && (
        <details>
          <summary>All {first + 1} disclosures</summary>
          {dates.slice(0, first + 1).map((_, i) => row(i))}
        </details>
      )}
    </section>
  );
}

export function Facts({ point: p, date }: { point: Holding; date: string }) {
  const name = nameOf(p);
  const parts = p.address.split(",").map((part) => part.trim());
  while (parts.length > 1 && parts[0] === name) parts.shift();
  const url = source(date) + "/" + p.nbim.join("/");
  return (
    <>
      <p className="address">
        {parts.join(", ")} · {flag(p.country)} {p.country}
      </p>
      <dl className="property-facts">
        <div className="ownership">
          <dt>Fund ownership</dt>
          <dd>{p.ownership}%</dd>
          <dd>
            <time dateTime={date}>{period(date)}</time>
          </dd>
          <dd className="ownership-track" aria-hidden="true">
            <i style={{ width: p.ownership + "%" }} />
          </dd>
        </div>
        <div>
          <dt>Property type</dt>
          <dd>{p.sector}</dd>
        </div>
        <div>
          <dt>Partner</dt>
          <dd>{p.partner}</dd>
        </div>
      </dl>
      <div className="actions">
        <a
          target="_blank"
          rel="noreferrer"
          href={`https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`}
        >
          <MapPinned />
          Google Maps
        </a>
        <a href={url} target="_blank" rel="noreferrer">
          NBIM listing <ExternalLink />
        </a>
      </div>
      <details className="pricing">
        <summary>What is the stake worth?</summary>
        <p>
          NBIM gives a country total, but no individual building value. The
          stake is the fund’s share of this property. Multiplying it by the
          country total would give a misleading price.
        </p>
      </details>
    </>
  );
}
