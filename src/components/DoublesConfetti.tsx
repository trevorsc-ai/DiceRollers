"use client";

import { useEffect } from "react";
import confetti from "canvas-confetti";

interface DoublesConfettiProps {
  active: boolean;
  /** Ugly Sweater Party copy and silver/gold gelt. Off keeps the original burst. */
  festive?: boolean;
}

export default function DoublesConfetti({ active, festive = false }: DoublesConfettiProps) {
  useEffect(() => {
    if (!active) return;

    if (festive) {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

      const colors = ["#D62839", "#F5F5F5", "#1FA363", "#FFD600"];
      const gelt = ["#E0B23A", "#C9D6E2", "#F1E6DA", "#A37A17"];

      confetti({
        particleCount: 90,
        spread: 80,
        origin: { x: 0.5, y: 0.6 },
        colors,
        startVelocity: 40,
        gravity: 0.8,
        scalar: 1.1,
      });
      confetti({
        particleCount: 40,
        spread: 70,
        origin: { x: 0.5, y: 0.55 },
        colors: gelt,
        shapes: ["circle"],
        startVelocity: 32,
        gravity: 0.9,
        scalar: 0.85,
      });

      setTimeout(() => {
        confetti({
          particleCount: 36,
          spread: 110,
          origin: { x: 0.2, y: 0.5 },
          colors: gelt,
          shapes: ["circle"],
          startVelocity: 28,
        });
        confetti({
          particleCount: 36,
          spread: 110,
          origin: { x: 0.8, y: 0.5 },
          colors,
          startVelocity: 28,
        });
      }, 200);
      return;
    }

    // Burst confetti in neon colors
    const colors = ["#FF2D55", "#FFD600", "#00FF88", "#F5F5F5"];

    confetti({
      particleCount: 120,
      spread: 80,
      origin: { x: 0.5, y: 0.6 },
      colors,
      startVelocity: 40,
      gravity: 0.8,
      scalar: 1.2,
    });

    setTimeout(() => {
      confetti({
        particleCount: 60,
        spread: 120,
        origin: { x: 0.2, y: 0.5 },
        colors,
        startVelocity: 30,
      });
      confetti({
        particleCount: 60,
        spread: 120,
        origin: { x: 0.8, y: 0.5 },
        colors,
        startVelocity: 30,
      });
    }, 200);
  }, [active, festive]);

  if (!active) return null;

  return (
    <div className="fixed inset-0 pointer-events-none z-30 flex items-center justify-center">
      <div className={`${festive ? "holiday-pop" : "animate-scale-in"} text-center px-4`}>
        {festive ? (
          <>
            <p className="font-display text-[40px] leading-none neon-text-gold tracking-[0.08em]">
              DOUBLES!
            </p>
            <p className="sweater-hoho font-display text-[28px] mt-2 tracking-[0.16em]">
              HO HO HO!
            </p>
          </>
        ) : (
          <p className="font-display text-6xl neon-text-gold animate-pulse-neon tracking-widest">
            DOUBLES!
          </p>
        )}
      </div>
    </div>
  );
}
