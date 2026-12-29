# NBIM Portfolio

Explore Norway’s sovereign wealth fund by country, company, borrower and property. The site connects [NBIM’s published holdings](https://www.nbim.no/en/investments/all-investments/) with reports, announcements and a live estimate of the fund’s value. This unofficial project is independent of NBIM.

[Explore the portfolio](https://oilfund.hakono.me/) · [Portfolio data](docs/portfolio.md) · [Property data](docs/data.md) · [Contributing](CONTRIBUTING.md) · [License](LICENSE)

## Development

Use a current Node.js 22 or 24 release and npm.

```sh
git clone https://github.com/hakonno/nbim-portfolio.git
cd nbim-portfolio
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). The repository includes the holdings. You need no account, API key or local configuration. The basemap requires internet access. Choose **Satellite** for [imagery and coverage](docs/data.md#satellite-and-aerial-imagery). Enable **Follow year** to see annual mosaics where available. The default satellite imagery is licensed for noncommercial use. Search and the list still work if the map fails.

## Explore the portfolio

- **Overview** shows the latest estimate, the reporting date for the allocation and the countries where the fund invests. Scroll past the allocation and the asset tabs pick up the percentages. These are worldwide weights for the selected disclosure, even while viewing one country.
- **Equities** groups listed companies by sector or country. Choose **Stake** to see the largest ownership percentages first. Choose it again to reverse the order. **All stakes** sets a minimum for the list, tiles and head-office map. Open a company for its history, peers and voting links.
- **Bonds** groups investments by borrower and type. Sort by borrower or market value, or choose **Change** on the latest list to compare values since the previous disclosure. The [data guide](docs/portfolio.md#sorting-holdings) explains how to read a change.
- **Real estate** opens the property map and directory. Open a country or **All properties** to sort individual properties by stake, address or distance when using **Near me**.
- **Renewables** in Overview opens unlisted projects and energy funds. Choose **Stake** to compare them across types, or **By type** to restore the groups. Shares in listed energy companies stay under Equities.

Use the date picker or drag along the timeline to compare disclosures. Switching tabs keeps the date and country when available. Global search shows results from the latest disclosure. Use Back to return to the date you were exploring. With reduced motion enabled, views switch immediately.

### Where the numbers come from

| Display | Source and timing |
| --- | --- |
| Live estimate | The browser reads [NBIM’s counter](https://www.nbim.no/en/) while it is visible. It follows the supplied values. Hover over the estimate label for its timestamp. If unavailable, the page uses the dated report. |
| USD estimate | The last available [Norges Bank exchange rate](https://www.norges-bank.no/en/topics/Statistics/exchange_rates/) carries its own date. |
| Allocation, companies, borrowers and maps | Dated holdings. Changing the estimate does not revalue any position. Allocation uses gross investments. Reported capital is net of liabilities. |
| Returns and events | Reports, quarterly announcements and individual press releases. Publication, agreement and completion dates can differ. |

Open **Data sources** to see the sources for the current view. Each confirmed historical correction links to the relevant report page. Where the evidence is inconclusive, the details show what NBIM published and why the site omits that percentage from comparisons.

### Explore real estate

On a phone, tap a marker and choose **View details**. Use the date arrows to step through disclosures or tap the date to jump. The property card shows the reported ownership share. The wordmark returns to Overview.

Open **Nearby properties** in a property's single-disclosure view to explore up to five other holdings within 10 km. Distances use the reported coordinates and ignore list filters. Back returns to the starting building, then to the list. No location permission is needed.

Map edge buttons show up to two groups beyond the viewport, using the current filters. At world scale they include distant places such as Japan. Zoom in and only the next 45% of the screen beyond each edge is considered. Choose an arrow to reframe the map without applying a filter.

**Near me** uses a single location reading, clears filters and keeps the selected disclosure. The blue marker shows your approximate position. The nearest property is named on the map and outlined in blue when its pin is visible. Tap the distance to open its details. Nearby properties in the map view are sorted by straight-line distance. Distances are estimates, not walking or driving directions. Reset the map to clear the location.

The mobile map summary shows the global count and its net change since the preceding report. Zoom into a city to see how many properties are in view and tap the summary to list them. Searches and filters keep their own result counts. A net change counts reported properties and does not establish purchases or sales.

**Properties** lets you search, narrow the results and inspect ownership history. **Back** returns to your place in the list and marks the last property you viewed. Closing a map preview without opening the details leaves the marker in place. Reloading the page clears it. **Changes** compares two disclosures. The date at the top applies across tabs.

Try searching for **Americas Tower**. Select the building and switch between June 2026 and December 2025. The map keeps its position and the panel stays visible while new data loads. Open **Changes** to compare the property portfolio. A missing record does not prove a sale, and a disclosure date is not a transaction date.

Use the currency selector in the header for NBIM’s own NOK or USD figures. Select the amount below the counts to explore unlisted real estate market value over time. Switch between NOK and USD, compare country or regional allocations and download the full series as CSV. [The worked example](docs/nbim-fields.md#worked-example-for-30-june-2026) explains why the holdings subtotal differs from market value.

Use **Search in** to choose a disclosure. Select **All dates** to search every disclosure. Results show the latest matching observation for each ID. Open a result for its dated NBIM listing, ownership changes and complete list of observations. [How to read the history](docs/data.md#reading-a-property).

## Verify a build

```sh
npx playwright install chromium
npm run verify
npm start
```

Verification runs lint, builds the static site, validates the data and runs desktop and mobile Chromium tests. The test server uses port 3478 by default. After verification, `npm start` serves the production build at the address printed in the terminal. See [testing and troubleshooting](CONTRIBUTING.md#test-a-change) for faster checks.

## Updating data

The site builds from the reviewed files in [public/portfolio](public/portfolio/) and [public/holdings](public/holdings/). The commands below check and import **property disclosures only**. See [portfolio snapshots](docs/portfolio.md) for data sources, release checks and limits. A clean checkout contains the files required for development, builds and tests.

```sh
npm run check:releases
npm run import -- --dry-run
```

The check exits with code 2 if it finds a newer date. A dry run previews the latest release without writing files. If multiple dates are missing, import them oldest first with `npm run import -- --date YYYY-MM-DD`. For a single new release, run the following commands after reviewing the preview.

```sh
npm run import
git status --short
npm run verify
```

Review the CSV, snapshot and manifest together. Restart the dev server after importing. The [data guide](docs/data.md) covers local CSVs, same-date revisions, rollback and the weekly discovery workflow.

## How it works

Next.js exports the overview, property directory and permanent property URLs as static HTML. The first page includes the reported capital and date before JavaScript runs. Loading the latest portfolio enables the estimate and charts. Earlier lists and company history shards load on demand. The property view uses [an opening map](components/OpeningMap.tsx) while MapLibre starts. A tap on an opening circle is replayed once the map is ready. The interactive map loads one dated snapshot and fetches a second for comparisons. Opening a property or a results list loads the shared ownership history. “First listed” is the earliest observation in this archive. Search uses the disclosure shown below the input. MapLibre uses a single OpenFreeMap Positron style. The site needs no runtime database or application server.

Serve `out/` from the site root with clean URLs resolving to the corresponding HTML files. Cache content-hashed snapshots under `/holdings/` long term, as [`vercel.json`](vercel.json) does on Vercel. Revalidate HTML, the unversioned files under `/portfolio/`, `/search.json`, `/portfolio.csv` and `/holdings/history.json` on each release.

After a lost connection, the map, the timeline and the ownership history ask again for whatever got no answer. When the browser takes back the map's graphics memory, as phones do to pages in the background, a new map starts at the same place once the page is visible. It shows the street map, also if satellite was selected.

If the connection breaks while a page loads, the page loads again once its missing scripts and stylesheets can be fetched. Data files are asked for a second time before a message appears.

## Configuration and privacy

The settings in [the example environment file](.env.example) are optional and public. Set them before building. Never put secrets in them.

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Override the default origin, `https://oilfund.hakono.me`, for metadata and the sitemap when hosting a fork. |
| `NEXT_PUBLIC_METRICS_URL` | Enable optional event counts by supplying a receiving endpoint. Empty by default. |
| `NEXT_PUBLIC_VISITS_URL` | Enable the optional visit counter by supplying a receiving endpoint. Empty by default. |

Production builds on Vercel keep [Web Analytics](https://vercel.com/docs/analytics) for page views. [The page filter](components/PageAnalytics.tsx) strips query strings and fragments and groups individual property URLs. Search and disclosure changes stay on the same page. Local builds and previews omit the analytics component. The site sends only the origin in the HTTP referrer header.

When event counts are enabled at build time, About explains what the browser sends. The separate optional [event sender](lib/atlas.ts) posts a fixed event name as plain text without credentials or a referrer. It sends no search terms, property IDs or coordinates. Counts describe actions, not unique people. A filter counts when selected, a search when typing begins and Near me when a location is returned. For a cross-origin endpoint, allow the site origin and accept plain-text POST bodies from the [fixed event list](lib/atlas.ts). The repository includes no collector. Review server logging and retention before enabling it. The tile provider receives requests for the viewed area.

The optional [visit counter](lib/visits.ts) covers what page views alone miss: most views share the address `/`, and many automatic visits only load the page. It waits for the first tap, key or pointer movement. Then it posts JSON as plain text, such as `{"page":"/equities/company","from":"www.google.com"}`, with the kind of page and the referring host. While the page is used, it sends `{"page":"/equities/company","active":true}` at most every two minutes. It stores nothing in the browser and never sends which company, property or search was opened. The receiver sees the network address, as with any request, and decides what to keep. About explains the counter when it is enabled, so keep that text true for your receiver.

The [MIT license](LICENSE) covers the code, not the map tiles in `public/world/`. See [source attribution](docs/data.md#source-attribution) for the holdings, the basemap and those tiles.
