-- Performance and security follow-up to the Nov 30 2026 timeout spike.
--
-- Measured on the live project (read-only) before this migration was written:
--   * PostgREST logged "Thread killed by timeout manager" through the spike.
--     anon statement_timeout is 3s and authenticated is 8s. During the spike,
--     /rest/v1/roll_likes peaked at 8.1s, punch_card_completions at 8.4s,
--     get_achievement_rarity at 7.5s, and even the one-row app_flags read
--     averaged ~0.9s. The instance was saturated; every request got slower.
--   * pg_stat_statements (since stats reset): get_achievement_rarity mean 105ms
--     / max 3.3s (1,842 calls), get_personal_stats mean 84ms, get_global_stats
--     mean 111ms, get_podium_leaderboard mean 123ms. get_global_stats recomputed
--     achievement rarity once per leaderboard user.
--   * roll_likes has hundreds of thousands of sequential scans and no index on
--     user_id. The feed orders by roll_time with no roll_time index.
--
-- Security notes (see the PR description for the migration-history repair,
-- which must NOT be applied by running this file):
--   * Public aggregate RPCs stay SECURITY DEFINER and executable by anon.
--     Table SELECT policies are authenticated-only, so SECURITY INVOKER would
--     make those RPCs return empty results for the anon key. The app itself
--     calls them with the signed-in user.
--   * get_achievement_tracker stays SECURITY DEFINER because it lists other
--     rollers' in-progress rows, which RLS hides. It now returns empty unless
--     auth.uid() is set.
--   * get_wrapped* and get_admin_dashboard_stats become SECURITY INVOKER.
--     Signed-in users can already read the underlying rows; the admin RPC
--     still raises unless profiles.is_admin is true.
--   * set_app_flag stays SECURITY DEFINER (no UPDATE policy on app_flags) and
--     keeps its is_admin check. anon can no longer call it.
--   * handle_new_user and rls_auto_enable are no longer executable via the API.
--     Triggers do not need EXECUTE.

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------

-- FK lookups and "likes by this user". roll_likes_roll_id_user_id_key only
-- helps filters that lead with roll_id.
CREATE INDEX IF NOT EXISTS roll_likes_user_id_idx
  ON public.roll_likes (user_id);

-- Bottom-nav unseen-likes count filters created_at and joins back to rolls.
CREATE INDEX IF NOT EXISTS roll_likes_created_at_idx
  ON public.roll_likes (created_at DESC);

-- FK advisor: user_achievements.achievement_id. Also the rarity / flair /
-- tracker joins, which previously scanned the (user_id, achievement_id) index
-- from the wrong column.
CREATE INDEX IF NOT EXISTS user_achievements_achievement_id_idx
  ON public.user_achievements (achievement_id);

-- Feed: ORDER BY roll_time DESC LIMIT 50.
CREATE INDEX IF NOT EXISTS rolls_roll_time_idx
  ON public.rolls (roll_time DESC);

-- History and per-user stats: filter user_id, order by roll_time.
CREATE INDEX IF NOT EXISTS rolls_user_id_roll_time_idx
  ON public.rolls (user_id, roll_time DESC);

