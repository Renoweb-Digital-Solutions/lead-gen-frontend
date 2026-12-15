/** # Private digital-resource library. File access is authorized by FastAPI per click. */
import Downloads from "./Downloads";
export const metadata = {
  title: "Your downloads | Simpleads",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
/** Render the library; query selectors highlight only and never trigger a download. */
export default async function DownloadsPage({ searchParams }) {
  const query = await searchParams;
  return (
    <Downloads
      selected={typeof query.entitlement === "string" ? query.entitlement : ""}
    />
  );
}
