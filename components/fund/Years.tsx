import { DateTrace } from "./DateTrace";
import { type PointerEvent, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Pause, Play } from "lucide-react";
import { period } from "@/lib/atlas";
import type { Fund, Money } from "@/lib/fund";

const STEP_MS = 650;

/** Also available in the detail header when the timeline is hidden on phones. */
export function ListDate({
  fund,
  at,
  choose,
}: {
  fund: Fund;
  at: number;
  choose: (at: number) => void;
}) {
  return (
    <select
      aria-label="Date of the list"
      value={at}
      onChange={(e) => choose(+e.target.value)}
    >
      {fund.points
        .map((p, i) => (
          <option key={p} value={i}>
            {period(p)}
          </option>
        ))
        .reverse()}
    </select>
  );
}

/** The lists from 1998 to today, with what is on screen worth at each. */
export function Years({
  fund,
  at,
  setAt,
  money,
  value,
  label,
  busy = false,
}: {
  fund: Fund;
  at: number;
  setAt: (at: number) => void;
  money: Money;
  value: (at: number) => number;
  /** What the value is of: "in all", "in shares", "in Japan". */
  label: string;
  /** Whether the list of this date is still on its way. The clock waits for it. */
  busy?: boolean;
}) {
  const [playing, setPlaying] = useState(false);
  const root = useRef<HTMLElement>(null);
  const values = fund.points.map((_, i) => value(i));
  const top = Math.max(1, ...values);
  // The clock moves on from the year on screen and stops at the newest list.
  // The front page is still there behind the others, but its clock stops.
  useEffect(() => {
    if (!playing || busy) return;
    const next = setTimeout(() => {
      if (
        at >= fund.last ||
        !root.current?.getClientRects().length ||
        root.current.closest("[inert]")
      )
        setPlaying(false);
      else setAt(at + 1);
    }, STEP_MS);
    return () => clearTimeout(next);
  }, [playing, busy, at, setAt, fund.last]);
  // Back and Forward lead to a year that the reader wants to stay at.
  useEffect(() => {
    const stop = () => setPlaying(false);
    window.addEventListener("popstate", stop);
    return () => window.removeEventListener("popstate", stop);
  }, []);
  const choose = (i: number) => {
    setPlaying(false);
    setAt(i);
  };
  // The bars are narrow, so a finger can be drawn along them.
  const scrub = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.buttons) return;
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.floor(
      ((e.clientX - box.left) / box.width) * fund.points.length,
    );
    choose(Math.max(0, Math.min(fund.last, i)));
  };
  return (
    <section className="timeline years" aria-label="Year" ref={root}>
      <button
        aria-label={playing ? "Pause" : "Play 1998 to today"}
        title={playing ? "Pause" : "Play 1998 to today"}
        onClick={() => {
          if (!playing && at >= fund.last) setAt(0);
          setPlaying(!playing);
        }}
      >
        {playing ? <Pause /> : <Play />}
      </button>
      <label className="date">
        <span>As of</span>
        <ListDate fund={fund} at={at} choose={choose} />
      </label>
      <button
        aria-label="Previous list"
        disabled={at === 0}
        onClick={() => choose(at - 1)}
      >
        <ArrowLeft />
      </button>
      <div className="trend">
        <b>
          {values[at] ? money.text(values[at], at) : "Nothing"} {label}
        </b>
        <div className="bars" onPointerMove={scrub}>
          {fund.points.map((p, i) => (
            <button
              key={p}
              aria-label={`${period(p)}, ${money.text(values[i], i)}`}
              title={`${period(p)} · ${money.text(values[i], i)}`}
              aria-pressed={i === at}
              onClick={() => choose(i)}
            >
              <i
                style={{ height: Math.max(4, (100 * values[i]) / top) + "%" }}
              />
              {[0, 10, 20, fund.last].includes(i) && (
                <small>{p.slice(0, 4)}</small>
              )}
            </button>
          ))}
          <DateTrace at={at} count={fund.points.length} />
        </div>
      </div>
      <button
        aria-label="Next list"
        disabled={at === fund.last}
        onClick={() => choose(at + 1)}
      >
        <ArrowRight />
      </button>
    </section>
  );
}
