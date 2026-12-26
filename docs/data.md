# Real estate data guide

For the fund overview, equities, bonds, renewables and the live estimate, see [Portfolio snapshots](portfolio.md).

See the [field inventory and worked financial example](nbim-fields.md) for currency, market value and allocation definitions.

## How a disclosure becomes a point

1. [Discovery](../scripts/lib/nbim-source.mjs) reads the [holdings index](https://www.nbim.no/api/investments/v2/init.json). Dates refer to portfolio snapshots. The publishing schedule can change. The index covers several asset classes, including years before the first real estate records.
2. For a selected date, the importer fetches two public resources. For June 2026 these are the [real estate CSV](https://www.nbim.no/api/investments/v2/report/?assetType=re&date=2026-06-30&fileType=csv) and [holdings JSON](https://www.nbim.no/api/investments/v2/2026-06-30.json). These endpoints power the source site and may change format.
3. In the JSON, groups with `at === 2` carry a country code and partner. Their `re` array contains a source ID, address, sector, effective ownership percentage and coordinates. The separate `sv` array holds the reported values, which the importer adds up per country. The CSV is semicolon-delimited and usually UTF-16LE with a byte-order mark.
4. [The join](../scripts/lib/join.mjs) matches trimmed addresses within one disclosure. It rejects duplicate addresses, count differences and conflicts in country, partner, sector or stake. Across dates the identity is the source ID. [Legacy mappings](../data/legacy.json) keep links to the original properties working.
5. The [import command](../scripts/import.mjs) writes the source CSV, a snapshot named with a content hash, and finally the [manifest](../data/releases.json). The newest date is first. During build, [the history script](../scripts/history.mjs) aligns each property's stakes to the manifest dates. A missing entry becomes JSON null. A reported zero stays zero.

## Reproduce the June 2026 check

```sh
npm run import -- --date 2026-06-30 --source data/raw/2026-06-30/re_20260630.csv --dry-run
```

With `--source`, the importer still fetches the official CSV and JSON, then replaces the downloaded CSV with your file before validation. Use `--date` to match your file to the correct disclosure. A dry run makes no file changes. The checked-in June release has 1,625 rows, 1,624 mapped properties and one international fund interest. Its comparison with December 2025 has 240 newly listed IDs and four missing IDs. An upstream revision may change these counts. For an offline snapshot check, run `npm run test:unit`.

## Interpret results

- A newly listed ID can represent a purchase, a correction or an identifier change. An absent ID does not establish a sale. Percentages refer to the reported stake at a cutoff.
- Each CSV row repeats its country’s total. Count it once per country in NOK. International fund interests contribute to portfolio value and have no building marker. Never multiply the country value by a building’s ownership percentage.
- The last address component supplies the city. A blank component is shown as “Unspecified”. Some properties share coordinates. Positions are approximate.
- For Americas Tower in New York, source ID `3z45317ws6ke` had longitude +73.98285. The importer corrects that exact value to −73.98285 and flags unexpected positive US longitudes. Verify any new exception independently before changing the rule.

## Reading a property

An unlisted real estate interest is held outside a stock exchange, often through a partnership. The ownership percentage describes the fund’s interest. The data does not identify a physical fraction of the building or give a price for that stake.

- **NBIM listing** uses the selected report date, group ID and child ID. [2 Herald Square in June 2026](https://www.nbim.no/en/investments/all-investments/#/2026-06-30/2-real_estate/2q3cdazsah82/6bm5njq9jvbx) illustrates the route. Preserve both IDs per disclosure because the parent group can change. The atlas uses its own stable public URL for sharing.
- **First listed** is the earliest observation for that ID in the archive. An unchanged history is summarised in one sentence. Every disclosure since the first listing appears below the heading, with changes marked directly on the relevant rows.
- [Ownership events](../lib/ownership.ts) compare consecutive observations. A move from 25% to 30% is +5 percentage points. A missing record is marked **Not listed** on the first absent date. A later appearance is **Listed again**. The app never compares across a gap or infers a transaction.
- Selecting a missing date from the map timeline hides that marker and its stake while keeping the timeline of observations. Open an observed date to return to the property. The permanent property page shows the most recent observation and flags absence from the latest disclosure.
- **All disclosures** fetches a generated search index on demand. It keeps distinct versions newest first and filters before deduplicating by ID. For example, searching an old partner can find a past observation even when the latest partner has changed. The map then combines dates and cannot represent one portfolio balance. Switch back to one date to see a total.

## Review a release

Run the [update commands](../README.md#updating-data). Check the diff for the raw file, the corresponding snapshot and the manifest entry. Investigate large changes, missing countries and repeated IDs. Inspect at least one unchanged property and each new type of exception. Rebuild and run the browser tests before sharing a release.

Keep the raw CSV, the new snapshot and the manifest in one commit. When replacing a revised snapshot, remove the old file only after checking that no manifest entry references it. The offline tests reject extra files in the public holdings directory. Never commit generated `history.json`, `search.json` or `portfolio.csv`. The development server and production build regenerate them. To roll back a release, revert its commit and rebuild.

The [weekly discovery job](../.github/workflows/disclosures.yml) runs on Tuesdays from the default branch. It checks for new dates and dry-runs the latest disclosure import so NBIM format changes are caught within a week. Exit code 2 marks a new release as a failed check. Other failures require inspecting the logs. Notifications depend on repository settings. The workflow never imports or publishes data. GitHub [disables scheduled workflows in inactive public repositories](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows) after 60 days. Before an expected release, check the latest run and run `npm run check:releases` manually if necessary.

Discovery checks for dates newer than the latest local date. It cannot detect revisions at the same date or gaps in older history. Compare a dated dry run’s filename with the manifest and check `financeChanged`. A change to USD or market value alone can leave the map filename unchanged. If discovery returns a new date before its real estate report is ready, leave the current release in service and check again later.

For a failed import, inspect the error and `git status`. The manifest is written last so the application can still read the previous snapshot if an earlier write fails. Keep the original input for diagnosis. Never substitute a country center for a missing coordinate.

## Source attribution

[Norges Bank Investment Management](https://www.nbim.no/en/investments/all-investments/) supplies the underlying holdings. [OpenFreeMap](https://openfreemap.org/) serves the basemap using OpenStreetMap data. Keep map attribution visible. The land in the picture of the opening map comes from [Natural Earth](https://www.naturalearthdata.com/), which is in the public domain ([how it is drawn](../scripts/world.mjs)). The repository’s software license does not grant additional rights to third-party data, map tiles or branding.

The street map tiles at zoom 0 to 3 in `public/world/` are OpenFreeMap’s, reduced to what the style draws there. More than nine tenths of the originals are place names in about a hundred languages that never appear. [The script](../scripts/world-tiles.mjs) makes them from the provider’s weekly planet file. Run `node scripts/world-tiles.mjs` and commit the result when the provider has changed what its style draws on these levels.

These files are an extract of OpenStreetMap data, © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Their [OpenMapTiles](https://openmaptiles.org/) schema is © OpenMapTiles, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Land and borders at low zoom come from Natural Earth. The map credits OpenStreetMap and OpenMapTiles as before.

## Satellite and aerial imagery

The **Satellite** control adds imagery below labels and holdings in the existing map style. It requests no imagery until selected. By default, changing a disclosure leaves the background fixed. Choose **Follow year** to load the [EOX annual mosaic](https://tiles.maps.eox.at/wmts/1.0.0/WMTSCapabilities.xml) for the displayed holdings year and turn off all regional aerial imagery. In the “No longer listed” view this is the earlier disclosure.

Coverage runs from 2016 through 2025. The 2018 layer combines 2017 and 2018 imagery. For other years outside coverage the street map remains visible. A mosaic can include scenes acquired after a June reporting date. Street labels are contemporary in every view. Never use these images as evidence of a building’s condition on a particular date. The 2016 and 2017 mosaics use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Later mosaics use the noncommercial license below.

- [EOX::Maps](https://maps.eox.at/) provides [EOxCloudless](https://cloudless.eox.at/) by EOX IT Services GmbH, containing modified Copernicus Sentinel data 2025. The global mosaic has approximately 10 m pixels. Expect blurred roofs at street zoom. The imagery uses [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Commercial deployments need appropriate permission or a replacement layer.
- [USDA and USGS The National Map](https://www.usgs.gov/faqs/what-are-base-map-services-or-urls-used-national-map) supply higher-resolution orthophotos where available in the contiguous United States. The service can return missing tiles above zoom 16, so US requests stop there.

- [AGEA](https://geoportale.agea.gov.it/) supplies 2023 photos for the Rome area under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Tokyo uses [GSI orthophotos](https://maps.gsi.go.jp/development/index.html) with varying capture dates.
- Regional coverage also includes [IGN France BD ORTHO](https://geoservices.ign.fr/bdortho), [Spain’s PNOA](https://pnoa.ign.es/pnoa-imagen/visualizadores-y-servicios-web) and [Dutch PDOK imagery](https://www.pdok.nl/introductie/-/article/pdok-luchtfoto-rgb-open-).

At zoom 15 and above, the default view drops the low-resolution mosaic. The street map remains visible where photos are missing. The close-up link opens an external satellite view. Coverage rectangles are approximate. The regional label identifies the requested provider and does not guarantee every tile loads. The historical mode keeps the coarse mosaic at every zoom to avoid silently showing a newer photograph.

Keep provider credits in [regional sources](../lib/aerial.ts) and [MapLayers](../components/MapLayers.tsx) with the source definitions. Browsers contact imagery providers directly for the viewed area. If the global source fails, the street map stays available.

At street zoom, **Current outlines** traces present-day buildings from the OpenFreeMap style. Turn it off for historical comparisons. The overlay cannot add detail to the imagery itself. **Google satellite** opens a close-up of the map center. In historical mode **Esri Wayback** opens the same area for independent exploration. Select the imagery release there and check its capture metadata. [Release and capture dates can differ](https://www.esri.com/arcgis-blog/products/arcgis-living-atlas/imagery/wayback-with-world-imagery-metadata).

Property links use `?date=YYYY-MM-DD&id=…`. Older `?sel=…` links also open the property. If it is absent on the selected date, the link keeps the date and shows the reporting history.
