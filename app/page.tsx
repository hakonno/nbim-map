import Atlas from "@/components/Atlas";
import { pageMetadata, SITE_DESCRIPTION, SITE_NAME } from "./siteMetadata";
export const metadata = pageMetadata("/", SITE_NAME, SITE_DESCRIPTION);
export default function Page() {
  return <Atlas />;
}
