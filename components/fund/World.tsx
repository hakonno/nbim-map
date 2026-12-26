import { type CSSProperties, useMemo, useRef } from "react";
import { mercator } from "@/lib/opening";
import {
  type Fund,
  type Money,
  type Part,
  countriesAt,
  look,
  parts,
  percent,
  place,
} from "@/lib/fund";
import { useSize, widthOf } from "./Tiles";

type Circle = {
  cc: string;
  x: number;
  y: number;
  r: number;
  /** Half the width of the actual button, including any transparent padding. */
  hit: number;
  /** Where the name goes, or nothing when it would cover something else. */
  label?: {
    x: number;
    y: number;
    lines: string[];
    inside: boolean;
    size: number;
  };
};
/** Room above and below for what lies on top of the map, set in the styles. */
type Pad = { top: number; bottom: number };

// The part of the world with money in it: Hawaii to New Zealand, Norway to the Cape.
const WEST = -133;
const EAST = 170;
const NORTH = 66;
const SOUTH = -41;
/** Below this width there is only room for the larger countries. */
const NARROW = 600;

/** The world, fitted to a box. Returns where a position ends up, in px. */
function camera(w: number, h: number, pad: Pad) {
  const a = mercator({ lng: WEST, lat: NORTH });
  const b = mercator({ lng: EAST, lat: SOUTH });
  const room = h - pad.top - pad.bottom;
  const world = Math.min(w / (b.x - a.x), (room / (b.y - a.y)) * 1.12);
  const left = w / 2 - ((a.x + b.x) / 2) * world;
  // The drawing never ends inside the box, at the top or at the bottom.
  const top = Math.max(
    h - world,
    Math.min(0, pad.top + room / 2 - ((a.y + b.y) / 2) * world),
  );
  return { world, left, top };
}

// A round button can contain a 24px square once its diameter reaches 34px.
// Smaller marks have a transparent square target and the same visible area.
const MIN_HIT = 12;
const ROUND_HIT = Math.ceil(Math.SQRT2 * MIN_HIT);
const GROW = 120;
const FREE = GROW + 10;
const ROUNDS = FREE + 80;
/**
 * Pushes circles apart until none overlap, while each is pulled towards home.
 * They start small and grow, so that neighbours keep their places: at full size
 * from the start, France would jump over Belgium in the crowd of Europe.
 */
function settle(
  circles: (Circle & { hx: number; hy: number })[],
  w: number,
  h: number,
  pad: Pad,
) {
  const gap = 2;
  for (let round = 1; round <= ROUNDS; round++) {
    const grown = Math.min(1, round / GROW);
    const pull = round < FREE ? 0.01 : 0;
    let overlap = 0;
    for (const c of circles) {
      c.x += (c.hx - c.x) * pull;
      c.y += (c.hy - c.y) * pull;
    }
    for (let i = 0; i < circles.length; i++)
      for (let j = i + 1; j < circles.length; j++) {
        const a = circles[i];
        const b = circles[j];
        const dx = b.x - a.x || 0.01;
        const dy = b.y - a.y || 0.01;
        // Most pairs are far apart. Only measure the exact distance if
        // their bounding boxes overlap, preserving the order of pushes.
        const reach = (a.hit + b.hit) * grown + gap;
        const axis = Math.max(Math.abs(dx), Math.abs(dy));
        if (axis >= reach) continue;
        // Keep the geographic arrangement as the marks grow, then clear
        // the corners of small buttons as well as the visible circles.
        const square =
          round >= GROW && (a.hit < ROUND_HIT || b.hit < ROUND_HIT);
        const d = square ? axis : Math.hypot(dx, dy);
        const over = reach - d;
        if (over <= 0) continue;
        overlap = Math.max(overlap, over);
        // The larger one moves less.
        const share = b.hit / (a.hit + b.hit);
        a.x -= (dx / d) * over * share;
        a.y -= (dy / d) * over * share;
        b.x += (dx / d) * over * (1 - share);
        b.y += (dy / d) * over * (1 - share);
      }
    for (const c of circles) {
      const r = c.hit;
      c.x = Math.max(r + 2, Math.min(w - r - 2, c.x));
      c.y = Math.max(pad.top + r, Math.min(h - pad.bottom - r, c.y));
    }
    // The final space includes a 2px gap. Once the push is subpixel we can stop.
    if (!pull && overlap < 0.25) break;
  }
}

