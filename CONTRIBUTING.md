# Contributing to NBIM Real Estate Map

Start with the [local setup](README.md#development). The repository includes dated snapshots. You can work on search, layout, comparisons and tests without importing data, signing into a service or setting environment variables.

## Find the code

| If you want to change… | Start here |
| --- | --- |
| Search, filters, the mobile panel or selection | [Atlas](components/Atlas.tsx) |
| Map rendering, clustering or camera movement | [AtlasMap](components/AtlasMap.tsx) |
| The disclosure picker and count chart | [Timeline](components/Timeline.tsx) |
| Property details and ownership history | [History](components/History.tsx) |
| Shared types and comparisons | [Atlas helpers](lib/atlas.ts) |
| Static property, city and country pages | [Archive indexes](lib/archive.ts) and [routes](app/) |
| Data validation, source formats or new releases | [Data guide](docs/data.md) |

## Test a change

Use a branch and keep unrelated formatting or data refreshes out of the diff. Run these commands from the repository root.

```sh
npm ci
npx playwright install chromium
npm run lint
npm run build
npm test
```

For a quick check, run `npx vitest run scripts` for the importer or `npx playwright test --project=mobile` for the mobile layout. Playwright tests the last build in `out/`. Rebuild first after editing the application. Close unrelated servers on port 3478. The tests mock the tile provider and use Chromium at desktop and phone sizes.

For a camera change, open Americas Tower, pan away from the center and change the disclosure from June 2026 to December 2025. The marker stays selected and the viewport stays in place. Check search with WebGL disabled too.

## Propose a change

- Describe the problem, reproduction steps, expected behavior and checks you ran. For a UI change, include desktop and phone examples without private browser details.
- For a data correction, link the original disclosure and identify the property and date. Add a regression test and document any exception in the data guide. Avoid inferring transaction dates from two holdings lists.
- Use English and strict TypeScript. Explain constraints and trade-offs in comments where the next maintainer might otherwise undo a decision. Prefer small modules and descriptive names.
- Never include secrets, personal logs or private deployment details. Report security concerns privately through GitHub’s security reporting feature if available.

Read the [code of conduct](CODE_OF_CONDUCT.md) and [MIT license](LICENSE) before contributing.
