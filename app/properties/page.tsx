import { pageMetadata } from "../siteMetadata";
import { period } from "@/lib/atlas";
import { Directory } from "@/components/Directory";
import { current } from "@/lib/archive";
export const metadata = pageMetadata(
  "/properties",
  "All properties",
  `Browse the ${current.points.length} properties reported by Norway’s oil fund on ${period(current.date)}, including addresses, partners and ownership stakes.`,
);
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
