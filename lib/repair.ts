/**
 * Runs in every page while its HTML is read. The layout writes this function
 * into the page as text, so it can only use what is inside it.
 *
 * A browser never asks again for a script or stylesheet that failed. After a
 * short break in the connection the page would look finished and never react.
 * Load it again once the missing files have been fetched, at most twice in a
 * row. Without that fetch Safari uses a failed preload again after the reload.
 */
export function repairPage() {
  const scripts = 'script[async][src^="/_next/"]';
  const sheets = 'link[rel=stylesheet][href^="/_next/"]';
  const missing = new Set<string>();
  const { repairs = 0 } = history.state ?? {};

  function fetchMissing(pause: number) {
    const files = [...missing].map((url) => fetch(url).then((r) => r.blob()));
    Promise.all(files).then(
      () => {
        history.replaceState({ ...history.state, repairs: repairs + 1 }, "");
        location.reload();
      },
      () => setTimeout(fetchMissing, pause, pause * 2),
    );
  }
  function add(file: Element) {
    if (!missing.size && repairs < 2) setTimeout(fetchMissing, 500, 1_000);
    missing.add(file.getAttribute("src") ?? file.getAttribute("href")!);
  }
  function arrived(link: HTMLLinkElement) {
    try {
      return !!link.sheet?.cssRules;
    } catch {
      return false;
    }
  }

  addEventListener(
    "error",
    ({ target }) => {
      if (target instanceof Element && target.matches(scripts + "," + sheets))
        add(target);
    },
    true,
  );
  // Stylesheets come first in the document. They have arrived or failed when
  // this runs, and reading the rules of a failed one throws.
  for (const link of document.querySelectorAll<HTMLLinkElement>(sheets))
    if (!arrived(link)) add(link);
}
