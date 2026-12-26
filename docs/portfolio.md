# Portfolio snapshots

The site includes 31 dated lists from 31 December 1998 to 30 June 2026. December lists run through 2025 and June lists start in 2024. The [property archive](data.md) starts in December 2011. Opening Real estate from an earlier date explains the coverage gap and shows the latest list. Back restores the earlier date.

## What the dates mean

- The [NBIM investments browser](https://www.nbim.no/en/investments/all-investments/) supplies holdings by reporting date. Equities include listed renewable energy companies. The separate renewables category covers unlisted infrastructure and funds. The latest snapshot includes 16 such investments.
- Bonds are grouped by borrower. A market value can cover several issues. It cannot tell us the proportion of an individual loan held by the fund.
- Worldwide allocation percentages divide each asset class by gross investments for that date. The headline reports net fund capital. See the [half-year report](https://www.nbim.no/en/news-and-insights/reports/2026/half-year-report-2026/web-report-half-year-report-2026/) for the reporting basis. Rounding can leave a small difference in a sum of displayed percentages.
- The [fund value series](https://www.nbim.no/en/investments/the-funds-value/) can include a newer quarter than the latest holdings. An announcement may refer to an agreement or a completion. Open the linked release to check which date it describes.
- The [NBIM counter](https://www.nbim.no/en/) supplies the current estimate in NOK. The USD display uses a separately dated [Norges Bank rate](https://www.norges-bank.no/en/topics/Statistics/exchange_rates/). Neither updates individual positions. The dated report remains available if a request fails.

## Sorting holdings

The column buttons order the full selection before pagination. Choose the same column again to reverse the order. Company and borrower detail pages keep their original rank by market value. A missing comparison sorts last in either direction.

- **Equities** uses the percentage of each company owned on the selected date. The minimum is inclusive and uses the unrounded stake. A dash stays visible under **All stakes** and drops out of a positive minimum. **Stake up** and **Stake down** start with the largest changes in percentage points. Choose **Stake** within either list to compare the resulting ownership levels.
- **Tiles and maps** use market value for area. The equity minimum narrows the selection and adjusts the labelled colour scale. The timeline still covers all stakes in its country, sector or global total. Portfolio weights in the navigation always use the worldwide allocation.
- **Bonds** compares the latest two reports by borrower ID. For USD, each balance uses its own disclosure rate before subtraction. A borrower without a matching earlier record has no change figure. The difference includes price and currency movements and cannot establish purchases, sales or a return. Earlier lists offer name and value sorting.
- **Real estate** uses the [reported property stake](data.md), including an explicit zero. Across dates the directory uses the most recent observation matching the filters. **Renewables** uses the reported share of each project or energy fund.

For example, `/?tab=equities&y=2026-06-30&sort=stake&minStake=10` opens the companies with reported stakes of at least 10%, largest stake first. The order and minimum travel with the portfolio link. Property list order stays in browser history so existing property links keep their format.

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
