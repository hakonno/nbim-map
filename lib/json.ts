// Long enough for a phone to find its next connection.
const PAUSE_MS = 1_000;

/**
 * Fetch a data file. A phone that changes networks loses its open connections,
 * and the browser still says that it is online. Ask once more before the
 * reader has to.
 */
export async function getJson(url: string, signal?: AbortSignal) {
  const get = async () => {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(url + ": " + response.status);
    return response.json();
  };
  return get().catch(async (error) => {
    if (signal?.aborted) throw error;
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    return get();
  });
}
