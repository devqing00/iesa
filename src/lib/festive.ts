/**
 * Centralized Festive & Seasonal Engine (Africa/Lagos WAT)
 *
 * Powers:
 *  - <FestiveLogoTag /> micro-stamps across all 4 navbars
 *  - Ecosystem-aware festive greetings (Student, Admin, Alumni)
 *  - Preloader orbital caliper & progress bar accents
 *  - Public footer seasonal sign-off
 *  - One-time major-day celebration confetti burst
 *  - Admin override & custom departmental seasons
 */

export type FestiveIconKey =
  | "star"
  | "heart"
  | "gear"
  | "cross"
  | "crescent"
  | "flag"
  | "crest"
  | "pine"
  | "spark";

export interface FestiveSeason {
  id: string;
  label: string;
  shortLabel: string;
  wish: string;
  greetingPrefix: string;
  alumniGreetingPrefix: string;
  emailTag: string;
  footerSignoff: string;
  accent: string;
  accentSecondary?: string | null;
  icon: FestiveIconKey;
  shimmer?: boolean;
  isMajorDay: boolean;
}

export interface FestiveOverrideConfig {
  mode: "auto" | "preset" | "custom" | "off";
  presetId?: string | null;
  customLabel?: string | null;
  customGreeting?: string | null;
  customWish?: string | null;
  customAccent?: string | null;
  customIcon?: FestiveIconKey | string | null;
  confetti?: boolean;
  showInEmails?: boolean;
}

export interface FestivePresetMeta {
  id: string;
  name: string;
  group: "Calendar" | "Department";
  defaultAccent: string;
}

export const FESTIVE_PRESETS: FestivePresetMeta[] = [
  { id: "new_year", name: "New Year", group: "Calendar", defaultAccent: "#E0B434" },
  { id: "valentines", name: "Valentine's Day (Feb 14)", group: "Calendar", defaultAccent: "#F02B42" },
  { id: "world_engineering", name: "World Engineering Day (Mar 4)", group: "Calendar", defaultAccent: "#84CC3D" },
  { id: "easter", name: "Easter", group: "Calendar", defaultAccent: "#8E74D1" },
  { id: "eid_fitr", name: "Eid al-Fitr (Moon-sighting override)", group: "Calendar", defaultAccent: "#3EA898" },
  { id: "eid_adha", name: "Eid al-Adha (Moon-sighting override)", group: "Calendar", defaultAccent: "#3EA898" },
  { id: "workers_day", name: "Workers' Day (May 1)", group: "Calendar", defaultAccent: "#3EA898" },
  { id: "democracy_day", name: "Democracy Day (Jun 12)", group: "Calendar", defaultAccent: "#008751" },
  { id: "independence", name: "Nigeria Independence (Oct 1)", group: "Calendar", defaultAccent: "#008751" },
  { id: "ui_founders", name: "UI Founders' Day (Nov 17)", group: "Calendar", defaultAccent: "#E0B434" },
  { id: "christmas", name: "Christmas / Season's Greetings", group: "Calendar", defaultAccent: "#F02B42" },
  { id: "iepod_week", name: "IEPOD Week", group: "Department", defaultAccent: "#F02B42" },
  { id: "ipe_week", name: "IPE Departmental Week", group: "Department", defaultAccent: "#84CC3D" },
  { id: "convocation", name: "UI Convocation", group: "Department", defaultAccent: "#E0B434" },
  { id: "matriculation", name: "UI Matriculation", group: "Department", defaultAccent: "#3EA898" },
];

// 3-day Eid start dates (month 1-indexed, day) — mirrors backend/app/core/festive.py
const EID_FITR_DATES: Record<number, [number, number]> = {
  2025: [3, 30],
  2026: [3, 20],
  2027: [3, 9],
  2028: [2, 26],
  2029: [2, 14],
  2030: [2, 4],
};

const EID_ADHA_DATES: Record<number, [number, number]> = {
  2025: [6, 6],
  2026: [5, 27],
  2027: [5, 16],
  2028: [5, 5],
  2029: [4, 24],
  2030: [4, 13],
};

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const VALID_ICONS = new Set<FestiveIconKey>([
  "star",
  "heart",
  "gear",
  "cross",
  "crescent",
  "flag",
  "crest",
  "pine",
  "spark",
]);

/** Convert any Date into Africa/Lagos (UTC+1, no DST) calendar parts. */
export function getLagosDateParts(now: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  key: string;
} {
  const lagosMs = now.getTime() + 60 * 60 * 1000;
  const d = new Date(lagosMs);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const key = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { year, month, day, key };
}

