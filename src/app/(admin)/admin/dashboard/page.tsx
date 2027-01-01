"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  CreditCard,
  FileSearch,
  Users,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { usePermissions } from "@/context/PermissionsContext";
import { getApiUrl } from "@/lib/api";
import {
  useAdminStats,
  useAdminPaymentAnalytics,
  useAdminEngagement,
} from "@/hooks/useData";
import { withAuth } from "@/lib/withAuth";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { ToolHelpModal, useToolHelp } from "@/components/ui/ToolHelpModal";
import FestiveCelebrationBurst from "@/components/ui/FestiveCelebrationBurst";
import { useFestive } from "@/context/FestiveContext";
import { getFestiveGreeting } from "@/lib/festive";
import {
  AdminPageHeader,
  type AdminHeaderMetric,
} from "@/components/admin/AdminPageHeader";
import {
  AdminTelemetrySpline,
  AdminCohortBars,
  AdminPaymentRing,
} from "./AdminCharts";
import {
  TACTILE_CRIMSON,
  TACTILE_GHOST,
} from "@/components/student/StudentPrimitives";

/* ─── Helpers ─────────────────────────────────────────────────── */

function formatTimeAgo(timestamp: string): string {
  const diff = Date.now() - new Date(timestamp).getTime();
  if (Number.isNaN(diff)) return "";
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d`;
  return new Date(timestamp).toLocaleDateString("en-NG", {
    month: "short",
    day: "numeric",
  });
}

function formatBirthdayDate(month: number, day: number): string {
  return new Date(2024, month - 1, day).toLocaleDateString("en-NG", {
    month: "short",
    day: "numeric",
  });
}

function formatNairaShort(amount: number): string {
  if (amount >= 1_000_000) return `₦${(amount / 1_000_000).toFixed(2).replace(/\.00$/, "")}M`;
  if (amount >= 1_000) return `₦${(amount / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return `₦${Math.round(amount).toLocaleString("en-NG")}`;
}

function formatActionLabel(action: string): string {
  return action.replace(/[._]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function MiniSparkline({ values }: { values: number[] }) {
  const W = 82;
  const H = 30;
  if (values.length < 2) {
    return (
      <svg viewBox={`0 0 ${W} ${H}`} className="h-7 w-[76px] shrink-0" aria-hidden="true">
        <line x1="2" y1={H - 8} x2={W - 2} y2={H - 8} stroke="#F02B42" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }
  const max = Math.max(1, ...values);
  const pts = values.map((v, i) => {
    const x = 2 + (i / (values.length - 1)) * (W - 4);
    const y = H - 3 - (v / max) * (H - 6);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-7 w-[76px] overflow-visible shrink-0" aria-hidden="true">
      <polyline
        fill="none"
        stroke="#F02B42"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts.join(" ")}
      />
    </svg>
  );
}

function MiniEqualizer({ values }: { values: number[] }) {
  const slice = values.slice(0, 5);
  const max = Math.max(1, ...slice);
  if (slice.length === 0) return null;
  return (
    <div className="flex items-end gap-1 h-7 shrink-0" aria-hidden="true">
      {slice.map((val, idx) => {
        const pct = val > 0 ? Math.max(18, Math.round((val / max) * 100)) : 14;
        return (
          <span
            key={idx}
            className="w-1.5"
            style={{
              height: `${pct}%`,
              backgroundColor: idx === slice.length - 1 ? "#3EA898" : "rgba(255,255,255,0.42)",
            }}
          />
        );
      })}
    </div>
  );
}

const LOG_DOTS = ["#3EA898", "#84CC3D", "#8E74D1", "#F02B42", "#E0B434"];

const ROLE_TITLE_MAP: Record<string, string> = {
  super_admin: "Super Admin",
  admin: "Administrator",
  president: "President",
  vice_president: "Vice President",
  general_secretary: "General Secretary",
  assistant_general_secretary: "Asst. Secretary",
  treasurer: "Treasurer",
  financial_secretary: "Financial Secretary",
  social_director: "Social Director",
  sports_secretary: "Sports Secretary",
  assistant_sports_secretary: "Asst. Sports Sec.",
  pro: "PRO",
  iepod_hub_director: "IEPOD Director",
  iepod_hub_lead: "IEPOD Lead",
  iepod_conference_lead: "Conference Lead",
  iepod_program_coordinator: "Program Coord.",
  iepod_communications_officer: "Comms Officer",
  iepod_communications_officer_1: "Comms Officer",
  timp_lead: "TIMP Lead",
  press_editor_in_chief: "Editor-in-Chief",
  freshers_coordinator: "Freshers Coord.",
  academic_lead: "Academic Lead",
};

const ROLE_PRIORITY = [
  "super_admin",
  "president",
  "vice_president",
  "general_secretary",
  "treasurer",
  "financial_secretary",
  "pro",
  "admin",
  "iepod_hub_director",
  "timp_lead",
  "press_editor_in_chief",
];

function getSimpleTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/* ─── Component ───────────────────────────────────────────────── */

function AdminDashboardPage() {
  const { user, userProfile, getAccessToken } = useAuth();
  const { hasPermission, hasAnyPermission } = usePermissions();
  const { showHelp, openHelp, closeHelp } = useToolHelp("admin-dashboard");
  const { season } = useFestive();
  const [activePosition, setActivePosition] = useState<string | null>(null);

  const canViewFinance = hasPermission("payment:view_all");
  const canViewEngagement = hasAnyPermission(["user:view_all", "audit:view"]);

  const { data, isLoading: loading } = useAdminStats(!!user);
  const { data: paymentAnalytics } = useAdminPaymentAnalytics(!!user && canViewFinance);
  const { data: engagementAnalytics } = useAdminEngagement(!!user && canViewEngagement);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      try {
        const token = await getAccessToken();
        if (!token || cancelled) return;
        const res = await fetch(getApiUrl("/api/v1/roles/my-roles/current"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok || cancelled) return;
        const roles: Array<{ position?: string; isActive?: boolean; session?: { isActive?: boolean } }> =
          await res.json();
        const active = (Array.isArray(roles) ? roles : [])
          .filter((r) => r.position && r.isActive !== false && r.session?.isActive !== false)
          .map((r) => r.position as string);
        if (active.length === 0 || cancelled) return;
        const best =
          ROLE_PRIORITY.find((p) => active.includes(p)) ?? active[0];
        if (!cancelled) setActivePosition(best);
      } catch {
        // Fallback to permission/role title below
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, getAccessToken]);

  if (loading && !data) {
    return (
      <div className="min-h-[420px] bg-[#121215] border border-white/[0.1] text-white flex flex-col items-center justify-center gap-5 px-6">
        <GearSpinner size={52} tone="light" accentColor="#F02B42" label="Loading dashboard" />
        <p className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-white/50">
          Loading dashboard
        </p>
      </div>
    );
  }

  const activeSession = data?.activeSession ?? null;
  const academicContext = data?.academicContext;
  const registrations7d = data?.engagement?.registrations7d ?? [];
  const enrollmentsByLevel = data?.enrollmentsByLevel ?? [];
  const paymentsByStatus = data?.paymentsByStatus ?? [];
  const recentActivity = data?.recentActivity ?? [];
  const upcomingBirthdays = data?.upcomingBirthdays ?? [];
  const engagement = data?.engagement;
  const chatPresence = data?.chatPresence;

  const hasValidPayments = Boolean(paymentAnalytics && !paymentAnalytics.error);
  const signups7dTotal = registrations7d.reduce((sum, r) => sum + r.count, 0);
  const timeGreeting = getSimpleTimeGreeting();
  const roleTitle = activePosition
    ? ROLE_TITLE_MAP[activePosition] ||
      activePosition.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
    : hasPermission("system:health")
      ? "Super Admin"
      : userProfile?.role === "admin"
        ? "Administrator"
        : userProfile?.role === "exco"
          ? "Executive"
          : "Admin";

  const kickerParts = [
    "IESAUI®",
    "ADMIN OVERVIEW",
    activeSession || "NO ACTIVE SESSION",
    ...(academicContext
      ? [`SEM ${academicContext.currentSemester} · WK ${academicContext.currentWeek}`]
      : []),
  ];

  // SHEET 1 KPI Strip — each stat appears ONCE on the entire page
  const headerMetrics: AdminHeaderMetric[] = [
    {
      label: "ACCOUNTS",
      value: (data?.totalStudents ?? 0).toLocaleString("en-US"),
      delta: `+${signups7dTotal} / 7D`,
      deltaAccent: signups7dTotal > 0,
      accentColor: "#F02B42",
      sublabel:
        data?.ipeStudents != null && data?.externalStudents != null
          ? `${data.ipeStudents} IPE · ${data.externalStudents} External`
          : "Registered portal members",
      href: hasPermission("user:view_all") ? "/admin/users" : undefined,
      visual: <MiniSparkline values={registrations7d.map((r) => r.count)} />,
    },
    {
      label: "ENROLLMENTS",
      value: (data?.totalEnrollments ?? 0).toLocaleString("en-US"),
      delta: engagementAnalytics
        ? `${engagementAnalytics.unenrolledStudents} pending`
        : `${enrollmentsByLevel.length} levels`,
      accentColor: "#3EA898",
      sublabel: "Active session level rosters",
      href: hasPermission("enrollment:view") ? "/admin/enrollments" : undefined,
      visual: <MiniEqualizer values={enrollmentsByLevel.map((e) => e.count)} />,
    },
    {
      label: hasValidPayments ? "TREASURY" : "PAYMENT DUES",
      value: hasValidPayments
        ? formatNairaShort(paymentAnalytics!.totalCollected)
        : (data?.totalPayments ?? 0).toLocaleString("en-US"),
      delta: hasValidPayments
        ? `${paymentAnalytics!.collectionRate}% target`
        : undefined,
      deltaAccent: hasValidPayments && paymentAnalytics!.collectionRate < 50,
      accentColor: "#E0B434",
      sublabel: hasValidPayments
        ? `${formatNairaShort(paymentAnalytics!.totalCollectedOnline)} online · ${formatNairaShort(paymentAnalytics!.totalCollectedTransfer)} transfer`
        : "Configured session dues",
      href: hasAnyPermission(["payment:view_all", "payment:create", "payment:edit", "payment:approve", "bank_transfer:review"])
        ? "/admin/payments"
        : undefined,
      visual: hasValidPayments ? (
        <div className="w-[72px] h-1.5 bg-white/15 overflow-hidden" aria-hidden="true">
          <div
            className="h-full bg-[#84CC3D]"
            style={{
              width: `${Math.min(100, Math.max(0, paymentAnalytics!.collectionRate))}%`,
            }}
          />
        </div>
      ) : undefined,
    },
    {
      label: "ONLINE NOW",
      value: (chatPresence?.activeNow ?? 0).toLocaleString("en-US"),
      delta: `${chatPresence?.seen24h ?? 0} / 24H`,
      accentColor: "#84CC3D",
      sublabel: engagementAnalytics
        ? `${engagementAnalytics.inactiveStudents} inactive 30d+`
        : `${data?.totalEvents ?? 0} events · ${data?.totalAnnouncements ?? 0} notices`,
      href: "/admin/analytics",
      visual: (
        <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
          <span className="animate-ping absolute inline-flex h-full w-full bg-[#84CC3D] opacity-70" />
          <span className="relative inline-flex h-2.5 w-2.5 bg-[#84CC3D]" />
        </span>
      ),
    },
  ];

  const moduleShortcuts = [
    { href: "/admin/users", label: "Users", icon: Users, perm: "user:view_all" },
    { href: "/admin/payments", label: "Payments", icon: CreditCard, perm: "payment:view_all" },
    { href: "/admin/events", label: "Events", icon: CalendarClock, perm: "event:view" },
    { href: "/admin/resources", label: "Resources", icon: BookOpen, perm: "resource:view" },
    { href: "/admin/audit-logs", label: "Audit Trail", icon: FileSearch, perm: "audit:view" },
  ].filter((m) =>
    m.href === "/admin/events"
      ? hasAnyPermission(["event:view", "event:create", "event:edit", "event:manage"])
      : m.href === "/admin/resources"
        ? hasAnyPermission(["resource:view", "resource:create", "resource:approve"])
        : m.href === "/admin/payments"
          ? hasAnyPermission(["payment:view_all", "payment:create", "payment:edit", "payment:approve", "bank_transfer:review"])
          : hasPermission(m.perm),
  );

  const canBroadcast = hasAnyPermission(["announcement:create", "announcement:edit"]);
  const canManageSessions = hasPermission("session:view");
  const canViewAudit = hasAnyPermission(["audit:view", "audit:export"]);
  const canViewUsers = hasPermission("user:view_all");
  const canViewEnrollments = hasPermission("enrollment:view");
  const canViewIepod = hasAnyPermission(["iepod:manage", "iepod:view"]);

  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      <ToolHelpModal toolId="admin-dashboard" isOpen={showHelp} onClose={closeHelp} />
      <FestiveCelebrationBurst audience="admin" />

      {/* ── SHEET 1: OBSIDIAN COMMAND HERO + 4 INTEGRATED KPIs ── */}
      <AdminPageHeader
        fillViewport
        kicker={kickerParts.join(" · ")}
        title={getFestiveGreeting({
          audience: "admin",
          roleTitle,
          fallbackGreeting: timeGreeting,
          season,
        })}
        subtitle="Registrations, dues, events, and student activity for the current session."
        action={
          <div className="flex flex-wrap items-center">
            {canBroadcast && (
              <Link
                href="/admin/announcements"
                className={`${TACTILE_CRIMSON} nd-tactile-join-left px-5 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em]`}
              >
                Broadcast Notice →
              </Link>
            )}
            {canManageSessions && (
              <Link
                href="/admin/sessions"
                className={`${TACTILE_GHOST} ${canBroadcast ? "nd-tactile-join-mid" : "nd-tactile-join-left"} px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em]`}
              >
                Manage Sessions
              </Link>
            )}
            <button
              type="button"
              onClick={openHelp}
              className={`${TACTILE_GHOST} ${canBroadcast || canManageSessions ? "nd-tactile-join-right" : ""} px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              Guide
            </button>
          </div>
        }
        metrics={headerMetrics}
      />

      {/* ── SHEET 2: ANALYTICAL TELEMETRY (CHARTS ONLY) ── */}
      <section className="bg-[#101013] border border-white/[0.1] p-4 sm:p-6 lg:p-7 flex flex-col gap-5">
        <div className="border-y border-dashed border-white/15 py-2.5 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 font-mono text-[10px] uppercase tracking-[0.18em] text-white/45">
          <span className="inline-flex items-center gap-2 text-white/80">
            <span className="h-1.5 w-1.5 bg-[#84CC3D]" />
            CURRENT SESSION
          </span>
          <span>·</span>
          <span>{activeSession || "NO ACTIVE SESSION"}</span>
          {academicContext && (
            <>
              <span>·</span>
              <Link
                href="/admin/sessions"
                className={`hover:text-white transition-colors ${
                  academicContext.isSessionBreak || academicContext.isHoliday ? "text-[#E0B434] font-bold" : ""
                }`}
              >
                {academicContext.isSessionBreak
                  ? "HOLIDAY BREAK"
                  : academicContext.isExamPeriod
                    ? "EXAM PERIOD"
                    : academicContext.isHoliday
                      ? "BREAK"
                      : "IN SESSION"}
              </Link>
            </>
          )}
          <span>·</span>
          <span className="text-[#F02B42]">WAT UTC+1</span>
        </div>

        <AdminTelemetrySpline
          registrations7d={registrations7d}
          monthlyTrend={hasValidPayments ? paymentAnalytics?.monthlyTrend : []}
        />

        <div className="grid grid-cols-1 xl:grid-cols-[1.38fr_1fr] gap-5 items-stretch">
          <AdminCohortBars
            enrollmentsByLevel={enrollmentsByLevel}
            engagement={
              engagement
                ? {
                    studyGroups: engagement.studyGroups,
                    resources: engagement.resources,
                    pressArticles: engagement.pressArticles,
                    aiChats: engagement.aiChats,
                    growthEntries: engagement.growthEntries,
                    events: data?.totalEvents ?? 0,
                  }
                : undefined
            }
          />
          <AdminPaymentRing
            paymentsByStatus={paymentsByStatus}
            paymentAnalytics={hasValidPayments ? paymentAnalytics : null}
          />
        </div>
      </section>

      {/* ── SHEET 3: WORKSPACE SNIPPETS (CONCISE PREVIEWS, ZERO DUPLICATION) ── */}
      <section className="bg-gradient-to-b from-[#1A1A1F] via-[#121215] to-[#0B0B0D] border border-white/[0.12] p-5 sm:p-6 lg:p-7 flex flex-col gap-6 text-white">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-dashed border-white/15 pb-5">
          <div>
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/45">
              WORKSPACE SNIPPETS
            </span>
            <h2 className="mt-1 font-display !font-medium text-xl sm:text-2xl tracking-[-0.03em] text-white">
              Today &amp; Quick Links
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {moduleShortcuts.map((mod) => {
              const Icon = mod.icon;
              return (
                <Link
                  key={mod.href}
                  href={mod.href}
                  className="inline-flex items-center gap-1.5 border border-white/15 bg-white/[0.04] px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-white/80 transition-colors hover:border-[#F02B42] hover:text-white whitespace-nowrap"
                >
                  <Icon className="h-3.5 w-3.5 text-[#F02B42]" />
                  <span>{mod.label}</span>
                </Link>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
          {/* Snippet 1: Governance Trail */}
          <div className="bg-white/[0.03] border border-white/[0.12] p-5 flex flex-col justify-between gap-5">
            <div className="flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3 border-b border-dashed border-white/15 pb-3.5">
                <div>
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/45">
                    RECENT ACTIVITY
                  </span>
                  <h3 className="mt-1 font-display !font-medium text-lg text-white">
                    Governance Trail
                  </h3>
                </div>
                <span className="font-mono text-[11px] font-bold text-white/75 tabular-nums">
                  {recentActivity.length}
                </span>
              </div>

              {recentActivity.length === 0 ? (
                <p className="py-8 text-center font-mono text-[10.5px] uppercase tracking-[0.12em] text-white/40">
                  No recent actions logged
                </p>
              ) : (
                <div className="flex flex-col divide-y divide-dashed divide-white/10">
                  {recentActivity.slice(0, 5).map((log, i) => (
                    <div
                      key={log.id}
                      className="py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span
                          className="mt-1.5 h-2 w-2 shrink-0"
                          style={{ backgroundColor: LOG_DOTS[i % LOG_DOTS.length] }}
                        />
                        <div className="min-w-0">
                          <p className="text-[13px] font-medium text-white truncate">
                            {formatActionLabel(log.action)}
                            {log.resource?.name ? ` — ${log.resource.name}` : ""}
                          </p>
                          <p className="font-mono text-[10px] text-white/45 truncate mt-0.5">
                            {log.actor?.name || log.actor?.email || log.resource?.type || "System"}
                          </p>
                        </div>
                      </div>
                      <span className="font-mono text-[10px] text-white/45 shrink-0 tabular-nums">
                        {formatTimeAgo(log.timestamp)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {canViewAudit && (
              <Link
                href="/admin/audit-logs"
                className="group flex items-center justify-between border-t border-dashed border-white/15 pt-3.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/75 hover:text-[#F02B42] transition-colors"
              >
                <span>Open Audit Trail</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
              </Link>
            )}
          </div>

          {/* Snippet 2: Upcoming Birthdays */}
          <div className="bg-white/[0.03] border border-white/[0.12] p-5 flex flex-col justify-between gap-5">
            <div className="flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3 border-b border-dashed border-white/15 pb-3.5">
                <div>
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/45">
                    NEXT 14 DAYS
                  </span>
                  <h3 className="mt-1 font-display !font-medium text-lg text-white">
                    Upcoming Birthdays
                  </h3>
                </div>
                <span className="font-mono text-[11px] font-bold text-[#E0B434] tabular-nums">
                  {upcomingBirthdays.length}
                </span>
              </div>

              {upcomingBirthdays.length === 0 ? (
                <p className="py-8 text-center font-mono text-[10.5px] uppercase tracking-[0.12em] text-white/40">
                  No birthdays in the next 14 days
                </p>
              ) : (
                <div className="flex flex-col divide-y divide-dashed divide-white/10">
                  {upcomingBirthdays.slice(0, 5).map((person) => {
                    const isToday = person.daysUntil === 0;
                    const isTomorrow = person.daysUntil === 1;
                    const label = isToday
                      ? "TODAY"
                      : isTomorrow
                        ? "TOMORROW"
                        : `IN ${person.daysUntil}D`;
                    const badgeClass = isToday
                      ? "bg-[#F02B42] text-white"
                      : isTomorrow
                        ? "bg-[#E0B434] text-[#070707]"
                        : "border border-white/15 text-white/65";

                    return (
                      <div
                        key={person.id}
                        className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-[13px] font-medium text-white truncate">
                            {person.firstName} {person.lastName}
                          </p>
                          <p className="font-mono text-[10px] text-white/45 truncate mt-0.5">
                            {person.currentLevel || "Student"} ·{" "}
                            {formatBirthdayDate(person.birthdayMonth, person.birthdayDay)}
                          </p>
                        </div>
                        <span
                          className={`px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.1em] shrink-0 ${badgeClass}`}
                        >
                          {label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {canViewUsers && (
              <Link
                href="/admin/users/birthdays"
                className="group flex items-center justify-between border-t border-dashed border-white/15 pt-3.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/75 hover:text-[#F02B42] transition-colors"
              >
                <span>All Birthdays</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
              </Link>
            )}
          </div>

          {/* Snippet 3: Executive Attention */}
          <div className="bg-white/[0.03] border border-white/[0.12] p-5 flex flex-col justify-between gap-5">
            <div className="flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3 border-b border-dashed border-white/15 pb-3.5">
                <div>
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/45">
                    PRIORITIES
                  </span>
                  <h3 className="mt-1 font-display !font-medium text-lg text-white">
                    Executive Attention
                  </h3>
                </div>
                <span className="h-2 w-2 bg-[#F02B42] mt-2 shrink-0" />
              </div>

              {academicContext?.nextEventTitle && (
                <div className="bg-[#0B0B0E] border border-white/12 p-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-[#3EA898]">
                      Next Milestone
                    </p>
                    <p className="text-[13px] font-medium text-white truncate mt-0.5">
                      {academicContext.nextEventTitle}
                    </p>
                  </div>
                  {academicContext.daysToNextEvent != null && (
                    <span className="px-2 py-1 bg-[#F02B42] text-white font-mono text-[10px] font-bold shrink-0 tabular-nums">
                      T-{academicContext.daysToNextEvent}D
                    </span>
                  )}
                </div>
              )}

              <div className="flex flex-col divide-y divide-dashed divide-white/10">
                <Link
                  href="/admin/analytics"
                  className="group py-3 first:pt-0 flex items-center justify-between gap-3 hover:text-[#F02B42] transition-colors"
                >
                  <span className="flex items-center gap-2.5 text-[13px] text-white/85 group-hover:text-white">
                    <span className="h-2 w-2 bg-[#F02B42] shrink-0" />
                    <span>Inactive 30d+</span>
                  </span>
                  <span className="font-mono text-[11px] font-bold text-white/75 tabular-nums">
                    {engagementAnalytics ? engagementAnalytics.inactiveStudents : "—"} →
                  </span>
                </Link>

                {canViewEnrollments ? (
                  <Link
                    href="/admin/enrollments"
                    className="group py-3 flex items-center justify-between gap-3 hover:text-[#E0B434] transition-colors"
                  >
                    <span className="flex items-center gap-2.5 text-[13px] text-white/85 group-hover:text-white">
                      <span className="h-2 w-2 bg-[#E0B434] shrink-0" />
                      <span>Unenrolled this session</span>
                    </span>
                    <span className="font-mono text-[11px] font-bold text-white/75 tabular-nums">
                      {engagementAnalytics ? engagementAnalytics.unenrolledStudents : "—"} →
                    </span>
                  </Link>
                ) : (
                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2.5 text-[13px] text-white/85">
                      <span className="h-2 w-2 bg-[#E0B434] shrink-0" />
                      <span>Unenrolled this session</span>
                    </span>
                    <span className="font-mono text-[11px] font-bold text-white/75 tabular-nums">
                      {engagementAnalytics ? engagementAnalytics.unenrolledStudents : "—"}
                    </span>
                  </div>
                )}

                {canViewIepod ? (
                  <Link
                    href="/dashboard/iepod/manage"
                    className="group py-3 last:pb-0 flex items-center justify-between gap-3 hover:text-[#3EA898] transition-colors"
                  >
                    <span className="flex items-center gap-2.5 text-[13px] text-white/85 group-hover:text-white">
                      <span className="h-2 w-2 bg-[#3EA898] shrink-0" />
                      <span>IEPOD completion rate</span>
                    </span>
                    <span className="font-mono text-[11px] font-bold text-white/75 tabular-nums">
                      {engagementAnalytics ? `${engagementAnalytics.iepod?.completionRate ?? 0}%` : "—"} →
                    </span>
                  </Link>
                ) : (
                  <div className="py-3 last:pb-0 flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2.5 text-[13px] text-white/85">
                      <span className="h-2 w-2 bg-[#3EA898] shrink-0" />
                      <span>IEPOD completion rate</span>
                    </span>
                    <span className="font-mono text-[11px] font-bold text-white/75 tabular-nums">
                      {engagementAnalytics ? `${engagementAnalytics.iepod?.completionRate ?? 0}%` : "—"}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <Link
              href="/admin/analytics"
              className="group flex items-center justify-between border-t border-dashed border-white/15 pt-3.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/75 hover:text-[#F02B42] transition-colors"
            >
              <span>Open Deep Analytics</span>
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

export default withAuth(AdminDashboardPage, {
  requiredPermission: "admin:dashboard",
});
