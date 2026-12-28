import { PageAnalytics } from "@/components/PageAnalytics";
import { VisitCounter } from "@/components/VisitCounter";
import { repairPage } from "@/lib/repair";
import type { Metadata } from "next";
import { SITE_URL, SITE_NAME, SITE_DESCRIPTION } from "./siteMetadata";
import "./globals.css";
import "./fund.css";
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_NAME, template: "%s | " + SITE_NAME },
  description: SITE_DESCRIPTION,
  referrer: "strict-origin",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  const visits = process.env.NEXT_PUBLIC_VISITS_URL;
  return (
    <html lang="en">
      <body>
        <script dangerouslySetInnerHTML={{ __html: `(${repairPage})()` }} />
        {children}
        {process.env.VERCEL_ENV === "production" && <PageAnalytics />}
        {visits && <VisitCounter endpoint={visits} />}
      </body>
    </html>
  );
}