/** Gregorian Easter Sunday (Anonymous/Meeus algorithm). */
export function computeEasterSunday(year: number): { month: number; day: number } {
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
  const el = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * el) / 451);
  const month = Math.floor((h + el - 7 * m + 114) / 31);
  const day = ((h + el - 7 * m + 114) % 31) + 1;
  return { month, day };
}

function daysBetween(
  y1: number,
  m1: number,
  d1: number,
  y2: number,
  m2: number,
  d2: number
): number {
  const a = Date.UTC(y1, m1 - 1, d1);
  const b = Date.UTC(y2, m2 - 1, d2);
  return Math.round((a - b) / 86400000);
}

export function getFestivePreset(
  presetId: string,
  year: number,
  dayOverride?: number
): FestiveSeason | null {
  const pid = (presetId || "").trim().toLowerCase();
  const yrShort = String(year).slice(-2);
  const uiAge = Math.max(1, year - 1948);

  switch (pid) {
    case "new_year":
      return {
        id: "new_year",
        label: String(year),
        shortLabel: String(year),
        wish: `Happy New Year ${year} from IESA UI`,
        greetingPrefix: "Happy New Year",
        alumniGreetingPrefix: "Happy New Year",
        emailTag: `HAPPY NEW YEAR ${year}`,
        footerSignoff: `HAPPY NEW YEAR ${year}`,
        accent: "#E0B434",
        accentSecondary: "#FFFFFF",
        icon: "star",
        shimmer: true,
        isMajorDay: dayOverride !== undefined ? dayOverride === 1 : true,
      };
    case "valentines":
      return {
        id: "valentines",
        label: "FEB 14",
        shortLabel: "FEB 14",
        wish: "Happy Valentine's Day from IESA UI",
        greetingPrefix: "Happy Valentine's Day",
        alumniGreetingPrefix: "Happy Valentine's Day",
        emailTag: "HAPPY VALENTINE'S DAY",
        footerSignoff: "HAPPY VALENTINE'S DAY",
        accent: "#F02B42",
        icon: "heart",
        isMajorDay: false,
      };
    case "world_engineering":
      return {
        id: "world_engineering",
        label: "ENG DAY",
        shortLabel: "ENG",
        wish: "World Engineering Day — Built Around Systems",
        greetingPrefix: "Happy Engineering Day",
        alumniGreetingPrefix: "Happy Engineering Day",
        emailTag: "WORLD ENGINEERING DAY",
        footerSignoff: "WORLD ENGINEERING DAY",
        accent: "#84CC3D",
        icon: "gear",
        isMajorDay: false,
      };
    case "easter":
      return {
        id: "easter",
        label: "EASTER",
        shortLabel: "EASTER",
        wish: "Happy Easter from IESA UI",
        greetingPrefix: "Happy Easter",
        alumniGreetingPrefix: "Happy Easter",
        emailTag: "HAPPY EASTER",
        footerSignoff: "HAPPY EASTER",
        accent: "#8E74D1",
        accentSecondary: "#E0B434",
        icon: "cross",
        isMajorDay: false,
      };
    case "eid_fitr":
      return {
        id: "eid_fitr",
        label: "EID MUBARAK",
        shortLabel: "EID",
        wish: "Eid Mubarak — Wishing you peace and joy",
        greetingPrefix: "Eid Mubarak",
        alumniGreetingPrefix: "Eid Mubarak",
        emailTag: "EID MUBARAK",
        footerSignoff: "EID MUBARAK",
        accent: "#3EA898",
        accentSecondary: "#E0B434",
        icon: "crescent",
        isMajorDay: dayOverride !== undefined ? dayOverride === 0 : true,
      };
    case "eid_adha":
      return {
        id: "eid_adha",
        label: "EID MUBARAK",
        shortLabel: "EID",
        wish: "Eid al-Adha Mubarak from IESA UI",
        greetingPrefix: "Eid Mubarak",
        alumniGreetingPrefix: "Eid Mubarak",
        emailTag: "EID MUBARAK",
        footerSignoff: "EID MUBARAK",
        accent: "#3EA898",
        accentSecondary: "#E0B434",
        icon: "crescent",
        isMajorDay: dayOverride !== undefined ? dayOverride === 0 : true,
      };
    case "workers_day":
      return {
        id: "workers_day",
        label: "MAY 1",
        shortLabel: "MAY 1",
        wish: "Happy Workers' Day from IESA UI",
        greetingPrefix: "Happy Workers' Day",
        alumniGreetingPrefix: "Happy Workers' Day",
        emailTag: "HAPPY WORKERS' DAY",
        footerSignoff: "HAPPY WORKERS' DAY",
        accent: "#3EA898",
        icon: "gear",
        isMajorDay: false,
      };
    case "democracy_day":
      return {
        id: "democracy_day",
        label: "JUN 12",
        shortLabel: "JUN 12",
        wish: "Happy Democracy Day, Nigeria",
        greetingPrefix: "Happy Democracy Day",
        alumniGreetingPrefix: "Happy Democracy Day",
        emailTag: "HAPPY DEMOCRACY DAY",
        footerSignoff: "HAPPY DEMOCRACY DAY",
        accent: "#008751",
        accentSecondary: "#FFFFFF",
        icon: "flag",
        isMajorDay: false,
      };
    case "independence":
      return {
        id: "independence",
        label: "OCT 1",
        shortLabel: "OCT 1",
        wish: "Happy Independence Day, Nigeria!",
        greetingPrefix: "Happy Independence Day",
        alumniGreetingPrefix: "Happy Independence Day",
        emailTag: "HAPPY INDEPENDENCE DAY",
        footerSignoff: "HAPPY INDEPENDENCE DAY",
        accent: "#008751",
        accentSecondary: "#FFFFFF",
        icon: "flag",
        isMajorDay: true,
      };
    case "ui_founders":
      return {
        id: "ui_founders",
        label: `UI @ ${uiAge}`,
        shortLabel: `UI@${uiAge}`,
        wish: `University of Ibadan Founders' Day — ${uiAge} Years`,
        greetingPrefix: "Happy Founders' Day",
        alumniGreetingPrefix: "Happy Founders' Day",
        emailTag: `UI FOUNDERS' DAY · ${uiAge} YRS`,
        footerSignoff: `UI FOUNDERS' DAY · ${uiAge} YRS`,
        accent: "#E0B434",
        accentSecondary: "#F02B42",
        icon: "crest",
        isMajorDay: false,
      };
    case "christmas": {
      const isXmas = dayOverride !== undefined ? dayOverride >= 24 : true;
      const isXmasDay = dayOverride !== undefined ? dayOverride === 25 : false;
      return {
        id: "christmas",
        label: isXmas ? "XMAS" : "SEASON'S",
        shortLabel: isXmas ? "XMAS" : "DEC",
        wish: isXmas
          ? "Merry Christmas & Season's Greetings from IESA UI"
          : "Season's Greetings from IESA UI",
        greetingPrefix: isXmas ? "Merry Christmas" : "Season's Greetings",
        alumniGreetingPrefix: isXmas ? "Merry Christmas" : "Season's Greetings",
        emailTag: isXmas ? "MERRY CHRISTMAS" : "SEASON'S GREETINGS",
        footerSignoff: isXmas ? "MERRY CHRISTMAS" : "SEASON'S GREETINGS",
        accent: "#F02B42",
        accentSecondary: "#008751",
        icon: "pine",
        isMajorDay: isXmasDay,
      };
    }
    case "iepod_week":
      return {
        id: "iepod_week",
        label: `IEPOD '${yrShort}`,
        shortLabel: "IEPOD",
        wish: `IEPOD Summit '${yrShort} is live!`,
        greetingPrefix: "Welcome to IEPOD Week",
        alumniGreetingPrefix: "IEPOD Week Greetings",
        emailTag: `IEPOD '${yrShort}`,
        footerSignoff: `IEPOD '${yrShort}`,
        accent: "#F02B42",
        accentSecondary: "#E0B434",
        icon: "spark",
        isMajorDay: false,
      };
    case "ipe_week":
      return {
        id: "ipe_week",
        label: "IPE WEEK",
        shortLabel: "IPE WK",
        wish: "Happy IPE Departmental Week!",
        greetingPrefix: "Happy IPE Week",
        alumniGreetingPrefix: "IPE Week Greetings",
        emailTag: "IPE WEEK",
        footerSignoff: "IPE WEEK",
        accent: "#84CC3D",
        accentSecondary: "#FFFFFF",
        icon: "gear",
        isMajorDay: false,
      };
    case "convocation":
      return {
        id: "convocation",
        label: "CONVOCATION",
        shortLabel: "GRAD",
        wish: "Congratulations to the graduating set!",
        greetingPrefix: "Happy Convocation",
        alumniGreetingPrefix: "Congratulations, Graduates",
        emailTag: "UI CONVOCATION",
        footerSignoff: "CONGRATULATIONS, CLASS",
        accent: "#E0B434",
        accentSecondary: "#8E74D1",
        icon: "crest",
        shimmer: true,
        isMajorDay: false,
      };
    case "matriculation":
      return {
        id: "matriculation",
        label: "MATRIC",
        shortLabel: "MATRIC",
        wish: "Welcome to the freshers joining UI IPE!",
        greetingPrefix: "Happy Matriculation",
        alumniGreetingPrefix: "Matriculation Day",
        emailTag: "UI MATRICULATION",
        footerSignoff: "WELCOME, FRESHERS",
        accent: "#3EA898",
        accentSecondary: "#84CC3D",
        icon: "spark",
        isMajorDay: false,
      };
    default:
      return null;
  }
}

