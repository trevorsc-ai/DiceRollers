-- Jackie Lee's Birthday Bash: roll at Jackie Lee's birthday party (hidden, one night only)
INSERT INTO achievements (id, name, emoji, description, category, category_name, category_emoji, target_count, sort_order, hidden)
VALUES (
  'jackie_lee_birthday', 'Jackie Lee''s Birthday Bash', '🎂',
  'I rolled at Jackie Lee''s birthday party',
  'holiday', 'Holidays', '🎁', NULL, 314, TRUE
)
ON CONFLICT (id) DO NOTHING;

-- Backfill: grant to anyone who already rolled on the party night (2026-11-30, adjusted roll date)
INSERT INTO user_achievements (user_id, achievement_id, progress, completed_at, earned_on_roll_id, updated_at)
SELECT DISTINCT ON (user_id)
  user_id, 'jackie_lee_birthday', 1, roll_time, id, NOW()
FROM rolls
WHERE roll_date = '2026-11-30'
ORDER BY user_id, roll_time ASC
ON CONFLICT (user_id, achievement_id) DO NOTHING;
