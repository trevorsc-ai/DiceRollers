"use client";

/** Small dreidel. Decorative Hanukkah accent, not a control. */
export function DreidelMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size * 1.15} viewBox="0 0 24 28" aria-hidden>
      <rect x="10" y="1" width="4" height="6" rx="1" fill="#C9D6E2" />
      <polygon points="3,7 21,7 21,17 12,26 3,17" fill="#2F5BFF" stroke="#C9D6E2" strokeWidth="1.4" />
      <text x="12" y="17" fontSize="8" textAnchor="middle" fill="#fff" fontFamily="serif">
        נ
      </text>
    </svg>
  );
}

/** Santa hat that sits on a podium avatar. */
export function SantaHat({ size = 28 }: { size?: number }) {
  const height = Math.round(size * 0.78);
  return (
    <svg width={size} height={height} viewBox="0 0 40 32" aria-hidden>
      <ellipse cx="16" cy="26" rx="14" ry="4.5" fill="#F7F1EA" />
      <path d="M5 25 C8 16 13 9 22 5 L30 18 C20 21 11 23 5 25Z" fill="#D62839" />
      <path d="M10 22 C15 14 18 10 23 7" fill="none" stroke="#FF8A95" strokeWidth="1.2" strokeLinecap="round" />
      <circle cx="24" cy="6.5" r="4.2" fill="#F7F1EA" />
    </svg>
  );
}
