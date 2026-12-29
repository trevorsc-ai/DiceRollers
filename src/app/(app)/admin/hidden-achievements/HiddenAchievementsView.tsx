"use client";

import { useQuery } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { ArrowLeft, EyeOff } from "lucide-react";
import Link from "next/link";
import {
  fetchHiddenAchievementsAdmin,
  hiddenAchievementsAdminQueryKey,
  type AchievementRow,
} from "@/lib/queries/achievements";
import {
  BAR_NIGHT_NOTE,
  getHiddenUnlockGuide,
} from "@/lib/hiddenAchievementGuide";
import { DiceLoader } from "@/components/loading/DiceLoader";

export default function HiddenAchievementsView() {
  const supabase = createClient();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: hiddenAchievementsAdminQueryKey,
    staleTime: 60_000,
    queryFn: () => fetchHiddenAchievementsAdmin(supabase),
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <DiceLoader size="page" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center px-6 text-center">
        <p className="text-neon-pink text-sm font-medium mb-1">Could not load hidden achievements.</p>
        <p className="text-text-secondary text-xs">
          {error instanceof Error ? error.message : "Refresh and try again."}
        </p>
        <button
          type="button"
          onClick={() => refetch()}
          className="mt-3 font-display text-[11px] tracking-[0.16em] text-neon-pink"
        >
          TRY AGAIN
        </button>
      </div>
    );
  }

  const { achievements, rarityByAchievement, totalUsers } = data;
  const flagged = achievements.filter((a) => (getHiddenUnlockGuide(a.id)?.notes.length ?? 0) > 0 || !getHiddenUnlockGuide(a.id)).length;

  return (
    <div className="min-h-screen bg-background px-4 py-6 pb-24">
      <div className="mb-6">
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 text-text-secondary text-xs mb-4 hover:text-text-primary transition-colors"
        >
          <ArrowLeft className="w-3 h-3" />
          Admin
        </Link>
        <div className="flex items-center gap-2">
          <EyeOff className="w-5 h-5 text-neon-gold shrink-0" />
          <h1 className="font-display text-2xl sm:text-3xl neon-text-gold tracking-[0.12em] sm:tracking-widest">
            HIDDEN ACHIEVEMENTS
          </h1>
        </div>
        <p className="text-text-secondary text-xs mt-1">
          {achievements.length} secret {achievements.length === 1 ? "achievement" : "achievements"} in the catalog.
          Players do not see these until they earn them.
        </p>
      </div>

      <div className="bg-surface rounded-2xl p-4 border border-surface-2 mb-4 space-y-2">
        <p className="text-text-primary text-sm">
          This list is read from the achievements table, filtered to rows marked hidden.
          Unlock rules come from the live save path.
        </p>
        <p className="text-text-secondary text-xs leading-relaxed">{BAR_NIGHT_NOTE}</p>
        <p className="text-text-secondary text-xs leading-relaxed">
          Achievements in this app do not carry points. Rarity is the number of players who have earned each one.
        </p>
        {flagged > 0 && (
          <p className="text-neon-gold text-xs leading-relaxed">
            {flagged} {flagged === 1 ? "entry has" : "entries have"} a note where the catalog text, backfill, or recalc script does not match the live unlock rule.
          </p>
        )}
      </div>

      {achievements.length === 0 ? (
        <div className="bg-surface rounded-2xl p-6 border border-surface-2 text-center">
          <p className="text-text-secondary text-sm">No hidden achievements are in the catalog.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {achievements.map((achievement) => (
            <HiddenAchievementCard
              key={achievement.id}
              achievement={achievement}
              unlockCount={rarityByAchievement[achievement.id] ?? 0}
              totalUsers={totalUsers}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function HiddenAchievementCard({
  achievement: a,
  unlockCount,
  totalUsers,
}: {
  achievement: AchievementRow;
  unlockCount: number;
  totalUsers: number;
}) {
  const guide = getHiddenUnlockGuide(a.id);
  const notes = guide?.notes ?? [];
  const missingGuide = guide === null;

  return (
    <article className="bg-surface rounded-2xl p-4 border border-surface-2 flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <div
          className="w-11 h-11 rounded-lg flex items-center justify-center text-xl shrink-0"
          style={{ background: "rgba(255,214,0,0.12)", border: "1px solid rgba(255,214,0,0.45)" }}
        >
          {a.emoji}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <h2 className="text-text-primary font-semibold text-sm">{a.name}</h2>
            <span className="font-display text-[8px] font-bold tracking-widest text-neon-gold border border-neon-gold/50 rounded px-1 py-0.5 leading-none">
              SECRET
            </span>
          </div>
          <p className="text-text-secondary text-[11px] mt-0.5">
            {a.category_emoji} {a.category_name}
          </p>
        </div>
      </div>

      <div>
        <p className="font-display text-[9px] tracking-[0.16em] text-text-muted mb-1">HOW TO UNLOCK</p>
        <p className="text-text-primary text-xs leading-relaxed">
          {guide?.unlock ?? a.description}
        </p>
      </div>

      <div>
        <p className="font-display text-[9px] tracking-[0.16em] text-text-muted mb-1">PLAYER DESCRIPTION</p>
        <p className="text-text-secondary text-xs leading-relaxed">{a.description}</p>
      </div>

      <div className="flex items-center justify-between gap-2 pt-1 border-t border-surface-2">
        <p className="text-text-secondary text-[11px]">
          {unlockCount} {unlockCount === 1 ? "player has" : "players have"} earned this
          {totalUsers > 0 ? ` (${unlockCount} of ${totalUsers})` : ""}
        </p>
        {a.target_count !== null && (
          <p className="font-display text-[10px] text-text-muted">Target {a.target_count}</p>
        )}
      </div>

      {(missingGuide || notes.length > 0) && (
        <div className="rounded-xl border border-neon-gold/30 bg-neon-gold/5 p-3 space-y-1.5">
          <p className="font-display text-[9px] tracking-[0.16em] text-neon-gold">NOTES</p>
          {missingGuide && (
            <p className="text-text-secondary text-[11px] leading-relaxed">
              This hidden achievement is in the catalog, but the admin guide does not have a writeup for its unlock rule yet. The player description is shown above.
            </p>
          )}
          {notes.map((note) => (
            <p key={note} className="text-text-secondary text-[11px] leading-relaxed">
              {note}
            </p>
          ))}
        </div>
      )}
    </article>
  );
}
