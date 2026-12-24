-- 100th gong: the 100th different person to earn `ring_gong` (their first roll)
-- wins one free roll. Awarded once, ever.
--
-- The winner is picked in the database, not the app: a trigger sees every
-- ring_gong insert, and an advisory lock makes simultaneous first rolls count
-- one at a time, so there can't be two winners or none.

CREATE TABLE IF NOT EXISTS public.gong_milestones (
  milestone   integer PRIMARY KEY,
  -- SET NULL, not CASCADE: if the winner deletes their account the row stays,
  -- so the prize can't be won a second time.
  user_id     uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  awarded_at  timestamptz NOT NULL DEFAULT now(),
  redeemed_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_gong_milestones_user ON public.gong_milestones(user_id);

ALTER TABLE public.gong_milestones ENABLE ROW LEVEL SECURITY;

-- Read your own pass; admins read all. No write policies: rows are written only
-- by the trigger and by redeem_gong_pass().
DROP POLICY IF EXISTS "gong_milestones_select" ON public.gong_milestones;
CREATE POLICY "gong_milestones_select" ON public.gong_milestones
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = (SELECT auth.uid()) AND profiles.is_admin = true
    )
  );

REVOKE ALL ON public.gong_milestones FROM anon, authenticated;
GRANT SELECT ON public.gong_milestones TO authenticated;
GRANT ALL ON public.gong_milestones TO service_role;

CREATE OR REPLACE FUNCTION public.award_gong_milestone()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM gong_milestones WHERE milestone = 100) THEN
    RETURN NULL;
  END IF;

  -- Held until commit. The count below runs after the lock is granted, so it
  -- includes any first roll that got in ahead of this one.
  PERFORM pg_advisory_xact_lock(hashtext('gong_milestone'));

  -- >= rather than =, so if an award is ever missed the next first roll gets it.
  IF (SELECT count(*) FROM user_achievements
      WHERE achievement_id = 'ring_gong' AND completed_at IS NOT NULL) >= 100 THEN
    INSERT INTO gong_milestones (milestone, user_id)
    VALUES (100, NEW.user_id)
    ON CONFLICT (milestone) DO NOTHING;
  END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  -- Never let the prize break saving someone's achievements.
  RAISE WARNING 'award_gong_milestone failed for %: %', NEW.user_id, SQLERRM;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.award_gong_milestone() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_award_gong_milestone ON public.user_achievements;
CREATE TRIGGER trg_award_gong_milestone
  AFTER INSERT ON public.user_achievements
  FOR EACH ROW
  WHEN (NEW.achievement_id = 'ring_gong' AND NEW.completed_at IS NOT NULL)
  EXECUTE FUNCTION public.award_gong_milestone();

-- If the 100th person got in before this migration ran, the prize is theirs.
INSERT INTO public.gong_milestones (milestone, user_id)
SELECT 100, user_id
FROM public.user_achievements
WHERE achievement_id = 'ring_gong' AND completed_at IS NOT NULL
ORDER BY completed_at, id
OFFSET 99 LIMIT 1
ON CONFLICT (milestone) DO NOTHING;

-- Redeem the caller's own pass. Repeat calls keep the first redemption time.
CREATE OR REPLACE FUNCTION public.redeem_gong_pass()
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result timestamptz;
BEGIN
  UPDATE gong_milestones
  SET redeemed_at = COALESCE(redeemed_at, now())
  WHERE user_id = auth.uid()
  RETURNING redeemed_at INTO result;

  IF result IS NULL THEN
    RAISE EXCEPTION 'No gong pass for this account';
  END IF;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.redeem_gong_pass() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_gong_pass() TO authenticated, service_role;
