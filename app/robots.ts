import type { MetadataRoute } from "next";

import { SITE_URL } from "./siteMetadata";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
export const dynamic = "force-static";