const brief: Record<string, string> = {
  GB: "UK",
  AE: "UAE",
  HK: "Hong Kong",
};
type Rect = { x: number; y: number; w: number; h: number };

/**
 * Names inside the large circles and beside the small ones, never on top of
 * another. In the crowd of Europe the country code stands in for the name.
 */
function name(
  circles: Circle[],
  amounts: string[],
  w: number,
  h: number,
  pad: Pad,
) {
  const taken: Rect[] = [];
  const hits = (b: Rect, own: Circle) =>
    b.x < 2 ||
    b.y < 2 ||
    b.x + b.w > w - 2 ||
    b.y + b.h > h - pad.bottom + 14 ||
    taken.some(
      (t) =>
        b.x < t.x + t.w &&
        t.x < b.x + b.w &&
        b.y < t.y + t.h &&
        t.y < b.y + b.h,
    ) ||
    circles.some((c) => {
      if (c === own) return false;
      const nx = Math.max(b.x, Math.min(c.x, b.x + b.w));
      const ny = Math.max(b.y, Math.min(c.y, b.y + b.h));
      const dx = Math.abs(nx - c.x);
      const dy = Math.abs(ny - c.y);
      return (
        (c.hit < ROUND_HIT ? Math.max(dx, dy) : Math.hypot(dx, dy)) < c.hit
      );
    });
  circles.forEach((c, i) => {
    const full = brief[c.cc] ?? place(c.cc);
    const code = brief[c.cc] === "UK" ? "UK" : c.cc;
    // Two lines of semibold type: about 0.56 of the size for each letter.
    const inside = (text: string) => {
      const size = Math.min(
        17,
        c.r * 0.42,
        (c.r * 1.52) / (Math.max(text.length, 4) * 0.56),
      );
      return size >= 9.5 ? size : 0;
    };
    const large = inside(full);
    if (large) {
      c.label = {
        x: c.x,
        y: c.y,
        lines: [full, amounts[i]],
        inside: true,
        size: large,
      };
      return;
    }
    if (c.r >= 5) {
      const box = { w: widthOf(full, 12) + 6, h: 15 };
      const spots = [
        { x: c.x - box.w / 2, y: c.y + c.r + 1 },
        { x: c.x + c.r + 3, y: c.y - box.h / 2 },
        { x: c.x - c.r - 3 - box.w, y: c.y - box.h / 2 },
        { x: c.x - box.w / 2, y: c.y - c.r - box.h - 1 },
      ];
      const spot = spots.find((s) => !hits({ ...s, ...box }, c));
      if (spot) {
        taken.push({ ...spot, ...box });
        c.label = {
          x: spot.x + box.w / 2,
          y: spot.y + box.h / 2,
          lines: [full],
          inside: false,
          size: 12,
        };
        return;
      }
    }
    const small = inside(code);
    if (small)
      c.label = {
        x: c.x,
        y: c.y,
        lines: [code, amounts[i]],
        inside: true,
        size: small,
      };
    else if (c.r >= 8)
      c.label = {
        x: c.x,
        y: c.y,
        lines: [code],
        inside: true,
        size: Math.max(9, Math.min(11, c.r * 0.95)),
      };
  });
}

/**
 * Where the money is on one date. The area of a circle is the country's share
 * of that date's list, so 1998 can be read as well as today. One part alone is
 * measured against that part.
 */
