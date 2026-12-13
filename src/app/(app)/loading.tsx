import { DiceLoader } from "@/components/loading/DiceLoader";

/**
 * Instant navigation shell for every page in the (app) group. Without it
 * Next.js holds the old screen until the new page's server render finishes.
 */
export default function AppLoading() {
  return <DiceLoader size="page" className="min-h-[70vh] pb-[84px]" />;
}
