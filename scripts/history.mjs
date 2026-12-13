import fs from "node:fs";
import releases from "../data/releases.json" with { type: "json" };
// Null means absent from this release. Zero is a reported ownership value.
const history = Object.create(null);
// Newest first. Keep older versions if searchable fields or stakes changed.
// One request can then cover every disclosure without loading every map.
const versions = new Map();
for (const [i, r] of releases.entries()) {
  const { points } = JSON.parse(fs.readFileSync("public" + r.file));
  for (const p of points) {
    const key = JSON.stringify(p);
    if (!versions.has(key)) versions.set(key, { ...p, reported: r.date });
    const series = (history[p.id] ??= Array(releases.length).fill(null));
    series[i] = p.ownership;
  }
}
fs.writeFileSync("public/search.json", JSON.stringify([...versions.values()]));
fs.writeFileSync(
  "public/holdings/history.json",
  JSON.stringify({ dates: releases.map((r) => r.date), history }),
);

// Keep market values in separate rows. Repeating them on every country
// would invite double-counting when readers sum a spreadsheet column.
const lines = [
  "date,scope,region,country,market_NOK,market_USD,holdings_NOK,holdings_USD",
];
for (const { date, finance } of releases) {
  lines.push(
    [
      date,
      "market",
      "",
      "",
      finance.market.NOK,
      finance.market.USD,
      "",
      "",
    ].join(","),
  );
  for (const { region, country, NOK, USD } of finance.areas) {
    const quote = (s) => '"' + s.replaceAll('"', '""') + '"';
    lines.push(
      [date, "holdings", quote(region), quote(country), "", "", NOK, USD].join(
        ",",
      ),
    );
  }
}
fs.writeFileSync("public/portfolio.csv", lines.join("\r\n") + "\r\n");
