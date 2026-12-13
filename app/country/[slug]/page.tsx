import { Directory } from "@/components/Directory";
import { countries } from "@/lib/archive";
import { notFound } from "next/navigation";
export const dynamicParams = false;
export function generateStaticParams() {
  return Array.from(countries.keys(), (slug) => ({ slug }));
}
type Props = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const g = countries.get(slug);
  if (!g) notFound();
  return {
    title: g.points[0].country,
    alternates: { canonical: "/country/" + slug },
  };
}
export default async function Page({ params }: Props) {
  const g = countries.get((await params).slug);
  if (!g) notFound();
  return (
    <Directory
      date={g.date}
      title={g.points[0].country}
      points={g.points}
      query={"country=" + encodeURIComponent(g.points[0].country)}
    />
  );
}
