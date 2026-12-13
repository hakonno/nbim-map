import { flag, period, type Holding, source } from "@/lib/atlas";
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
  const start = values.findLastIndex((v) => v !== null);
  return (
    <section className="history">
      <h3>Ownership history</h3>
      <p>First listed {period(dates[start])} · Reported stake</p>
      {dates.slice(0, start + 1).map((date, i) => (
        <a
          href={"/?date=" + date + (values[i] === null ? "" : "&id=" + id)}
          onClick={
            onDate
              ? (event) => {
                  if (
                    onDate &&
                    !event.metaKey &&
                    !event.ctrlKey &&
                    !event.shiftKey &&
                    !event.altKey
                  ) {
                    event.preventDefault();
                    onDate(i);
                  }
                }
              : undefined
          }
          key={date}
          aria-current={date === active ? "date" : undefined}
        >
          <time>{period(date)}</time>
          <span>
            <i style={{ width: (values[i] ?? 0) + "%" }} />
          </span>
          <b>{values[i] == null ? "Not listed" : values[i] + "%"}</b>
        </a>
      ))}
    </section>
  );
}
export function Facts({ point: p, date }: { point: Holding; date: string }) {
  return (
    <>
      <p className="address">
        {p.address} · {flag(p.country)} {p.country}
      </p>
      <dl>
        <div>
          <dt>Fund ownership</dt>
          <dd>{p.ownership}%</dd>
        </div>
        <div>
          <dt>Property type</dt>
          <dd>{p.sector}</dd>
        </div>
        <div>
          <dt>Partnership</dt>
          <dd>{p.partner}</dd>
        </div>
        <div>
          <dt>Reported</dt>
          <dd>{period(date)}</dd>
        </div>
      </dl>
      <div className="actions">
        <a
          target="_blank"
          rel="noreferrer"
          href={
            "https://www.google.com/maps/search/?api=1&query=" +
            p.lat +
            "," +
            p.lng
          }
        >
          <MapPinned size={16} />
          Google Maps
        </a>
        <a href={source(date)} target="_blank" rel="noreferrer">
          NBIM source <ExternalLink size={14} />
        </a>
      </div>
      <p className="note">
        NBIM reports a total for each country. This dataset does not give a
        price or valuation for this building.
      </p>
    </>
  );
}
