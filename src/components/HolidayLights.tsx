"use client";

import { useEffect } from "react";
import { useHolidayTheme } from "@/hooks/useHolidayTheme";

const BULBS: { color: string; left: string; top: number }[] = [
  { color: "#FF4D5E", left: "3%", top: 8 },
  { color: "#FFD600", left: "12%", top: 13 },
  { color: "#4ED18A", left: "21%", top: 17 },
  { color: "#4C8DFF", left: "30%", top: 19 },
  { color: "#FF4D5E", left: "39%", top: 20 },
  { color: "#FFD600", left: "48%", top: 19 },
  { color: "#4ED18A", left: "57%", top: 17 },
  { color: "#E0B23A", left: "66%", top: 15 },
  { color: "#C9D6E2", left: "75%", top: 12 },
  { color: "#FF4D5E", left: "84%", top: 10 },
  { color: "#4ED18A", left: "93%", top: 8 },
];

/**
 * String of lights across the top of signed-in pages.
 * Renders nothing unless the holiday_theme flag is on, so the layout
 * stays identical when the party is off.
 */
export function HolidayLights() {
  const on = useHolidayTheme();

  useEffect(() => {
    if (!on) return;
    document.documentElement.classList.add("holiday-theme");
    return () => document.documentElement.classList.remove("holiday-theme");
  }, [on]);

  if (!on) return null;

  return (
    <div className="holiday-lights" aria-hidden>
      <svg className="holiday-wire" viewBox="0 0 1200 40" preserveAspectRatio="none">
        <path
          d="M0 6 Q150 28 300 14 T600 16 T900 14 T1200 8"
          fill="none"
          stroke="#3A2E26"
          strokeWidth="3"
        />
      </svg>
      {BULBS.map((bulb) => (
        <span
          key={bulb.left}
          className="holiday-bulb"
          style={{
            left: bulb.left,
            top: bulb.top,
            background: bulb.color,
            boxShadow: `0 0 8px ${bulb.color}, 0 0 14px ${bulb.color}`,
          }}
        />
      ))}
    </div>
  );
}
