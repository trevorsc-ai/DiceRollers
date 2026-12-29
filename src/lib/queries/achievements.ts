import type { SupabaseClient } from "@supabase/supabase-js";
import type { TwinsiesEvent } from "@/lib/twinsies";

export interface AchievementRow {
  id: string;
  name: string;
  emoji: string;
  description: string;
  category: string;
  category_name: string;
  category_emoji: string;
  target_count: number | null;
  sort_order: number;
  hidden: boolean;
}

export interface UserAchievementRow {
  achievement_id: string;
  progress: number;
  progress_detail: {
    red?: number[];
    white?: number[];
    numbers?: number[];
    combos?: string[];
    credited_events?: TwinsiesEvent[];
  } | null;
  completed_at: string | null;
  times_completed?: number;
  cycle_roll_count?: number;
}

export interface PunchCardInstance {
  n: number;
  rolls: number | null;
}

export interface AchievementWithProgress extends AchievementRow {
  progress: number;
  progress_detail: UserAchievementRow["progress_detail"];
  completed_at: string | null;
  times_completed: number;
  cycle_roll_count: number;
  punch_card_history?: PunchCardInstance[];
}

export interface AchievementsPageData {
  achievements: AchievementWithProgress[];
  rarityByAchievement: Record<string, number>;
}

export interface HiddenAchievementsAdminData {
  achievements: AchievementRow[];
  rarityByAchievement: Record<string, number>;
  totalUsers: number;
}

/** Query key for the achievements page — keep stable across client + server. */
export const achievementsPageQueryKey = (userId: string) =>
  ["achievementsPage", userId] as const;

/** Admin catalog of hidden achievements. Keep stable across client + server. */
export const hiddenAchievementsAdminQueryKey = ["adminHiddenAchievements"] as const;

/**
 * Loads the achievements catalog joined with the user's progress, rarity
 * counts, and punch-card history. Used by both the client `useQuery` and
 * the server prefetch on the achievements page.
 *
 * Returns a plain object (no Maps) so the result can be safely dehydrated
 * for server-to-client hydration.
 */
// Set once this runtime learns migration 081 is missing, so it stops paying an
// extra round trip per load before falling back.
let achievementsPageRpcMissing = false;

export async function fetchAchievementsPage(
  supabase: SupabaseClient,
  userId: string
): Promise<AchievementsPageData> {
  if (achievementsPageRpcMissing) return fetchAchievementsPageSeparately(supabase, userId);
  // One round trip (migration 081). Each of the four reads below costs ~1-5 ms
  // in Postgres but 0.5-3 s at the API gateway when they arrive together, so
  // the single RPC is the fast path.
  const { data: bundle, error: bundleError } = await supabase.rpc("get_achievements_page", {
    p_user: userId,
  });
  if (!bundleError && bundle) {
    const b = bundle as {
      achievements: AchievementRow[];
      progress: UserAchievementRow[];
      rarity: { achievement_id: string; unlock_count: number | string }[];
      punch: { completion_number: number; rolls_to_complete: number | null }[];
    };
    return buildAchievementsPage(b.achievements, b.progress, b.rarity, b.punch);
  }
  // PGRST202 = function not in the schema cache yet (migration 081 not
  // applied). Anything else is a real failure worth logging, but the page can
  // still load from the separate reads.
  if (bundleError?.code === "PGRST202") {
    achievementsPageRpcMissing = true;
  } else if (bundleError) {
    console.error("[fetchAchievementsPage] get_achievements_page failed, using separate reads", {
      userId,
      error: bundleError,
    });
  }
  return fetchAchievementsPageSeparately(supabase, userId);
}

