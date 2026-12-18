import { redirect } from "next/navigation";

/**
 * Legacy Part B URL. The workflow section is now "UI" (/fir/ui) with Part A and
 * Part B tabs, so old bookmarks and links land on the Part B tab and keep the
 * inner sub-tab (PARTIAL / UNDER_CHECKING / REOPEN) they asked for.
 */
export default async function FirPartBRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const raw = params?.tab;
  const tab = Array.isArray(raw) ? raw[0] : raw;
  redirect(tab ? `/fir/ui?section=part-b&tab=${encodeURIComponent(tab)}` : "/fir/ui?section=part-b");
}
