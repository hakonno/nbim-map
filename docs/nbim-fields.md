# NBIM real estate fields and financial measures

This inventory covers the unlisted real estate data used by the atlas. The 18 disclosures through June 2026 cover 2011–2025 year-ends and the June disclosures for 2024–2026. They contain 14,470 dated property observations and 228 country or international fund totals. A building can appear at many dates.

## Start with a question

| Reader question | Measure | How to use it |
| --- | --- | --- |
| Did the portfolio grow? | Market value and number of mapped records | Open the amount under the property count. Compare any two disclosures, then check whether the number of records moved in the same direction. |
| How concentrated is it? | Share of the holdings subtotal and combined share of the three largest countries | Compare the monetary ranking with the map’s count ranking. A country with many small buildings can have less capital than one with a few large sites. |
| Where did the biggest change happen? | Difference in reported amounts for the same country or region | Switch between country and region. The largest move uses absolute amounts and keeps the sign. Missing observations are excluded from that comparison. |
| Would a dollar-based reader see the same change? | NBIM’s own NOK and USD series | Switch currencies while keeping both dates fixed. The difference between growth rates is not a measure of hedging performance. |
| When did the fund first hold this building? | First observed ID, ownership history and gaps | Search within a date and open a result. The first available disclosure can postdate the actual purchase. |
| Can I repeat the analysis? | Exact integer amounts at each cutoff | Download the CSV at the bottom of the report. Filter by date, then sum only the columns for the desired scope. |

## Worked example for 30 June 2026

| Scope | NOK | USD |
| --- | ---: | ---: |
| 14 countries with mapped holdings | 366,478,141,327 | 37,034,828,087 |
| International fund | 4,722,702,084 | 477,257,550 |
| Holdings subtotal | 371,200,843,411 | 37,512,085,637 |
| Difference between the two sources | 1,604,189,672 | 162,113,048 |
| Unlisted real estate market value | 372,805,033,083 | 37,674,198,685 |

The [half-year report, Tables 7 and 8](https://www.nbim.no/en/news-and-insights/reports/2026/half-year-report-2026/web-report-half-year-report-2026/) confirms the rounded market value and includes bank deposits and other receivables. The files do not itemise the entire difference. Never allocate it across buildings.

Compared with December 2025, mapped observations rose from 1,388 to 1,624. The market value increased by NOK 428,337,631 (0.12%) or USD 757,153,676 (2.05%). Meanwhile, the holdings subtotal **fell** by NOK 323,271,035. The separate scopes can move in opposite directions. NBIM reported a 3.0% investment return for the half-year. None of the changes in these balances measures that return.

The US, UK and France together represented 84.1% of the holdings subtotal. The US allocation rose by NOK 3.61bn and France fell by NOK 2.41bn. Changes may reflect transactions, valuation, currency translation or reporting changes. The holdings files alone cannot separate those effects.

## Field inventory

The source formats below were checked against the archived dates. Treat the [public index](https://www.nbim.no/api/investments/v2/init.json) as a source-site interface that may evolve.

| Index field | Meaning and current use |
| --- | --- |
| `details[].fileName`, `date` | Discover available reporting dates. The filename supplies the date used for joins. Keep the Norwegian calendar date when reading timestamps. |
| `label`, `interim`, `v` | Source label, release flag and version metadata. The app displays explicit dates. The importer accepts published midyear files regardless of flags. Version metadata is not a transaction date. |
| `nav[].a`, `d`, `v.n`, `v.e` | Use only `a = re`. For the same reporting day, read unlisted real estate market value in NOK and USD. Require one observation. Equities, bonds and renewable infrastructure have separate entries and are outside this map. |
| `history.historyFileName`, `history.v` | Pointer and version for [country time series](https://www.nbim.no/api/investments/v2/history/2026-06-30.json). These expose `CountryCode`, `Years`, and `AssetValues` with `AssetType`, `ValuesNok` and `ValuesUsd`. The app uses dated reports instead because a single year can have two observations. |

| [CSV column](https://www.nbim.no/api/investments/v2/report/?assetType=re&date=2026-06-30&fileType=csv) | [Holdings JSON](https://www.nbim.no/api/investments/v2/2026-06-30.json) | Current use |
| --- | --- | --- |
| Region | — | Group each country once for the regional breakdown. International stays separate. |
| Country | Group `cc` | Validate country names, filter the map and aggregate holdings. `IXF` denotes the international fund. |
| Total country value | Sum of `sv[].n` for the country | NOK country total. Use only rows with `at = 2`. Older dates have one row per country. The December 2025 and June 2026 files split each country by sector (`s`). Check every repetition across partnerships and addresses. |
| Total country value (USD) | Sum of `sv[].e` for the country | USD country total. The CSV header establishes the currency despite the short JSON key. Never convert using today’s exchange rate. |
| Partnership | Group `n` | Partner search and property facts. A repeated country amount cannot establish a partner’s value. |
| Address | Child `re[].n` | Validate the join, display and search. City is derived from the final comma-separated component. |
| Industry | Child `s` | Property type filters. A fund vehicle has no physical pin. |
| Ownership | Child `o` | Reported percentage, stake filter and changes. Missing and zero are different. |
| — | Group `at`, `id`, `re` | Select asset type 2 and iterate its real estate children. The parent ID and child ID together link to a dated property listing. |
| — | Child `id`, `la`, `lo` | Track properties, restore legacy links and locate pins. Coordinates are approximate. See [validation rules](data.md#interpret-results). |

## Calculation and export rules

- [Import](../scripts/lib/join.mjs) checks both currencies against the JSON country totals for every matched property and rejects inconsistent repeated values. [The manifest](../data/releases.json) keeps the two market values and one pair per allocation. Map snapshots contain NOK totals and the original NBIM ID pair for each dated listing.
- [Report calculations](../lib/finance.ts) divide each amount by the sum of the holdings allocations, including the international fund. Concentration uses the largest three actual countries as numerator. The market series includes the separate unallocated difference.
- Absolute change is the later value minus the earlier value. Percentage change divides that difference by the earlier value when nonzero. No annualisation is applied. Bars have equal widths per disclosure even when elapsed time differs.
- [The export](../scripts/history.mjs) produces `/portfolio.csv` at build time. One `market` row per date carries `market_NOK` and `market_USD`. Each `holdings` row has its own region, country, `holdings_NOK` and `holdings_USD`. Empty cells are inapplicable. Do not add the scopes together or sum snapshots over time.
- The June report also contains listed real estate and combined real estate totals. Adding them here would mix different portfolios. Prices, rents, appraisals, leverage, transaction cash flows and returns per building are unavailable from the imported sources.

## What would improve the analysis?

A future comparison could show how a country’s share changes in percentage points alongside its currency change. A country can gain value while losing portfolio share. For performance analysis, a separate series of reported returns, rent, transaction costs and currency adjustments would need dated reports with comparable definitions. Keep those figures distinct from changes in market value. Until that series is available, export the amounts and link to the original reports.
