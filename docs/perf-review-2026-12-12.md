# Performance review, Dec 12 2026

Scope: every page and server path in the app, with extra attention on Achievements. All measurements were read-only against the live Supabase project (DiceRoller, us-east-1) and Vercel project (dice-rollers, iad1).

## Short version

The database is not what makes the app feel slow. The data is tiny (963 rolls, 1,346 user_achievements rows, 112 profiles, 16 MB total) and every app query and RPC runs in 1 to 15 ms once warm. What costs time is the number of network round trips per screen, and the tail latency each one carries at the Supabase API gateway. A one-row `app_flags` read averaged 450 to 650 ms at the gateway in the last 24 hours, with a p95 of 1.7 to 3 s, while the same query takes under 1 ms in Postgres.

So the fixes are about making fewer calls, not faster SQL: stop calling Supabase Auth over the network on every navigation, collapse multi-request pages into one RPC, and show a loading shell immediately so taps never feel dead.

## What was measured

Supabase edge logs, last 24 hours, PostgREST and Auth origin time:

| Request | Calls | Avg | p95 |
|---|---|---|---|
| `GET /auth/v1/user` from middleware | 192 | 140 ms | 532 ms |
| `GET /auth/v1/user` from server pages | 65 | 90 ms | 240 ms |
| `/rest/v1/achievements` (server) | 13 | 534 ms | 1.7 s |
| `/rest/v1/rpc/get_achievement_rarity` (server) | 10 | 636 ms | 1.8 s |
| `/rest/v1/punch_card_completions` (server) | 10 | 618 ms | 1.8 s |
| Same four from a phone (Brave) | 7 each | 850 ms | 3.0 s |
| `/rest/v1/user_achievements` (roll save) | 44 | 321 ms | 1.2 s |

Hourly REST p50 sat between 40 and 150 ms, but p95 regularly hit 1.2 to 3.7 s, and the worst hours were the quiet ones (for example 5 requests at 13:00 UTC averaging 2 s). That pattern points at connection setup after idle rather than slow SQL: PostgREST and the pooler drop idle connections, and a burst of four parallel requests after a lull pays for four fresh connections.

Inside Postgres (EXPLAIN ANALYZE and repeated timing in one session):

| Function | Warm time |
|---|---|
| `get_achievement_rarity` | 4.5 ms |
| `get_achievement_tracker` | 3.9 ms |
| `get_punch_card_club` | 4.2 ms |
| `get_podium_leaderboard` | 15 ms |
| `get_global_stats` | 5.4 ms warm; 90 ms on a cold call, of which 36 ms was planning |

`pg_stat_statements` since March agrees: the heaviest app entries are `get_global_stats` (mean 111 ms, 822 calls) and `get_podium_leaderboard` (mean 122 ms, 604 calls), and those means are dominated by cold planning. Everything else at the top of that list is Supabase's own tooling (Studio's timezone and extension queries, backups, Auth session reads).

Advisors: performance shows only one unused index (`roll_likes_user_id_idx`, harmless on a 106-row table). Security shows the SECURITY DEFINER functions that PR #46 intentionally kept public, plus leaked-password protection being off (an Auth dashboard toggle).

Vercel: functions run in iad1, next to the Supabase region, so there is no cross-region hop. First-load JS is 165 to 186 kB per page (admin users page 284 kB because of charts), which is reasonable and not a priority.

## Findings and fixes

### 1. Three network auth checks per navigation (fixed in this PR)

Middleware, the `(app)` layout, and the page each called `supabase.auth.getUser()`, which is a round trip to Supabase Auth every time. The project already signs sessions with ES256 (asymmetric keys, visible in the edge logs), so `getClaims()` can verify the JWT locally against a cached JWKS and skip the network. Supabase and Vercel's own Next.js template moved to `getClaims()` for this reason.

Change: a request-scoped `getUserId()` helper in `src/lib/supabase/server.ts` wraps `getClaims()` in React `cache()`, so the layout and page share one check. Middleware, the layout, the Achievements, Stats, History and Wrapped pages, the admin layout and the roll-save API now use it. Expected saving is roughly 300 ms on an average navigation and over a second on a bad one.

Trade-off: a locally verified token is trusted until it expires (one hour by default), so a session revoked on the server is not refused instantly. Password reset, handle change and the twinsies reconcile route keep `getUser()` for that reason.

### 2. No loading shell, so taps felt dead (fixed in this PR)

There was no `loading.tsx` anywhere. In Next.js 14 that means a tab tap keeps showing the old screen until the new page's server render finishes. A single `src/app/(app)/loading.tsx` now paints a skeleton instantly while the page streams in, and the bottom nav stays put.

### 3. Achievements page made four API calls (fixed in this PR, needs migration 081)

The page fetched the catalog, the roller's progress, rarity, and punch-card history as four requests. Migration `081_achievements_page_rpc.sql` adds `get_achievements_page(p_user)`, which returns all four in one JSON payload (about 33 KB for the busiest roller). It is SECURITY INVOKER, so RLS behaves exactly as before. The client tries the RPC first and falls back to the old four calls if the function is missing, so merge order cannot break the page.

