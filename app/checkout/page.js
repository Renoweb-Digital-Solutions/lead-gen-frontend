/**
 * # Private checkout route. Query parameters select a catalog plan only; the
 * authenticated FastAPI facade owns eligibility, currency and all payable prices.
 */
import Checkout from "./Checkout";
export const metadata = {
  title: "Make it yours | Simpleads checkout",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
/** Await Next.js search parameters without moving authentication into the browser URL. */
export default async function CheckoutPage({ searchParams }) {
  const query = await searchParams;
  return (
    <Checkout planId={typeof query.planId === "string" ? query.planId : ""} />
  );
}
