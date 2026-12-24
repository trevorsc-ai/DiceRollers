"use client";

import { useEffect, useRef, useState } from "react";
import confetti from "canvas-confetti";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import {
  GONG_MILESTONE,
  fetchGongPass,
  gongPassQueryKey,
  redeemGongPass,
  type GongPass,
} from "@/lib/queries/gong";

const HOLD_MS = 1500;
const STRIKE_MS = 480; // when the mallet lands (see .gong-mallet in globals.css)
const COLORS = ["#FFD600", "#FF2D55", "#00FF88", "#AA66FF", "#F5F5F5"];

const seenKey = (userId: string) => `gong_pass_seen:${userId}`;

const formatClock = (d: Date) =>
  d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" });

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The 100th person to hit the gong wins a free roll. The prize is a surprise in
 * an envelope behind the bar, so nothing here may say what it is. Mounted in the app layout
 * and driven by the database row, so the winner still gets it if the roll
 * response is lost or the tab closes. Pops open once by itself, then stays
 * reachable from a floating button until a bartender redeems it.
 */
export default function GongMilestone({ userId }: { userId: string }) {
  const supabase = createClient();
  const [open, setOpen] = useState(false);

  // The roll page invalidates this key when someone hits the gong, so everyone
  // else can keep a long staleTime.
  const { data: pass } = useQuery({
    queryKey: gongPassQueryKey(userId),
    queryFn: () => fetchGongPass(supabase, userId),
    staleTime: 10 * 60_000,
  });
  const active = !!pass && !pass.redeemedAt;

  useEffect(() => {
    if (!active) return;
    try {
      if (localStorage.getItem(seenKey(userId))) return;
      localStorage.setItem(seenKey(userId), new Date().toISOString());
    } catch (err) {
      // Better to show the prize again than to never show it.
      console.warn("[GongMilestone] localStorage unavailable", err);
    }
    setOpen(true);
  }, [active, userId]);

  // `open` outlives redemption so the bartender sees the DELIVERED stamp.
  if (pass && open) return <GongOverlay pass={pass} userId={userId} onClose={() => setOpen(false)} />;
  if (!active) return null;

  return (
    <button
      onClick={() => setOpen(true)}
      className="fixed left-1/2 -translate-x-1/2 z-40 px-5 py-2.5 rounded-full bg-neon-gold text-background font-display text-xs font-bold tracking-[0.14em] whitespace-nowrap shadow-neon-gold"
      style={{ bottom: "calc(4.75rem + env(safe-area-inset-bottom))" }}
    >
      🔔 YOUR GOLDEN GONG PASS
    </button>
  );
}

