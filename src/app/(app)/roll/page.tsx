"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import Image from "next/image";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import DiePicker from "@/components/DiePicker";
import DoublesConfetti from "@/components/DoublesConfetti";
import MalortCelebration from "@/components/MalortCelebration";
import HalloweenOverlay from "@/components/HalloweenOverlay";
import AchievementModal from "@/components/AchievementModal";
import { DrinkBadge } from "@/components/roll/DrinkBadge";
import { WrappedBanner } from "@/components/WrappedBanner";
import { Check, Settings } from "lucide-react";
import type { AchievementInfo } from "@/lib/achievements";
import { activeMenuQueryKey, fetchActiveMenu, isHalloweenMenu } from "@/lib/queries/menu";
import { ACHIEVEMENT_IDS } from "@/lib/achievementIds";
import { gongPassQueryKey } from "@/lib/queries/gong";
import { useCurrentUserId } from "@/components/layout/CurrentUser";
import { isMalort as isMalortDrink } from "@/lib/drinks";
import { useHolidayTheme } from "@/hooks/useHolidayTheme";
import { DreidelMark } from "@/components/holiday/HolidayMarks";

interface DrinkDisplay {
  name: string;
  logo: string | null;
}

interface SaveRollInput {
  redDieNumber: number;
  whiteDieNumber: number;
  redDrinkName: string;
  whiteDrinkName: string;
  redDrinkLogo: string | null;
  whiteDrinkLogo: string | null;
  dailyDouble: boolean;
}

interface SaveRollResponse {
  rollId: number;
  newAchievements: AchievementInfo[];
}

