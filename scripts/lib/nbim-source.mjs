// Official NBIM holdings API source (https://www.nbim.no).
// Endpoints:
//   discovery: <api>/init.json -> data.details[] {fileName,date}
//   holdings: <api>/<YYYY-MM-DD>.json -> data[] (at===2 entries are real estate; .re[] children)
//   csv:       <api>/report/?assetType=re&date=<YYYY-MM-DD>&fileType=csv (UTF-16, semicolon-separated)
// Property fields come from flattening at===2 entries: cc->countryCode, n->partner,
// child n->address, s->sector, o->ownership, la/lo->lat/lng. Fund children
// (e.g. Blackstone Americas Logistics L.P., sector "Fund") carry no coordinates -> null.
// Per-request timeout: 30 s (override with NBIM_TIMEOUT_MS).
import { z } from "zod";

const API = "https://www.nbim.no/api/investments/v2";
const DEFAULT_TIMEOUT_MS = 30_000;

export class NbimSourceError extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = "NbimSourceError";
  }
}

const timeoutMs = () => {
  const raw = Number.parseInt(process.env.NBIM_TIMEOUT_MS ?? "", 10);
  return raw > 0 ? raw : DEFAULT_TIMEOUT_MS;
};

const fileDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}\.json$/, "fileName must be YYYY-MM-DD.json")
  .transform((name) => name.slice(0, -5))
  .pipe(z.iso.date());
const initSchema = z.looseObject({
  data: z.looseObject({
    details: z
      .array(z.looseObject({ fileName: fileDate, date: z.string().min(1) }))
      .min(1),
  }),
});
const releaseSchema = z.looseObject({
  data: z.array(z.looseObject({ at: z.number() })).min(1),
});
const childSchema = z.looseObject({
  id: z.string().min(1),
  n: z.string().min(1),
  s: z.string().min(1),
  o: z.number().min(0).max(100),
  la: z.number().finite().optional(),
  lo: z.number().finite().optional(),
});
const groupSchema = z.looseObject({
  cc: z.string().min(1),
  n: z.string().min(1),
  re: z.array(childSchema).min(1),
});
const inputSchema = z.union([z.literal("latest"), z.iso.date()]);

async function fetchResponse(url) {
  const ms = timeoutMs();
  let response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(ms) });
  } catch (error) {
    const reason =
      error?.name === "TimeoutError" || error?.name === "AbortError"
        ? `timed out after ${ms} ms`
        : (error?.message ?? String(error));
    throw new NbimSourceError(`NBIM request failed (${reason}): ${url}`, {
      cause: error,
    });
  }
  if (!response.ok)
    throw new NbimSourceError(
      `NBIM API returned HTTP ${response.status} ${response.statusText}: ${url}`,
    );
  return response;
}

async function fetchJson(url, schema, what) {
  const response = await fetchResponse(url);
  let body;
  try {
    body = await response.json();
  } catch (error) {
    throw new NbimSourceError(`Invalid JSON from NBIM ${what}: ${url}`, {
      cause: error,
    });
  }
  const result = schema.safeParse(body);
  if (!result.success)
    throw new NbimSourceError(
      `Unexpected NBIM ${what} payload: ${z.prettifyError(result.error)}`,
      { cause: result.error },
    );
  return result.data;
}

/**
 * Release dates published by NBIM, newest first (YYYY-MM-DD strings).
 * @returns {Promise<string[]>}
 */
export async function listReleases() {
  const init = await fetchJson(`${API}/init.json`, initSchema, "init");
  return [...new Set(init.data.details.map((detail) => detail.fileName))]
    .sort()
    .toReversed();
}

/**
 * Download one NBIM release: the holdings JSON (real-estate entries flattened
 * to properties) and the official real-estate CSV report as raw bytes.
 * @param {'latest'|string} date 'latest' or a published release date (strict YYYY-MM-DD).
 * @returns {Promise<{date:string,csv:Buffer,properties:Array<{id:string,countryCode:string,partner:string,address:string,sector:string,ownership:number,lat:number|null,lng:number|null}>}>}
 */
export async function fetchRelease(date) {
  const input = inputSchema.safeParse(date);
  if (!input.success)
    throw new NbimSourceError(
      `Invalid date ${JSON.stringify(date)}: expected 'latest' or YYYY-MM-DD`,
      { cause: input.error },
    );
  const releases = await listReleases();
  const resolved = input.data === "latest" ? releases[0] : input.data;
  if (!releases.includes(resolved))
    throw new NbimSourceError(
      `No NBIM release for ${resolved}; available: ${releases.join(", ")}`,
    );
  const [release, response] = await Promise.all([
    fetchJson(`${API}/${resolved}.json`, releaseSchema, "holdings"),
    fetchResponse(`${API}/report/?assetType=re&date=${resolved}&fileType=csv`),
  ]);
  const csv = Buffer.from(await response.arrayBuffer());
  if (!csv.length)
    throw new NbimSourceError(`Empty CSV report for ${resolved}`);
  const properties = [];
  for (const entry of release.data) {
    if (entry.at !== 2) continue;
    const group = groupSchema.safeParse(entry);
    if (!group.success)
      throw new NbimSourceError(
        `Unexpected real-estate group in ${resolved}.json: ${z.prettifyError(group.error)}`,
        { cause: group.error },
      );
    for (const child of group.data.re)
      properties.push({
        id: child.id,
        countryCode: group.data.cc,
        partner: group.data.n,
        address: child.n,
        sector: child.s,
        ownership: child.o,
        lat: child.la ?? null,
        lng: child.lo ?? null,
      });
  }
  return { date: resolved, csv, properties };
}
