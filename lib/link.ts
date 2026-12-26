/** What a link to the property map can hold, from before the other parts existed. */
export const propertyKeys = [
  "id",
  "sel",
  "country",
  "q",
  "type",
  "date",
  "scope",
  "view",
];

/**
 * Runs in the page while its HTML is read. The page writes this function into
 * the HTML as text, so it can only use what is inside it.
 *
 * Every address gets the same HTML, with the front page and the property map in
 * it, and only the browser knows the address. Mark which part a link opens in
 * time for the first paint. The property map then has its tabs, dates and list.
 */
export function markLink(keys: string[]) {
  const u = new URLSearchParams(location.search);
  const tab =
    u.get("tab") ?? (keys.some((key) => u.has(key)) ? "property" : "");
  if (["equities", "bonds", "property"].includes(tab))
    document.currentScript!.closest("main")!.dataset.tab = tab;
}