export default function RollPage() {
  const supabase = createClient();
  const queryClient = useQueryClient();
  const userId = useCurrentUserId();

  const [redDie, setRedDie] = useState<number | null>(null);
  const [whiteDie, setWhiteDie] = useState<number | null>(null);
  const [saved, setSaved] = useState(false);
  const [dailyDoubleChoice, setDailyDoubleChoice] = useState<boolean | null>(null);
  const [newAchievements, setNewAchievements] = useState<AchievementInfo[]>([]);

  const { data: menu = [], error: menuError } = useQuery({
    queryKey: activeMenuQueryKey(),
    // Short staleTime so an admin flipping the Halloween menu reaches open
    // roll pages within a minute (refetch on focus / remount).
    staleTime: 60_000,
    queryFn: () => fetchActiveMenu(supabase),
  });
  const isHalloween = isHalloweenMenu(menu);
  const holidayOn = useHolidayTheme();
  // Halloween keeps the Roll page. The sweater theme waits it out.
  const sweater = holidayOn && !isHalloween;

  useEffect(() => {
    if (!holidayOn || !isHalloween) return;
    document.documentElement.classList.add("holiday-paused");
    return () => document.documentElement.classList.remove("holiday-paused");
  }, [holidayOn, isHalloween]);

  const saveRoll = useMutation({
    mutationFn: async (input: SaveRollInput): Promise<SaveRollResponse> => {
      const res = await fetch("/api/rolls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error ?? "Save failed. Try again.");
      }
      return res.json();
    },
    onSuccess: ({ newAchievements: earned }) => {
      setSaved(true);
      // First roll ever: check whether it was the 100th gong (GongMilestone).
      if (userId && earned?.some((a) => a.id === ACHIEVEMENT_IDS.RING_GONG)) {
        queryClient.invalidateQueries({ queryKey: gongPassQueryKey(userId) });
      }
      if (earned && earned.length > 0) {
        try {
          const existing = JSON.parse(localStorage.getItem("new_achievements") ?? "[]");
          localStorage.setItem(
            "new_achievements",
            JSON.stringify([...existing, ...earned.map((a) => a.id)])
          );
        } catch (err) {
          console.warn("localStorage failed:", err);
        }
        setNewAchievements(earned);
      }
    },
  });
  const saving = saveRoll.isPending;

  const now = new Date();
  const dateStr = now.toLocaleDateString("en-US", {
    weekday: "short", month: "short", day: "numeric",
  }).toUpperCase();
  const timeStr = now.toLocaleTimeString("en-US", {
    hour: "numeric", minute: "2-digit", hour12: true,
  }).toUpperCase();

  const isDoubles = redDie !== null && whiteDie !== null && redDie === whiteDie;
  const isDouble6s = isDoubles && redDie === 6;
  // No Daily Double (and so no Double-6s rule) while the Halloween menu is on.
  const ddAvailable = !isHalloween && isDoubles && !isDouble6s;

  const getMenuItem = useCallback(
    (color: string, num: number): DrinkDisplay | null => {
      const item = menu.find((m) => m.die_color === color && m.die_number === num);
      if (!item) return null;
      return { name: item.drink_name, logo: item.logo_url };
    },
    [menu]
  );

  const regularRedDrink = redDie !== null ? getMenuItem("red", redDie) : null;
  const regularWhiteDrink = whiteDie !== null ? getMenuItem("white", whiteDie) : null;
  const dailyDoubleBeer = getMenuItem("daily_double", 1);
  const dailyDoubleShot = getMenuItem("daily_double", 2);

  const displayRedDrink =
    ddAvailable && dailyDoubleChoice === true ? dailyDoubleBeer : regularRedDrink;
  const displayWhiteDrink =
    ddAvailable && dailyDoubleChoice === true ? dailyDoubleShot : regularWhiteDrink;
  // Malort follows the drink, not the die (Barrel-Aged Malört is white 1 on Halloween).
  const isMalort = isMalortDrink(displayWhiteDrink?.name);

  useEffect(() => {
    setDailyDoubleChoice(null);
  }, [redDie, whiteDie]);

  function handleSave() {
    if (redDie === null || whiteDie === null) return;
    if (ddAvailable && dailyDoubleChoice === null) return;

    const takingDailyDouble = ddAvailable && dailyDoubleChoice === true;
    const redDrink = takingDailyDouble ? dailyDoubleBeer : regularRedDrink;
    const whiteDrink = takingDailyDouble ? dailyDoubleShot : regularWhiteDrink;
    if (!redDrink || !whiteDrink) return;

    saveRoll.mutate({
      redDieNumber: redDie,
      whiteDieNumber: whiteDie,
      redDrinkName: redDrink.name,
      whiteDrinkName: whiteDrink.name,
      redDrinkLogo: redDrink.logo,
      whiteDrinkLogo: whiteDrink.logo,
      dailyDouble: takingDailyDouble,
    });
  }

  function handleReset() {
    saveRoll.reset();
    setRedDie(null);
    setWhiteDie(null);
    setSaved(false);
    setDailyDoubleChoice(null);
    setNewAchievements([]);
  }

  const canSave =
    redDie !== null &&
    whiteDie !== null &&
    !saving &&
    (!ddAvailable || dailyDoubleChoice !== null);

  return (
    <div className="min-h-screen bg-background">
      <HalloweenOverlay active={isHalloween} />
      {isDoubles && <DoublesConfetti active festive={sweater} />}
      {isMalort && !isDoubles && <MalortCelebration active festive={sweater} />}
      {newAchievements.length > 0 && (
        <AchievementModal achievements={newAchievements} onClose={() => setNewAchievements([])} />
      )}

      {/* Header */}
      <div className="relative z-[1] flex items-center justify-between px-5 pt-5 pb-3.5 shrink-0">
        <div className="w-8" />
        <div className="text-center">
          {isHalloween ? (
            <h1 className="spooky-title font-display text-[30px] tracking-[0.18em] leading-none">SPOOKY ROLL</h1>
          ) : sweater ? (
            <h1 className="sweater-title font-display text-[20px] tracking-[0.04em] leading-none whitespace-nowrap">
              UGLY SWEATER ROLL
            </h1>
          ) : (
            <h1 className="neon-title font-display text-[38px] tracking-[0.32em] leading-none">ROLL</h1>
          )}
          <p className="font-display text-[11px] tracking-[0.14em] text-text-muted mt-1">
            {dateStr} · {timeStr}
          </p>
        </div>
        <Link href="/settings" className="w-8 h-8 bg-surface border border-surface-2 rounded-lg flex items-center justify-center text-text-muted hover:text-text-primary transition-colors">
          <Settings className="w-[15px] h-[15px]" strokeWidth={1.5} />
        </Link>
      </div>

      {/* Scrollable body */}
      <div className="relative z-[1] px-[18px] pb-[84px] flex flex-col gap-3.5">
        {isHalloween && (
          <div
            className="rounded-[14px] border p-2.5 text-center"
            style={{ borderColor: "rgba(168,85,247,0.45)", background: "rgba(168,85,247,0.08)" }}
          >
            <p className="font-display text-sm tracking-[0.2em] neon-text-orange">🎃 HALLOWEEN MENU 🎃</p>
            <p className="text-text-secondary text-[11px] mt-0.5">Spooky shots tonight · No Daily Double</p>
            {holidayOn && (
              <p className="text-[11px] mt-1 text-[#E7D5C6]">
                Ugly Sweater Party is on too. Halloween keeps this page.
              </p>
            )}
          </div>
        )}

        {menuError && (
          <div className="bg-surface border border-neon-pink/40 rounded-[14px] p-3 text-center">
            <p className="text-neon-pink text-xs font-medium">Couldn&apos;t load tonight&apos;s menu</p>
            <p className="text-text-secondary text-[11px] mt-0.5">Refresh the page to try again.</p>
          </div>
        )}

        {/* Dice pickers */}
        <div className="grid grid-cols-2 gap-3">
          <DiePicker color="red" value={redDie} onChange={setRedDie} variant={isHalloween ? "spooky" : sweater ? "sweater" : "default"} />
          <DiePicker color="white" value={whiteDie} onChange={setWhiteDie} variant={isHalloween ? "spooky" : sweater ? "sweater" : "default"} />
        </div>

        {/* Combo card */}
        {(displayRedDrink || displayWhiteDrink) && (
          <div
            className={sweater ? "sweater-combo p-[14px_16px]" : "bg-surface border rounded-[20px] p-[14px_16px]"}
            style={
              sweater
                ? { animation: "flip-in 0.3s ease-out" }
                : {
                    borderColor: isDoubles ? "rgba(255,214,0,0.33)" : isHalloween ? "rgba(168,85,247,0.4)" : "#252525",
                    animation: "flip-in 0.3s ease-out",
                  }
            }
          >
            {sweater && (
              <span className="pointer-events-none absolute right-3 top-3 flex items-center gap-1" aria-hidden>
                <span className="gelt-coin" />
                <span className="gelt-coin gelt-coin-silver" />
                <DreidelMark size={20} />
              </span>
            )}
            <p className={`font-display text-[10px] tracking-[0.22em] text-center mb-3 ${sweater ? "text-[#E7D5C6]" : "text-text-muted"}`}>
              {isHalloween ? "🦇 TONIGHT'S SPOOKY COMBO 🦇" : sweater ? "UGLY SWEATER COMBO" : "TONIGHT'S COMBO"}
            </p>
            <div className="flex items-center justify-around">
              {displayRedDrink && (
                <DrinkBadge
                  size="lg"
                  color="red"
                  name={displayRedDrink.name}
                  logo={displayRedDrink.logo}
                  dieNum={redDie ?? 0}
                />
              )}
              {displayRedDrink && displayWhiteDrink && (
                <div className="text-[#333] text-[22px] shrink-0">+</div>
              )}
              {displayWhiteDrink && (
                <DrinkBadge
                  size="lg"
                  color="white"
                  name={displayWhiteDrink.name}
                  logo={displayWhiteDrink.logo}
                  dieNum={whiteDie ?? 0}
                />
              )}
            </div>

            {/* Daily Double prompt */}
            {isDoubles && !saved && (
              <div className="mt-4 pt-4 border-t border-surface-2">
                <p className={`font-display text-center mb-3 ${sweater ? "text-[15px] tracking-[0.1em] text-[#FFD600]" : "text-base tracking-[0.20em] neon-text-gold"}`} style={sweater ? { textShadow: "0 0 10px rgba(255,214,0,0.55)" } : undefined}>
                  {sweater ? "DOUBLES! HO HO HO!" : "🎲 DOUBLES! 🎲"}
                </p>
                {isHalloween ? (
                  <p className="text-text-secondary text-xs text-center">
                    No Daily Double on Halloween 🎃
                  </p>
                ) : isDouble6s ? (
                  <p className="text-text-secondary text-xs text-center">
                    Double 6s means Mickeys + Malort — no Daily Double for you!
                  </p>
                ) : (
                  dailyDoubleBeer && dailyDoubleShot && (
                    <div className="space-y-2">
                      <p className="text-text-secondary text-xs text-center">
                        Take the Daily Double instead?
                      </p>
                      <p className="text-neon-gold text-xs text-center">
                        {dailyDoubleBeer.name} + {dailyDoubleShot.name}
                      </p>
                      <div className="flex gap-2">
                        <button
                          onClick={() => setDailyDoubleChoice(true)}
                          className={`flex-1 py-2.5 rounded-[18px] font-display text-sm tracking-widest border transition-all ${
                            dailyDoubleChoice === true
                              ? "bg-neon-gold text-background border-neon-gold"
                              : "border-neon-gold/40 text-neon-gold hover:border-neon-gold"
                          }`}
                        >
                          YES — DAILY DOUBLE
                        </button>
                        <button
                          onClick={() => setDailyDoubleChoice(false)}
                          className={`flex-1 py-2.5 rounded-[18px] font-display text-sm tracking-widest border transition-all ${
                            dailyDoubleChoice === false
                              ? "bg-surface-2 text-text-primary border-surface-2"
                              : "border-surface-2 text-text-secondary hover:text-text-primary"
                          }`}
                        >
                          NO — KEEP IT
                        </button>
                      </div>
                    </div>
                  )
                )}
              </div>
            )}

            {/* Malort callout */}
            {isMalort && !isDoubles && (
              <div className="mt-4 pt-4 border-t border-surface-2 text-center">
                {sweater ? (
                  <>
                    <p className="font-display text-[13px] tracking-[0.12em] text-[#7BE0A8]" style={{ textShadow: "0 0 10px rgba(78,209,138,0.55)" }}>
                      LUMP OF COAL INCOMING
                    </p>
                    <p className="text-[11px] text-[#E7D5C6] mt-1">Malört. Santa saw what you rolled.</p>
                  </>
                ) : (
                  <p className="font-display text-sm tracking-[0.18em] neon-text-green">
                    😬 MALORT INCOMING 😬
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* Save / Saved */}
        {!saved ? (
          <>
            <button
              onClick={handleSave}
              disabled={!canSave}
              style={
                sweater
                  ? undefined
                  : isHalloween
                    ? canSave
                      ? { background: "#FF7A00", borderColor: "#FF7A00", boxShadow: "0 0 24px rgba(255,122,0,0.45), 0 0 40px rgba(168,85,247,0.25)" }
                      : { background: "#1A0D00", borderColor: "#2A1500", color: "#FF7A0035" }
                    : canSave
                      ? { boxShadow: "0 0 24px rgba(255,45,85,0.45)" }
                      : { background: "#1A0008", borderColor: "#2A0018" }
              }
              className={
                sweater
                  ? `sweater-save w-full rounded-[18px] font-display ${canSave ? "" : "is-disabled"}`
                  : `w-full py-[18px] rounded-[18px] font-display text-[22px] tracking-[0.28em] border transition-all ${
                      canSave
                        ? "bg-neon-pink border-neon-pink text-white hover:opacity-90 active:scale-95"
                        : "text-[#FF2D5535] cursor-default"
                    }`
              }
            >
              {sweater ? (
                <span className="sweater-save-label">{saving ? "SAVING..." : "🎁 SAVE ROLL"}</span>
              ) : saving ? (
                "SAVING..."
              ) : isHalloween ? (
                "🎃 SAVE ROLL"
              ) : (
                "SAVE ROLL"
              )}
            </button>
            {saveRoll.error && (
              <p className="text-neon-pink text-xs text-center">{saveRoll.error.message}</p>
            )}
          </>
        ) : (
          <div className="space-y-2.5 animate-scale-in">
            <div className="flex items-center justify-center gap-2 neon-text-green">
              <Check className="w-4 h-4" strokeWidth={2.5} />
              <span className="font-display text-[13px] tracking-[0.14em]">ROLL SAVED!</span>
            </div>
            <button
              onClick={handleReset}
              className="w-full py-3.5 bg-surface border border-surface-2 rounded-[18px] font-display text-sm tracking-[0.22em] text-text-secondary hover:text-text-primary transition-colors"
            >
              ROLL AGAIN
            </button>
          </div>
        )}

        {/* Wrapped stays in this slot. Holiday art sits under it. */}
        <div className="empty:hidden mt-1">
          <WrappedBanner />
        </div>
        {sweater && (
          <div className="holiday-santa" aria-hidden="true">
            <Image
              src="/images/holiday-drunk-santa.webp"
              alt=""
              width={960}
              height={540}
              draggable={false}
            />
          </div>
        )}
      </div>
    </div>
  );
}