### 4. Feed is client-only with a request waterfall (recommended next)

The feed is a pure client page. It loads 50 rolls with likes and profiles, then makes two more requests for achievements and twins on those rolls. That is two sequential round trips after the JavaScript loads, plus no server prefetch. A `get_feed_page(cursor)` RPC returning rolls with likes, achievement pills and twin partners would cut it to one request, and a server `page.tsx` prefetching the first page would make the first paint instant like History.

### 5. Global stats tab makes three RPCs (recommended next)

The All Rollers tab calls `get_global_stats`, `get_punch_card_club` and `get_podium_leaderboard` together. These are the same for everyone and only change when someone rolls. Two options: one combined RPC, or caching the payload on the server for about a minute with `unstable_cache` and revalidating from `/api/rolls`. Converting `get_global_stats` from `LANGUAGE sql` to `plpgsql` would also let Postgres reuse its plan between calls on the same connection, which removes most of the cold 90 ms.

### 6. Client-side auth waterfalls and uncached fetches (partly fixed in this PR)

The full leaderboard waited on a browser `auth.getUser()` network call before it even started its RPC, inside a `useEffect` with no caching. It now uses `useQuery` with the user id from the server layout, so it starts at once and reopens from cache. Settings did the same `getUser()` before reading the profile and now uses the layout's user id too. `UserProfileModal.tsx` still fetches in `useEffect`, so reopening a profile refetches every time; moving it to `useQuery` is a small follow-up.

### 7. Roll save path (reviewed, fine)

PR #47 cut roll save to two bulk reads plus batched writes, which is the right shape. With `getClaims()` the save no longer waits on an Auth round trip either.

## Review of PRs #46 and #47

These two merged Dec 1 (co-authored by an agent on `cursor/*` branches). #46 added migration 080: missing indexes on `roll_likes`, `user_achievements.achievement_id` and the feed and history sort keys, single-scan rewrites of the rarity, stats and leaderboard RPCs, RLS initplan fixes, and EXECUTE revokes on trigger and admin functions. It is applied in production. #47 reduced roll-save reads, made Feed, History, Stats and Achievements show an error with a retry instead of a silent empty state, and made the likes bubble poll instead of refetching on every focus.

Problems found, none urgent:

- `evaluateAchievements` now reads a roller's whole history with `.limit(10000)`, but PostgREST caps responses at the project's max rows (1,000 by default) and the read is ordered oldest first. Once a roller passes 1,000 rolls, the newest rolls, including the one just saved, would be cut off and counters like Punch Card would be computed from stale data. The busiest roller has 239 rolls today, so this is latent. The fix is to order newest first or paginate.
- The "Thread killed by timeout manager" PostgREST log lines that #46 cited as a spike symptom still appear about 60 times a day. They are harmless: the Warp HTTP server writes them when it closes idle connections (see the Grok handoff below).
- Remote migration history names version 021 `drop_puzzles_table`, while the repo's 021 is `new_achievements`. The rest of 001-080 was repaired on Dec 1 and matches. This one name difference is known and harmless.

## Grok's Dec 12 handoff, assessed

The retired DiceRollers Grok bot left a handoff on Dec 12. Where it overlaps with this review, the two agree, and a few of its points changed this PR.

- Timeout log lines are not failures. Agreed. Grok tied each line to about 60 s after the last request, with zero 5xx responses and zero statement-timeout cancellations in the same window. Monitoring should alert on gateway 5xx and Postgres statement-timeout cancellations instead. The current `claude:dicerollers-daily` prompt already checks runtime errors, advisors and a smoke test, and does not count these lines, so it needs no change.
- Queries are fast and the instance is healthy. Agreed, and this matches the measurements above. Grok concludes that caching aggregates or adding a materialized view would bring no measurable gain. That is right for Postgres time, so the "cache the global stats" idea above drops to low priority. The real cost is round trips at the gateway, which this PR cuts by making fewer requests, not by caching.
- `/api/health` called a `ping` RPC that never existed. Fixed in this PR. The route now does a one-row `app_flags` read, so it really touches Postgres and stops logging a 404 on every check. anon has SELECT on `app_flags` and sees zero rows under RLS, so it returns no error.
- Leaked-password protection is off. This is an Auth dashboard toggle only Travis can flip.
- The remaining SECURITY DEFINER advisor notices are intentional (public leaderboard and stats aggregates). An advisor clean-up plan was never approved, so leave it.
- A Supabase compute upgrade would quiet the idle-connection lines and might trim tail latency. It's optional and Travis's call; try this PR's fewer-round-trips approach first.

## Not changed

No index changes are needed; every table fits in a few pages and the planner is right to seq-scan them. Supabase compute size is not visible from here. If tail latency stays high after these fixes, check the instance size and CPU graphs in the Supabase dashboard.
