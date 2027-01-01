/**
 * Student Access Control — Department-based access helpers
 *
 * External students (non-IPE department) have a restricted dashboard:
 * Announcements, IEPOD, Growth Hub, Profile, Settings only.
 *
 * IPE students see everything — the full IESA experience.
 */

/** The canonical department name for in-house (IPE) students. */
export const IPE_DEPARTMENT = "Industrial Engineering";

/** Check if a student is from an external department. */
export function isExternalStudent(
  department?: string | null,
  externalFlag?: boolean | null,
): boolean {
  if (externalFlag === true) return true;

  const normalized = (department || "").trim().toLowerCase();
  if (!normalized) return false;

  return normalized !== IPE_DEPARTMENT.toLowerCase();
}

/** Check if a student is an Alumni (beyond 500L or explicitly 'Alumni') */
export function isAlumni(level?: string | null): boolean {
  if (!level) return false;
  const normalized = level.trim().toUpperCase();
  if (normalized === "ALUMNI" || normalized === "GRADUATED") return true;
  
  // Parse numeric level (e.g. "600L" -> 600)
  const match = normalized.match(/\d+/);
  if (match) {
    const num = parseInt(match[0], 10);
    return num > 500;
  }
  return false;
}

/**
 * Route prefixes that external students are allowed to access.
 * Exact match on `/dashboard` (overview), prefix match on everything else.
 */
export const EXTERNAL_ALLOWED_ROUTES = [
  "/dashboard",             // overview (tailored)
  "/dashboard/announcements",
  "/dashboard/iepod",
  "/dashboard/growth",
  "/dashboard/profile",
  "/dashboard/settings",
] as const;

/** Check if a given pathname is allowed for external students. */
export function isRouteAllowedForExternal(pathname: string): boolean {
  for (const route of EXTERNAL_ALLOWED_ROUTES) {
    if (route === "/dashboard") {
      // Exact match only — don't match /dashboard/payments etc.
      if (pathname === "/dashboard") return true;
    } else {
      if (pathname === route || pathname.startsWith(route + "/")) return true;
    }
  }
  return false;
}

/**
 * Sidebar / MobileNav link hrefs that external students should NOT see.
 * Everything outside EXTERNAL_ALLOWED_ROUTES is hidden.
 */
export const EXTERNAL_HIDDEN_HREFS = new Set([
  "/dashboard/events",
  "/dashboard/resources",
  "/dashboard/drive",
  "/dashboard/timetable",
  "/dashboard/hubs",
  "/dashboard/alumni",
  "/dashboard/placements",
  "/dashboard/teams",
  "/dashboard/payments",
  "/dashboard/iesa-ai",
  "/dashboard/press",
  "/dashboard/team",
  "/dashboard/timp",
  "/dashboard/timp/manage",
  "/dashboard/ticket",
  "/dashboard/applications",
  "/dashboard/receipt",
  "/dashboard/calendar",
  "/dashboard/messages",
  "/dashboard/cohort",
  "/dashboard/class-rep",
  "/dashboard/team-head",
  "/dashboard/freshers",
  "/dashboard/iepod/manage",
]);

/**
 * Check if a user should see the "Switch to Admin" button.
 * Admin entry is explicitly gated by admin:dashboard permission.
 * Graduated Alumni accounts NEVER retain admin access unless they are an active super_admin.
 */
export function hasAdminAccess(
  role?: string | null,
  permissions: string[] = [],
  currentLevel?: string | null,
  isSuperAdmin?: boolean,
): boolean {
  void role;
  if (isAlumni(currentLevel) && !isSuperAdmin) return false;
  return permissions.includes("admin:dashboard");
}

export interface PortalDestination {
  href: string;
  label: string;
  actionLabel: string;
  profileHref: string;
  ecosystem: "alumni" | "admin" | "student";
}

/**
 * Resolve the active user's home portal href and label so public navbars,
 * footers, CTAs, and auth redirects always target the signed-in ecosystem directly.
 */
export function getPortalDestination(
  profile?: { currentLevel?: string | null; role?: string | null } | null,
  permissions?: string[],
): PortalDestination {
  if (isAlumni(profile?.currentLevel)) {
    return {
      href: "/alumni/dashboard",
      label: "ALUMNI DESK",
      actionLabel: "OPEN ALUMNI DESK",
      profileHref: "/alumni/mentorship",
      ecosystem: "alumni",
    };
  }
  const hasAdmin = permissions
    ? permissions.includes("admin:dashboard")
    : profile?.role === "admin" || profile?.role === "exco";
  if (hasAdmin) {
    return {
      href: "/admin/dashboard",
      label: "ADMIN DESK",
      actionLabel: "OPEN ADMIN DESK",
      profileHref: "/dashboard/profile",
      ecosystem: "admin",
    };
  }
  return {
    href: "/dashboard",
    label: "DASHBOARD",
    actionLabel: "OPEN PORTAL",
    profileHref: "/dashboard/profile",
    ecosystem: "student",
  };
}

/**
 * Sanitize a post-auth returnTo path so an alumni logging in from a student
 * teaser link (or vice versa) never lands in the wrong ecosystem first.
 */
export function resolvePortalReturnTo(
  profile?: { currentLevel?: string | null; role?: string | null } | null,
  redirectTo?: string | null,
): string {
  const dest = getPortalDestination(profile);
  if (!redirectTo) return dest.href;

  if (dest.ecosystem === "alumni") {
    if (redirectTo === "/dashboard/alumni") return "/alumni/opportunities";
    if (redirectTo === "/dashboard/profile") return "/alumni/mentorship";
    if (redirectTo.startsWith("/dashboard/receipt")) {
      return redirectTo.replace(/^\/dashboard\/receipt/, "/alumni/receipt");
    }
    if (redirectTo.startsWith("/dashboard/payments")) {
      return redirectTo.replace(/^\/dashboard\/payments/, "/alumni/dues");
    }
    if (
      redirectTo === "/dashboard" ||
      redirectTo.startsWith("/dashboard/") ||
      redirectTo.startsWith("/admin")
    ) {
      return dest.href;
    }
    return redirectTo;
  }

  // Non-alumni should never bounce onto Alumni-only portal pages
  if (redirectTo === "/alumni" || redirectTo.startsWith("/alumni/")) {
    if (redirectTo === "/alumni/directory" || redirectTo === "/alumni/opportunities") {
      return "/dashboard/alumni";
    }
    return dest.href;
  }

  return redirectTo;
}
