import Link from "next/link";

export function Brand() {
  return (
    <Link prefetch={false} href="/" className="brand">
      <span className="brand-icon" aria-hidden="true" />
      <span>
        NBIM <strong>Real Estate Map</strong>
        <span className="brand-note">Unofficial · Independent of NBIM</span>
        <span className="brand-note brand-note-mobile">Real Estate Map · Unofficial</span>
      </span>
    </Link>
  );
}
