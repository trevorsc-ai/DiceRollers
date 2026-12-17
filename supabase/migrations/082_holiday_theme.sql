-- Ugly Sweater Party theme flag.
--
-- Visual only. Does not change the drink menu, Daily Double, or /api/rolls.
-- An admin flips it from /admin with the existing set_app_flag RPC
-- (admin check, no UPDATE policy on app_flags).
--
-- Default off. Until this row exists, the app reads the flag as off, and
-- set_app_flag raises "Unknown app flag" if someone tries to toggle it.
-- Apply this migration before turning the theme on.
--
-- Idempotent: safe to re-run in the Supabase SQL Editor.

INSERT INTO public.app_flags (key, enabled)
VALUES ('holiday_theme', false)
ON CONFLICT (key) DO NOTHING;
