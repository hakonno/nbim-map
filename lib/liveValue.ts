/** NBIM's public homepage widget. The page id is public markup, shared by all browsers. */
const widgetId = "263c30dd-d5ba-41d6-a9b1-c1fb59cf30da";
const endpoint = "https://www.nbim.no/LiveNavHandler/Current.ashx";
const rates =
  "https://data.norges-bank.no/api/data/EXR/B.USD.NOK.SP?format=csv&lastNObservations=1";
export type Quote = { nok: number; day: string; time: string };
export type LiveBatch = { points: Quote[]; paused: boolean };
export type Fx = { day: string; rate: number };

// Date.parse may silently move an invalid calendar day into the next month.
function validDay(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(day + "T00:00:00Z");
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day
  );
}

function parseQuote(row: { Value?: unknown; Date?: unknown }): Quote {
  const date =
    typeof row.Date === "string" &&
    row.Date.match(
      /^(\d{2})\/(\d{2})\/(\d{4}) ((?:[01]\d|2[0-3]):[0-5]\d):[0-5]\d$/,
    );
  const nok =
    typeof row.Value === "string" && /^\d[\d\s]*$/.test(row.Value)
      ? Number(row.Value.replace(/\s/g, ""))
      : NaN;
  if (!date || !Number.isSafeInteger(nok) || nok <= 0)
    throw new Error("Invalid fund estimate");
  const day = `${date[3]}-${date[2]}-${date[1]}`;
  if (!validDay(day)) throw new Error("Invalid estimate date");
  return { nok, day, time: date[4] };
}

export function parseBatch(data: unknown): LiveBatch {
  const body = (
    data as {
      d?: {
        liveNavParams?: { jobExcluded?: boolean };
        liveNavList?: { startSecond?: number; values?: unknown[] }[];
      };
    }
  )?.d;
  const batch = body?.liveNavList?.[0];
  const paused = body?.liveNavParams?.jobExcluded;
  if (
    typeof paused !== "boolean" ||
    !Array.isArray(batch?.values) ||
    !batch.values.length ||
    batch.values.length > 180
  )
    throw new Error("Invalid fund feed");
  const second = batch.startSecond ?? 0;
  if (!Number.isInteger(second) || second < 0 || second > 59)
    throw new Error("Invalid time offset");
  // NBIM restarts the batch in the final ten seconds of each minute.
  const offset = Math.min(second % 50, batch.values.length - 1);
  const rows = batch.values.slice(paused ? -1 : offset);
  return {
    paused,
    points: rows.map((row) =>
      parseQuote(row as Parameters<typeof parseQuote>[0]),
    ),
  };
}

const options = (signal: AbortSignal): RequestInit => ({
  signal,
  credentials: "omit",
  referrerPolicy: "no-referrer",
  cache: "no-store",
});

export async function nextBatch(previous: number, signal: AbortSignal) {
  const url = new URL(endpoint);
  url.search = new URLSearchParams({
    l: "en-GB",
    t: String(Date.now()),
    PreviousNavValue: String(previous),
    key: widgetId,
  }).toString();
  const response = await fetch(url, options(signal));
  if (!response.ok) throw new Error("Fund estimate unavailable");
  return parseBatch(await response.json());
}

export async function dollarRate(signal: AbortSignal): Promise<Fx> {
  const response = await fetch(rates, options(signal));
  if (!response.ok) throw new Error("Exchange rate unavailable");
  const [head, row] = (await response.text())
    .trim()
    .split(/\r?\n/)
    .map((s) => s.split(";"));
  const field = (key: string) => row?.[head.indexOf(key)];
  const rate = Number(field("OBS_VALUE"));
  const day = field("TIME_PERIOD");
  if (
    field("BASE_CUR") !== "USD" ||
    field("QUOTE_CUR") !== "NOK" ||
    !(rate > 0 && Number.isFinite(rate)) ||
    !validDay(day)
  )
    throw new Error("Invalid exchange rate");
  return { day, rate };
}
