import { D8Die } from "./D8Die";

/**
 * The app's one loading indicator: a red and a white d8 orbiting inside a
 * neon ring ("Orbit", picked by Travis on Dec 12 2026). Use it for every
 * wait (route changes, in-page fetches, modals, infinite-scroll rows) so the
 * app never shows a plain "Loading..." again. Animations live in globals.css.
 *
 * size:
 *   page   - full route loading screen
 *   inline - a section or modal body waiting on data
 *   row    - an infinite-scroll "loading more" row (no ring, dice spin in place)
 */
export type DiceLoaderSize = "page" | "inline" | "row";

const SIZES = {
  page: { box: 260, die: 76, radius: 78, ring: 20 },
  inline: { box: 150, die: 44, radius: 45, ring: 12 },
} as const;

export function DiceLoader({
  size = "inline",
  label = "LOADING…",
  className = "",
}: {
  size?: DiceLoaderSize;
  label?: string;
  className?: string;
}) {
  if (size === "row") {
    return (
      <div className={`flex items-center justify-center gap-3 py-3 ${className}`} aria-busy="true" aria-live="polite">
        <div role="img" aria-label="Two eight-sided dice spinning" className="flex items-center gap-1">
          <D8Die size={22} color="red" spinClassName="d8-self" />
          <D8Die size={22} color="white" spinClassName="d8-self" />
        </div>
        <span
          className="text-[11px] tracking-[0.18em] text-text-secondary"
          style={{ fontFamily: "var(--font-display), monospace" }}
        >
          {label}
        </span>
      </div>
    );
  }

  const s = SIZES[size];
  return (
    <div
      className={`flex flex-col items-center justify-center ${size === "page" ? "gap-7" : "gap-4"} ${className}`}
      aria-busy="true"
      aria-live="polite"
    >
      <div
        role="img"
        aria-label="Two eight-sided dice orbiting each other"
        className="relative flex items-center justify-center"
        style={{ width: s.box, height: s.box, perspective: 900 }}
      >
        <div
          aria-hidden="true"
          className="d8-ring absolute rounded-full border-2 border-neon-pink"
          style={{ inset: s.ring }}
        />
        <div className="d8-orbit absolute left-1/2 top-1/2" style={{ transformStyle: "preserve-3d" }}>
          {(["red", "white"] as const).map((color, i) => (
            <div
              key={color}
              className="absolute left-0 top-0"
              style={{ transformStyle: "preserve-3d", transform: `rotateY(${i * 180}deg) translateZ(${s.radius}px)` }}
            >
              {/* Counter-rotate so each die faces the viewer while it orbits. */}
              <div
                className="d8-counter absolute"
                style={{ left: -(s.die * 0.6), top: -(s.die * 0.8), transformStyle: "preserve-3d" }}
              >
                <D8Die size={s.die} color={color} spinClassName="d8-self" />
              </div>
            </div>
          ))}
        </div>
      </div>
      <p
        className={`m-0 tracking-[0.32em] text-[#B3B3B3] ${size === "page" ? "text-[12px]" : "text-[10px]"}`}
        style={{ fontFamily: "var(--font-display), monospace" }}
      >
        {label}
      </p>
    </div>
  );
}
