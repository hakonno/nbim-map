import { X } from "lucide-react";
import { period, source } from "@/lib/atlas";

export function AboutMap({
  date,
  onClose,
}: {
  date: string;
  onClose: () => void;
}) {
  return (
    <dialog
      className="about-map"
      aria-labelledby="about-title"
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onClose={onClose}
    >
      <div className="split">
        <h2 id="about-title">About this map</h2>
        <button aria-label="Close" onClick={onClose}>
          <X />
        </button>
      </div>
      <p>
        Explore properties Norway’s oil fund owns around the world. This is an
        independent, unofficial map based on reports from Norges Bank Investment
        Management (NBIM).
      </p>
      <h3>What does a 50% stake mean?</h3>
      <p>
        The fund owns half the property. The map shows buildings the fund owns
        alone or with partners. Shares in property companies on the stock market
        are separate.
      </p>
      <h3>What does the date tell me?</h3>
      <p>
        Each disclosure shows what the fund reported owning on that date.{" "}
        <span className="phone-help">
          Tap the date at the top to pick another report.
        </span>
        <span className="desktop-help">
          Each bar shows how many properties the fund reported worldwide. Choose
          a bar to see that date.
        </span>{" "}
        Open Changes to compare two dates.
      </p>
      <h3>How does Near me work?</h3>
      <p>
        Near me clears your filters and finds the closest properties for your
        chosen date. Distances are straight-line estimates. Some pins are
        approximate.
      </p>
      <h3>Is my location private?</h3>
      <p>
        Your device checks your location once when you ask. We don’t save your
        location, track you as you move or include it in shared links. Map
        providers can see the area you’re viewing. Use the globe button to
        remove your blue dot.
      </p>
      {process.env.NEXT_PUBLIC_METRICS_URL && (
        <>
          <h3>What do we count?</h3>
          <p>
            We count actions like starting a search, opening a property and
            changing the date. These reports send only the action name, without
            cookies, search terms, property IDs or your location.
          </p>
        </>
      )}
      <a className="repo-link" href="https://github.com/hakonno/nbim-map">
        Open source on GitHub ↗
      </a>
      <a href={source(date)}>View NBIM’s holdings · {period(date)}</a>
    </dialog>
  );
}
