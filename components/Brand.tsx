import Link from "next/link";
import { Globe2 } from "lucide-react";
export function Brand() {
  return (
    <Link prefetch={false} href="/" className="brand">
      <span aria-hidden="true">
        <Globe2 size={24} strokeWidth={1.65} />
      </span>
      NBIM <strong>Real Estate Map</strong>
    </Link>
  );
}
