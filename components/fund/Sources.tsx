import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import { period, source } from "@/lib/atlas";
import type { Tab } from "./usePlace";

function Link({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children} <ArrowUpRight size={14} aria-hidden />
    </a>
  );
}

export function Sources({
  date,
  section,
  excludedOn,
}: {
  date: string;
  section: Tab | "renewables";
  excludedOn?: string;
}) {
  return (
    <div className="source-list">
      <section>
        <h3>
          Fund value <span>Live estimate</span>
        </h3>
        <p>
          The counter follows NBIM’s estimate in kroner. When NBIM pauses, we
          show its last update. If the feed fails, we show the dated report
          instead. The counter never changes individual holdings.
        </p>
        <Link href="https://www.nbim.no/en/">NBIM counter</Link>
      </section>
      <section>
        <h3>
          Holdings <span>{period(date)}</span>
        </h3>
        <p>
          The map, lists and company stakes use NBIM’s disclosures. Choose a
          date to explore a snapshot. We have December lists from 1998 and June
          lists from 2024. Unlisted properties begin in 2011.
        </p>
        <p>
          Equities are shares in listed companies, including renewable energy companies.
          Renewables covers unlisted energy infrastructure, such as stakes in wind farms,
          solar parks, power grids and infrastructure funds.
        </p>
        <p>
          When an older list conflicts with the original report, the company
          page links to the page we used. We flag uncertain stakes and leave
          them out of comparisons. Business descriptions link to each company.
        </p>
        <Link href={source(date, section)}>NBIM holdings · {period(date)}</Link>
      </section>
      <section>
        <h3>
          Fund growth and returns <span>Reports</span>
        </h3>
        <p>
          The growth chart includes the 30 September 2026 update. Annual returns
          cover completed years. The ten-year comparison ends in June 2026 and
          uses the Ministry of Finance’s benchmark.
        </p>
        <Link href="https://www.nbim.no/en/investments/the-funds-value/">
          Fund value
        </Link>
        <Link href="https://www.nbim.no/en/news-and-insights/reports/2026/half-year-report-2026/web-report-half-year-report-2026/">
          Half-year report
        </Link>
        <Link href="https://www.nbim.no/en/investments/returns/">Returns</Link>
      </section>
      <section>
        <h3>
          News and decisions <span>Publication dates</span>
        </h3>
        <p>
          News items link to NBIM press releases or letters. An announcement can
          come after the selected date and may describe a deal that has yet to
          close. Exclusions follow NBIM’s separate list
          {excludedOn && `, updated ${period(excludedOn)}`}.
        </p>
        <Link href="https://www.nbim.no/en/news-and-insights/the-press/press-releases/">
          Press releases
        </Link>
        <Link href="https://www.nbim.no/en/responsible-investment/exclusion-of-companies/">
          Exclusions
        </Link>
        <Link href="https://www.nbim.no/en/responsible-investment/voting/our-voting-records/">
          Votes
        </Link>
      </section>
      <section>
        <h3>Converted and calculated figures</h3>
        <p>
          The dollar counter uses Norges Bank’s latest daily rate. Historical
          conversions use the selected disclosure’s exchange rate. The amount
          per person divides the fund by Norway’s population at the end of June
          2026. It illustrates scale and is not a payout.
        </p>
        <Link href="https://www.norges-bank.no/en/topics/Statistics/exchange_rates/">
          Exchange rates
        </Link>
        <Link href="https://www.ssb.no/en/statbank/table/01222">
          Population · SSB
        </Link>
        <Link href="https://fiscaldata.treasury.gov/datasets/debt-to-the-penny/">
          US debt
        </Link>
      </section>
      <section>
        <h3>Companies and locations</h3>
        <p>
          We shorten names and link renamed companies across lists. Profile
          descriptions link to company sources. Office locations are often
          approximate and reflect current information.
        </p>
        <Link href="https://www.wikidata.org/">Wikidata</Link>
        <Link href="https://en.wikipedia.org/">Wikipedia</Link>
      </section>
    </div>
  );
}
