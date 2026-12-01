"use client";

import { useState } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import UserProfileModal from "@/components/UserProfileModal";
import { Dice6 } from "lucide-react";
import { formatRelativeTime } from "@/lib/format";
import { useDailyDoubleLogos } from "@/hooks/useDailyDoubleLogos";
import { useScrollSentinel } from "@/hooks/useScrollSentinel";
import { RollCard } from "@/components/roll/RollCard";
import { WrappedBanner } from "@/components/WrappedBanner";
import AchievementTrackerView from "./AchievementTrackerView";
import { fetchFeedPage, type FeedRoll, type RollsPage } from "@/lib/queries/rolls";
import { useCurrentUserId } from "@/components/layout/CurrentUser";

export default function FeedPage() {
  const supabase = createClient();
  const queryClient = useQueryClient();
  const dailyDoubleLogo = useDailyDoubleLogos();

  const [selectedUser, setSelectedUser] = useState<string | null>(null);
  const [tab, setTab] = useState<"feed" | "tracker">("feed");

  const myUserId = useCurrentUserId();

  // Include myUserId in the key so the `likedByMe` flag rebuilds per signed-in
  // user (and so the cache doesn't bleed between sessions).
  const feedQueryKey = ["feed", myUserId] as const;

  const {
    data,
    isLoading,
    isError,
    refetch,
    isFetchingNextPage: loadingMore,
    hasNextPage,
    fetchNextPage,
  } = useInfiniteQuery({
    queryKey: feedQueryKey,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => fetchFeedPage(supabase, myUserId, pageParam),
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    // A bar-night tab switch was refetching the whole feed (plus likes,
    // achievements, and twins) every 10s. A minute is enough.
    staleTime: 60_000,
  });

  const loading = isLoading;

  const rolls: FeedRoll[] = data?.pages.flatMap((p) => p.items) ?? [];

  const sentinelRef = useScrollSentinel(() => {
    if (hasNextPage && !loadingMore) fetchNextPage();
  });

  type ToggleLikeVars = { rollId: number; likedByMe: boolean };
  const toggleLike = useMutation<void, Error, ToggleLikeVars, { previous: InfiniteData<RollsPage<FeedRoll>> | undefined }>({
    mutationFn: async ({ rollId, likedByMe }) => {
      if (!myUserId) throw new Error("Not signed in");
      const result = likedByMe
        ? await supabase.from("roll_likes").delete().eq("roll_id", rollId).eq("user_id", myUserId)
        : await supabase.from("roll_likes").insert({ roll_id: rollId, user_id: myUserId });
      if (result.error) throw result.error;
    },
    // Optimistically flip the like in the cache; rolled back automatically on
    // error via the previous snapshot we return from onMutate.
    onMutate: async ({ rollId, likedByMe }) => {
      await queryClient.cancelQueries({ queryKey: feedQueryKey });
      const previous = queryClient.getQueryData<InfiniteData<RollsPage<FeedRoll>>>(feedQueryKey);
      queryClient.setQueryData<InfiniteData<RollsPage<FeedRoll>>>(feedQueryKey, (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          pages: prev.pages.map((page) => ({
            ...page,
            items: page.items.map((r) =>
              r.id === rollId
                ? {
                    ...r,
                    likedByMe: !likedByMe,
                    likeCount: likedByMe ? r.likeCount - 1 : r.likeCount + 1,
                  }
                : r
            ),
          })),
        };
      });
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(feedQueryKey, ctx.previous);
    },
  });

  return (
    <div className="min-h-screen bg-background">
      <div className="flex items-center justify-between px-5 pt-5 pb-3.5 shrink-0">
        <div className="w-8" />
        <div className="text-center">
          <h1 className="neon-title font-display text-[38px] tracking-[0.32em] leading-none">FEED</h1>
          <p className="font-display text-[11px] tracking-[0.14em] text-text-muted mt-1">
            WHAT&apos;S ROLLING AT JACKIE LEE&apos;S
          </p>
        </div>
        <div className="w-8" />
      </div>

      <div
        role="tablist"
        aria-label="Feed sections"
        className="mx-[18px] mb-3 flex rounded-full bg-surface border border-surface-2 p-0.5"
      >
        {(["feed", "tracker"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`flex-1 rounded-full py-2 font-display text-[11px] tracking-[0.18em] transition-colors ${
              tab === t ? "bg-neon-pink text-background" : "text-text-secondary"
            }`}
          >
            {t === "feed" ? "FEED" : "TRACKER"}
          </button>
        ))}
      </div>

      <div className="px-[18px] pb-[84px]">
        {tab === "tracker" ? (
          <AchievementTrackerView myUserId={myUserId} onUserClick={setSelectedUser} />
        ) : (
          <>
          <div className="mb-3 empty:hidden">
            <WrappedBanner />
          </div>
          {loading ? (
            <div className="text-center text-text-secondary py-12">Loading...</div>
          ) : isError && rolls.length === 0 ? (
            <div className="text-center py-12 text-text-secondary">
              <p>Couldn&apos;t load the feed.</p>
              <button
                type="button"
                onClick={() => refetch()}
                className="mt-3 font-display text-[11px] tracking-[0.16em] text-neon-pink"
              >
                TRY AGAIN
              </button>
            </div>
          ) : rolls.length === 0 ? (
            <div className="text-center py-12 text-text-secondary">
              <p className="text-5xl mb-4">🎲</p>
              <p>No rolls yet.</p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {rolls.map((roll) => (
                <FeedCard
                  key={roll.id}
                  roll={roll}
                  onToggleLike={(rollId, likedByMe) => toggleLike.mutate({ rollId, likedByMe })}
                  onUserClick={setSelectedUser}
                  dailyDoubleLogo={dailyDoubleLogo}
                />
              ))}
              <div ref={sentinelRef} className="h-1" aria-hidden />
              {loadingMore && (
                <div className="text-center text-text-secondary py-4 font-display text-[11px] tracking-[0.18em]">
                  LOADING MORE…
                </div>
              )}
              {!hasNextPage && !loadingMore && rolls.length > 0 && (
                <div className="text-center text-text-muted py-6 font-display text-[10px] tracking-[0.22em]">
                  · END OF THE LINE ·
                </div>
              )}
            </div>
          )}
          </>
        )}
      </div>

      {selectedUser && (
        <UserProfileModal username={selectedUser} onClose={() => setSelectedUser(null)} />
      )}
    </div>
  );
}

