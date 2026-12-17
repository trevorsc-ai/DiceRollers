"use client";

import { useState } from "react";
import { Dice6, Gift } from "lucide-react";
import { useHolidayTheme } from "@/hooks/useHolidayTheme";

/** Feed like control. Gift box while Ugly Sweater Party is on, die otherwise. */
export function RollLikeButton({
  likedByMe,
  likeCount,
  onClick,
}: {
  likedByMe: boolean;
  likeCount: number;
  onClick: () => void;
}) {
  const festive = useHolidayTheme();
  const [bouncing, setBouncing] = useState(false);

  function handleLike() {
    const reduceMotion =
      festive && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduceMotion) {
      setBouncing(true);
      setTimeout(() => setBouncing(false), 400);
    }
    onClick();
  }

  const color = festive
    ? likedByMe
      ? "#E0B23A"
      : "#CDBBA9"
    : likedByMe
      ? "#FF2D55"
      : "#555";

  return (
    <button
      onClick={handleLike}
      className={`flex items-center gap-1.5 transition-all${festive ? " like-pop" : ""}`}
      style={{
        color,
        transform: bouncing ? "scale(1.25)" : "scale(1)",
        transition: "transform 0.18s, color 0.15s",
      }}
    >
      {festive ? (
        <Gift className="w-4 h-4" strokeWidth={likedByMe ? 2.5 : 1.5} />
      ) : (
        <Dice6 className="w-4 h-4" strokeWidth={likedByMe ? 2.5 : 1.5} />
      )}
      <span className="font-display text-[11px]">{likeCount}</span>
    </button>
  );
}