-- ---------------------------------------------------------------------------
-- Hot read RPCs: one scan instead of a scan per aggregate
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_achievement_rarity()
RETURNS TABLE(achievement_id text, unlock_count bigint, total_users bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH unlocks AS (
    SELECT ua.achievement_id, COUNT(*)::bigint AS unlock_count
    FROM public.user_achievements ua
    WHERE ua.completed_at IS NOT NULL
       OR (ua.achievement_id = 'the_punch_card' AND ua.times_completed > 0)
    GROUP BY ua.achievement_id
  ),
  totals AS (
    SELECT COUNT(*)::bigint AS total_users FROM public.profiles
  )
  SELECT a.id, COALESCE(u.unlock_count, 0)::bigint, t.total_users
  FROM public.achievements a
  CROSS JOIN totals t
  LEFT JOIN unlocks u ON u.achievement_id = a.id;
$$;

CREATE OR REPLACE FUNCTION public.get_global_stats()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH rolls_scan AS MATERIALIZED (
    SELECT
      user_id,
      red_die_number,
      white_die_number,
      red_drink_name,
      white_drink_name,
      is_doubles,
      roll_date
    FROM public.rolls
  ),
  rarity AS MATERIALIZED (
    SELECT ua.achievement_id, COUNT(*)::bigint AS unlock_count
    FROM public.user_achievements ua
    WHERE ua.completed_at IS NOT NULL
       OR (ua.achievement_id = 'the_punch_card' AND ua.times_completed > 0)
    GROUP BY ua.achievement_id
  ),
  flair AS (
    SELECT
      ua.user_id,
      COALESCE(
        jsonb_agg(a.emoji ORDER BY COALESCE(r.unlock_count, 0), a.sort_order),
        '[]'::jsonb
      ) AS flair
    FROM public.user_achievements ua
    JOIN public.achievements a ON a.id = ua.achievement_id
    LEFT JOIN rarity r ON r.achievement_id = a.id
    WHERE ua.completed_at IS NOT NULL
       OR (ua.achievement_id = 'the_punch_card' AND ua.times_completed > 0)
    GROUP BY ua.user_id
  )
  SELECT jsonb_build_object(
    'total_rolls', (SELECT COUNT(*)::int FROM rolls_scan),
    'total_doubles', (SELECT COUNT(*)::int FROM rolls_scan WHERE is_doubles = true),

    'red_die_freq', (
      SELECT jsonb_object_agg(red_die_number, cnt)
      FROM (
        SELECT red_die_number, COUNT(*)::int AS cnt
        FROM rolls_scan
        GROUP BY red_die_number
      ) t
    ),

    'white_die_freq', (
      SELECT jsonb_object_agg(white_die_number, cnt)
      FROM (
        SELECT white_die_number, COUNT(*)::int AS cnt
        FROM rolls_scan
        GROUP BY white_die_number
      ) t
    ),

    'top_beers', (
      SELECT COALESCE(jsonb_agg(row_to_json(t)::jsonb ORDER BY t.count DESC), '[]'::jsonb)
      FROM (
        SELECT red_drink_name AS drink_name, COUNT(*)::int AS count
        FROM rolls_scan
        GROUP BY red_drink_name
        ORDER BY count DESC
        LIMIT 8
      ) t
    ),

    'top_shots', (
      SELECT COALESCE(jsonb_agg(row_to_json(t)::jsonb ORDER BY t.count DESC), '[]'::jsonb)
      FROM (
        SELECT white_drink_name AS drink_name, COUNT(*)::int AS count
        FROM rolls_scan
        GROUP BY white_drink_name
        ORDER BY count DESC
        LIMIT 8
      ) t
    ),

    'day_of_week', (
      SELECT COALESCE(jsonb_agg(row_to_json(t)::jsonb ORDER BY t.day_num), '[]'::jsonb)
      FROM (
        SELECT EXTRACT(DOW FROM roll_date)::int AS day_num, COUNT(*)::int AS count
        FROM rolls_scan
        GROUP BY day_num
      ) t
    ),

    'leaderboard', (
      SELECT COALESCE(jsonb_agg(row_to_json(t)::jsonb ORDER BY t.count DESC), '[]'::jsonb)
      FROM (
        SELECT
          p.username,
          rc.count,
          COALESCE(f.flair, '[]'::jsonb) AS flair
        FROM (
          SELECT user_id, COUNT(*)::int AS count
          FROM rolls_scan
          GROUP BY user_id
        ) rc
        JOIN public.profiles p ON p.id = rc.user_id
        LEFT JOIN flair f ON f.user_id = p.id
        ORDER BY rc.count DESC
        LIMIT 10
      ) t
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.get_personal_stats(target_user_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH mine AS MATERIALIZED (
    SELECT
      red_die_number,
      white_die_number,
      red_drink_name,
      white_drink_name,
      is_doubles,
      roll_date
    FROM public.rolls
    WHERE user_id = target_user_id
  )
  SELECT jsonb_build_object(
    'total_rolls', (SELECT COUNT(*)::int FROM mine),
    'total_doubles', (SELECT COUNT(*)::int FROM mine WHERE is_doubles = true),

    'red_die_freq', (
      SELECT COALESCE(jsonb_object_agg(red_die_number, cnt), '{}'::jsonb)
      FROM (
        SELECT red_die_number, COUNT(*)::int AS cnt
        FROM mine
        GROUP BY red_die_number
      ) t
    ),

    'white_die_freq', (
      SELECT COALESCE(jsonb_object_agg(white_die_number, cnt), '{}'::jsonb)
      FROM (
        SELECT white_die_number, COUNT(*)::int AS cnt
        FROM mine
        GROUP BY white_die_number
      ) t
    ),

    'top_beers', (
      SELECT COALESCE(jsonb_agg(row_to_json(t)::jsonb ORDER BY t.count DESC), '[]'::jsonb)
      FROM (
        SELECT red_drink_name AS drink_name, COUNT(*)::int AS count
        FROM mine
        GROUP BY red_drink_name
        ORDER BY count DESC
        LIMIT 8
      ) t
    ),

    'top_shots', (
      SELECT COALESCE(jsonb_agg(row_to_json(t)::jsonb ORDER BY t.count DESC), '[]'::jsonb)
      FROM (
        SELECT white_drink_name AS drink_name, COUNT(*)::int AS count
        FROM mine
        GROUP BY white_drink_name
        ORDER BY count DESC
        LIMIT 8
      ) t
    ),

    'day_of_week', (
      SELECT COALESCE(jsonb_agg(row_to_json(t)::jsonb ORDER BY t.day_num), '[]'::jsonb)
      FROM (
        SELECT EXTRACT(DOW FROM roll_date)::int AS day_num, COUNT(*)::int AS count
        FROM mine
        GROUP BY day_num
      ) t
    ),

    -- Consecutive most-recent roll_dates ending today (or yesterday).
    'current_streak', (
      WITH ordered_dates AS (
        SELECT DISTINCT roll_date
        FROM mine
        ORDER BY roll_date DESC
        LIMIT 365
      ),
      anchored AS (
        SELECT
          roll_date,
          (CURRENT_DATE - roll_date)::int AS days_back,
          ROW_NUMBER() OVER (ORDER BY roll_date DESC) - 1 AS rn
        FROM ordered_dates
      )
      SELECT COALESCE(COUNT(*)::int, 0)
      FROM anchored
      WHERE days_back = rn
        AND (SELECT MIN(days_back) FROM anchored) <= 1
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.get_user_profile_stats(p_username text)
RETURNS json
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_total_rolls bigint;
  v_doubles_count bigint;
  v_most_rolled_beer text;
  v_most_rolled_shot text;
  v_achievements json;
BEGIN
  SELECT id INTO v_user_id
  FROM public.profiles
  WHERE username = p_username;

  IF v_user_id IS NULL THEN
    RETURN NULL;
  END IF;

  WITH mine AS MATERIALIZED (
    SELECT red_drink_name, white_drink_name, is_doubles
    FROM public.rolls
    WHERE user_id = v_user_id
  )
  SELECT
    (SELECT COUNT(*) FROM mine),
    (SELECT COUNT(*) FROM mine WHERE is_doubles = true),
    (
      SELECT red_drink_name
      FROM mine
      GROUP BY red_drink_name
      ORDER BY COUNT(*) DESC
      LIMIT 1
    ),
    (
      SELECT white_drink_name
      FROM mine
      GROUP BY white_drink_name
      ORDER BY COUNT(*) DESC
      LIMIT 1
    )
  INTO v_total_rolls, v_doubles_count, v_most_rolled_beer, v_most_rolled_shot;

  SELECT json_agg(
    json_build_object('emoji', a.emoji, 'name', a.name)
    ORDER BY COALESCE(rarity.unlock_count, 0), a.sort_order
  )
  INTO v_achievements
  FROM public.user_achievements ua
  JOIN public.achievements a ON ua.achievement_id = a.id
  LEFT JOIN (
    SELECT achievement_id, COUNT(*) AS unlock_count
    FROM public.user_achievements
    WHERE completed_at IS NOT NULL
       OR (achievement_id = 'the_punch_card' AND times_completed > 0)
    GROUP BY achievement_id
  ) rarity ON rarity.achievement_id = a.id
  WHERE ua.user_id = v_user_id
    AND (
      ua.completed_at IS NOT NULL
      OR (ua.achievement_id = 'the_punch_card' AND ua.times_completed > 0)
    );

  RETURN json_build_object(
    'username', p_username,
    'total_rolls', v_total_rolls,
    'doubles_count', v_doubles_count,
    'doubles_pct', CASE
      WHEN v_total_rolls > 0
      THEN ROUND((v_doubles_count::numeric / v_total_rolls) * 100, 1)
      ELSE 0
    END,
    'most_rolled_beer', v_most_rolled_beer,
    'most_rolled_shot', v_most_rolled_shot,
    'achievements', COALESCE(v_achievements, '[]'::json)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_podium_leaderboard()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH earned AS (
    SELECT ua.user_id, a.sort_order
    FROM public.user_achievements ua
    JOIN public.achievements a ON a.id = ua.achievement_id
    WHERE ua.completed_at IS NOT NULL
       OR (ua.achievement_id = 'the_punch_card' AND ua.times_completed > 0)
  ),
  earned_agg AS (
    SELECT
      user_id,
      COALESCE(jsonb_agg(sort_order ORDER BY sort_order), '[]'::jsonb) AS earned_sort_orders
    FROM earned
    GROUP BY user_id
  ),
  roll_counts AS (
    SELECT user_id, COUNT(*)::int AS roll_count
    FROM public.rolls
    GROUP BY user_id
  )
  SELECT jsonb_build_object(
    'total_rollers', (SELECT COUNT(*)::int FROM roll_counts),
    'achievements', (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'id', a.id,
            'emoji', a.emoji,
            'name', a.name,
            'sort_order', a.sort_order
          ) ORDER BY a.sort_order
        ),
        '[]'::jsonb
      )
      FROM public.achievements a
    ),
    'rollers', (
      SELECT COALESCE(jsonb_agg(row_to_json(u)::jsonb ORDER BY u.rolls DESC), '[]'::jsonb)
      FROM (
        SELECT
          p.id AS user_id,
          p.username,
          r.roll_count AS rolls,
          COALESCE(ea.earned_sort_orders, '[]'::jsonb) AS earned_sort_orders
        FROM (
          SELECT user_id, roll_count
          FROM roll_counts
          ORDER BY roll_count DESC
          LIMIT 8
        ) r
        JOIN public.profiles p ON p.id = r.user_id
        LEFT JOIN earned_agg ea ON ea.user_id = p.id
        ORDER BY r.roll_count DESC
      ) u
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.get_full_leaderboard()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH earned AS (
    SELECT ua.user_id, a.sort_order
    FROM public.user_achievements ua
    JOIN public.achievements a ON a.id = ua.achievement_id
    WHERE ua.completed_at IS NOT NULL
       OR (ua.achievement_id = 'the_punch_card' AND ua.times_completed > 0)
  ),
  earned_agg AS (
    SELECT
      user_id,
      COALESCE(jsonb_agg(sort_order ORDER BY sort_order), '[]'::jsonb) AS earned_sort_orders
    FROM earned
    GROUP BY user_id
  ),
  roll_counts AS (
    SELECT user_id, COUNT(*)::int AS roll_count
    FROM public.rolls
    GROUP BY user_id
  )
  SELECT jsonb_build_object(
    'achievements', (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'id', a.id,
            'emoji', a.emoji,
            'name', a.name,
            'sort_order', a.sort_order
          ) ORDER BY a.sort_order
        ),
        '[]'::jsonb
      )
      FROM public.achievements a
    ),
    'rollers', (
      SELECT COALESCE(jsonb_agg(row_to_json(u)::jsonb ORDER BY u.rolls DESC), '[]'::jsonb)
      FROM (
        SELECT
          p.id AS user_id,
          p.username,
          r.roll_count AS rolls,
          COALESCE(ea.earned_sort_orders, '[]'::jsonb) AS earned_sort_orders
        FROM roll_counts r
        JOIN public.profiles p ON p.id = r.user_id
        LEFT JOIN earned_agg ea ON ea.user_id = p.id
        ORDER BY r.roll_count DESC
      ) u
    )
  );
$$;

-- One pass over the in-progress rows the tracker displays. Empty unless the
-- caller is signed in (auth.uid() is null for the anon key and service_role).
CREATE OR REPLACE FUNCTION public.get_achievement_tracker()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH rows AS MATERIALIZED (
    SELECT
      ua.user_id,
      p.username,
      ua.achievement_id,
      ua.progress,
      ua.completed_at,
      ua.progress_detail,
      ua.updated_at
    FROM public.user_achievements ua
    JOIN public.profiles p ON p.id = ua.user_id
    WHERE (SELECT auth.uid()) IS NOT NULL
      AND ua.progress > 0
      AND ua.achievement_id IN (
        'around_the_world',
        'double_trouble',
        'malort_advent_calendar',
        'the_punch_card',
        'twinsies'
      )
  )
  SELECT jsonb_build_object(
    'around_the_world', (
      SELECT COALESCE(jsonb_agg(t ORDER BY t.progress DESC, t.updated_at ASC), '[]'::jsonb)
      FROM (
        SELECT
          user_id,
          username,
          progress,
          completed_at,
          COALESCE(progress_detail->'combos', '[]'::jsonb) AS combos,
          updated_at
        FROM rows
        WHERE achievement_id = 'around_the_world'
        ORDER BY progress DESC, updated_at ASC
        LIMIT 5
      ) t
    ),
    'double_trouble', (
      SELECT COALESCE(jsonb_agg(t ORDER BY t.rolls_away ASC, t.progress DESC), '[]'::jsonb)
      FROM (
        SELECT
          user_id,
          username,
          progress,
          (8 - progress) AS rolls_away,
          COALESCE(progress_detail->'numbers', '[]'::jsonb) AS numbers
        FROM rows
        WHERE achievement_id = 'double_trouble'
          AND completed_at IS NULL
        ORDER BY (8 - progress) ASC, progress DESC
        LIMIT 25
      ) t
    ),
    'malort_advent_calendar', (
      SELECT COALESCE(jsonb_agg(t ORDER BY t.rolls_away ASC, t.progress DESC), '[]'::jsonb)
      FROM (
        SELECT
          user_id,
          username,
          progress,
          (25 - progress) AS rolls_away
        FROM rows
        WHERE achievement_id = 'malort_advent_calendar'
          AND completed_at IS NULL
        ORDER BY (25 - progress) ASC, progress DESC
        LIMIT 25
      ) t
    ),
    'the_punch_card', (
      SELECT COALESCE(jsonb_agg(t ORDER BY t.rolls_away ASC, t.progress DESC), '[]'::jsonb)
      FROM (
        SELECT
          user_id,
          username,
          progress,
          GREATEST(
            8 - jsonb_array_length(COALESCE(progress_detail->'red', '[]'::jsonb)),
            8 - jsonb_array_length(COALESCE(progress_detail->'white', '[]'::jsonb))
          ) AS rolls_away,
          COALESCE(progress_detail->'red', '[]'::jsonb) AS red,
          COALESCE(progress_detail->'white', '[]'::jsonb) AS white
        FROM rows
        WHERE achievement_id = 'the_punch_card'
          AND completed_at IS NULL
        ORDER BY
          GREATEST(
            8 - jsonb_array_length(COALESCE(progress_detail->'red', '[]'::jsonb)),
            8 - jsonb_array_length(COALESCE(progress_detail->'white', '[]'::jsonb))
          ) ASC,
          progress DESC
        LIMIT 25
      ) t
    ),
    'twinsies', (
      SELECT COALESCE(jsonb_agg(t ORDER BY t.progress DESC, t.updated_at ASC), '[]'::jsonb)
      FROM (
        SELECT user_id, username, progress, updated_at
        FROM rows
        WHERE achievement_id = 'twinsies'
        ORDER BY progress DESC, updated_at ASC
        LIMIT 10
      ) t
    )
  );
$$;

-- ---------------------------------------------------------------------------
-- search_path on functions the linter flagged and we did not replace
-- ---------------------------------------------------------------------------

ALTER FUNCTION public.get_punch_card_club() SET search_path = public;
ALTER FUNCTION public.handle_new_user() SET search_path = public;
ALTER FUNCTION public.update_updated_at() SET search_path = public;

-- Signed-in users can already read rolls, profiles, and likes. Invoker applies
-- those policies instead of bypassing them. Admin stats still refuse non-admins
-- via the is_admin check inside the function.
ALTER FUNCTION public.get_admin_dashboard_stats() SECURITY INVOKER;
ALTER FUNCTION public.get_wrapped(uuid, date, date) SECURITY INVOKER;
ALTER FUNCTION public.get_wrapped_global(date, date, integer) SECURITY INVOKER;
ALTER FUNCTION public.get_wrapped_pour(uuid, date, date) SECURITY INVOKER;

-- ---------------------------------------------------------------------------
-- EXECUTE grants. Default PUBLIC execute is what made these RPCs anonymous API.
-- ---------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_updated_at() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_admin_dashboard_stats() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_dashboard_stats() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.set_app_flag(text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_app_flag(text, boolean) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.set_halloween_menu(boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_halloween_menu(boolean) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_achievement_tracker() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_achievement_tracker() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_wrapped(uuid, date, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_wrapped(uuid, date, date) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_wrapped_global(date, date, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_wrapped_global(date, date, integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_wrapped_pour(uuid, date, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_wrapped_pour(uuid, date, date) TO authenticated, service_role;

-- Public aggregate RPCs. Kept callable by anon on purpose: see header.
DO $$
DECLARE
  fn text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'public.get_achievement_rarity()',
    'public.get_full_leaderboard()',
    'public.get_global_stats()',
    'public.get_personal_stats(uuid)',
    'public.get_podium_leaderboard()',
    'public.get_punch_card_club()',
    'public.get_user_profile_stats(text)'
  ]
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO anon, authenticated, service_role', fn);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- RLS: evaluate auth.uid() once, and stop stacking permissive policies
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE
  TO public
  USING ((SELECT auth.uid()) = id)
  WITH CHECK ((SELECT auth.uid()) = id);

DROP POLICY IF EXISTS menu_items_admin_insert ON public.menu_items;
CREATE POLICY menu_items_admin_insert ON public.menu_items
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = (SELECT auth.uid())
        AND profiles.is_admin = true
    )
  );

DROP POLICY IF EXISTS menu_items_admin_update ON public.menu_items;
CREATE POLICY menu_items_admin_update ON public.menu_items
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = (SELECT auth.uid())
        AND profiles.is_admin = true
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = (SELECT auth.uid())
        AND profiles.is_admin = true
    )
  );

DROP POLICY IF EXISTS menu_items_admin_delete ON public.menu_items;
CREATE POLICY menu_items_admin_delete ON public.menu_items
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = (SELECT auth.uid())
        AND profiles.is_admin = true
    )
  );

DROP POLICY IF EXISTS rolls_insert_own ON public.rolls;
CREATE POLICY rolls_insert_own ON public.rolls
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS roll_likes_insert ON public.roll_likes;
CREATE POLICY roll_likes_insert ON public.roll_likes
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS roll_likes_delete ON public.roll_likes;
CREATE POLICY roll_likes_delete ON public.roll_likes
  FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- service_role has BYPASSRLS, so these "service role manages" policies never
-- granted it anything. They did force every SELECT to evaluate a second
-- (or third) permissive policy. Completed rows stay world-readable; a signed-in
-- user still sees their own in-progress rows.
DROP POLICY IF EXISTS "Service role manages punch_card_completions" ON public.punch_card_completions;

DROP POLICY IF EXISTS "Service role manages user_achievements" ON public.user_achievements;
DROP POLICY IF EXISTS "Anyone can view completed user_achievements" ON public.user_achievements;
DROP POLICY IF EXISTS "Users can view own user_achievements" ON public.user_achievements;
CREATE POLICY user_achievements_select ON public.user_achievements
  FOR SELECT
  TO public
  USING (
    completed_at IS NOT NULL
    OR (SELECT auth.uid()) = user_id
  );

-- ---------------------------------------------------------------------------
-- Views. Default owner-rights views bypass RLS, and anon was granted SELECT,
-- so rolls_with_twins / rolls_with_flags exposed every roll to the anon key.
-- Invoker checks the underlying table policies (authenticated can still read).
-- ---------------------------------------------------------------------------

ALTER VIEW public.rolls_with_twins SET (security_invoker = true);
ALTER VIEW public.rolls_with_flags SET (security_invoker = true);
