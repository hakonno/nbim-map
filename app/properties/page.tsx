import { Directory } from "@/components/Directory";
import { current } from "@/lib/archive";
export const metadata = { title: "All properties" };
export default function Page() {
  return (
    <Directory
      title="All properties"
      date={current.date}
      points={current.points.toSorted((a, b) =>
        a.address.localeCompare(b.address),
      )}
      query=""
    />
  );
}