function GongOverlay({ pass, userId, onClose }: { pass: GongPass; userId: string; onClose: () => void }) {
  const supabase = createClient();
  const queryClient = useQueryClient();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(1);
  const [clock, setClock] = useState(() => formatClock(new Date()));

  const redeem = useMutation({
    mutationFn: () => redeemGongPass(supabase),
    // Not optimistic on purpose: the stamp is the bartender's proof, so it only
    // appears once the database confirms.
    onSuccess: (redeemedAt) => {
      queryClient.setQueryData<GongPass>(gongPassQueryKey(userId), { ...pass, redeemedAt });
    },
  });

  useEffect(() => {
    dialogRef.current?.focus();
    const timer = setInterval(() => setClock(formatClock(new Date())), 250);
    return () => clearInterval(timer);
  }, []);

  // Confetti on the strike, then the counter runs up to 100.
  useEffect(() => {
    if (prefersReducedMotion()) {
      setCount(GONG_MILESTONE);
      return;
    }
    let frame = 0;
    const strike = setTimeout(() => {
      confetti({ particleCount: 160, spread: 110, startVelocity: 48, gravity: 0.75, scalar: 1.2, origin: { y: 0.25 }, colors: COLORS });
    }, STRIKE_MS);
    const sides = setTimeout(() => {
      confetti({ particleCount: 70, angle: 60, spread: 60, origin: { x: 0, y: 0.7 }, colors: COLORS });
      confetti({ particleCount: 70, angle: 120, spread: 60, origin: { x: 1, y: 0.7 }, colors: COLORS });
    }, STRIKE_MS + 700);
    const counter = setTimeout(() => {
      const start = performance.now();
      const step = (t: number) => {
        const p = Math.min(1, Math.max(0, (t - start) / 1400));
        setCount(Math.max(1, Math.round((1 - Math.pow(1 - p, 3)) * GONG_MILESTONE)));
        if (p < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    }, 1250);
    return () => {
      clearTimeout(strike);
      clearTimeout(sides);
      clearTimeout(counter);
      cancelAnimationFrame(frame);
    };
  }, []);

  const redeemed = pass.redeemedAt !== null;

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="You are the 100th person to hit the gong. Check with a bartender for an envelope."
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      className="fixed inset-0 z-[70] overflow-y-auto overflow-x-hidden overscroll-contain bg-black/90 outline-none"
    >
      <div className="relative min-h-full overflow-hidden flex flex-col items-center px-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div aria-hidden className="gong-rays" />
        <div aria-hidden className="gong-flash" />

        <div aria-hidden className="relative shrink-0">
          <span className="gong-shock" />
          <span className="gong-shock gong-shock-2" />
          <span className="gong-shock gong-shock-3" />
          <GongArt />
        </div>

        <div className="gong-card relative w-full max-w-[360px] rounded-[28px] px-5 pt-5 pb-3 text-center">
          <p className="font-display text-[11px] tracking-[0.3em] text-neon-pink">★ MILESTONE UNLOCKED ★</p>
          <h2 className="gong-shine font-display font-bold text-[25px] leading-tight tracking-[0.03em] mt-1.5">
            CONGRATULATIONS!
          </h2>
          <p className="text-text-primary text-[15px] leading-snug mt-2">
            You are the{" "}
            <b className="font-display text-neon-gold">{count >= GONG_MILESTONE ? "100th" : `#${count}`}</b> person
            <br />
            to ever hit the gong.
          </p>

          <div className="gong-ticket relative overflow-hidden rounded-[18px] mt-3.5 p-4 text-[#111]">
            {!redeemed && <div aria-hidden className="gong-holo" />}
            <p className="font-display font-bold text-[10px] tracking-[0.3em] opacity-75">🎟 GOLDEN GONG PASS</p>
            <p className="font-display font-bold text-[20px] mt-1">CHECK WITH A BARTENDER</p>
            <p className="text-[13.5px] font-medium leading-snug mt-1.5">
              There&apos;s an envelope waiting for you.
            </p>
            <div className="border-t-2 border-dashed border-black/35 -mx-4 mt-3 mb-2.5" />
            <div className="flex justify-between gap-3 font-display text-left">
              <TicketField label="ROLLER" value={pass.username} grow />
              <TicketField label="GONG" value={`#${GONG_MILESTONE}`} />
              {redeemed ? (
                <TicketField label="PICKED UP" value={formatClock(new Date(pass.redeemedAt as string))} />
              ) : (
                <TicketField label="🔴 LIVE" value={clock} />
              )}
            </div>
            {redeemed && (
              <div className="gong-stamp absolute inset-0 flex items-center justify-center">
                <span className="font-display font-bold text-[26px] tracking-[0.12em] text-[#0a6b33] border-4 border-[#0a6b33] rounded-lg px-3 py-1 bg-[#FFE97A]">
                  DELIVERED
                </span>
              </div>
            )}
          </div>

          <p className="text-text-secondary text-[11px] leading-snug mt-2.5 mb-3.5">
            {redeemed
              ? "Envelope handed over. Thanks for hitting the gong!"
              : "Bartenders: the clock ticks on the real pass. If it's frozen, it's a screenshot."}
          </p>

          {!redeemed && (
            <HoldToRedeem pending={redeem.isPending} onRedeem={() => redeem.mutate()} />
          )}
          {redeem.error && (
            <p role="alert" className="text-neon-pink text-xs mt-2">
              Couldn&apos;t save that. Check the connection and hold again.
            </p>
          )}
          <button
            onClick={onClose}
            className="w-full py-3 mt-1 font-display text-[11px] tracking-[0.18em] text-text-secondary hover:text-text-primary"
          >
            {redeemed ? "CLOSE" : "SAVE IT FOR LATER"}
          </button>
        </div>
      </div>
    </div>
  );
}

function TicketField({ label, value, grow = false }: { label: string; value: string; grow?: boolean }) {
  return (
    <div className={grow ? "min-w-0 flex-1" : "shrink-0"}>
      <p className="text-[9px] tracking-[0.12em] opacity-65">{label}</p>
      <p className="text-xs font-bold truncate tabular-nums">{value}</p>
    </div>
  );
}

/** Takes a deliberate 1.5s press so the winner can't burn the pass by accident. */
function HoldToRedeem({ pending, onRedeem }: { pending: boolean; onRedeem: () => void }) {
  const [holding, setHolding] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  function stop() {
    clearTimeout(timer.current);
    setHolding(false);
  }
  function start() {
    if (pending) return;
    clearTimeout(timer.current);
    setHolding(true);
    timer.current = setTimeout(() => {
      setHolding(false);
      onRedeem();
    }, HOLD_MS);
  }
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <button
      disabled={pending}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onBlur={stop}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !e.repeat) start();
      }}
      onKeyUp={stop}
      className="relative overflow-hidden w-full h-[52px] rounded-2xl border-[1.5px] border-neon-green text-neon-green font-display font-bold text-xs tracking-[0.12em] select-none touch-none disabled:opacity-60"
      style={{ WebkitTouchCallout: "none" }}
    >
      <span
        aria-hidden
        className="absolute inset-0 origin-left bg-neon-green/30"
        style={{
          transform: `scaleX(${holding ? 1 : 0})`,
          transition: `transform ${holding ? HOLD_MS : 150}ms linear`,
        }}
      />
      <span className="relative">{pending ? "ONE SEC..." : "BARTENDER: HOLD TO HAND OVER"}</span>
    </button>
  );
}

