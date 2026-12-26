import Link, { type LinkProps } from "next/link";

export function Brand({ onNavigate }: Pick<LinkProps, "onNavigate">) {
  return (
    <Link prefetch={false} href="/" className="brand" onNavigate={onNavigate}>
      <span className="brand-icon" aria-hidden="true" />
      <span>
        NBIM <strong>Portfolio</strong>
        <span className="brand-note">Unofficial · Independent of NBIM</span>
        <span className="brand-note brand-note-mobile">Portfolio · Unofficial</span>
      </span>
    </Link>
  );
}
