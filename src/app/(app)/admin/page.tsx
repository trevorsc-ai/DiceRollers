"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { Shield, List, TrendingUp, GraduationCap, EyeOff } from "lucide-react";
import Link from "next/link";
import { appFlagQueryKey, fetchAppFlag } from "@/lib/queries/stats";
import { activeMenuQueryKey, fetchActiveMenu, isHalloweenMenu } from "@/lib/queries/menu";
import { GONG_MILESTONE, fetchGongStatus, gongStatusQueryKey } from "@/lib/queries/gong";
import { wrappedYear } from "@/lib/wrapped";
import { DiceLoader } from "@/components/loading/DiceLoader";

interface UserRow {
  id: string;
  username: string;
  is_admin: boolean;
  created_at: string;
}

const ADMIN_USERS_KEY = ["adminUsers"] as const;

export default function AdminPage() {
  const supabase = createClient();
  const queryClient = useQueryClient();

  // Admin gating happens server-side in /admin/layout.tsx — anyone reaching
  // this page is an admin.
  const { data: users = [], isLoading } = useQuery({
    queryKey: ADMIN_USERS_KEY,
    staleTime: 30_000,
    queryFn: async (): Promise<UserRow[]> => {
      const { data } = await supabase
        .from("profiles")
        .select("id, username, is_admin, created_at")
        .order("created_at");
      return (data as UserRow[]) ?? [];
    },
  });

  const toggleAdmin = useMutation({
    mutationFn: async ({ userId, currentValue }: { userId: string; currentValue: boolean }) => {
      const { error } = await supabase
        .from("profiles")
        .update({ is_admin: !currentValue })
        .eq("id", userId);
      if (error) throw error;
      return { userId, newValue: !currentValue };
    },
    // Optimistic update — the row flips instantly; if the request fails we
    // restore the previous list.
    onMutate: async ({ userId, currentValue }) => {
      await queryClient.cancelQueries({ queryKey: ADMIN_USERS_KEY });
      const previous = queryClient.getQueryData<UserRow[]>(ADMIN_USERS_KEY);
      queryClient.setQueryData<UserRow[]>(ADMIN_USERS_KEY, (prev) =>
        (prev ?? []).map((u) => (u.id === userId ? { ...u, is_admin: !currentValue } : u))
      );
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(ADMIN_USERS_KEY, ctx.previous);
    },
  });

  const { data: wrappedLive = false } = useQuery({
    queryKey: appFlagQueryKey("wrapped_live"),
    queryFn: () => fetchAppFlag(supabase, "wrapped_live"),
  });

  // Not optimistic on purpose (same as the Halloween menu): this releases
  // Wrapped to every roller, so the switch only flips once the DB confirms.
  const toggleWrapped = useMutation({
    mutationFn: async (enabled: boolean) => {
      const { error } = await supabase.rpc("set_app_flag", { flag_key: "wrapped_live", flag_enabled: enabled });
      if (error) throw error;
    },
    onError: (err) => {
      console.error("set_app_flag(wrapped_live) failed", err);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: appFlagQueryKey("wrapped_live") }),
  });

  const { data: gong, error: gongError } = useQuery({
    queryKey: gongStatusQueryKey,
    queryFn: () => fetchGongStatus(supabase),
  });

  const { data: holidayOn = false } = useQuery({
    queryKey: appFlagQueryKey("holiday_theme"),
    queryFn: () => fetchAppFlag(supabase, "holiday_theme"),
  });

  const { data: activeMenu = [] } = useQuery({
    queryKey: activeMenuQueryKey(),
    queryFn: () => fetchActiveMenu(supabase),
    staleTime: 60_000,
  });
  const halloweenOn = isHalloweenMenu(activeMenu);

  // Same as Wrapped: the switch flips only after the database confirms it.
  const toggleHoliday = useMutation({
    mutationFn: async (enabled: boolean) => {
      const { error } = await supabase.rpc("set_app_flag", {
        flag_key: "holiday_theme",
        flag_enabled: enabled,
      });
      if (error) throw error;
    },
    onError: (err) => {
      console.error("set_app_flag(holiday_theme) failed", err);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: appFlagQueryKey("holiday_theme") }),
  });

  function handleToggleHoliday() {
    const enabling = !holidayOn;
    const message = enabling
      ? "Turn on Ugly Sweater Party for everyone? Holiday lights and festive copy. The drink menu and Daily Double stay as they are."
      : "Turn off Ugly Sweater Party? Everyone goes back to the regular look.";
    if (confirm(message)) toggleHoliday.mutate(enabling);
  }

  function handleToggleWrapped() {
    const enabling = !wrappedLive;
    const message = enabling
      ? "Release Wrapped to everyone? A banner shows up on Stats and Feed."
      : "Hide Wrapped again? Only admins will be able to open it.";
    if (confirm(message)) toggleWrapped.mutate(enabling);
  }

  const [resetState, setResetState] = useState<{
    userId: string | null;
    newPassword: string;
    error: string | null;
    success: boolean;
  }>({ userId: null, newPassword: "", error: null, success: false });

  const resetPassword = useMutation({
    mutationFn: async ({ userId, newPassword }: { userId: string; newPassword: string }) => {
      const res = await fetch("/api/admin/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed");
      return data;
    },
    onSuccess: () => {
      setResetState((s) => ({ ...s, success: true, error: null }));
      setTimeout(() => setResetState({ userId: null, newPassword: "", error: null, success: false }), 1500);
    },
    onError: (err: Error) => {
      setResetState((s) => ({ ...s, error: err.message }));
    },
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <DiceLoader size="page" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background px-4 py-6">
      {/* Reset Password Modal */}
      {resetState.userId && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 px-4">
          <div className="bg-surface rounded-2xl p-6 border border-surface-2 w-full max-w-sm">
            <h2 className="font-display text-xl text-text-primary tracking-widest mb-1">RESET PASSWORD</h2>
            <p className="text-text-secondary text-xs mb-4">
              for <span className="text-text-primary">{users.find((u) => u.id === resetState.userId)?.username}</span>
            </p>
            <input
              type="password"
              value={resetState.newPassword}
              onChange={(e) => setResetState((s) => ({ ...s, newPassword: e.target.value, error: null }))}
              placeholder="New password (min 6 chars)"
              minLength={6}
              className="w-full bg-surface-2 border border-surface-2 rounded-lg px-4 py-3 text-text-primary placeholder-text-secondary focus:outline-none focus:border-neon-pink transition-colors mb-3"
            />
            {resetState.error && <p className="text-neon-pink text-xs mb-3">{resetState.error}</p>}
            {resetState.success && <p className="text-neon-green text-xs mb-3">Password updated!</p>}
            <div className="flex gap-2">
              <button
                onClick={() => setResetState({ userId: null, newPassword: "", error: null, success: false })}
                className="flex-1 py-2 rounded-lg border border-surface-2 text-text-secondary text-sm hover:text-text-primary transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  if (resetState.userId && resetState.newPassword.length >= 6) {
                    resetPassword.mutate({ userId: resetState.userId, newPassword: resetState.newPassword });
                  }
                }}
                disabled={resetPassword.isPending || resetState.newPassword.length < 6}
                className="flex-1 py-2 rounded-lg bg-neon-pink text-white text-sm font-medium hover:opacity-90 transition-all disabled:opacity-50"
              >
                {resetPassword.isPending ? "..." : "Reset"}
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="text-center mb-6">
        <div className="flex items-center justify-center gap-2 mb-1">
          <Shield className="w-6 h-6 text-neon-pink" />
          <h1 className="font-display text-4xl neon-text-pink tracking-widest">ADMIN</h1>
        </div>
        <p className="text-text-secondary text-xs">{users.length} registered users</p>
      </div>

      <div className="space-y-3 mb-6">
        <Link
          href="/admin/users"
          className="flex items-center gap-3 bg-surface rounded-2xl p-4 border border-surface-2 hover:border-neon-green/40 transition-colors"
        >
          <TrendingUp className="w-5 h-5 text-neon-green" />
          <div>
            <p className="text-text-primary font-medium">User Dashboard</p>
            <p className="text-text-secondary text-xs">Active users, signups, and growth stats</p>
          </div>
        </Link>
        <Link
          href="/admin/menu"
          className="flex items-center gap-3 bg-surface rounded-2xl p-4 border border-surface-2 hover:border-neon-pink/40 transition-colors"
        >
          <List className="w-5 h-5 text-neon-pink" />
          <div>
            <p className="text-text-primary font-medium">Manage Menu</p>
            <p className="text-text-secondary text-xs">Edit drink names and logos</p>
          </div>
        </Link>
        <Link
          href="/admin/hidden-achievements"
          className="flex items-center gap-3 bg-surface rounded-2xl p-4 border border-surface-2 hover:border-neon-gold/40 transition-colors"
        >
          <EyeOff className="w-5 h-5 text-neon-gold" />
          <div>
            <p className="text-text-primary font-medium">Hidden Achievements</p>
            <p className="text-text-secondary text-xs">Secret unlocks, rules, and how many players have earned each one</p>
          </div>
        </Link>
        <div
          className="bg-surface rounded-2xl p-4 border flex items-center justify-between gap-3"
          style={{ borderColor: wrappedLive ? "#FFD600" : "#252525" }}
        >
          <div className="min-w-0">
            <p className="text-text-primary font-medium">🎁 Wrapped {wrappedYear()}</p>
            <p className="text-text-secondary text-xs">
              {wrappedLive ? "LIVE for everyone." : "Hidden. Only admins can open it."}{" "}
              <Link href="/wrapped" className="text-neon-gold underline">
                Preview
              </Link>
            </p>
            {toggleWrapped.error && (
              <p className="text-neon-pink text-xs mt-1">Couldn&apos;t switch Wrapped: {toggleWrapped.error.message}</p>
            )}
          </div>
          <button
            role="switch"
            aria-checked={wrappedLive}
            aria-label="Release Wrapped"
            onClick={handleToggleWrapped}
            disabled={toggleWrapped.isPending}
            className="relative shrink-0 w-14 h-8 rounded-full border transition-colors disabled:opacity-50"
            style={{
              background: wrappedLive ? "#FFD600" : "#181818",
              borderColor: wrappedLive ? "#FFD600" : "#2A2A2A",
            }}
          >
            <span
              className="absolute top-1 w-6 h-6 rounded-full bg-white transition-all"
              style={{ left: wrappedLive ? "calc(100% - 1.75rem)" : "0.25rem" }}
            />
          </button>
        </div>
        <div
          className="rounded-2xl p-4 flex items-center justify-between gap-3 bg-surface"
          style={
            holidayOn
              ? {
                  border: "4px solid transparent",
                  background:
                    "linear-gradient(#1A1A1A,#1A1A1A) padding-box, repeating-linear-gradient(90deg,#D62839 0 8px,#F1E6DA 8px 12px,#1FA363 12px 20px,#F1E6DA 20px 24px) border-box",
                }
              : { border: "1px solid #252525" }
          }
        >
          <div className="min-w-0">
            <p className="text-text-primary font-medium">🎄 Ugly Sweater Party</p>
            <p className="text-text-secondary text-xs">
              {holidayOn
                ? "ON. Lights and festive copy for everyone. Drinks and Daily Double stay put."
                : "OFF. Regular look."}
            </p>
            {halloweenOn && (
              <p className="text-[11px] mt-1" style={{ color: "#FF7A00" }}>
                Halloween menu is on. It keeps the Roll page until you turn Halloween off.
              </p>
            )}
            {toggleHoliday.error && (
              <p className="text-neon-pink text-xs mt-1">
                Couldn&apos;t switch Ugly Sweater Party: {toggleHoliday.error.message}
              </p>
            )}
          </div>
          <button
            role="switch"
            aria-checked={holidayOn}
            aria-label="Ugly Sweater Party"
            onClick={handleToggleHoliday}
            disabled={toggleHoliday.isPending}
            className="relative shrink-0 w-14 h-8 rounded-full border transition-colors disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD600]"
            style={{
              background: holidayOn ? "#D62839" : "#181818",
              borderColor: holidayOn ? "#D62839" : "#2A2A2A",
            }}
          >
            <span
              className="absolute top-1 w-6 h-6 rounded-full bg-white transition-all"
              style={{ left: holidayOn ? "calc(100% - 1.75rem)" : "0.25rem" }}
            />
          </button>
        </div>
        <div
          className="bg-surface rounded-2xl p-4 border"
          style={{ borderColor: gong?.awardedAt && !gong.redeemedAt ? "#FFD600" : "#252525" }}
        >
          <p className="text-text-primary font-medium">🔔 100th Gong</p>
          <p className="text-text-secondary text-xs">
            {gongError
              ? "Couldn't load the gong count."
              : !gong
                ? "Loading..."
                : !gong.awardedAt
                  ? `${gong.count} of ${GONG_MILESTONE} rollers have hit the gong. The ${GONG_MILESTONE}th gets a free roll.`
                  : `${gong.winner ?? "A deleted account"} won ${new Date(gong.awardedAt).toLocaleString()}. ${
                      gong.redeemedAt
                        ? `Free roll redeemed ${new Date(gong.redeemedAt).toLocaleString()}.`
                        : "Free roll not redeemed yet."
                    }`}
          </p>
        </div>
        <Link
          href="/learn"
          className="flex items-center gap-3 bg-surface rounded-2xl p-4 border border-surface-2 hover:border-neon-pink/40 transition-colors"
        >
          <GraduationCap className="w-5 h-5 text-neon-pink" />
          <div>
            <p className="text-text-primary font-medium">Learn</p>
            <p className="text-text-secondary text-xs">Interactive walkthrough of this app&apos;s code</p>
          </div>
        </Link>
      </div>

      <div className="space-y-3">
        {users.map((u) => (
          <div key={u.id} className="bg-surface rounded-2xl p-4 border border-surface-2">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-text-primary font-medium">{u.username}</p>
                <p className="text-text-secondary text-xs mt-0.5">
                  Joined {new Date(u.created_at).toLocaleDateString()}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {u.is_admin && (
                  <span className="bg-neon-pink/20 border border-neon-pink text-neon-pink text-xs px-2 py-0.5 rounded-full">
                    ADMIN
                  </span>
                )}
                <button
                  onClick={() => setResetState({ userId: u.id, newPassword: "", error: null, success: false })}
                  className="px-3 py-1 rounded-lg text-xs border border-surface-2 text-text-secondary hover:border-neon-gold/40 hover:text-neon-gold transition-colors"
                >
                  Reset PW
                </button>
                <button
                  onClick={() => toggleAdmin.mutate({ userId: u.id, currentValue: u.is_admin })}
                  disabled={toggleAdmin.isPending}
                  className={`px-3 py-1 rounded-lg text-xs border transition-colors ${
                    u.is_admin
                      ? "border-neon-pink/40 text-neon-pink hover:bg-neon-pink/10"
                      : "border-surface-2 text-text-secondary hover:border-neon-pink/40 hover:text-neon-pink"
                  }`}
                >
                  {u.is_admin ? "Revoke Admin" : "Make Admin"}
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
