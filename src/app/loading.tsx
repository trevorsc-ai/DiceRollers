import { DiceLoader } from "@/components/loading/DiceLoader";

/** Loading shell for routes outside the (app) group (login, oath, redirects). */
export default function RootLoading() {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <DiceLoader size="page" />
    </div>
  );
}
