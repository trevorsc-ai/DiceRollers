import { D8Die } from "@/components/loading/D8Die";

/**
 * Instant navigation shell for every page in the (app) group.
 *
 * Without this file Next.js holds the old screen until the new page's server
 * render (auth check + data prefetch) finishes, so a tab tap felt dead. With
 * it, the bottom nav stays put and this paints immediately while the page
 * streams in: a red and a white d8 orbiting inside a neon ring ("Orbit",
 * picked by Travis on Dec 12 2026). Animations live in globals.css.
 */
export default function AppLoading() {
  return (
    <div
      className="min-h-[70vh] flex flex-col items-center justify-center gap-7 pb-[84px]"
      aria-busy="true"
      aria-live="polite"
    >
      <div
        role="img"
        aria-label="Two eight-sided dice orbiting each other"
        className="relative flex items-center justify-center"
        style={{ width: 260, height: 260, perspective: 900 }}
      >
        <div aria-hidden="true" className="d8-ring absolute inset-5 rounded-full border-2 border-neon-pink" />
        <div className="d8-orbit absolute left-1/2 top-1/2" style={{ transformStyle: "preserve-3d" }}>
          {(["red", "white"] as const).map((color, i) => (
            <div
              key={color}
              className="absolute left-0 top-0"
              style={{ transformStyle: "preserve-3d", transform: `rotateY(${i * 180}deg) translateZ(78px)` }}
            >
              {/* Counter-rotate so each die faces the viewer while it orbits. */}
              <div className="d8-counter absolute" style={{ left: -46, top: -62, transformStyle: "preserve-3d" }}>
                <D8Die size={76} color={color} spinClassName="d8-self" />
              </div>
            </div>
          ))}
        </div>
      </div>
      <p
        className="m-0 text-[12px] tracking-[0.32em] text-[#B3B3B3]"
        style={{ fontFamily: "var(--font-display), monospace" }}
      >
        LOADING…
      </p>
    </div>
  );
}
