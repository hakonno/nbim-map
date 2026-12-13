import { cities, countries, records } from "@/lib/archive";
import { SITE_URL } from "./siteMetadata";
export const dynamic = "force-static";
export default function sitemap() {
  return [
    "/",
    "/properties",
    ...Array.from(cities.keys(), (k) => "/city/" + k),
    ...Array.from(countries.keys(), (k) => "/country/" + k),
    ...Array.from(records.keys(), (k) => "/property/" + k),
  ].map((path) => ({ url: SITE_URL + path }));
}
