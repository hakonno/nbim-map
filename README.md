# NBIM Real Estate Map

Explore the unlisted real estate portfolio of Norway’s sovereign wealth fund. The map and directory use [NBIM disclosures](https://www.nbim.no/en/investments/all-investments/). This independent project is not affiliated with NBIM.

[Contributing](CONTRIBUTING.md) · [Data guide](docs/data.md) · [Software license](LICENSE)

## Development

Use Node.js 22.23 or a newer supported LTS and npm.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). No API key or data import is needed. The basemap uses a network connection. To explore locally, choose a country or search for a building, then select a date. When you switch dates, the map and list keep showing the current disclosure until the new data is ready. **Changes** compares two disclosures.

For a production check, run the following commands in order.

```sh
npm run lint
npm run build
npx playwright install chromium
npm test
npm start
```

The browser tests serve the static build on port 3478. Rebuild after editing the app or data.

## Architecture decision

The site has no mutable user accounts or per-request data requirements. Next.js exports the directory and permanent property URLs as static HTML. React loads a single dated snapshot for the map. A comparison loads one more period on demand. The ownership series is generated before builds and loaded on the first detail view. MapLibre uses OpenFreeMap Positron and a single style. The list remains usable without WebGL or a working basemap.

Serve the contents of `out/` with clean URLs resolving to the corresponding HTML files. No database, map key, app server, scheduled server functions or runtime ingestion are required. Cache content-hashed files under `/holdings/` long term. Revalidate HTML and `history.json` on each release.

## Updating data

```sh
npm run check:releases
npm run import -- --dry-run
npm run import
npm run build
npm test
```

Discovery reads the public NBIM holdings index. The weekly read-only check exits with code 2 when a newer reporting period is available. GitHub Actions surfaces that as a failed check. Notification delivery follows repository settings. No publication is automatic. Scheduled workflows only run from the default branch and may be suspended after inactivity. Use the manual check before a planned release.

Import defaults to the newest published date. Import missed periods individually, oldest first. Use an explicit date to check a revised disclosure or supply a local CSV for comparison with the live map data.

```sh
npm run import -- --date 2026-06-30 --source data/raw/2026-06-30/re_20260630.csv --dry-run
```

The importer verifies the CSV against the same period’s official JSON, checks geographic records, writes the raw CSV and content-hashed snapshot, then replaces the manifest last. Review changes in Git, including unusual count changes, before publishing. If a release is revised, review and remove any superseded unreferenced snapshot. Reverting the release commit restores the previous manifest. Restart the dev server after an import.

## Reading the numbers

- Dates are reporting cutoffs. A change of status between cutoffs does not establish a trade or its execution date.
- Property IDs follow NBIM across periods. The legacy map preserves existing public URLs. Changed source IDs can cause an apparent removal and addition.
- Ownership is the reported stake. A missing record is distinct from a 0% holding. The map excludes non-geographic fund interests. Country totals are in NOK, counted once per country, including the separate international fund bucket in the portfolio value.
- The last address component supplies the city. Earlier records can have unspecified cities. Locations are approximate. The known missing west sign for Americas Tower is corrected only for the exact source ID and longitude.
- The map does not send search text, location coordinates or property IDs to an analytics service. Optional event counts are disabled unless `NEXT_PUBLIC_METRICS_URL` is set before build. Only fixed event names are sent via credential-free POST with no referrer. An operator must evaluate the receiving service’s logging, privacy and retention before enabling it. Tile providers receive requests for the viewed area.
