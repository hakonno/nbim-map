export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL || "https://nbim-map.vercel.app";
export const SITE_NAME = "NBIM Real Estate Map";
export const SITE_DESCRIPTION =
  "Explore the real estate holdings of Norway’s sovereign wealth fund by location, property type and disclosure date.";

export function pageMetadata(path: string, title: string, description: string) {
  return {
    title: path === "/" ? { absolute: title } : title,
    description,
    alternates: { canonical: path },
    openGraph: { url: path, title, description, siteName: SITE_NAME },
  };
}
