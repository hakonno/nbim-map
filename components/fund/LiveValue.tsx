import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { period } from "@/lib/atlas";
import { type Fund, type Money, PEOPLE } from "@/lib/fund";
import { type Fx, type Quote, dollarRate, nextBatch } from "@/lib/liveValue";

/** Only the headline rerenders on each tick. The asset mix stays on its disclosure. */
export function LiveValue({ fund, money }: { fund: Fund; money: Money }) {
  const box = useRef<HTMLDivElement>(null);
  const [quote, setQuote] = useState<(Quote & { paused: boolean }) | null>(
    null,
  );
  const [fx, setFx] = useState<Fx>();
  const [stopped, setStopped] = useState(false);
  const usd = money.currency === "USD";
  const previous = useRef(0);

  const [visible, setVisible] = useState(false);
  const resumeAt = useRef(0);
  useEffect(() => {
    const heading = box.current!;
    const panel = heading.closest(".front");
    let inView = false;
    const update = () =>
      setVisible(inView && !document.hidden && !panel?.hasAttribute("inert"));
    const viewport = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      update();
    });
    viewport.observe(heading);
    // The front page stays mounted behind other tabs to retain its scroll position.
    const tab = new MutationObserver(update);
    if (panel)
      tab.observe(panel, { attributes: true, attributeFilter: ["inert"] });
    document.addEventListener("visibilitychange", update);
    return () => {
      viewport.disconnect();
      tab.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  useEffect(() => {
    if (!visible || !usd || stopped) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const rate = await dollarRate(
          AbortSignal.any([controller.signal, AbortSignal.timeout(8500)]),
        );
        if (controller.signal.aborted) return;
        setFx(rate);
        timer = setTimeout(refresh, 3600000);
      } catch {
        if (controller.signal.aborted) return;
        setFx(undefined);
        timer = setTimeout(refresh, 60000);
      }
    }
    void refresh();
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [usd, visible, stopped]);

  useEffect(() => {
    if (stopped || !visible) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const schedule = (delay: number) => {
      resumeAt.current = Date.now() + delay;
      timer = setTimeout(load, delay);
    };
    async function load() {
      try {
        const batch = await nextBatch(
          previous.current,
          AbortSignal.any([controller.signal, AbortSignal.timeout(8500)]),
        );
        if (controller.signal.aborted) return;
        const start = performance.now();
        const show = () => {
          const elapsed = performance.now() - start;
          const index = Math.min(
            Math.floor(elapsed / 1000),
            batch.points.length - 1,
          );
          const point = batch.points[index];
          previous.current = point.nok;
          setQuote({ ...point, paused: batch.paused });
          if (batch.paused) schedule(60000);
          else if (index < batch.points.length - 1)
            timer = setTimeout(show, Math.max(1, (index + 1) * 1000 - elapsed));
          else schedule(Math.max(1000, 10000 - elapsed));
        };
        show();
      } catch {
        if (controller.signal.aborted) return;
        setQuote(null);
        schedule(60000);
      }
    }
    timer = setTimeout(load, Math.max(0, resumeAt.current - Date.now()));
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [visible, stopped]);

  const shown = usd && !fx ? null : quote;
  const updating = shown && !shown.paused && !stopped;
  const date = fund.points[fund.last];
  const amount = shown
    ? Math.round(shown.nok / (usd ? fx!.rate : 1))
    : fund.exact[usd ? 1 : 0];
  return (
    <div
      ref={box}
      data-quote={shown ? (updating ? "live" : "paused") : "reported"}
    >
      <div className="value-heading">
        <span className="kicker">
          {shown ? "Norway’s oil fund" : `Norway’s oil fund · ${period(date)}`}
        </span>
        {shown && (
          <span
            className="quote-state"
            title={`NBIM · ${period(shown.day)}, ${shown.time}`}
          >
            {updating
              ? "Live estimate"
              : stopped
                ? "Paused"
                : "Latest estimate"}
          </span>
        )}
        {shown && (!shown.paused || stopped) && (
          <button
            aria-label={stopped ? "Resume live value" : "Pause live value"}
            onClick={() => {
              if (stopped) resumeAt.current = 0;
              setStopped(!stopped);
            }}
          >
            {stopped ? <Play /> : <Pause />}
          </button>
        )}
      </div>
      <h1 className="exact" aria-live="off">
        {money.exact(amount)}
      </h1>
      <p>
        About <b>{money.exact(Math.round(amount / PEOPLE))}</b> per person in
        Norway.
        {shown && usd && fx && (
          <span className="quote-rate">USD rate · {period(fx.day)}</span>
        )}
      </p>
    </div>
  );
}
