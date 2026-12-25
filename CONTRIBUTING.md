# Contributing to NBIM Real Estate Map

Start with the [local setup](README.md#development). The repository includes dated snapshots. You can work on search, layout, comparisons and tests without importing data, signing into a service or setting environment variables.

## Find the code

| If you want to change… | Start here |
| --- | --- |
| Disclosure, selection, URL and tab state | [Atlas](components/Atlas.tsx) and [mobile navigation](components/MobileNavigation.tsx) |
| Search, ownership counts and map bounds | [Filters](components/PropertyFilters.tsx), [results](components/useHoldings.ts) and [stake ranges](lib/stakes.ts) |
| Country rows, result cards and paging | [Property list](components/PropertyList.tsx) |
| Disclosure comparisons | [Portfolio changes](components/PortfolioChanges.tsx) |
| Near me, distance and framing | [Distance rules](lib/proximity.ts), [location marker](components/LocationOverlay.tsx) and [camera](components/AtlasMap.tsx) |
| Selected marker and mobile map summary | [Property card](components/PropertyPopup.tsx) and [summary](components/MapSummary.tsx) |
| Map rendering, clustering or camera movement | [AtlasMap](components/AtlasMap.tsx) and [tiles during flights](lib/flyover.ts) |
| Satellite imagery, attribution or coverage | [MapLayers](components/MapLayers.tsx) |
| The disclosure picker and count chart | [Timeline](components/Timeline.tsx) |
| Property details and ownership history | [Details](components/PropertyDetails.tsx) and [history](components/History.tsx) |
| Market value, currencies and country weights | [Report](components/PortfolioValue.tsx), [calculations](lib/finance.ts) and [field inventory](docs/nbim-fields.md) |
| Shared types and comparisons | [Atlas helpers](lib/atlas.ts) |
| Static property, city and country pages | [Archive indexes](lib/archive.ts) and [routes](app/) |
| Data validation, source formats or new releases | [Data guide](docs/data.md) |

## Keep mobile and desktop in sync

Both layouts render the same map and results. On phones the grid keeps the inactive surface sized and hides it with CSS. Unmounting the map on each tab change would lose the camera and reload tiles. Keep the mobile tabs visible on direct links, including when rotating a wide phone or resizing the visible viewport. Keep Back and Share outside the scroll region so the last history entry remains reachable. Only explicit map links request `view=map` on entry. The shared property URL opens the dated details.

When editing filters, count the unique properties that would match each stake range **before** applying the selected range. Across disclosures a property can match multiple ranges. Within each range, show its most recent matching observation. At zoom 7 or higher, the mobile summary offers an in-view count when no search or comparison is active. Only restrict the results list to those bounds when requested. Feeding those bounds back into the map source would change the result set during a pan.

## Test a change

Use a branch and keep unrelated formatting or data refreshes out of the diff. Run these commands from the repository root.

```sh
npm ci
npx playwright install chromium
npm run verify
```

| Task | Command |
| --- | --- |
| Check data and importer logic offline | `npm run test:unit` |
| Rebuild static pages and ownership history | `npm run build` |
| Remake the [world tiles](docs/data.md#source-attribution) | `node scripts/world-tiles.mjs` |
| Run a single phone test against the last build | `npm run test:e2e -- --project=mobile -g "stay mounted"` |
| Run both test suites against the last build | `npm test` |

Playwright serves `out/` and mocks the tile provider. Rebuild after changing the app or data. If you see unexpected results, check whether another server is using port 3478. To run alongside a preview, use `PLAYWRIGHT_PORT=3489 npm run verify` in a POSIX shell or set `$env:PLAYWRIGHT_PORT = "3489"` in PowerShell first.

GitHub Actions runs the same verification command. When a browser test fails, download the `playwright-traces` artifact, extract it and open the relevant trace with `npx playwright show-trace path/to/trace.zip`.

For a camera change, open Americas Tower, pan away from the center and change the disclosure from June 2026 to December 2025. The marker stays selected and the viewport stays in place. Check search with WebGL disabled too. When you add an animated move, pass its `destination` as event data like the existing ones. Without it the flight downloads map tiles for every zoom level it passes.

## Propose a change

- Describe the problem, reproduction steps, expected behavior and checks you ran. For a UI change, include desktop and phone examples without private browser details.
- For a data correction, link the original disclosure and identify the property and date. Add a regression test and document any exception in the data guide. Avoid inferring transaction dates from two holdings lists.
- Use English and strict TypeScript. Explain constraints and trade-offs in comments where the next maintainer might otherwise undo a decision. Prefer small modules and descriptive names.
- Never include secrets, personal logs or private deployment details. Report security concerns privately through GitHub’s security reporting feature if available.

Read the [code of conduct](CODE_OF_CONDUCT.md) and [MIT license](LICENSE) before contributing.
