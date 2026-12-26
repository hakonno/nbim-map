import {
  type RefObject,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import { useLeaders } from "./useLeaders";
import { ArrowLeft } from "lucide-react";
import { count } from "@/lib/atlas";
import { type Box, squarify } from "@/lib/fund";

export type Tile = {
  id: string;
  name: string;
  /** Stands in for the name where that has no room: "WFC". */
  brief?: string;
  value: number;
  color: string;
  ink: string;
  /** When filtering by stake, show it beside the amount where it fits. */
  stake?: string;
  /** Shown under the name in the tooltip. */
  note?: string;
  /** Shown in place of the value, where that says nothing: a year. */
  text?: string;
};
export type Group = {
  key: string;
  name: string;
  /** Stands in for the name where that has no room: "Staples", "CH". */
  brief?: string;
  /** The whole group, also what has no tile of its own. */
  value: number;
  /** What it adds up to, when that is not the size it is drawn in. */
  net?: number;
  n: number;
  tiles: Tile[];
};
type Placed = Tile &
  Box & {
    group: string;
    /** How many this tile stands for, when it is not one holding. */
    rest?: number;
    /** How many before them have a tile of their own. */
    drawn?: number;
    /** The largest names in a group that is one tile. */
    names?: string;
    leaders?: Tile[];
  };
type Word = { text: string; w: number };

const TIGHT = -0.02;
const SPACE = 27;
/** Room on each side of the name. A small tile, or a long name, needs all it can get. */
const padOf = (w: number, size: number) => (w < 76 || size < 11 ? 4 : 7);
/** And above and below it. */
const capOf = (h: number, w: number, size: number) =>
  h < 27 || size < 11 ? 2 : padOf(w, size) - 2;
const REST = { color: "#d5e0e8", ink: "#4a6478" };
/** Height of a heading that leads back. */
const HEAD = 31;
const GROUP_HEIGHT = 24;

let ruler: CanvasRenderingContext2D | null = null;
/** How wide a text is in semibold type of one size, in the site's own font. */
export function widthOf(text: string, size: number) {
  ruler ??= document.createElement("canvas").getContext("2d")!;
  ruler.font = `600 ${size}px ${getComputedStyle(document.body).fontFamily}`;
  return ruler.measureText(text).width;
}
// Candidate layouts try the same labels repeatedly. Limit reuse to one
// layout so resizes and font changes cannot retain stale measurements.
function wordMeasure() {
  const cache = new Map<string, Word[]>();
  return (text: string) => {
    const known = cache.get(text);
    if (known) return known;
    const words = text.split(/\s+/).map((word) => ({
      text: word,
      w: (widthOf(word, 14) / 14 + TIGHT * word.length) * 100,
    }));
    cache.set(text, words);
    return words;
  };
}
/** Apple's font draws small type wider for its size: 5% at 10 px. */
const wider = (size: number) => 1 + 0.012 * Math.max(0, 14 - size);
/** How many lines the words take in type of one size. */
function wrap(words: Word[], w: number, size: number) {
  const room = ((w / size) * 100) / wider(size);
  let lines = 1;
  let used = 0;
  for (const word of words) {
    if (used && used + SPACE + word.w > room) {
      lines++;
      used = word.w;
    } else used += (used ? SPACE : 0) + word.w;
  }
  return lines;
}
/** The largest type that shows a whole name, or 0 when none can be read. */
function fit(words: Word[], w: number, h: number, most: number) {
  if (w < 26) return { size: 0, tall: 0 };
  const longest = Math.max(...words.map((x) => x.w));
  for (let size = most; size >= 10; size--) {
    const room = w - 2 * padOf(w, size) - 3;
    if (longest * size * wider(size) > room * 100) continue;
    const tall = wrap(words, room, size) * size * 1.15;
    if (tall <= h - 2 * capOf(h, w, size) - 2) return { size, tall };
  }
  return { size: 0, tall: 0 };
}

/** The first of the names that has room. */
function label(
  names: string[],
  w: number,
  h: number,
  most: number,
  measure: ReturnType<typeof wordMeasure>,
) {
  if (w < 26) return { title: names[0], size: 0, tall: 0 };
  for (const title of names) {
    const type = fit(measure(title), w, h, most);
    if (type.size) return { title, ...type };
  }
  return { title: names[0], size: 0, tall: 0 };
}
/** Endings people leave out: "Honda Motor", "UBS Group". */
const TAIL =
  /^(brands|financial|group|holdings?|industries|international|motors?|pharmaceuticals?|technologies)$/i;
/** Words that say too little on their own. */
const VAGUE =
  /^(american|bank|china|first|general|grand|national|new|united)$/i;
/** Shorter names, cut after a whole word: "Honda", "First International Bank…" */
function shorter(name: string, alone: (word: string) => boolean) {
  const words = name.split(/\s+/);
  const out: string[] = [];
  for (let n = words.length - 1; n > 0; n--) {
    if (/^(&|and|de|for|of|the)$/i.test(words[n - 1])) continue;
    if (n === 1 && (VAGUE.test(words[0]) || !alone(words[0]))) continue;
    const whole = words.slice(n).every((word) => TAIL.test(word));
    out.push(words.slice(0, n).join(" ") + (whole ? "" : "…"));
  }
  return out;
}

/** The size of an element and its padding, before it is seen and after every
 *  change. */
export function useSize(ref: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ w: 0, h: 0, top: 0, bottom: 0 });
  // Measure once before paint. Observing the content box also catches
  // responsive padding changes, without a forced layout on every hover.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const { paddingTop, paddingBottom } = getComputedStyle(el);
      const w = el.clientWidth;
      const h = el.clientHeight;
      const top = parseFloat(paddingTop);
      const bottom = parseFloat(paddingBottom);
      setSize((old) =>
        old.w === w && old.h === h && old.top === top && old.bottom === bottom
          ? old
          : { w, h, top, bottom },
      );
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [ref]);
  return size;
}

