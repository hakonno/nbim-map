import { useLayoutEffect, useRef } from "react";

// The pressed bar always shows the real selection. A separate rule below
// the axis stretches towards it, then catches up without changing any value.
export function DateTrace({ at, count }: { at: number; count: number }) {
  const line = useRef<HTMLSpanElement>(null);
  const previous = useRef(at);
  useLayoutEffect(() => {
    const el = line.current!;
    const delta = previous.current - at;
    previous.current = at;
    if (!delta) return;
    const active = el.getAnimations()[0];
    if (
      matchMedia("(prefers-reduced-motion: reduce)").matches ||
      el.closest("[inert]")
    ) {
      active?.cancel();
      return;
    }
    // Safari rounds the reference box before applying percent transforms.
    // Use the fractional slot width so long jumps start on the right bar.
    const slot = el.parentElement!.getBoundingClientRect().width;
    if (!slot) return;
    const matrix = active
      ? new DOMMatrixReadOnly(getComputedStyle(el).transform)
      : null;
    active?.cancel();
    const x = delta * slot + (matrix?.e ?? 0);
    const travel = Math.abs(x) / slot;
    const stretch = Math.min(1.6, 1 + travel * 0.07);
    el.animate(
      [
        {
          transform: `translateX(${x}px) scaleX(${matrix?.a ?? 1})`,
          easing: "cubic-bezier(.32,0,.58,1)",
        },
        {
          offset: 0.48,
          transform: `translateX(${x * 0.36}px) scaleX(${stretch})`,
          easing: "cubic-bezier(.16,.75,.2,1)",
        },
        { transform: "none" },
      ],
      { duration: Math.min(240, 140 + travel * 8) },
    );
  }, [at]);
  return (
    <span
      aria-hidden
      className="date-slot"
      style={{
        width: `calc((100% + var(--bar-gap)) / ${count})`,
        left: `calc((100% + var(--bar-gap)) * ${at / count})`,
      }}
    >
      <span ref={line} />
    </span>
  );
}
