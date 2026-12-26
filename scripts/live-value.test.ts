import { afterEach, expect, it, vi } from "vitest";
import { dollarRate, nextBatch, parseBatch } from "../lib/liveValue";

const point = (Value: string) => ({ Date: "25/12/2026 22:28:21", Value });
const feed = (values: unknown[], jobExcluded = false, startSecond = 0) => ({
  d: { liveNavParams: { jobExcluded }, liveNavList: [{ startSecond, values }] },
});
const values = [
  "22 000 000 000 000",
  "22\u00a0000\u00a0000\u00a0000\u00a0020",
  "21 999 999 999 995",
].map(point);

afterEach(() => vi.unstubAllGlobals());
it("keeps actual per-second estimates in order and uses the source's minute offset", () => {
  const quoted = parseBatch(feed(values));
  expect(quoted.points.map((p) => p.nok)).toEqual([
    22000000000000, 22000000000020, 21999999999995,
  ]);
  expect(parseBatch(feed(values, false, 51)).points).toEqual(
    quoted.points.slice(1),
  );
  expect(parseBatch(feed(values, false, 2)).points).toEqual(
    quoted.points.slice(2),
  );
});
it("accepts leap days and the last second of a valid day without changing its date", () => {
  const batch = parseBatch(
    feed([{ Value: "15", Date: "29/02/2024 23:59:59" }]),
  );
  expect(batch.points).toEqual([{ nok: 15, day: "2024-02-29", time: "23:59" }]);
});
it("freezes on the last observation during a pause, retaining the date supplied by NBIM", () => {
  expect(parseBatch(feed(values, true, 55))).toEqual({
    paused: true,
    points: [{ nok: 21999999999995, day: "2026-12-25", time: "22:28" }],
  });
});
it("rejects malformed batches instead of showing a zero or a fabricated number", () => {
  for (const data of [
    null,
    {},
    feed([]),
    feed([point("1e9")]),
    feed([point("0")]),
    feed([point("-4")]),
    feed([point("99999999999999999999")]),
    feed([{ Value: "15", Date: "23/34/2026 04:12:03" }]),
    feed([{ Value: "15", Date: "29/02/2026 04:12:03" }]),
    feed([{ Value: "15", Date: "01/04/2026 24:00:00" }]),
    feed([{ Value: "15", Date: "01/04/2026 09:32:98" }]),
    feed(values, false, 60),
  ]) {
    expect(() => parseBatch(data)).toThrow();
  }
});
it("carries only the last quote forward and sends no cookies or page address", async () => {
  const fetcher = vi.fn().mockResolvedValue(Response.json(feed(values)));
  vi.stubGlobal("fetch", fetcher);
  await nextBatch(22000000000020, new AbortController().signal);
  const [url, init] = fetcher.mock.calls[0];
  expect(url.origin).toBe("https://www.nbim.no");
  expect(url.searchParams.get("PreviousNavValue")).toBe("22000000000020");
  expect(init).toMatchObject({
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
});
it("accepts only a dated daily USD/NOK rate quoted in the expected direction", async () => {
  const header = "BASE_CUR;QUOTE_CUR;TIME_PERIOD;OBS_VALUE\r\n";
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(new Response(header + "USD;NOK;2026-12-23;9.9504"))
    .mockResolvedValueOnce(new Response(header + "NOK;USD;2026-12-23;0.1"))
    .mockResolvedValueOnce(new Response(header + "USD;NOK;2026-02-29;9.9504"));
  vi.stubGlobal("fetch", fetcher);
  const signal = new AbortController().signal;
  await expect(dollarRate(signal)).resolves.toEqual({
    day: "2026-12-23",
    rate: 9.9504,
  });
  await expect(dollarRate(signal)).rejects.toThrow();
  await expect(dollarRate(signal)).rejects.toThrow();
});
