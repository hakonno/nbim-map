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
  const main = document.currentScript!.closest("main")!;
  if (["equities", "bonds", "property"].includes(tab)) main.dataset.tab = tab;
  if (tab !== "property") return;

  // The property tabs are visible in the initial HTML. Keep the last choice
  // until the address is applied, before which it would be ignored or reset.
  let pending: HTMLButtonElement | null = null;
  const remember = (event: MouseEvent) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>(
      ".property-mode button, .mobile-nav button",
    );
    if (!button) return;
    event.stopPropagation();
    pending = button;
  };
  const ready = new MutationObserver(() => {
    ready.disconnect();
    main.removeEventListener("click", remember, true);
    if (pending?.isConnected) pending.click();
  });
  main.addEventListener("click", remember, true);
  ready.observe(main, { attributeFilter: ["data-placed"] });
}
