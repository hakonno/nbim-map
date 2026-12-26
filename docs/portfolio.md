# Portfolio snapshots

The site includes 31 dated lists from 31 December 1998 to 30 June 2026. December lists run through 2025 and June lists start in 2024. The [property archive](data.md) starts in December 2011. Opening Real estate from an earlier date explains the coverage gap and shows the latest list. Back restores the earlier date.

## What the dates mean

- The [NBIM investments browser](https://www.nbim.no/en/investments/all-investments/) supplies holdings by reporting date. Equities include listed renewable energy companies. The separate renewables category covers unlisted infrastructure and funds. The latest snapshot includes 16 such investments.
- Bonds are grouped by borrower. A market value can cover several issues. It cannot tell us the proportion of an individual loan held by the fund.
- Worldwide allocation percentages divide each asset class by gross investments for that date. The headline reports net fund capital. See the [half-year report](https://www.nbim.no/en/news-and-insights/reports/2026/half-year-report-2026/web-report-half-year-report-2026/) for the reporting basis. Rounding can leave a small difference in a sum of displayed percentages.
- The [fund value series](https://www.nbim.no/en/investments/the-funds-value/) can include a newer quarter than the latest holdings. An announcement may refer to an agreement or a completion. Open the linked release to check which date it describes.
- The [NBIM counter](https://www.nbim.no/en/) supplies the current estimate in NOK. The USD display uses a separately dated [Norges Bank rate](https://www.norges-bank.no/en/topics/Statistics/exchange_rates/). Neither updates individual positions. The dated report remains available if a request fails.

## What ships

[The reader](../lib/fund.ts) decodes the following files in [public/portfolio](../public/portfolio/).

| File | Contents |
| --- | --- |
| `fund.json` | Current holdings, the date index, historical totals and breakdowns, source links, events and review notes |
| `lists/YYYY-MM-DD.json` | Earlier lists of companies (`eq`) and borrowers (`fi`) for an individual disclosure |
| `past/*.json` | Histories grouped by the last character of the holding ID, loaded when opening a detail page |

IDs link records across disclosures. A reported name can change and a corporate reorganisation can break continuity. A first or last observation alone cannot establish a transaction date. A missing stake appears as a dash. Review notes preserve the original figure and source for five value corrections and 104 stake corrections. Eleven unresolved stakes are left out of ownership comparisons.

## Checking changes

The repository contains the reviewed snapshots needed to build and test the site. The raw source collection and the process used to assemble the historical lists are outside this repository. The [property importer](../scripts/import.mjs) only updates property data.

1. Compare a proposed snapshot with the dated NBIM list and report. Check currencies, units, country totals, issuer identity and the documents behind any corrections.
2. Keep the date index, current lists, earlier lists and histories consistent. Coordinate new property dates with the portfolio calendar. The integrity test checks that the calendars agree from 2011 onward.
3. Run `npm run verify`. The [integrity tests](../scripts/fund-data.test.ts) compare all 247,472 company and borrower observations with 22,016 company histories and 5,885 borrower histories. This checks internal consistency. Source review is still needed to verify new data.
4. Open a company and an issuer on two dates. Check their history, the country filter, Back and Data sources. Test the dated fallback with the live requests blocked.
