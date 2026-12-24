import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { cache } from "react";

/**
 * Request-scoped Supabase server client. Wrapped in React `cache()` so the
 * layout and page of one server render share a client instead of building two.
 */
export const createClient = cache(async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Server component — cookies set by middleware
          }
        },
      },
    }
  );
});

/**
 * Signed-in user id for this request, or null.
 *
 * Uses `getClaims()`, which verifies the session JWT locally against the
 * project's cached JWKS (the project signs with ES256). `getUser()` makes a
 * network round trip to Supabase Auth every call; the (app) layout, the page
 * and the middleware each made one per navigation (avg ~90-140 ms, p95 up to
 * ~530 ms each in the edge logs). `cache()` dedupes layout + page to one check.
 *
 * Use `supabase.auth.getUser()` instead where a server-revoked session must be
 * refused immediately (password reset, admin actions).
 */
export const getUserId = cache(async function getUserId(): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error) {
    console.error("[getUserId] getClaims failed", error);
    return null;
  }
  return data?.claims?.sub ?? null;
});
