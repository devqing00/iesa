/**
 * SWR-based data hooks for the IESA platform.
 *
 * These replace ad-hoc `fetch()` + `useState` + `useEffect` patterns in
 * dashboard pages with SWR's built-in caching, deduplication, revalidation,
 * and stale-while-revalidate semantics.
 *
 * All hooks use the authenticated API client ({@link api.get}) so they
 * automatically attach the Bearer token and session ID.
 *
 * @example
 * ```tsx
 * import { useAdminStats } from "@/hooks/useData";
 *
 * function AdminDashboard() {
 *   const { data, isLoading, error, mutate } = useAdminStats();
 *   // data is fully typed and cached globally
 * }
 * ```
 */

import useSWR, { type SWRConfiguration, preload } from "swr";
import { api } from "@/lib/api/client";

// ──────────────────────────────────────────────
// Shared SWR fetcher (uses the authenticated client)
// ──────────────────────────────────────────────

/**
 * Generic fetcher that calls `api.get<T>(endpoint)`.
 * SWR passes the key (endpoint string) as the first arg.
 */
async function apiFetcher<T>(endpoint: string): Promise<T> {
  return api.get<T>(endpoint, { showErrorToast: false });
}

// Shared SWR config defaults
const DEFAULT_CONFIG: SWRConfiguration = {
  revalidateOnFocus: false,
  dedupingInterval: 30_000, // 30 s — deduplicate identical requests
  errorRetryCount: 2,
};

// ──────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────

export interface AcademicContext {
  sessionName: string;
  currentSemester: number;
  isExamPeriod: boolean;
  isHoliday: boolean;
  isSessionBreak?: boolean;
  sessionConcluded?: boolean;
  holidayLabel?: string | null;
  holidayMessage?: string | null;
  expectedResumptionDate?: string | null;
  isResumptionWeek: boolean;
  isEndOfSemester: boolean;
  isLecturePeriod: boolean;
  currentEventTitle?: string;
  currentWeek: number;
  nextEventTitle?: string;
  nextEventType?: string;
  daysToNextEvent?: number;
  isFirstDayOfSemester?: boolean;
  isFirstDayOfSession?: boolean;
  isLastDayOfSemester?: boolean;
  isLastDayOfSession?: boolean;
  daysIntoSemester?: number;
}

export interface AdminStatsResponse {
  totalStudents: number;
  totalEnrollments: number;
  totalPayments: number;
  totalEvents: number;
  totalAnnouncements: number;
  activeSession: string | null;
  academicContext?: AcademicContext;
  enrollmentsByLevel: { level: string; count: number }[];
  paymentsByStatus: { name: string; value: number }[];
  recentActivity: {
    id: string;
    action: string;
    actor: { name?: string; email?: string };
    resource: { type: string; name?: string };
    timestamp: string;
  }[];
  engagement?: {
    studyGroups: number;
    resources: number;
    pressArticles: number;
    aiChats: number;
    growthEntries: number;
    registrations7d: { date: string; count: number }[];
  };
  chatPresence?: {
    activeNow: number;
    seen24h: number;
    windowMinutes?: number;
  };
  ipeStudents?: number;
  externalStudents?: number;
  announcementsByAudience?: { all: number; ipe: number; external: number };
  upcomingBirthdays?: {
    id: string;
    firstName: string;
    lastName: string;
    gender?: "male" | "female";
    currentLevel?: string;
    department?: string;
    profilePictureUrl?: string;
    daysUntil: number;
    birthdayMonth: number;
    birthdayDay: number;
  }[];
}

export interface AdminPaymentAnalyticsResponse {
  error?: string;
  sessionName?: string;
  totalCollected: number;
  totalCollectedOnline: number;
  totalCollectedPaystack: number;
  totalCollectedBachs: number;
  totalCollectedTransfer: number;
  totalExpected: number;
  collectionRate: number;
  byCategory: {
    category: string;
    title: string;
    amount: number;
    paidCount: number;
    totalTarget: number;
  }[];
  monthlyTrend: { month: string; amount: number; count: number }[];
  paymentDues: {
    id: string;
    title: string;
    amount: number;
    category: string;
    paidCount: number;
    deadline: string;
  }[];
}

export interface AdminEngagementResponse {
  inactiveStudents: number;
  totalStudents: number;
  activeStudents7d: number;
  unenrolledStudents: number;
  iepod: {
    totalRegistrations?: number;
    completionRate?: number;
    byPhase?: Record<string, number>;
  };
  library: {
    uploads30d: number;
    uploads7d: number;
  };
  aiUsage7d: number;
}

export interface Announcement {
  _id?: string;
  id?: string;
  title: string;
  content: string;
  category: string;
  priority: string;
  createdAt: string;
  authorName?: string;
  author?: { firstName: string; lastName: string };
}

export interface UpcomingEvent {
  _id?: string;
  id?: string;
  title: string;
  date: string;
  location?: string;
  category?: string;
}

export interface PaymentItem {
  _id?: string;
  id?: string;
  title: string;
  amount: number;
  deadline: string;
  hasPaid: boolean;
}

