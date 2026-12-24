import type { SupabaseClient } from "@supabase/supabase-js";
import { ACHIEVEMENT_IDS } from "@/lib/achievementIds";

/** Which gong wins the free roll. Must match migration 083. */
export const GONG_MILESTONE = 100;

export interface GongPass {
  username: string;
  redeemedAt: string | null;
}

interface MilestoneRow {
  redeemed_at: string | null;
  profiles: { username: string } | null;
}

export const gongPassQueryKey = (userId: string) => ["gongPass", userId] as const;

/** The caller's free-roll pass, or null for everyone but the 100th roller. */
export async function fetchGongPass(supabase: SupabaseClient, userId: string): Promise<GongPass | null> {
  const { data, error } = await supabase
    .from("gong_milestones")
    .select("redeemed_at, profiles(username)")
    .eq("milestone", GONG_MILESTONE)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    console.error("[fetchGongPass] failed", { userId, error });
    throw error;
  }
  if (!data) return null;
  const row = data as unknown as MilestoneRow;
  return { username: row.profiles?.username ?? "", redeemedAt: row.redeemed_at };
}

/** Marks the caller's pass used. Returns when it was (first) redeemed. */
export async function redeemGongPass(supabase: SupabaseClient): Promise<string> {
  const { data, error } = await supabase.rpc("redeem_gong_pass");
  if (error) {
    console.error("[redeemGongPass] failed", error);
    throw error;
  }
  return data as string;
}

export const gongStatusQueryKey = ["gongStatus"] as const;

export interface GongStatus {
  count: number;
  awardedAt: string | null;
  winner: string | null;
  redeemedAt: string | null;
}

/** Admin view: how close the gong is, who won, and whether they've used it. */
export async function fetchGongStatus(supabase: SupabaseClient): Promise<GongStatus> {
  const [gongs, milestone] = await Promise.all([
    supabase
      .from("user_achievements")
      .select("id", { count: "exact", head: true })
      .eq("achievement_id", ACHIEVEMENT_IDS.RING_GONG)
      .not("completed_at", "is", null),
    supabase
      .from("gong_milestones")
      .select("awarded_at, redeemed_at, profiles(username)")
      .eq("milestone", GONG_MILESTONE)
      .maybeSingle(),
  ]);
  const error = gongs.error ?? milestone.error;
  if (error) {
    console.error("[fetchGongStatus] failed", error);
    throw error;
  }
  const row = milestone.data as unknown as (MilestoneRow & { awarded_at: string }) | null;
  return {
    count: gongs.count ?? 0,
    awardedAt: row?.awarded_at ?? null,
    winner: row?.profiles?.username ?? null,
    redeemedAt: row?.redeemed_at ?? null,
  };
}