function GongArt() {
  return (
    <svg width="190" height="190" viewBox="0 0 220 220" className="relative block overflow-visible">
      <defs>
        <radialGradient id="gongFace" cx="42%" cy="38%" r="70%">
          <stop offset="0" stopColor="#FFF6B0" />
          <stop offset=".35" stopColor="#FFD600" />
          <stop offset=".75" stopColor="#C98A00" />
          <stop offset="1" stopColor="#6b4400" />
        </radialGradient>
        <linearGradient id="gongFrame" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#FF2D55" />
          <stop offset="1" stopColor="#8a0f2a" />
        </linearGradient>
      </defs>
      <rect x="18" y="14" width="184" height="10" rx="5" fill="url(#gongFrame)" />
      <rect x="22" y="14" width="8" height="206" rx="4" fill="url(#gongFrame)" />
      <rect x="190" y="14" width="8" height="206" rx="4" fill="url(#gongFrame)" />
      <g className="gong-swing">
        <line x1="78" y1="24" x2="90" y2="56" stroke="#bbb" strokeWidth="2" />
        <line x1="142" y1="24" x2="130" y2="56" stroke="#bbb" strokeWidth="2" />
        <circle cx="110" cy="122" r="74" fill="url(#gongFace)" stroke="#8a5d00" strokeWidth="3" />
        <circle cx="110" cy="122" r="60" fill="none" stroke="rgba(120,80,0,.45)" strokeWidth="2" />
        <circle cx="110" cy="122" r="46" fill="none" stroke="rgba(120,80,0,.35)" strokeWidth="1.5" />
        <circle cx="110" cy="122" r="32" fill="rgba(255,250,210,.35)" stroke="rgba(120,80,0,.5)" strokeWidth="2" />
        <ellipse cx="86" cy="96" rx="22" ry="10" fill="rgba(255,255,255,.45)" transform="rotate(-30 86 96)" />
        <text x="110" y="134" textAnchor="middle" fontSize="34" fill="#3a2500" className="font-display font-bold">
          {GONG_MILESTONE}
        </text>
      </g>
      <g className="gong-mallet">
        <rect x="150" y="150" width="70" height="7" rx="3.5" fill="#d9a066" transform="rotate(35 150 150)" />
        <ellipse cx="152" cy="150" rx="14" ry="12" fill="#FF2D55" stroke="#8a0f2a" strokeWidth="2" />
      </g>
    </svg>
  );
}
