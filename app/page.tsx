import { pageMetadata, SITE_DESCRIPTION, SITE_NAME } from "./siteMetadata";
export const metadata = pageMetadata("/", SITE_NAME, SITE_DESCRIPTION);
import Atlas from "@/components/Atlas";
export default function Page() {
  return <Atlas />;
}
