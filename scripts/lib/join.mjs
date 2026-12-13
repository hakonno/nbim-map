import { parse } from "csv-parse/sync";
import { z } from "zod";
import legacy from "../../data/legacy.json" with { type: "json" };

const amount = z
  .string()
  .regex(/^-?\d+$/)
  .transform(Number)
  .pipe(z.int());
const rowSchema = z.object({
  Country: z.string().trim().min(1),
  Address: z.string().trim().min(1),
  Partnership: z.string(),
  Industry: z.string().min(1),
  Ownership: z
    .string()
    .regex(/^\d+([.,]\d+)?%$/)
    .transform((v) => Number(v.slice(0, -1).replace(",", "."))),
  Region: z.string().trim().min(1),
  "Total country value": amount,
  "Total country value (USD)": amount,
});
const names = new Intl.DisplayNames(["en"], { type: "region" });
const aliases = { CZ: "Czech Republic", IXF: "International fund" };
export function join({ csv, properties, date }) {
  const rows = z
    .array(rowSchema)
    .nonempty()
    .parse(
      parse(csv.toString(csv[0] === 255 ? "utf16le" : "utf8"), {
        bom: true,
        delimiter: ";",
        columns: true,
        skip_empty_lines: true,
      }),
    );
  // The CSV lacks property IDs. Require a one-to-one address match within
  // this disclosure before carrying the JSON identity into the archive.
  const index = new Map(rows.map((r) => [r.Address, r]));
  if (index.size !== rows.length || rows.length !== properties.length)
    throw Error("Duplicate address or mismatched CSV and map counts");
  const areas = new Map(),
    totals = new Map(),
    ids = new Set(),
    points = [];
  for (const p of properties) {
    const row = index.get(p.address.trim());
    if (
      !row ||
      row.Country !== (aliases[p.countryCode] ?? names.of(p.countryCode)) ||
      row.Partnership !== p.partner ||
      row.Industry !== p.sector ||
      row.Ownership !== p.ownership
    )
      throw Error("CSV and map disagree: " + p.address);
    index.delete(p.address.trim());
    // Every row in a country repeats the same total, including joint ventures.
    const value = row["Total country value"];
    const usd = row["Total country value (USD)"];
    const prior = areas.get(row.Country);
    if (
      p.amounts.n !== value ||
      p.amounts.e !== usd ||
      (prior &&
        (prior.NOK !== value ||
          prior.USD !== usd ||
          prior.region !== row.Region))
    )
      throw Error("Conflicting country values: " + row.Country);
    areas.set(row.Country, {
      country: row.Country,
      region: row.Region,
      NOK: value,
      USD: usd,
    });
    totals.set(row.Country, value);
    if (p.countryCode === "IXF" && p.sector === "Fund") continue;
    const id = legacy[p.id]?.[0] ?? p.id;
    if (!/^[\w-]+$/.test(id) || ids.has(id))
      throw Error("Duplicate or invalid ID: " + id);
    ids.add(id);
    if (
      !Number.isFinite(p.lat) ||
      !Number.isFinite(p.lng) ||
      Math.abs(p.lat) > 90 ||
      Math.abs(p.lng) > 180 ||
      (!p.lat && !p.lng)
    )
      throw Error("Unmapped property: " + p.address);
    // NBIM omits the west sign for Americas Tower. Only correct that exact input.
    const lng = p.id === "3z45317ws6ke" && p.lng === 73.98285 ? -p.lng : p.lng;
    if (p.countryCode === "US" && lng > 0)
      throw Error("Review US longitude: " + p.address);
    const parts = p.address.split(",").map((s) => s.trim());
    if (parts.length < 2) throw Error("Check city: " + p.address);
    points.push({
      id,
      // Both IDs belong to this disclosure. A partner change can move a
      // property to another NBIM group without changing the public map ID.
      nbim: [p.groupId, p.id],
      address: p.address,
      city: parts.at(-1) || "Unspecified",
      country: row.Country,
      sector: p.sector,
      partner: p.partner,
      ownership: p.ownership,
      lat: p.lat,
      lng,
    });
  }
  if (!points.length) throw Error("No properties");
  return {
    date,
    areas: [...areas.values()],
    totals: Object.fromEntries(totals),
    points: points.sort((a, b) => a.id.localeCompare(b.id, "en")),
  };
}
