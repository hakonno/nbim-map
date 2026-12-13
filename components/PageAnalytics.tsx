"use client";

import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";

// Map state is encoded in the query string. Only count the page, including
// when someone arrives through a shared property or search link.
export function pageOnly(event: BeforeSendEvent) {
  if (event.type !== "pageview") return null;
  const url = new URL(event.url);
  url.search = "";
  url.hash = "";
  if (url.pathname.startsWith("/property/")) url.pathname = "/property/[id]";
  return { ...event, url: url.href };
}

export function PageAnalytics() {
  return <Analytics beforeSend={pageOnly} />;
}
