import { pageMetadata } from "../../siteMetadata";
import { period } from "@/lib/atlas";
import { Brand } from "@/components/Brand";
import { Facts, History } from "@/components/History";
import { records, archive, cityKey } from "@/lib/archive";
import { nameOf, slug } from "@/lib/atlas";
import { notFound } from "next/navigation";
export const dynamicParams = false;
export function generateStaticParams() {
  return Array.from(records.keys(), (id) => ({ id }));
}
type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props) {
  const { id } = await params;
  const p = records.get(id)?.[0].point;
  if (!p) notFound();
  const name = nameOf(p);
  const place =
    name.toLowerCase() === p.city.toLowerCase() ? p.country : p.city;
  return pageMetadata(
    "/property/" + id,
    name + " · " + place,
    `On ${period(records.get(id)![0].date)}, Norway’s oil fund reported a ${p.ownership}% stake in ${p.address}, ${p.country}. Explore the ownership history.`,
  );
}
export default async function Page({ params }: Props) {
  const { id } = await params;
  const history = records.get(id);
  if (!history) notFound();
  const { date, point: p } = history[0];
  return (
    <main className="document">
      <Brand />
      <p>
        <a href={"/country/" + slug(p.country)}>{p.country}</a> /{" "}
        <a href={"/city/" + cityKey(p)}>{p.city}</a>
      </p>
      <h1>{nameOf(p)}</h1>
      {date !== archive[0].date && (
        <p>No longer listed in the latest disclosure.</p>
      )}
      <a className="primary" href={"/?view=map&date=" + date + "&id=" + id}>
        Show on map
      </a>
      <Facts point={p} date={date} />
      <History
        id={id}
        dates={archive.map((s) => s.date)}
        values={archive.map(
          (s) =>
            history.find((r) => r.date === s.date)?.point.ownership ?? null,
        )}
        active={date}
      />
    </main>
  );
}
