# NBIM Real Estate Map

Explore the unlisted real estate holdings of Norway’s sovereign wealth fund. Search for a building, check the fund’s stake over time or compare two [NBIM disclosures](https://www.nbim.no/en/investments/all-investments/). This unofficial project is independent of NBIM.

[Contributing](CONTRIBUTING.md) · [Data guide](docs/data.md) · [NBIM fields and financial measures](docs/nbim-fields.md) · [Software license](LICENSE)

## Development

Use a current Node.js 22 or 24 release and npm. From a fresh checkout, run the following commands.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). The repository includes the holdings. You need no account, API key or local configuration. The basemap requires internet access. Choose **Satellite** for [imagery and coverage](docs/data.md#satellite-and-aerial-imagery). Enable **Follow year** to see annual mosaics where available. The default satellite imagery is licensed for noncommercial use. Search and the list still work if the map fails.

Property cards on the map and in the list show the property type under its icon. The stake is the fund’s reported ownership share in that property.

On a phone, tap a marker and choose **View details** on its card. Use the arrows beside the date to step through reports or tap the date to jump. On desktop the chart shows the worldwide property count by disclosure.

Select the NBIM wordmark in the upper left to return to the map. The browser-tab logo appears beside the site name, with a note that the project is unofficial. On narrow phones the disclosure picker sits beneath the wordmark.

Open **Nearby properties** in a property's single-disclosure view to explore up to five other holdings within 10 km. Distances use the reported coordinates and ignore list filters. Back returns to the starting building, then to the list. No location permission is needed.

Map edge buttons show up to two groups beyond the viewport, using the current filters. At world scale they include distant places such as Japan. Zoom in and only the next 45% of the screen beyond each edge is considered. Choose an arrow to reframe the map without applying a filter.

**Near me** uses a single location reading, clears filters and keeps the selected disclosure. The blue marker shows your approximate position. The nearest property is named on the map and outlined in blue when its pin is visible. Tap the distance to open its details. Nearby properties in the map view are sorted by straight-line distance. Distances are estimates, not walking or driving directions. Reset the map to clear the location.

The mobile map summary shows the global count and its net change since the preceding report. Zoom into a city to see how many properties are in view and tap the summary to list them. Searches and filters keep their own result counts. A net change counts reported properties and does not establish purchases or sales.

**Properties** lets you search, narrow the results and inspect ownership history. **Back** returns to your place in the list and marks the last property you viewed. Closing a map preview without opening the details leaves the marker in place. Reloading the page clears it. **Changes** compares two disclosures. The date at the top applies across tabs.

Try searching for **Americas Tower**. Select the building and switch between June 2026 and December 2025. The map keeps its position and the panel stays visible while new data loads. Open **Changes** to compare the whole portfolio. A missing record does not prove a sale, and a disclosure date is not a transaction date.

Use the currency selector beside the amount for NBIM’s own NOK or USD figures. Select the amount below the counts to explore unlisted real estate market value over time. Switch between NOK and USD, compare country or regional allocations and download the full series as CSV. [The worked example](docs/nbim-fields.md#worked-example-for-30-june-2026) explains why the holdings subtotal differs from market value.

Use **Search in** to choose a disclosure. Select **×** next to the date to search every disclosure. Results show the latest matching observation for each ID. Open a result for its dated NBIM listing, ownership changes and complete list of observations. [How to read the history](docs/data.md#reading-a-property).

## Verify a build

```sh
npx playwright install chromium
npm run verify
npm start
```

Verification runs lint, builds the static site, validates the data and runs desktop and mobile Chromium tests. The test server uses port 3478 by default. After verification, `npm start` serves the production build at the address printed in the terminal. See [testing and troubleshooting](CONTRIBUTING.md#test-a-change) for faster checks.

## Updating data

Check for new dates whenever you expect a release. NBIM’s publication schedule can change.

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

Next.js builds the directory and permanent property URLs as static HTML. The start page ships the newest country list and market value in that HTML, so a first visitor can read them before any script or data request finishes. It also ships [a picture of the opening map](components/OpeningMap.tsx), which stays until MapLibre has drawn the same view. A tap on one of its circles is marked, and repeated as soon as the map can answer. The interactive map loads one dated snapshot and fetches a second for comparisons. Opening a property or a results list loads the shared ownership history. “First listed” is the earliest observation in this archive. Search uses the disclosure shown below the input. MapLibre uses a single OpenFreeMap Positron style. The site needs no runtime database or application server.

Serve `out/` from the site root with clean URLs resolving to the corresponding HTML files. Cache content-hashed snapshots under `/holdings/` long term, as [`vercel.json`](vercel.json) does on Vercel. Revalidate HTML, `/search.json`, `/portfolio.csv` and `/holdings/history.json` on each release.

After a lost connection, the map, the timeline and the ownership history ask again for whatever got no answer. When the browser takes back the map's graphics memory, as phones do to pages in the background, a new map starts at the same place once the page is visible. It shows the street map, also if satellite was selected.

If the connection breaks while a page loads, the page loads again once its missing scripts and stylesheets can be fetched. Data files are asked for a second time before a message appears.

## Configuration and privacy

Both settings in [the example environment file](.env.example) are optional and public. Set them before building. Never put secrets in either value.

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Set the public origin for metadata and the sitemap when hosting a fork. |
| `NEXT_PUBLIC_METRICS_URL` | Enable optional event counts by supplying a receiving endpoint. Empty by default. |

Production builds on Vercel keep [Web Analytics](https://vercel.com/docs/analytics) for page views. [The page filter](components/PageAnalytics.tsx) strips query strings and fragments and groups individual property URLs. Search and disclosure changes stay on the same page. Local builds and previews omit the analytics component. The site sends only the origin in the HTTP referrer header.

When event counts are enabled at build time, About explains what the browser sends. The separate optional [event sender](lib/atlas.ts) posts a fixed event name as plain text without credentials or a referrer. It sends no search terms, property IDs or coordinates. Counts describe actions, not unique people. A filter counts when selected, a search when typing begins and Near me when a location is returned. For a cross-origin endpoint, allow the site origin and accept plain-text POST bodies from the [fixed event list](lib/atlas.ts). The repository includes no collector. Review server logging and retention before enabling it. The tile provider receives requests for the viewed area.

The [MIT license](LICENSE) covers the code, not the map tiles in `public/world/`. See [source attribution](docs/data.md#source-attribution) for the holdings, the basemap and those tiles.
