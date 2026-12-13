import type { MetadataRoute } from "next";

import { SITE_DESCRIPTION, SITE_NAME } from "./siteMetadata";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE_NAME,
    short_name: "NBIM Map",
    description: SITE_DESCRIPTION,
    start_url: "/",
    display: "standalone",
    background_color: "#102d44",
    theme_color: "#102d44",
    lang: "en",
    icons: [
      {
        src: "/favicon.ico",
        sizes: "any",
        type: "image/x-icon",
      },
      {
        src: "/favicon/web-app-manifest-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/favicon/web-app-manifest-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
export const dynamic = "force-static";
