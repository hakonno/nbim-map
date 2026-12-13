import { Brand } from "./Brand";
import { flag, nameOf, period, type Holding, count } from "@/lib/atlas";
import { ArrowUpRight } from "lucide-react";
export function Directory({
  title,
  date,
  points,
  query,
}: {
  title: string;
  date: string;
  points: Holding[];
  query: string;
}) {
  return (
    <main className="document">
      <Brand />
      <h1>{title}</h1>
      <p>
        {count(points.length)} properties · {period(date)}
      </p>
      <a className="primary" href={"/?view=map&date=" + date + "&" + query}>
        View on map <ArrowUpRight size={16} />
      </a>
      {points.map((p) => (
        <div className="directory-entry" key={p.id}>
          <a className="row" href={"/?date=" + date + "&id=" + p.id}>
            <div>
              <b>{nameOf(p)}</b>
              <small>
                {flag(p.country)} {p.city}, {p.country} · {p.sector}
              </small>
            </div>
            <strong className="directory-stake">{p.ownership}% stake</strong>
          </a>
          <a
            className="record-link"
            aria-label={"Ownership history for " + nameOf(p)}
            href={"/property/" + p.id}
          >
            History
          </a>
        </div>
      ))}
    </main>
  );
}
