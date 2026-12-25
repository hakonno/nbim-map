import Atlas from "@/components/Atlas";
import { OpeningMap } from "@/components/OpeningMap";
import { current } from "@/lib/archive";
import { rankCountries } from "@/lib/countries";
import { pageMetadata, SITE_DESCRIPTION, SITE_NAME } from "./siteMetadata";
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
            '<script>if(location.search)document.currentScript.parentNode.dataset.linked=""</script>',
        }}
      />
      <Atlas opening={opening} openingMap={<OpeningMap />} />
    </>
  );
}