export interface ClassSession {
  _id?: string;
  courseCode: string;
  courseTitle: string;
  startTime: string;
  endTime: string;
  venue: string;
  day: string;
  classType: string;
}

export interface BirthdayCelebrant {
  _id: string;
  firstName: string;
  lastName: string;
  profilePictureUrl?: string;
  currentLevel?: string;
  department?: string;
  isCurrentUser?: boolean;
}

export interface StudentDashboardResponse {
  announcements: (Announcement & { isRead?: boolean })[];
  events: (UpcomingEvent & { isRegistered?: boolean })[];
  payments: PaymentItem[];
  todayClasses: ClassSession[];
  activeSession: string | null;
  academicContext?: AcademicContext;
  birthdays?: BirthdayCelebrant[];
  isMyBirthday?: boolean;
}

// ──────────────────────────────────────────────
// Admin hooks
// ──────────────────────────────────────────────

/**
 * Fetch aggregated admin dashboard stats in a **single** API call.
 * The backend performs MongoDB aggregations and returns counts + chart data.
 *
 * Cached for 60 s and deduplicated across components.
 */
export function useAdminStats(enabled = true) {
  return useSWR<AdminStatsResponse>(
    enabled ? "/api/v1/admin/stats" : null,
    apiFetcher,
    {
      ...DEFAULT_CONFIG,
      dedupingInterval: 60_000, // admin data changes infrequently
    },
  );
}

/** Financial-level payment analytics for the active session. */
export function useAdminPaymentAnalytics(enabled = true) {
  return useSWR<AdminPaymentAnalyticsResponse>(
    enabled ? "/api/v1/admin/payment-analytics" : null,
    apiFetcher,
    {
      ...DEFAULT_CONFIG,
      dedupingInterval: 60_000,
      onError: () => {},
    },
  );
}

/** Actionable engagement analytics (inactive, unenrolled, IEPOD, library). */
export function useAdminEngagement(enabled = true) {
  return useSWR<AdminEngagementResponse>(
    enabled ? "/api/v1/admin/engagement" : null,
    apiFetcher,
    {
      ...DEFAULT_CONFIG,
      dedupingInterval: 60_000,
      onError: () => {},
    },
  );
}

// ──────────────────────────────────────────────
// Student hooks
// ──────────────────────────────────────────────

/**
 * Fetch aggregated student dashboard data in a **single** API call.
 * Returns announcements, upcoming events, payments, and today's classes.
 */
export function useStudentDashboard(enabled = true) {
  return useSWR<StudentDashboardResponse>(
    enabled ? "/api/v1/student/dashboard" : null,
    apiFetcher,
    {
      ...DEFAULT_CONFIG,
      dedupingInterval: 30_000,
    },
  );
}

/** Student announcements (latest 50) */
export function useAnnouncements(enabled = true) {
  return useSWR<Announcement[]>(
    enabled ? "/api/v1/announcements/" : null,
    apiFetcher,
    DEFAULT_CONFIG,
  );
}

/** All events */
export function useEvents(enabled = true) {
  return useSWR<UpcomingEvent[]>(
    enabled ? "/api/v1/events/" : null,
    apiFetcher,
    DEFAULT_CONFIG,
  );
}

/** Student payment items */
export function usePayments(enabled = true) {
  return useSWR<PaymentItem[]>(
    enabled ? "/api/v1/payments/" : null,
    apiFetcher,
    {
      ...DEFAULT_CONFIG,
      // Silently return empty array on failure (payment endpoint may 403/404)
      onError: () => {},
    },
  );
}

/** Student timetable classes */
export function useTimetableClasses(enabled = true) {
  return useSWR<ClassSession[]>(
    enabled ? "/api/v1/timetable/classes" : null,
    apiFetcher,
    {
      ...DEFAULT_CONFIG,
      onError: () => {},
    },
  );
}

// ──────────────────────────────────────────────
// Prefetch helpers
// ──────────────────────────────────────────────

/** Map of route paths → SWR keys to warm up on hover. */
const PREFETCH_MAP: Record<string, string[]> = {
  "/dashboard":              ["/api/v1/student/dashboard"],
  "/dashboard/events":       ["/api/v1/events/"],
  "/dashboard/announcements": ["/api/v1/announcements/"],
  "/dashboard/payments":     ["/api/v1/payments/"],
  "/dashboard/timetable":    ["/api/v1/timetable/classes"],
  "/admin/dashboard":        ["/api/v1/admin/stats"],
  "/admin/payments":         ["/api/v1/admin/payment-analytics"],
  "/admin/analytics":        ["/api/v1/admin/engagement"],
  "/admin/treasury":         ["/api/v1/admin/payment-analytics"],
};

/**
 * Trigger SWR cache warm-up for the given path.
 * Call this on `onMouseEnter` of sidebar links.
 */
export function prefetchRoute(href: string) {
  const keys = PREFETCH_MAP[href];
  if (!keys) return;
  for (const key of keys) {
    preload(key, apiFetcher);
  }
}
