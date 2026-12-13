import { pageMetadata } from "../../siteMetadata";
import { period } from "@/lib/atlas";
import { Directory } from "@/components/Directory";
import { cities } from "@/lib/archive";
import { notFound } from "next/navigation";
export const dynamicParams = false;
export function generateStaticParams() {
  return Array.from(cities.keys(), (slug) => ({ slug }));
}
type Props = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const g = cities.get(slug);
  if (!g) notFound();
  const place = g.points[0].city + ", " + g.points[0].country;
  return pageMetadata(
    "/city/" + slug,
    place,
    `Explore real estate in ${place} reported by Norway’s oil fund on ${period(g.date)}. See addresses and ownership stakes for ${g.points.length} ${g.points.length === 1 ? "property" : "properties"}.`,
  );
}
export default async function Page({ params }: Props) {
  const g = cities.get((await params).slug);
  if (!g) notFound();
  return (
    <Directory
      date={g.date}
      title={g.points[0].city + ", " + g.points[0].country}
      points={g.points}
      query={
        "country=" +
        encodeURIComponent(g.points[0].country) +
        "&q=" +
        encodeURIComponent(g.points[0].city)
      }
    />
  );
}
