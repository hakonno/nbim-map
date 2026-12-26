import { useLayoutEffect, useRef } from "react";

type Label = { id: string; name: string; box: DOMRect };

// Separate rows before spreading the columns, and retrace the arc on return.
// Sample once per choice. The browser runs the transforms on a shared clock.
function arc(from: DOMRect, to: DOMRect, back: boolean) {
  const start = back ? to : from;
  const end = back ? from : to;
  return Array.from({ length: 13 }, (_, i) => {
    const t = back ? 1 - i / 12 : i / 12;
    const x = t ** 3;
    const y = 1 - (1 - t) ** 2;
    const width = start.width + x * (end.width - start.width);
    const height = (width / to.width) * to.height;
    const center =
      (start.y + start.height / 2) * (1 - y) + (end.y + end.height / 2) * y;
    return new DOMRect(
      start.x + x * (end.x - start.x),
      center - height / 2,
      width,
      height,
    );
  });
}

function overlaps(a: DOMRect, b: DOMRect) {
  return (
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
  );
}

// On a compact treemap a sector names up to three holdings. Match those
// labels by holding ID, never by rank or a possibly ambiguous short name.
export function useLeaders(flat: boolean, group: string) {
  const field = useRef<HTMLDivElement>(null);
  const choice = useRef<{
    group: string;
    summary: Label[];
    detail: Label[];
  } | null>(null);
  const effects = useRef<Animation[]>([]);

  useLayoutEffect(() => {
    const root = field.current!;
    if (!flat && !choice.current) return;
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    const clear = () => {
      effects.current.forEach((a) => a.cancel());
      effects.current = [];
      root.querySelector(".leader-flight")?.replaceChildren();
      choice.current = null;
    };
    const remember = (event: MouseEvent) => {
      if (preference.matches || !(event.target instanceof Element)) return;
      if (!flat) {
        const selected = choice.current;
        if (!selected || selected.group !== group) return;
        selected.detail = selected.summary.flatMap(({ id, name }) => {
          const label = root.querySelector(
            `[data-pick="tile:${CSS.escape(id)}"] b`,
          );
          return label?.textContent === name
            ? [{ id, name, box: label.getBoundingClientRect() }]
            : [];
        });
        return;
      }
      const tile = event.target.closest<HTMLElement>("[data-sector]");
      if (!tile) return;
      const summary = Array.from(
        tile.querySelectorAll<HTMLElement>("[data-leader]"),
        (label) => ({
          id: label.dataset.leader!,
          name: label.textContent,
          box: label.getBoundingClientRect(),
        }),
      );
      if (summary.length)
        choice.current = { group: tile.dataset.sector!, summary, detail: [] };
    };
    root.addEventListener("click", remember, true);
    window.addEventListener("resize", clear);
    preference.addEventListener("change", clear);
    return () => {
      root.removeEventListener("click", remember, true);
      window.removeEventListener("resize", clear);
      preference.removeEventListener("change", clear);
    };
  }, [field, flat, group]);

  useLayoutEffect(() => {
    const root = field.current!;
    const selected = choice.current;
    if (!selected || (!flat && selected.group !== group)) return;
    // Browser Back may replace the grid before a popstate listener can
    // read it. The independent text layer survives that render, so an
    // interrupted move can start at the exact location still on screen.
    const layer = root.querySelector<HTMLElement>(".leader-flight")!;
    const from = (flat ? selected.detail : selected.summary).map((item) => {
      const live = layer.querySelector(
        `[data-flight="${CSS.escape(item.id)}"]`,
      );
      return live?.getAnimations().length
        ? { ...item, box: live.getBoundingClientRect() }
        : item;
    });
    layer.replaceChildren();
    if (flat) choice.current = null;
    effects.current.forEach((a) => a.cancel());
    effects.current = [];
    const pairs = from.flatMap(({ id, name, box }) => {
      const key = CSS.escape(id);
      const el = root.querySelector<HTMLElement>(
        flat ? `[data-leader="${key}"]` : `[data-pick="tile:${key}"] b`,
      );
      if (!el || el.textContent !== name) return [];
      const to = el.getBoundingClientRect();
      if (
        !to.width ||
        !box.width ||
        to.height > 28 ||
        Math.abs(box.top - to.top) > 420
      )
        return [];
      const { color, fontSize, fontWeight, letterSpacing } =
        getComputedStyle(el);
      const style = {
        color,
        fontSize,
        fontWeight,
        letterSpacing,
        lineHeight: to.height + "px",
      };
      return [{ id, name, box, to, el, style, path: arc(box, to, flat) }];
    });
    // Never draw two moving words through one another. An unmatched name
    // appears at its final position with the other labels under the arc.
    const moving: typeof pairs = [];
    for (const pair of pairs) {
      if (
        !moving.some(({ path }) =>
          path.some((b, i) => overlaps(b, pair.path[i])),
        )
      )
        moving.push(pair);
    }
    if (!moving.length) return;
    const duration = Math.min(
      390,
      240 +
        0.75 *
          Math.max(
            ...moving.map(({ box, to }) =>
              Math.hypot(box.x - to.x, box.y - to.y),
            ),
          ),
    );
    const origin = root.getBoundingClientRect();
    // Read all rectangles before writing any animation. Leave the rest of
    // the grid and every button at full strength throughout the transition.
    const beneath = Array.from(
      root.querySelectorAll(".tile > b, .tile > small"),
    ).filter((el) => {
      if (moving.some((p) => p.el === el)) return false;
      const box = el.getBoundingClientRect();
      return moving.some(({ path }) => path.some((r) => overlaps(r, box)));
    });
    for (const el of beneath)
      effects.current.push(
        el.animate(
          [{ opacity: 0 }, { opacity: 0, offset: 0.7 }, { opacity: 1 }],
          duration,
        ),
      );

    // Transformed buttons form separate stacking contexts. Let at most
    // three inert copies cross them. The actual labels retain their layout,
    // accessible names and hit areas for the whole interaction.
    for (const { id, name, to, el, style, path } of moving) {
      const copy = document.createElement("span");
      copy.dataset.flight = id;
      copy.textContent = name;
      Object.assign(copy.style, style);
      layer.append(copy);
      const flight = copy.animate(
        path.map((r) => ({
          opacity: 1,
          transform: `translate(${r.x - origin.x}px,${r.y - origin.y + (r.height - to.height) / 2}px) scale(${r.width / to.width})`,
        })),
        { duration, easing: "cubic-bezier(.32,0,.27,1)" },
      );
      flight.onfinish = flight.oncancel = () => copy.remove();
      effects.current.push(
        flight,
        el.animate([{ opacity: 0 }, { opacity: 0 }], duration),
      );
      if (!flat) selected.detail.push({ id, name, box: to });
    }
  }, [field, flat, group]);
  return field;
}