/** The smallest groups become one, so that the others have room for a name. */
function gather(groups: Group[], most: number, kind: string): Group[] {
  const all = groups
    .filter((g) => g.value > 0)
    .sort((a, b) => b.value - a.value);
  if (all.length <= most) return all;
  const tail = all.splice(most - 1);
  return [
    ...all,
    {
      key: "",
      name: `${tail.length} other ${kind}`,
      brief: `+${tail.length}`,
      value: tail.reduce((s, g) => s + g.value, 0),
      net: tail.reduce((s, g) => s + (g.net ?? g.value), 0),
      n: tail.reduce((s, g) => s + g.n, 0),
      tiles: tail.flatMap((g) => g.tiles).sort((a, b) => b.value - a.value),
    },
  ];
}

/** Everything to scale: groups side by side, the largest names inside each. */
export function Tiles({
  groups,
  kind,
  flat,
  ink,
  up,
  title,
  soft,
  selected,
  amount,
  onOpen,
  onGroup,
  onUp,
  onOthers,
  onMore,
}: {
  groups: Group[];
  /** What the groups are: "sectors". */
  kind: string;
  /** Colour of the groups when each is one tile, without the names inside. */
  flat?: string;
  ink: string;
  /** Where the heading leads back to, above a part of the groups: "All sectors". */
  up?: string;
  /** What that part is, when it is more than one group: "34 other countries". */
  title?: string;
  /** Colour of the tiles without a name, where the colour has no meaning. */
  soft?: string;
  selected?: string;
  amount: (value: number) => string;
  onOpen: (id: string) => void;
  onGroup: (key: string) => void;
  onUp: () => void;
  /** The groups that share one tile, after a number of others. */
  onOthers: (after: number) => void;
  /** The names in the only group that have no tile, after a number of others. */
  onMore: (after: number) => void;
}) {
  const field = useLeaders(!!flat, groups.length === 1 ? groups[0].key : "");
  const size = useSize(field);
  const [over, setOver] = useState("");
  const { frames, tiles } = useMemo(() => {
    if (!size.w) return { frames: [], tiles: [] };
    const measure = wordMeasure();
    const total = groups.reduce((s, g) => s + g.value, 0);
    const y = title ? HEAD : 0;
    const field = { x: 0, y, w: size.w, h: size.h - y };
    // A tile has to be large enough to point at. Where every colour says
    // something, small ones without a name would drown the others.
    const least =
      (total * (size.w < 560 ? 640 : soft ? 230 : 900)) / (field.w * field.h);
    // Take the shape that has room for the names of the most groups.
    const headed = (g: Box) => g.h > GROUP_HEIGHT + 27 && g.w > 58;
    const unnamed = (boxes: (Group & Box)[]) =>
      boxes.filter((g) =>
        flat
          ? !fit(measure(g.brief ?? g.name), g.w - 1, g.h - 1, 10).size
          : !headed(g),
      ).length;
    const better = (a: (Group & Box)[], b: (Group & Box)[]) =>
      unnamed(b) < unnamed(a) ? b : a;
    const draw = (most: number) => {
      const some = gather(groups, most, kind);
      return (flat ? [2, 2.5, 3, 3.5, 4, 1.7, 1.4, 4.5, 5] : [1, 1.3, 1.6, 2])
        .map((wide) => squarify(some, field, wide))
        .reduce(better);
    };
    let boxes = draw(flat ? 11 : 13);
    // On a phone the groups are all there is to read.
    for (let most = 10; flat && most > 2 && unnamed(boxes); most--)
      boxes = better(boxes, draw(most));
    const single = up && !title;
    const frames = boxes.map((g) => {
      // The name matters most, and then the sum.
      const room = g.w - 10;
      const wide = (name: string) => widthOf(name, 12) * 1.05;
      const title = g.brief && wide(g.name) > room ? g.brief : g.name;
      const sum = amount(g.net ?? g.value);
      return {
        ...g,
        head: flat ? 0 : single ? HEAD : headed(g) ? GROUP_HEIGHT + 1 : 0,
        title,
        sum: single || wide(title) + widthOf(sum, 11) + 12 < room ? sum : "",
      };
    });
    const placed: Placed[] = frames.flatMap((g) => {
      // Also where there is no room for a heading. Names on their own would say
      // nothing about what they have in common.
      if (flat || !g.head)
        return {
          id: "group:" + g.key,
          name: g.name,
          brief: g.brief,
          value: g.value,
          text: amount(g.net ?? g.value),
          color: flat && g.key ? flat : REST.color,
          ink: flat && g.key ? ink : REST.ink,
          group: g.key,
          rest: g.n,
          leaders: flat ? g.tiles.slice(0, 3) : undefined,
          names: g.tiles
            .slice(0, 3)
            .map((t) => t.name)
            .join(", "),
          x: g.x,
          y: g.y,
          w: g.w - 1,
          h: g.h - 1,
        };
      // Lists of changes come with the largest change first.
      let shown = g.tiles
        .filter((t) => t.value >= least)
        .sort((a, b) => b.value - a.value);
      // A few names in a large group would only be a thin strip along its side.
      const covered = shown.reduce((s, t) => s + t.value, 0) / g.value;
      if (Math.max(g.w, g.h - g.head) * covered < 21) shown = [];
      const left = g.value - shown.reduce((s, t) => s + t.value, 0);
      const rest = g.n - shown.length;
      const room = {
        x: g.x + 1,
        y: g.y + g.head,
        w: g.w - 3,
        h: g.h - g.head - 3,
      };
      // Everything too small for a tile lies together at the end, in its true size.
      const tail = {
        ...REST,
        id: "rest:" + g.key,
        name: shown.length ? `+${count(rest)} more` : count(rest),
        value: rest > 0 ? Math.max(0, left) : 0,
        rest,
        drawn: shown.length,
        group: g.key,
      };
      // Most names are long, so wide tiles have room for more of them, and it
      // matters whether the end is to the right or below. Take the layout that
      // names the most. Large holdings count for more, but not by all their size.
      const words = new Map(
        [tail, ...shown].map((t) => [
          t.id,
          ("brief" in t && t.brief ? [t.name, t.brief] : [t.name]).map(measure),
        ]),
      );
      const named = (tiles: Placed[]) =>
        tiles.reduce((s, t) => {
          const i = words
            .get(t.id)!
            .findIndex((name) => fit(name, t.w, t.h, 10).size);
          return i < 0 ? s : s + (i ? 0.7 : 1) * t.value ** 0.5;
        }, 0);
      const part = shown.length ? tail.value / g.value : 1;
      const across = room.w >= room.h;
      return (tail.value && shown.length ? [across, !across] : [across])
        .flatMap((across) => {
          const w = across ? room.w * part : room.w;
          const h = across ? room.h : room.h * part;
          const box = across
            ? { ...room, w: room.w - w }
            : { ...room, h: room.h - h };
          const end: Placed[] = tail.value
            ? [
                {
                  ...tail,
                  x: room.x + room.w - w,
                  y: room.y + room.h - h,
                  w,
                  h,
                },
              ]
            : [];
          return [1.5, 2, 2.5, 3, 3.5].map((wide) => [
            ...end,
            ...squarify(shown, box, wide).map((t) => ({ ...t, group: g.key })),
          ]);
        })
        .reduce((a, b) => (named(b) > 1.03 * named(a) ? b : a));
    });
    // One word is only enough where no other name starts with it.
    const starts = new Map<string, number>();
    for (const t of placed) {
      const word = t.name.split(/\s/)[0];
      starts.set(word, (starts.get(word) ?? 0) + 1);
    }
    const alone = (word: string) => starts.get(word) === 1;
    return {
      frames,
      tiles: placed.map((t) => {
        // Where all tiles are the same size, so are the names.
        const most = flat && t.names ? 21 : t.rest || t.text ? 14 : 23;
        const less = t.rest ? [] : shorter(t.name, alone);
        const names = [
          t.name,
          ...less.filter((name) => !name.endsWith("…")),
          ...(t.brief ? [t.brief] : []),
          ...less.filter((name) => name.endsWith("…")),
        ];
        const { title, size: type, tall } = label(names, t.w, t.h, most, measure);
        // The value under it, where all of that has room too.
        const sum = t.text ?? amount(t.value);
        const fits = (line: string) =>
          type > 0 &&
          t.h > tall + 27 &&
          t.w > widthOf(line, 12) * wider(12) + 2 * padOf(t.w, type) + 3;
        const both = t.stake && `${sum} · ${t.stake}`;
        const worth = both && fits(both) ? both : fits(sum) && sum;
        // The largest names inside, where all of the line has room.
        const below = t.names ? wrap(measure(t.names), t.w - 18, 12) * 15 : 0;
        const inside = worth && t.w > 84 && t.h > tall + 36 + below;
        return { ...t, title, type, worth, inside };
      }),
    };
  }, [groups, kind, flat, ink, up, title, soft, size, amount]);
  const hover = tiles.find((t) => t.id === over);
  // The last frame holds the groups that share one.
  const enter = (key: string) =>
    key ? onGroup(key) : onOthers(frames.length - 1);
  return (
    <div className="tiles" ref={field} onPointerLeave={() => setOver("")}>
      {title && (
        <button
          className="tile-group"
          data-up=""
          title={up}
          style={{ left: 2, top: 0, width: size.w - 6 }}
          onClick={onUp}
        >
          <span>
            <ArrowLeft aria-label={up} />
            {title}
          </span>
          <small>
            {amount(groups.reduce((s, g) => s + (g.net ?? g.value), 0))}
          </small>
        </button>
      )}
      {frames.map(
        (g) =>
          g.head > 0 && (
            <button
              className="tile-group"
              key={g.key}
              data-up={g.head === HEAD ? "" : undefined}
              title={
                g.head === HEAD ? up : `${g.name} · ${amount(g.net ?? g.value)}`
              }
              style={{
                left: g.x + 2,
                top: g.y,
                width: g.w - 6,
                height: g.head === HEAD ? undefined : GROUP_HEIGHT,
              }}
              onClick={() => (g.head === HEAD ? onUp() : enter(g.key))}
            >
              <span>
                {g.head === HEAD && <ArrowLeft aria-label={up} />}
                {g.title}
              </span>
              {g.sum && <small>{g.sum}</small>}
            </button>
          ),
      )}
      {tiles.map((t) => (
        <button
          key={t.id}
          className="tile"
          data-pick={t.rest ? undefined : `tile:${t.id}`}
          data-sector={t.leaders ? t.group : undefined}
          data-on={t.id === selected || undefined}
          data-rest={t.rest && !(flat && t.names) ? "" : undefined}
          aria-label={`${t.name}, ${t.text ?? amount(t.value)}${t.stake ? `, ${t.stake} stake` : ""}${t.names ? `, among them ${t.names}` : ""}`}
          style={{
            transform: `translate(${t.x}px, ${t.y}px)`,
            width: Math.max(1, t.w - 2),
            height: Math.max(1, t.h - 2),
            padding:
              t.type > 0
                ? `${capOf(t.h, t.w, t.type)}px ${padOf(t.w, t.type)}px`
                : 0,
            background: soft && !t.type && !t.rest ? soft : t.color,
            color: t.ink,
          }}
          onPointerEnter={(e) => e.pointerType === "mouse" && setOver(t.id)}
          onFocus={(e) =>
            e.currentTarget.matches(":focus-visible") && setOver(t.id)
          }
          onBlur={() => setOver("")}
          onClick={() =>
            !t.rest
              ? onOpen(t.id)
              : up && !title && t.drawn !== undefined
                ? onMore(t.drawn)
                : enter(t.group)
          }
        >
          {t.type > 0 && <b style={{ fontSize: t.type }}>{t.title}</b>}
          {t.worth && <small>{t.worth}</small>}
          {t.inside && (
            <small className="names">
              {t.leaders?.map(({ id, name }, index) => (
                <span key={id}>
                  {index > 0 && ", "}
                  {/\s/.test(name) ? name : <span data-leader={id}>{name}</span>}
                </span>
              )) ?? t.names}
            </small>
          )}
        </button>
      ))}
      <div className="leader-flight" aria-hidden />
      {hover && (
        <div
          className="tip"
          style={{
            left: Math.min(Math.max(0, hover.x), Math.max(0, size.w - 240)),
            top:
              hover.y + hover.h + 78 > size.h
                ? Math.max(0, hover.y - 66)
                : hover.y + hover.h + 4,
          }}
        >
          <b>
            {hover.rest && !hover.names
              ? `${count(hover.rest)} smaller`
              : hover.name}
          </b>
          <span>
            {hover.text ?? amount(hover.value)}
            {hover.note && <> · {hover.note}</>}
          </span>
        </div>
      )}
    </div>
  );
}
