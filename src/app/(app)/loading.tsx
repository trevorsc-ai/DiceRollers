/**
 * Instant navigation shell for every page in the (app) group.
 *
 * Without this file Next.js holds the old screen until the new page's server
 * render (auth check + data prefetch) finishes, so a tab tap felt dead for
 * half a second or more. With it, the bottom nav stays put and this skeleton
 * paints immediately while the page streams in.
 */
export default function AppLoading() {
  return (
    <div className="min-h-screen bg-background" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading…</span>
      <div className="flex justify-center px-5 pt-5 pb-3.5">
        <div className="h-8 w-48 rounded-full bg-surface animate-pulse" />
      </div>
      <div className="px-[18px] pb-[84px] flex flex-col gap-3">
        {[0, 1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-20 rounded-[18px] bg-surface border border-surface-2 animate-pulse"
          />
        ))}
      </div>
    </div>
  );
}