async function fetchAchievementsPageSeparately(
  supabase: SupabaseClient,
  userId: string
): Promise<AchievementsPageData> {
  const [achievementsRes, progressRes, rarityRes, punchRes] = await Promise.all([
    supabase.from("achievements").select("*").order("sort_order"),
    supabase
      .from("user_achievements")
      .select("achievement_id, progress, progress_detail, completed_at, times_completed, cycle_roll_count")
      .eq("user_id", userId),
    supabase.rpc("get_achievement_rarity"),
    supabase
      .from("punch_card_completions")
      .select("completion_number, rolls_to_complete")
      .eq("user_id", userId)
      .order("completion_number", { ascending: false }),
  ]);

  if (achievementsRes.error || progressRes.error || rarityRes.error || punchRes.error) {
    console.error("[fetchAchievementsPage] failed to load achievements", {
      userId,
      achievements: achievementsRes.error,
      progress: progressRes.error,
      rarity: rarityRes.error,
      punch: punchRes.error,
    });
    throw achievementsRes.error ?? progressRes.error ?? rarityRes.error ?? punchRes.error;
  }

  return buildAchievementsPage(
    achievementsRes.data as AchievementRow[] | null,
    progressRes.data as UserAchievementRow[] | null,
    rarityRes.data as { achievement_id: string; unlock_count: number | string }[] | null,
    punchRes.data as { completion_number: number; rolls_to_complete: number | null }[] | null
  );
}

function buildAchievementsPage(
  allAchievements: AchievementRow[] | null,
  userProgress: UserAchievementRow[] | null,
  rarityData: { achievement_id: string; unlock_count: number | string }[] | null,
  punchHistory: { completion_number: number; rolls_to_complete: number | null }[] | null
): AchievementsPageData {
  if (!allAchievements) return { achievements: [], rarityByAchievement: {} };

  const progressMap = new Map<string, UserAchievementRow>(
    ((userProgress ?? []) as UserAchievementRow[]).map((ua) => [ua.achievement_id, ua])
  );

  const rarityByAchievement: Record<string, number> = {};
  for (const r of (rarityData ?? []) as { achievement_id: string; unlock_count: number | string }[]) {
    rarityByAchievement[r.achievement_id] = Number(r.unlock_count);
  }

  const punchCardHistory: PunchCardInstance[] = (
    (punchHistory ?? []) as { completion_number: number; rolls_to_complete: number | null }[]
  ).map((row) => ({
    n: row.completion_number,
    rolls: row.rolls_to_complete ?? null,
  }));

  const achievements: AchievementWithProgress[] = (allAchievements as AchievementRow[]).map((a) => {
    const ua = progressMap.get(a.id);
    return {
      ...a,
      progress: ua?.progress ?? 0,
      progress_detail: ua?.progress_detail ?? null,
      completed_at: ua?.completed_at ?? null,
      times_completed: ua?.times_completed ?? 0,
      cycle_roll_count: ua?.cycle_roll_count ?? 0,
      punch_card_history: a.id === "the_punch_card" ? punchCardHistory : undefined,
    };
  });

  return { achievements, rarityByAchievement };
}

/**
 * Loads every achievement marked hidden, plus unlock counts.
 * Used by the admin hidden achievements page. Catalog rows come from the
 * `achievements` table so newly seeded hidden rows show up without a UI edit.
 */
export async function fetchHiddenAchievementsAdmin(
  supabase: SupabaseClient
): Promise<HiddenAchievementsAdminData> {
  const [achievementsRes, rarityRes] = await Promise.all([
    supabase.from("achievements").select("*").eq("hidden", true).order("sort_order"),
    supabase.rpc("get_achievement_rarity"),
  ]);

  if (achievementsRes.error || rarityRes.error) {
    console.error("[fetchHiddenAchievementsAdmin] failed to load hidden achievements", {
      achievements: achievementsRes.error,
      rarity: rarityRes.error,
    });
    throw achievementsRes.error ?? rarityRes.error;
  }

  const rarityByAchievement: Record<string, number> = {};
  let totalUsers = 0;
  for (const r of (rarityRes.data ?? []) as {
    achievement_id: string;
    unlock_count: number | string;
    total_users?: number | string;
  }[]) {
    rarityByAchievement[r.achievement_id] = Number(r.unlock_count);
    if (r.total_users !== undefined) totalUsers = Number(r.total_users);
  }

  const achievements = ((achievementsRes.data as AchievementRow[] | null) ?? []).slice().sort((a, b) => {
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    return a.id.localeCompare(b.id);
  });

  return { achievements, rarityByAchievement, totalUsers };
}

// ---------------------------------------------------------------------------
// Achievement Tracker (feed "Tracker" tab)
// ---------------------------------------------------------------------------

export interface TrackerAroundTheWorldRow {
  user_id: string;
  username: string;
  progress: number;
  completed_at: string | null;
  combos: string[];
}

export interface TrackerNearRow {
  user_id: string;
  username: string;
  progress: number;
  rolls_away: number;
  numbers?: number[];
  red?: number[];
  white?: number[];
}

