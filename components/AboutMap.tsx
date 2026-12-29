import { useRef, useState } from "react";
import { Sources } from "./fund/Sources";
import { X } from "lucide-react";
import { period, source } from "@/lib/atlas";
import type { Tab } from "./fund/usePlace";

const repo = "https://github.com/hakonno/nbim-portfolio";

export function AboutMap({
  date,
  section,
  start,
  excludedOn,
  onClose,
}: {
  date: string;
  section: Tab | "renewables";
  start: "about" | "sources";
  excludedOn?: string;
  onClose: () => void;
}) {
  const [view, setView] = useState(start);
  const dialog = useRef<HTMLDialogElement | null>(null);
  // Only a public disclosure date and section. Never send a URL, query or location.
  const issue = new URLSearchParams({
    body: `Section: ${section}\nHoldings date: ${date}\n\nWhat I saw:\n\nWhat I expected:\n\nSource or steps to reproduce (optional):\n`,
  });
  return (
    <dialog
      className="about-map"
      aria-labelledby="about-title"
      ref={(el) => {
        dialog.current = el;
        if (el && !el.open) el.showModal();
      }}
      onClose={onClose}
    >
      <div className="split">
        <h2 id="about-title">About this site</h2>
        <button aria-label="Close" onClick={() => dialog.current?.close()}>
          <X />
        </button>
      </div>
      <div className="about-views" role="group" aria-label="Site information">
        {(["about", "sources"] as const).map((key) => (
          <button
            key={key}
            aria-pressed={view === key}
            onClick={() => {
              setView(key);
              dialog.current?.scrollTo(0, 0);
            }}
          >
            {key === "about" ? "About & feedback" : "Data sources"}
          </button>
        ))}
      </div>
      {view === "sources" ? (
        <Sources date={date} section={section} excludedOn={excludedOn} />
      ) : (
        <>
          <p>
            Norway saves its income from oil and gas in a fund that invests all
            of it abroad. Here you can look up what the fund has: shares, bonds,
            property, wind and solar. This is an independent, unofficial site
            based on reports from Norges Bank Investment Management (NBIM).
          </p>
          <a
            className="repo-link"
            href={source(date, section)}
            target="_blank"
            rel="noreferrer"
          >
            View NBIM’s holdings · {period(date)} ↗
          </a>
          <h3>Found a mistake?</h3>
          <p>
            Open the form below and sign in or create a free GitHub account.
            Give the problem a short title, say what you saw and what you
            expected, then choose <b>Create</b>. Reports are public. Leave out
            personal details.
          </p>
          <a
            className="report-issue"
            href={`${repo}/issues/new?${issue}`}
            target="_blank"
            rel="noreferrer"
          >
            Report a problem on GitHub ↗
          </a>
          <h3>Where is the money on the map?</h3>
          <p>
            A company stands at its head office, which is not where it earns its
            money. The offices come from Wikidata and Wikipedia, and most are
            placed by town. Bonds have no address, so they are counted in the
            borrower’s country.
          </p>
          <h3>What does the date tell me?</h3>
          <p>
            The fund publishes snapshots of its holdings. We show year-end lists
            from 1998 and June lists from 2024.{" "}
            <span className="phone-help">
              Tap the date to pick another list.
            </span>
            <span className="desktop-help">
              Each bar shows what the fund had on one date. Choose a bar to see
              it.
            </span>{" "}
            Under Real estate, open Changes to compare two dates. Company names
            and head offices can reflect more recent information.
          </p>
          <h3>What do mrd. and mill. mean?</h3>
          <p>
            Kroner are written the Norwegian way. 1 mrd. is 1,000 million, a
            billion in English, and 1 mill. is a million.
          </p>
          <h3>What does a 50% stake in a property mean?</h3>
          <p>
            The fund owns half of it, and a partner owns the rest. Shares in
            property companies on the stock market are under Equities.
          </p>
          <h3>How does Near me work?</h3>
          <p>
            Near me clears your filters and finds the closest properties for
            your chosen date. Distances are straight-line estimates. Some pins
            are approximate.
          </p>
          <h3>Is my location private?</h3>
          <p>
            Your device checks your location once when you ask. We don’t save
            your location, track you as you move or include it in shared links.
            Map providers can see the area you’re viewing. Use the globe button
            to remove your blue dot.
          </p>
          {process.env.NEXT_PUBLIC_METRICS_URL && (
            <>
              <h3>What do we count?</h3>
              <p>
                We count actions like starting a search, opening a property and
                changing the date. These reports send only the action name,
                without cookies, search terms, property IDs or your location.
              </p>
            </>
          )}
          {process.env.NEXT_PUBLIC_VISITS_URL && (
            <>
              <h3>How do we count visitors?</h3>
              <p>
                Once you start using the page, we count the kind of page you are
                on and the site you came from, but not which company or property
                you look at. A shortened network address and your browser type
                give an estimate of visitors and their area for that day. We
                don’t use cookies or save the address.
              </p>
            </>
          )}
          <a className="repo-link" href={repo} target="_blank" rel="noreferrer">
            Open source on GitHub ↗
          </a>
        </>
      )}
    </dialog>
  );
}
