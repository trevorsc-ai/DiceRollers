import type { CSSProperties } from "react";

/**
 * A pure-CSS 3D eight-sided die (octahedron). Eight triangular faces: four
 * point up from the equator, four point down. Each face tilts inward by
 * atan(1/sqrt(2)) = 35.264 deg, the angle that closes an octahedron.
 * No JS and no images, so it renders in a server component and costs the
 * GPU almost nothing.
 */

const FACE_TILT_DEG = 35.264;
const NUMBERS = [1, 7, 3, 5, 8, 2, 6, 4];

export const D8_COLORS = {
  red: { faces: ["#FF2D55", "#C8173F", "#E8224B", "#A01233"], number: "#FFFFFF" },
  white: { faces: ["#FFFFFF", "#C9C9C9", "#E6E6E6", "#AFAFAF"], number: "#0D0D0D" },
} as const;

export function D8Die({
  size,
  color,
  spinClassName,
}: {
  /** Edge length in px. */
  size: number;
  color: keyof typeof D8_COLORS;
  /** Class that animates the die's own rotation (see globals.css). */
  spinClassName?: string;
}) {
  const { faces, number } = D8_COLORS[color];
  const faceHeight = (size * Math.sqrt(3)) / 2;

  return (
    <div
      aria-hidden="true"
      style={{ position: "relative", width: size * 1.2, height: size * 1.6, perspective: 600 }}
    >
      <div
        className={spinClassName}
        style={{ position: "absolute", left: "50%", top: "50%", width: 0, height: 0, transformStyle: "preserve-3d" }}
      >
        {NUMBERS.map((n, i) => {
          const upper = i < 4;
          const k = i % 4;
          const style: CSSProperties = {
            position: "absolute",
            left: -size / 2,
            top: upper ? -faceHeight : 0,
            width: size,
            height: faceHeight,
            clipPath: upper ? "polygon(50% 0, 100% 100%, 0 100%)" : "polygon(0 0, 100% 0, 50% 100%)",
            background: faces[(k + (upper ? 0 : 1)) % 4],
            transformOrigin: upper ? "50% 100%" : "50% 0",
            transform: `rotateY(${k * 90}deg) translateZ(${size / 2}px) rotateX(${upper ? FACE_TILT_DEG : -FACE_TILT_DEG}deg)`,
            backfaceVisibility: "hidden",
          };
          return (
            <div key={n} style={style}>
              <span
                style={{
                  fontFamily: "var(--font-display), monospace",
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: upper ? "58%" : "12%",
                  textAlign: "center",
                  fontWeight: 700,
                  fontSize: Math.round(size * 0.26),
                  color: number,
                }}
              >
                {n}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
