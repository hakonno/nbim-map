import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getJson } from "../lib/json";

const request = vi.fn();
const answer = { ok: true, json: async () => "data" };
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", request.mockReset());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("asks once more when the connection breaks, also in the middle of the file", async () => {
  const broken = { ok: true, json: () => Promise.reject(new TypeError()) };
  for (const first of [Promise.reject(new TypeError()), broken]) {
    request.mockReset().mockReturnValueOnce(first).mockResolvedValue(answer);
    const data = getJson("/data.json");
    await vi.runAllTimersAsync();
    expect(await data).toBe("data");
    expect(request).toHaveBeenCalledTimes(2);
  }
});

it("gives up after the second failure and does not repeat a cancelled request", async () => {
  request.mockRejectedValue(new TypeError());
  const failed = expect(getJson("/data.json")).rejects.toThrow();
  await vi.runAllTimersAsync();
  await failed;
  expect(request).toHaveBeenCalledTimes(2);

  await expect(getJson("/data.json", AbortSignal.abort())).rejects.toThrow();
  expect(request).toHaveBeenCalledTimes(3);
});
