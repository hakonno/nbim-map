export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL || "https://nbim-map.vercel.app";
export const SITE_NAME = "NBIM Portfolio";
export const SITE_DESCRIPTION =
  "Look up what Norway’s oil fund owns around the world. Explore shares, bonds, properties and renewable energy investments from 1998 onwards.";

export function pageMetadata(path: string, title: string, description: string) {
  return {
    title: path === "/" ? { absolute: title } : title,
    description,
    alternates: { canonical: path },
    // Setting page-level Open Graph fields replaces the inherited image on
    // nested routes. Reference the shared static image on every archive page.
    openGraph: {
      url: path,
      title,
      description,
      siteName: SITE_NAME,
      images: [
        { url: "/opengraph-image", width: 1200, height: 630, alt: SITE_NAME },
      ],
    },
    twitter: {
      card: "summary_large_image" as const,
      images: ["/opengraph-image"],
    },
  };
}
