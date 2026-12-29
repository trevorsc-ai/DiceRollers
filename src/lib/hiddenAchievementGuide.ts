/**
 * Admin reference for hidden achievements.
 *
 * Catalog fields (name, emoji, description, category) live in the
 * `achievements` table. Unlock rules live in `evaluateAchievements`.
 * This module turns those rules into plain language for the admin page
 * and holds the date windows the save path actually checks.
 *
 * Keep the date windows and writeups in sync with `src/lib/achievements.ts`.
 */

import { ACHIEVEMENT_IDS, type AchievementId } from "@/lib/achievementIds";

const A = ACHIEVEMENT_IDS;

/** FIFA World Cup date windows. Add future editions when dates are announced. */
export const WORLD_CUP_DATE_RANGES: Array<{ start: string; end: string }> = [
  { start: "2026-06-11", end: "2026-07-19" },
];

/** Jackie Lee's birthday party: one night only (adjusted roll date). */
export const JACKIE_LEE_BIRTHDAY_DATE = "2026-11-30";

export const BAR_NIGHT_NOTE =
  "Dates use the bar night, which runs from 5:00 PM to 4:59 AM New York time. A roll after midnight still counts as the previous night.";

export interface HiddenUnlockGuide {
  unlock: string;
  notes: string[];
}

function formatIsoDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function formatMonthDayYear(year: number, month: number, day: number): string {
  return new Date(year, month - 1, day).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

/** Anonymous Gregorian algorithm, same as the save path. */
export function getEasterDate(year: number): { month: number; day: number } {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
}

/** Fourth Thursday of November, same as the save path. */
export function getThanksgivingDate(year: number): { month: number; day: number } {
  const firstDay = new Date(year, 10, 1).getDay();
  const firstThursday = firstDay <= 4 ? 5 - firstDay : 12 - firstDay;
  const day = firstThursday + 21;
  return { month: 11, day };
}

function christmasWeek(year: number): { start: string; end: string } {
  const christmasDow = new Date(year, 11, 25).getDay();
  const weekStartDay = 25 - christmasDow;
  return {
    start: formatMonthDayYear(year, 12, weekStartDay),
    end: formatMonthDayYear(year, 12, weekStartDay + 6),
  };
}

function thanksgivingWeek(year: number): { start: string; end: string; day: string } {
  const tday = getThanksgivingDate(year);
  return {
    day: formatMonthDayYear(year, tday.month, tday.day),
    start: formatMonthDayYear(year, 11, tday.day - 4),
    end: formatMonthDayYear(year, 11, tday.day + 2),
  };
}

function worldCupWindows(): string {
  return WORLD_CUP_DATE_RANGES.map(
    ({ start, end }) => `${formatIsoDate(start)} through ${formatIsoDate(end)}`
  ).join("; ");
}

/**
 * Plain language unlock writeup for a hidden achievement.
 * Returns null when the catalog has a hidden row this guide does not cover yet.
 */
export function getHiddenUnlockGuide(
  id: string,
  year: number = new Date().getFullYear()
): HiddenUnlockGuide | null {
  const christmas = christmasWeek(year);
  const thanksgiving = thanksgivingWeek(year);
  const easter = getEasterDate(year);
  const easterLabel = formatMonthDayYear(year, easter.month, easter.day);

  const guides: Partial<Record<AchievementId, HiddenUnlockGuide>> = {
    [A.NEW_YEARS_DAY]: {
      unlock: "Save a roll on New Year's Day (January 1).",
      notes: [],
    },
    [A.VALENTINES_DAY]: {
      unlock: "Save a roll on Valentine's Day (February 14).",
      notes: [],
    },
    [A.LEAP_DAY]: {
      unlock: "Save a roll on Leap Day (February 29).",
      notes: [],
    },
    [A.PI_DAY]: {
      unlock: "Save a roll on Pi Day (March 14).",
      notes: [],
    },
    [A.ST_PATRICKS_DAY]: {
      unlock: "Save a roll on St. Patrick's Day (March 17).",
      notes: [],
    },
    [A.APRIL_FOOLS]: {
      unlock: "Save a roll on April Fools' Day (April 1).",
      notes: [],
    },
    [A.EASTER]: {
      unlock: `Save a roll on Easter Sunday. In ${year} that is ${easterLabel}.`,
      notes: [],
    },
    [A.INDEPENDENCE_DAY]: {
      unlock: "Save a roll on Independence Day (July 4).",
      notes: [],
    },
    [A.HALLOWEEN]: {
      unlock: "Save a roll on October 30 or October 31.",
      notes: [
        "The catalog description says Roll on Halloween. The live save path awards this on both October 30 and October 31.",
        "The original backfill only counted October 31.",
        "The recalc script counts October 31 in every year, and October 30 only from 2026 onward.",
      ],
    },
    [A.THANKSGIVING]: {
      unlock: `Save a roll during Thanksgiving week, the Sunday through Saturday week that contains Thanksgiving. In ${year} Thanksgiving is ${thanksgiving.day}, so the window is ${thanksgiving.start} through ${thanksgiving.end}.`,
      notes: [
        "The original backfill only counted Thanksgiving Day itself. The live save path now uses the whole week.",
      ],
    },
    [A.CHRISTMAS]: {
      unlock: `Save a roll during Christmas week, the Sunday through Saturday week that contains December 25. In ${year} that window is ${christmas.start} through ${christmas.end}.`,
      notes: [
        "The original backfill only counted December 25. The live save path now uses the whole week.",
      ],
    },
    [A.NEW_YEARS_EVE]: {
      unlock: "Save a roll on New Year's Eve (December 31).",
      notes: [],
    },
    [A.FRIDAY_13TH]: {
      unlock: "Save a roll on a Friday the 13th.",
      notes: [],
    },
    [A.CINCO_DE_MAYO]: {
      unlock: "Save a roll on Cinco de Mayo (May 5).",
      notes: [],
    },
    [A.WORLD_CUP]: {
      unlock: `Save a roll during a listed FIFA World Cup window. The only window in the save path right now is ${worldCupWindows()}.`,
      notes: [
        "The catalog description says Roll during the FIFA World Cup and does not name the dates.",
        "After the listed window ends, this cannot be earned until another window is added in code.",
        "The recalc script does not currently award this achievement.",
      ],
    },
    [A.JACKIE_LEE_BIRTHDAY]: {
      unlock: `Save a roll on the bar night of ${formatIsoDate(JACKIE_LEE_BIRTHDAY_DATE)}. This is a one night achievement.`,
      notes: [
        "The catalog description says the player rolled at Jackie Lee's birthday party and does not name the date.",
        "The recalc script does not currently award this achievement.",
      ],
    },
  };

  return guides[id as AchievementId] ?? null;
}