export function resolveCalendarSeason(now: Date = new Date()): FestiveSeason | null {
  const { year, month, day } = getLagosDateParts(now);

  if (month === 1 && day >= 1 && day <= 5) return getFestivePreset("new_year", year, day);
  if (month === 12 && day >= 20 && day <= 26) return getFestivePreset("christmas", year, day);
  if (month === 10 && day === 1) return getFestivePreset("independence", year);

  const fitr = EID_FITR_DATES[year];
  if (fitr) {
    const diff = daysBetween(year, month, day, year, fitr[0], fitr[1]);
    if (diff >= 0 && diff <= 2) return getFestivePreset("eid_fitr", year, diff);
  }

  const adha = EID_ADHA_DATES[year];
  if (adha) {
    const diff = daysBetween(year, month, day, year, adha[0], adha[1]);
    if (diff >= 0 && diff <= 2) return getFestivePreset("eid_adha", year, diff);
  }

  const easter = computeEasterSunday(year);
  const easterDiff = daysBetween(year, month, day, year, easter.month, easter.day);
  if (easterDiff >= -2 && easterDiff <= 1) return getFestivePreset("easter", year);

  if (month === 11 && day === 17) return getFestivePreset("ui_founders", year);
  if (month === 3 && day === 4) return getFestivePreset("world_engineering", year);
  if (month === 2 && day === 14) return getFestivePreset("valentines", year);
  if (month === 5 && day === 1) return getFestivePreset("workers_day", year);
  if (month === 6 && day === 12) return getFestivePreset("democracy_day", year);

  return null;
}