export interface TrackerNearSection {
  rows: TrackerNearRow[];
  /** True when nobody is within 2 rolls, so the closest few are shown instead. */
  isFallback: boolean;
}

export interface TrackerTwinsiesRow {
  user_id: string;
  username: string;
  progress: number;
}

export interface AchievementTrackerData {
  aroundTheWorld: TrackerAroundTheWorldRow[];
  doubleTrouble: TrackerNearSection;
  malortAdventCalendar: TrackerNearSection;
  punchCard: TrackerNearSection;
  twinsies: TrackerTwinsiesRow[];
}

export const achievementTrackerQueryKey = ["achievementTracker"] as const;

interface RawTrackerNearRow {
  user_id: string;
  username: string;
  progress: number | string;
  rolls_away: number | string;
  numbers?: (number | string)[] | null;
  red?: (number | string)[] | null;
  white?: (number | string)[] | null;
}

interface RawTrackerPayload {
  around_the_world?: (Omit<TrackerAroundTheWorldRow, "progress"> & {
    progress: number | string;
  })[];
  double_trouble?: RawTrackerNearRow[];
  malort_advent_calendar?: RawTrackerNearRow[];
  the_punch_card?: RawTrackerNearRow[];
  twinsies?: (Omit<TrackerTwinsiesRow, "progress"> & { progress: number | string })[];
}

const toNumbers = (arr: (number | string)[] | null | undefined): number[] =>
  (arr ?? []).map(Number);

/** Rows within 2 rolls of completing; if none, fall back to the closest 3. */
function toNearSection(rows: TrackerNearRow[]): TrackerNearSection {
  const within = rows.filter((r) => r.rolls_away <= 2);
  return within.length
    ? { rows: within, isFallback: false }
    : { rows: rows.slice(0, 3), isFallback: true };
}

/**
 * Punch Card: all rows 1 roll away, topped up with 2-away rows to 5 total; else closest 3.
 */
function toPunchCardSection(rows: TrackerNearRow[]): TrackerNearSection {
  const one = rows.filter((r) => r.rolls_away === 1);
  const picked =
    one.length < 5
      ? [...one, ...rows.filter((r) => r.rolls_away === 2).slice(0, 5 - one.length)]
      : one;
  return picked.length
    ? { rows: picked, isFallback: false }
    : { rows: rows.slice(0, 3), isFallback: true };
}

/**
 * Loads the Achievement Tracker via the SECURITY DEFINER `get_achievement_tracker`
 * RPC (RLS hides other users' in-progress rows). Returns a plain object so it
 * can be dehydrated for server prefetch.
 */
export async function fetchAchievementTracker(
  supabase: SupabaseClient
): Promise<AchievementTrackerData> {
  const { data, error } = await supabase.rpc("get_achievement_tracker");
  if (error) {
    console.error("[fetchAchievementTracker] failed to load tracker", error);
    throw error;
  }

  const raw = (data ?? {}) as RawTrackerPayload;

  const mapNear = (rows: RawTrackerNearRow[] | undefined): TrackerNearRow[] =>
    (rows ?? []).map((r) => ({
      user_id: r.user_id,
      username: r.username,
      progress: Number(r.progress),
      rolls_away: Number(r.rolls_away),
      ...(r.numbers ? { numbers: toNumbers(r.numbers) } : {}),
      ...(r.red ? { red: toNumbers(r.red) } : {}),
      ...(r.white ? { white: toNumbers(r.white) } : {}),
    }));

  return {
    aroundTheWorld: (raw.around_the_world ?? []).map((r) => ({
      user_id: r.user_id,
      username: r.username,
      progress: Number(r.progress),
      completed_at: r.completed_at ?? null,
      combos: r.combos ?? [],
    })),
    doubleTrouble: toNearSection(mapNear(raw.double_trouble)),
    malortAdventCalendar: toNearSection(mapNear(raw.malort_advent_calendar)),
    punchCard: toPunchCardSection(mapNear(raw.the_punch_card)),
    // The RPC returns 10 twinsies rows (sorted by progress desc); the UI shows the top 5.
    twinsies: (raw.twinsies ?? [])
      .map((r) => ({
        user_id: r.user_id,
        username: r.username,
        progress: Number(r.progress),
      }))
      .slice(0, 5),
  };
}