function FeedCard({
  roll,
  onToggleLike,
  onUserClick,
  dailyDoubleLogo,
}: {
  roll: FeedRoll;
  onToggleLike: (id: number, likedByMe: boolean) => void;
  onUserClick: (username: string) => void;
  dailyDoubleLogo: ReturnType<typeof useDailyDoubleLogos>;
}) {
  const [bouncing, setBouncing] = useState(false);

  function handleLike() {
    setBouncing(true);
    setTimeout(() => setBouncing(false), 400);
    onToggleLike(roll.id, roll.likedByMe);
  }

  const timeAgo = formatRelativeTime(roll.roll_time);
  const timestamp = new Date(roll.roll_time).toLocaleString("en-US", {
    month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true,
  });

  return (
    <RollCard
      roll={roll}
      dailyDoubleLogo={dailyDoubleLogo}
      header={
        <div>
          <button
            onClick={() => onUserClick(roll.username)}
            className="text-text-primary text-[13px] font-semibold hover:text-neon-pink transition-colors"
          >
            {roll.username}
          </button>
          <p className="font-display text-[10px] tracking-[0.08em] text-text-muted mt-0.5">
            {timeAgo} · {timestamp}
          </p>
        </div>
      }
      footer={
        <div className="flex items-center gap-1.5 pt-2 mt-2.5 border-t border-surface-2">
          <button
            onClick={handleLike}
            className="flex items-center gap-1.5 transition-all"
            style={{
              color: roll.likedByMe ? "#FF2D55" : "#555",
              transform: bouncing ? "scale(1.25)" : "scale(1)",
              transition: "transform 0.18s, color 0.15s",
            }}
          >
            <Dice6 className="w-4 h-4" strokeWidth={roll.likedByMe ? 2.5 : 1.5} />
            <span className="font-display text-[11px]">{roll.likeCount}</span>
          </button>
        </div>
      }
    />
  );
}