export function resolveFestiveSeason(
  override?: FestiveOverrideConfig | null,
  now: Date = new Date()
): FestiveSeason | null {
  const { year } = getLagosDateParts(now);
  const mode = override?.mode || "auto";

  if (mode === "off") return null;

  if (mode === "preset" && override?.presetId) {
    const preset = getFestivePreset(override.presetId, year);
    if (preset) {
      return override.confetti ? { ...preset, isMajorDay: true } : preset;
    }
  }

  if (mode === "custom") {
    const label = (override?.customLabel || "").trim().toUpperCase().slice(0, 24);
    if (label) {
      const greeting = (override?.customGreeting || `Happy ${label}`).trim().slice(0, 80);
      const wish = (override?.customWish || `${greeting} from IESA UI`).trim().slice(0, 140);
      const rawAccent = (override?.customAccent || "#E0B434").trim();
      const accent = HEX_COLOR_RE.test(rawAccent) ? rawAccent : "#E0B434";
      const iconCandidate = String(override?.customIcon || "spark").toLowerCase() as FestiveIconKey;
      const icon = VALID_ICONS.has(iconCandidate) ? iconCandidate : "spark";
      return {
        id: "custom",
        label,
        shortLabel: label.slice(0, 10),
        wish,
        greetingPrefix: greeting,
        alumniGreetingPrefix: greeting,
        emailTag: label,
        footerSignoff: label,
        accent,
        icon,
        isMajorDay: Boolean(override?.confetti),
      };
    }
  }

  return resolveCalendarSeason(now);
}

export function getFestiveGreeting(opts: {
  audience: "student" | "admin" | "alumni";
  name?: string;
  roleTitle?: string;
  isBirthday?: boolean;
  fallbackGreeting: string;
  season?: FestiveSeason | null;
}): string {
  const { audience, name = "Engineer", roleTitle = "Admin", isBirthday = false, fallbackGreeting, season } = opts;

  if (audience === "admin") {
    if (season) return `${season.greetingPrefix}, ${roleTitle}.`;
    return `${fallbackGreeting}, ${roleTitle}.`;
  }

  if (audience === "alumni") {
    if (season) return `${season.alumniGreetingPrefix}, ${name}.`;
    return `${fallbackGreeting}, ${name}.`;
  }

  // Student
  if (isBirthday && season) return `Happy Birthday & ${season.greetingPrefix}, ${name}.`;
  if (isBirthday) return `Happy Birthday, ${name}.`;
  if (season) return `${season.greetingPrefix}, ${name}.`;
  return `${fallbackGreeting}, ${name}.`;
}
