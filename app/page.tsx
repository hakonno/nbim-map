import { readFileSync } from "node:fs";
import Atlas from "@/components/Atlas";
import { OpeningMap } from "@/components/OpeningMap";
import { current } from "@/lib/archive";
import { count } from "@/lib/atlas";
import { rankCountries } from "@/lib/countries";
import { fullSum } from "@/lib/finance";
import { pageMetadata, SITE_DESCRIPTION, SITE_NAME } from "./siteMetadata";
// Render the latest disclosed owner's capital before the portfolio loads.
const { exact } = JSON.parse(readFileSync("public/portfolio/fund.json", "utf8"));
export const metadata = pageMetadata("/", SITE_NAME, SITE_DESCRIPTION);
const opening = rankCountries(
  Array.from(new Set(current.points.map((p) => p.country))).sort(),
  current.points,
);
export default function Page() {
  return (
    <>
      {/* The start view below is server-rendered, so it can be read before
          the script and the disclosure arrive. A link with a query string
          opens another view, and only the browser knows the query, so this
          script runs while the HTML is parsed and marks the page in time to
          hide that view at first paint. See the rule in globals.css. */}
      <div
        hidden
        suppressHydrationWarning
        dangerouslySetInnerHTML={{
          __html:
            '<script>if(!["","?tab=property"].includes(location.search))document.currentScript.parentNode.dataset.linked=""</script>',
        }}
      />
      <Atlas
        opening={opening}
        openingMap={<OpeningMap />}
        value={fullSum(count(exact[0]), "NOK")}
      />
    </>
  );
}
