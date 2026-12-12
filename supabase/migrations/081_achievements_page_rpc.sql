-- One round trip for the Achievements page.
--
-- Measured Dec 12 2026 (read-only, live project):
--   * The page fired four PostgREST requests (achievements catalog, the
--     roller's user_achievements, get_achievement_rarity, punch card history).
--     Each query runs in 1-5 ms inside Postgres, but at the API gateway the
--     same requests averaged 500-850 ms with a p95 of 1.7-3.1 s, because each
--     request pays its own connection/JWT/role setup and the four arrive
--     together after the instance has been idle.
--   * Collapsing them into one call removes three of those round trips.
--
-- SECURITY INVOKER: every table read here is already readable by the signed-in
-- user under RLS, so results match the four separate reads exactly.
-- get_achievement_rarity stays SECURITY DEFINER (it counts every roller) and
-- is called from inside this function as before.
-- The app keeps the old four-request path as a fallback until this is applied.

CREATE OR REPLACE FUNCTION public.get_achievements_page(p_user uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'achievements', COALESCE((
      SELECT jsonb_agg(to_jsonb(a) ORDER BY a.sort_order)
      FROM public.achievements a
    ), '[]'::jsonb),
    'progress', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'achievement_id', ua.achievement_id,
        'progress', ua.progress,
        'progress_detail', ua.progress_detail,
        'completed_at', ua.completed_at,
        'times_completed', ua.times_completed,
        'cycle_roll_count', ua.cycle_roll_count
      ))
      FROM public.user_achievements ua
      WHERE ua.user_id = p_user
    ), '[]'::jsonb),
    'rarity', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'achievement_id', r.achievement_id,
        'unlock_count', r.unlock_count
      ))
      FROM public.get_achievement_rarity() r
    ), '[]'::jsonb),
    'punch', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'completion_number', pc.completion_number,
        'rolls_to_complete', pc.rolls_to_complete
      ) ORDER BY pc.completion_number DESC)
      FROM public.punch_card_completions pc
      WHERE pc.user_id = p_user
    ), '[]'::jsonb)
  );
$$;

REVOKE ALL ON FUNCTION public.get_achievements_page(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_achievements_page(uuid) TO authenticated;