export function World({
  fund,
  at,
  part,
  only,
  money,
  over,
  onOver,
  onOpen,
}: {
  fund: Fund;
  at: number;
  /** Show one part of the fund in its own colour. */
  part: Part | null;
  /** What there is of that part in each country, when it is not all of it. */
  only?: Record<string, number>;
  money: Money;
  /** The country pointed at, here or in a list beside the map. */
  over: string | null;
  onOver: (cc: string | null) => void;
  onOpen: (cc: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const size = useSize(box);
  const narrow = size.w < NARROW || size.h - size.top - size.bottom < 200;
  const { list, sum } = useMemo(() => {
    const all = countriesAt(fund, at).map((t) => ({
      ...t,
      value: only ? (only[t.cc] ?? 0) : part ? t[part] : t.total,
    }));
    const sum = all.reduce((s, t) => s + t.value, 0);
    return {
      sum,
      list: all
        // Short landscape views also need fewer marks. The list has them all.
        .filter((t) => t.value > (narrow ? sum / 400 : 0) && fund.centres[t.cc])
        .sort((a, b) => b.value - a.value),
    };
  }, [fund, at, part, only, narrow]);
  const { view, circles } = useMemo(() => {
    const { w, h, ...pad } = size;
    const view = camera(w || 1200, h || 520, pad);
    if (!w) return { view, circles: [] };
    // All of the money would fill a circle of this radius.
    const full = Math.min(
      (h - pad.top - pad.bottom) * 0.35,
      w * (w < NARROW ? 0.2 : 0.17),
    );
    const { world, left, top: above } = view;
    const out = list.map((t) => {
      const [lat, lng] = fund.centres[t.cc];
      const p = mercator({ lat, lng });
      const hx = left + p.x * world;
      const hy = above + p.y * world;
      const r = Math.max(2.5, full * Math.sqrt(t.value / sum));
      return {
        cc: t.cc,
        x: hx,
        y: hy,
        hx,
        hy,
        r,
        hit: Math.max(MIN_HIT, r),
      };
    });
    settle(out, w, h, pad);
    name(
      out,
      list.map((t) => percent((100 * t.value) / sum)),
      w,
      h,
      pad,
    );
    return { view, circles: out as Circle[] };
  }, [list, sum, size, fund]);
  const row = over ? list.find((t) => t.cc === over) : undefined;
  const spot = row && circles.find((c) => c.cc === over);
  return (
    <div
      className="world"
      ref={box}
      onPointerLeave={() => onOver(null)}
      style={
        {
          "--world": view.world + "px",
          "--left": view.left + "px",
          "--top": view.top + "px",
          "--part": part ? look[part].color : "#17415f",
          "--part-ink": part ? look[part].ink : "#fff",
        } as CSSProperties
      }
    >
      <div className="land" aria-hidden />
      {circles.map((c, i) => {
        const t = list[i];
        const diameter = Math.round(c.r * 2);
        const hit = Math.round(c.hit * 2);
        return (
          <button
            key={c.cc}
            className="dot"
            data-square={c.hit < ROUND_HIT || undefined}
            data-on={c.cc === over || undefined}
            aria-label={`${place(c.cc)}, ${money.text(t.value, at)}, ${percent((100 * t.value) / sum)}`}
            // Whole pixels, or the browser draws the smallest ones as squares.
            style={{
              transform: `translate(${Math.round(c.x - hit / 2)}px, ${Math.round(c.y - hit / 2)}px)`,
              width: hit,
              height: hit,
              padding: (hit - diameter) / 2,
            }}
            onPointerEnter={(e) => e.pointerType === "mouse" && onOver(c.cc)}
            onFocus={(e) =>
              e.currentTarget.matches(":focus-visible") && onOver(c.cc)
            }
            onBlur={() => onOver(null)}
            onClick={() => onOpen(c.cc)}
          />
        );
      })}
      {circles.map(
        (c) =>
          c.label && (
            // The circle is the button. Its name can be hit as well.
            <span
              key={c.cc}
              className={c.label.inside ? "dot-name inside" : "dot-name"}
              aria-hidden
              style={{
                transform: `translate(${c.label.x}px, ${c.label.y}px)`,
                fontSize: c.label.size,
              }}
            >
              <span
                onPointerEnter={(e) =>
                  e.pointerType === "mouse" && onOver(c.cc)
                }
                onClick={() => onOpen(c.cc)}
              >
                <b>{c.label.lines[0]}</b>
                {c.label.lines[1]}
              </span>
            </span>
          ),
      )}
      {row && spot && (
        <div
          className="tip"
          role="status"
          style={{
            left: Math.max(8, Math.min(size.w - 236, spot.x - 114)),
            ...(spot.y - spot.r > 150
              ? { bottom: size.h - (spot.y - spot.r) + 8 }
              : { top: spot.y + spot.r + 8 }),
          }}
        >
          <b>{place(row.cc)}</b>
          <span>
            {money.text(row.value, at)} · {percent((100 * row.value) / sum)}
          </span>
          {!part &&
            parts.map(
              (p) =>
                row[p] > 0 && (
                  <span className="tip-row" key={p}>
                    <i style={{ background: look[p].color }} />
                    {look[p].name}
                    <em>{money.bare(row[p], at)}</em>
                  </span>
                ),
            )}
        </div>
      )}
    </div>
  );
}
