import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * GET /api/health
 *
 * Used by the deployment standard to verify production is healthy after deploy.
 * No auth required — this is a health check, not a data endpoint.
 *
 * Returns 200 { ok: true, db: "up", commit: "<sha>" } on success.
 * Returns 503 { ok: false, db: "down", error: "..." } if Supabase is unreachable.
 */
export async function GET() {
  try {
    const supabase = await createClient();

    // Lightweight real read. The old `rpc("ping")` call hit a function that
    // never existed, so every check logged a 404 and PostgREST answered from
    // its schema cache without touching Postgres. app_flags is one row; anon
    // sees no rows under RLS, which still proves the database answered.
    const { error } = await supabase.from("app_flags").select("key").limit(1);

    if (error) {
      return NextResponse.json(
        {
          ok: false,
          db: "down",
          error: error.message,
        },
        { status: 503 }
      );
    }

    return NextResponse.json({
      ok: true,
      db: "up",
      commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return NextResponse.json(
      {
        ok: false,
        db: "down",
        error: message,
      },
      { status: 503 }
    );
  }
}
