import { type PointerEvent, useState } from "react";
import { count, period } from "@/lib/atlas";
import { bareSum } from "@/lib/finance";
import type { Fund, Money } from "@/lib/fund";

const W = 760;
const H = 250;
const R = 118;
const B = 96;

/** What was paid in and what it became, with the return of every year below. */
export function Growth({
  fund,
  money,
  latest,
}: {
  fund: Fund;
  money: Money;
  /** The latest value in dollars, for readers who use them. */
  latest?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const n = fund.worth.length;
  const top = 24000;
  // Half a bar of room at each end.
  const band = (W - R) / n;
  const x = (i: number) => (i + 0.5) * band;
  const y = (v: number) => H - (v / top) * H;
  const line = (a: number[]) =>
    a.map((v, i) => `${i ? "L" : "M"}${x(i)} ${y(v)}`).join("");
  const area = (a: number[]) => `${line(a)}L${x(n - 1)} ${H}L${x(0)} ${H}Z`;
  const last = n - 1;
  const [selected, setSelected] = useState(last);
  const at = hover ?? selected;
  // Returns: a year on its own row, up for a gain and down for a loss.
  const zero = H + 58;
  const scale = 1.5;
  const wide = band - 5;
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    const index = Math.max(0, Math.min(last, Math.floor(px / band)));
    if (e.pointerType === "touch") setSelected(index);
    else setHover(index);
  };
  const returns = fund.growthDates.map(
    (date) => fund.ret[fund.points.indexOf(date)],
  );
  const change = returns[at];
  return (
    <figure className="growth">
      <figcaption>
        <select
          aria-label="Date in the fund growth chart"
          value={at}
          onChange={(e) => {
            setHover(null);
            setSelected(+e.target.value);
          }}
        >
          {fund.growthDates
            .map((date, i) => (
              <option key={date} value={i}>
                {period(date)}
              </option>
            ))
            .reverse()}
        </select>
        <span>
          <i style={{ background: "#235a8c" }} /> Worth{" "}
          {money.kroner(fund.worth[at])}
          {latest && at === last && ` (${latest})`}
        </span>
        <span>
          <i style={{ background: "#9db4c4" }} /> Net deposits{" "}
          {money.kroner(fund.paid[at])}
        </span>
        {change != null && (
          <span>
            Annual return{" "}
            <strong className={change < 0 ? "minus" : "plus"}>
              {change < 0 ? "−" : "+"}
              {Math.abs(change).toFixed(1)}%
            </strong>
          </span>
        )}
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H + B + 26}`}
        role="img"
        aria-label={`The fund grew from ${money.kroner(fund.worth[0])} in 1998 to ${money.kroner(fund.worth[last])} in September 2026. ${money.kroner(fund.paid[last])} came from deposits after withdrawals and management costs.`}
        onPointerMove={move}
        onPointerDown={move}
        onPointerLeave={() => setHover(null)}
      >
        {[5000, 10000, 15000, 20000].map((v) => (
          <g key={v}>
            <line x1={0} x2={W - R} y1={y(v)} y2={y(v)} className="grid" />
            <text x={0} y={y(v) - 5}>
              {v === 20000
                ? money.kroner(v)
                : bareSum(count(v) + "bn", money.currency)}
            </text>
          </g>
        ))}
        <path d={area(fund.worth)} fill="#235a8c" opacity={0.14} />
        <path d={area(fund.paid)} fill="#9db4c4" opacity={0.75} />
        <path
          d={line(fund.worth)}
          fill="none"
          stroke="#235a8c"
          strokeWidth={2.2}
        />
        <g className="ends">
          <text x={W - R + 9} y={y(fund.worth[last]) + 5}>
            <tspan className="strong">Worth</tspan>
          </text>
          <text
            x={W - R + 9}
            y={(y(fund.worth[last]) + y(fund.paid[last])) / 2 + 4}
          >
            Return and
            <tspan x={W - R + 9} dy="1.15em">
              currency
            </tspan>
          </text>
          <text x={W - R + 9} y={y(fund.paid[last] / 2) + 4}>
            Deposits
          </text>
        </g>
        <line x1={0} x2={W - R} y1={zero} y2={zero} className="grid" />
        {returns.map((v, i) => {
          if (v == null) return null;
          const tall = Math.max(1, Math.abs(v) * scale);
          return (
            <rect
              key={i}
              x={x(i) - wide / 2}
              y={v < 0 ? zero : zero - tall}
              width={wide}
              height={tall}
              rx={1.5}
              fill={v < 0 ? "#b4372f" : "#12938a"}
              opacity={hover === null || i === at ? 1 : 0.45}
            />
          );
        })}
        <text x={W - R + 9} y={zero - 6} className="side">
          Return
        </text>
        <text x={W - R + 9} y={zero + 10} className="side">
          each year
        </text>
        {[0, 10, 20, last].map((i) => (
          <text key={i} x={x(i)} y={H + B + 20} textAnchor="middle">
            {fund.growthDates[i].slice(0, 4)}
          </text>
        ))}
        {(hover !== null || at !== last) && (
          <g>
            <line x1={x(at)} x2={x(at)} y1={0} y2={H + B} className="cross" />
            <circle
              cx={x(at)}
              cy={y(fund.worth[at])}
              r={4.5}
              fill="#235a8c"
              stroke="#fff"
              strokeWidth={2}
            />
          </g>
        )}
      </svg>
    </figure>
  );
}
