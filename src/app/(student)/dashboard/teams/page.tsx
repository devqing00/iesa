"use client";

import Link from "next/link";
import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { usePermissions } from "@/context/PermissionsContext";
import { useAuth } from "@/context/AuthContext";
import { getApiUrl } from "@/lib/api";
import { buildMessagesHref } from "@/lib/messaging";
import { GearSpinner } from "@/components/ui/GearSpinner";
import {
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
} from "@/components/landing/MotionPrimitives";
import { TextReveal } from "@/components/landing/TextReveal";
import { TACTILE_DARK, TACTILE_LIGHT } from "@/components/student/StudentPrimitives";
import { StickyPortalTabs } from "@/components/student/StickyPortalTabs";
import { toast } from "sonner";

/* ── Types ─────────────────────────────────────────────── */

interface Membership {
  unitSlug: string;
  unitLabel: string;
  head: {
    userId: string;
    firstName: string;
    lastName: string;
    email: string;
    profilePhotoURL?: string;
  } | null;
  memberCount: number;
  joinedAt?: string;
}

interface MemberNotice {
  id: string;
  title: string;
  content: string;
  isPinned: boolean;
  createdByName: string;
  createdAt: string;
}

interface MemberTask {
  id: string;
  title: string;
  description: string;
  assignedTo?: string;
  dueDate?: string;
  priority: string;
  status: string;
  createdByName: string;
  createdAt: string;
}

interface MemberUnitData {
  unitSlug: string;
  unitLabel: string;
  notices: MemberNotice[];
  tasks: MemberTask[];
}

interface MemberOverview {
  membershipCount: number;
  activeTasks: number;
  overdueTasks: number;
  pinnedNotices: number;
  openNotices: number;
}

type TeamsTab = "overview" | "tasks" | "notices" | "explore";

/* ── Signal Palette & Helpers ──────────────────────────── */

const SIGNAL = {
  crimson: "#F02B42",
  teal: "#3EA898",
  lavender: "#8E74D1",
  sunny: "#E0B434",
  lime: "#84CC3D",
  obsidian: "#070707",
} as const;

const TEAM_COLORS: Record<string, string> = {
  press: SIGNAL.crimson,
  ics: SIGNAL.lavender,
  industrial_visit: SIGNAL.teal,
  conference: SIGNAL.sunny,
  logistics: SIGNAL.lime,
  welfare: SIGNAL.teal,
  alumni_relations: SIGNAL.lavender,
  dinner_award: SIGNAL.crimson,
  publicity_content_creation: SIGNAL.crimson,
};

const PRIORITY_BADGE: Record<string, { bg: string; color: string }> = {
  low: { bg: "#E5E5E5", color: SIGNAL.obsidian },
  normal: { bg: SIGNAL.teal, color: SIGNAL.obsidian },
  high: { bg: SIGNAL.sunny, color: SIGNAL.obsidian },
  urgent: { bg: SIGNAL.crimson, color: "#FFFFFF" },
};

const STATUS_META: Record<string, { dot: string; label: string }> = {
  pending: { dot: "#737373", label: "Pending" },
  in_progress: { dot: SIGNAL.sunny, label: "In Progress" },
  done: { dot: SIGNAL.lime, label: "Done" },
};

function formatDate(d: string | Date | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" });
}

function isOverdue(d: string | null | undefined, status: string): boolean {
  if (!d || status === "done") return false;
  const due = new Date(d).getTime();
  return !Number.isNaN(due) && due < Date.now();
}

function timeAgo(d: string | Date | null | undefined): string {
  if (!d) return "";
  const now = Date.now();
  const then = typeof d === "string" ? new Date(d).getTime() : d.getTime();
  if (Number.isNaN(then)) return "";
  const diff = now - then;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

const STATIC_CARDS = [
  {
    name: "Press",
    description: "Write, edit, and publish articles for the IESA Press newsroom.",
    href: "/dashboard/press",
    accent: SIGNAL.lavender,
    anyPermission: ["press:review", "press:publish", "press:manage"],
    tag: "Editorial",
  },
  {
    name: "Applications",
    description: "Apply to join operational teams, press, and organizing committees.",
    href: "/dashboard/applications",
    accent: SIGNAL.crimson,
    anyPermission: null as string[] | null,
    tag: "Open Roles",
  },
];

const TABS: { key: TeamsTab; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "tasks", label: "Tasks" },
  { key: "notices", label: "Notices" },
  { key: "explore", label: "Explore" },
];

/* ═══════════════════════════════════════════════════════════
   Page
   ═══════════════════════════════════════════════════════════ */

export default function TeamsPage() {
  const { hasPermission } = usePermissions();
  const { getAccessToken, userProfile } = useAuth();

  const [tab, setTab] = useState<TeamsTab>("overview");
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [teamData, setTeamData] = useState<MemberUnitData[]>([]);
  const [overview, setOverview] = useState<MemberOverview | null>(null);
  const [loadingMemberships, setLoadingMemberships] = useState(true);
  const [updatingTask, setUpdatingTask] = useState<string | null>(null);
  const [taskFilter, setTaskFilter] = useState<"active" | "done" | "all">("active");
  const inFlightRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);

  const isTeamHead = memberships.some((membership) => membership.head?.userId === userProfile?.id);

  /* ── API helper ────────────────────────────────────────── */
  const apiFetch = useCallback(
    async (path: string, options?: RequestInit) => {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/team-head${path}`), {
        ...options,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...(options?.headers || {}),
        },
      });
      if (!res.ok) return null;
      return res.json();
    },
    [getAccessToken],
  );

  const loadMembershipData = useCallback(
    async (initialLoad = false) => {
      // Only dedupe background refreshes; initial/explicit loads always supersede any aborted mount
      if (!initialLoad && inFlightRef.current) return;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const reqId = ++requestIdRef.current;
      inFlightRef.current = true;

      if (initialLoad) setLoadingMemberships(true);

      try {
        const [membershipData, overviewData] = await Promise.all([
          apiFetch("/my-memberships", { signal: controller.signal }),
          apiFetch("/member/overview", { signal: controller.signal }),
        ]);

        if (controller.signal.aborted || reqId !== requestIdRef.current) return;

        const list: Membership[] = Array.isArray(membershipData) ? membershipData : [];
        setMemberships(list);
        setOverview((overviewData as MemberOverview | null) || null);

        const views = await Promise.all(
          list.map(async (membership) => {
            const view = await apiFetch(`/${membership.unitSlug}/member-view`, {
              signal: controller.signal,
            });
            return view as MemberUnitData | null;
          }),
        );
        if (!controller.signal.aborted && reqId === requestIdRef.current) {
          setTeamData(views.filter(Boolean) as MemberUnitData[]);
        }
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
      } finally {
        if (reqId === requestIdRef.current) {
          inFlightRef.current = false;
          setLoadingMemberships(false);
        }
      }
    },
    [apiFetch],
  );

  useEffect(() => {
    void loadMembershipData(true);
    return () => {
      abortRef.current?.abort();
      inFlightRef.current = false;
    };
  }, [loadMembershipData]);

  /* Visibility-aware silent background sync (45s when tab is active) */
  useEffect(() => {
    if (loadingMemberships) return;

    const tick = () => {
      if (document.visibilityState === "visible") {
        void loadMembershipData(false);
      }
    };

    const interval = window.setInterval(tick, 45_000);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [loadMembershipData, loadingMemberships]);

  async function updateTaskStatus(unitSlug: string, taskId: string, status: string) {
    setUpdatingTask(taskId);
    try {
      await apiFetch(`/${unitSlug}/tasks/${taskId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      toast.success("Task status updated");
      const [view, overviewData] = await Promise.all([
        apiFetch(`/${unitSlug}/member-view`),
        apiFetch("/member/overview"),
      ]);
      if (view) {
        setTeamData((prev) => prev.map((d) => (d.unitSlug === unitSlug ? view : d)));
      }
      if (overviewData) setOverview(overviewData as MemberOverview);
    } catch {
      toast.error("Failed to update task status");
    } finally {
      setUpdatingTask(null);
    }
  }

  const visibleCards = useMemo(
    () =>
      STATIC_CARDS.filter((u) => {
        if (!u.anyPermission) return true;
        return u.anyPermission.some((p) => hasPermission(p));
      }),
    [hasPermission],
  );

  const allTasks = useMemo(() => {
    const out: (MemberTask & { unitSlug: string; unitLabel: string })[] = [];
    for (const ud of teamData) {
      for (const t of ud.tasks || []) {
        out.push({ ...t, unitSlug: ud.unitSlug, unitLabel: ud.unitLabel });
      }
    }
    return out;
  }, [teamData]);

  const activeTasks = useMemo(() => allTasks.filter((t) => t.status !== "done"), [allTasks]);

  const filteredTasks = useMemo(() => {
    if (taskFilter === "active") return activeTasks;
    if (taskFilter === "done") return allTasks.filter((t) => t.status === "done");
    return allTasks;
  }, [allTasks, activeTasks, taskFilter]);

  const allNotices = useMemo(() => {
    const out: (MemberNotice & { unitSlug: string; unitLabel: string })[] = [];
    for (const ud of teamData) {
      for (const n of ud.notices || []) {
        out.push({ ...n, unitSlug: ud.unitSlug, unitLabel: ud.unitLabel });
      }
    }
    out.sort((a, b) => {
      if (a.isPinned && !b.isPinned) return -1;
      if (!a.isPinned && b.isPinned) return 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
    return out;
  }, [teamData]);

  const stats = {
    teams: overview?.membershipCount ?? memberships.length,
    activeTasks: overview?.activeTasks ?? activeTasks.length,
    overdueTasks:
      overview?.overdueTasks ?? activeTasks.filter((t) => isOverdue(t.dueDate, t.status)).length,
    notices: overview?.openNotices ?? allNotices.length,
  };

  if (loadingMemberships && memberships.length === 0) {
    return (
      <main id="main-content" className="min-h-screen bg-[#F2F2F2] flex flex-col items-center justify-center gap-4 p-6">
        <GearSpinner size={68} className="text-[#070707]" accentColor="#3EA898" label="Loading teams" />
        <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-black/60">
          Loading your teams…
        </p>
      </main>
    );
  }

  return (
    <main id="main-content" className="min-h-screen bg-[#F2F2F2] text-[#070707]">
      {/* ═══ FULL-VIEWPORT INITIAL FOLD: CENTERED HERO + 4-TILE STRIP ═══ */}
      <div className="flex flex-col min-h-[calc(100svh-44px)]">
        <section className="relative flex-1 flex flex-col justify-center bg-[#070707] text-white border-b border-white/[0.12] overflow-x-clip">
          <HeroToroidalVortexCanvas variant="hero" />
          <FilmGrainOverlay opacity={0.48} />
          <LinedGrid dark withTicks />

          <div className="relative z-10 mx-auto w-full min-w-0 max-w-[1440px] px-4 sm:px-8 lg:px-10 py-14 sm:py-20 overflow-hidden">
            <div className="w-full min-w-0 max-w-3xl mx-auto flex flex-col items-center text-center space-y-4">
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/45">
                Student Operations · Committees & Press
              </span>

              <TextReveal
                as="h1"
                trigger="onAppear"
                duration={140}
                pause={0}
                delay={0}
                text="Teams."
                revealColor="#3EA898"
                revealColor2="#FFFFFF"
                beforeColor="rgba(255,255,255,0.14)"
                afterColor="#FFFFFF"
                className="font-display font-normal tracking-[-0.035em] text-4xl sm:text-5xl lg:text-6xl leading-[1.02] text-white"
              />

              <p className="text-sm sm:text-base text-white/65 max-w-lg leading-relaxed">
                Track committee tasks, read team notices, message your team heads, or apply for open roles.
              </p>

              <StickyPortalTabs tabs={TABS} activeTab={tab} onChange={setTab} />
            </div>
          </div>
        </section>

        {/* Full-width 4-tile signal strip */}
        <div className="w-full grid grid-cols-2 lg:grid-cols-4 border-b-2 border-[#070707]">
          <button
            onClick={() => setTab("overview")}
            style={{ backgroundColor: SIGNAL.teal, color: SIGNAL.obsidian }}
            className="text-left px-5 sm:px-7 py-5 sm:py-6 border-r border-b lg:border-b-0 border-[#070707]/25 hover:brightness-95 transition-all"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-75">
              My Teams
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {stats.teams}
            </p>
          </button>

          <button
            onClick={() => {
              setTaskFilter("active");
              setTab("tasks");
            }}
            style={{ backgroundColor: SIGNAL.lavender, color: "#FFFFFF" }}
            className="text-left px-5 sm:px-7 py-5 sm:py-6 lg:border-r border-b lg:border-b-0 border-[#070707]/25 hover:brightness-95 transition-all"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-85">
              Active Tasks
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {stats.activeTasks}
            </p>
          </button>

          <button
            onClick={() => {
              setTaskFilter("active");
              setTab("tasks");
            }}
            style={{ backgroundColor: SIGNAL.crimson, color: "#FFFFFF" }}
            className="text-left px-5 sm:px-7 py-5 sm:py-6 border-r border-[#070707]/25 hover:brightness-95 transition-all"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-85">
              Overdue
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {stats.overdueTasks}
            </p>
          </button>

          <button
            onClick={() => setTab("notices")}
            style={{ backgroundColor: SIGNAL.sunny, color: SIGNAL.obsidian }}
            className="text-left px-5 sm:px-7 py-5 sm:py-6 hover:brightness-95 transition-all"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-75">
              Team Notices
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {stats.notices}
            </p>
          </button>
        </div>
      </div>

      {/* ═══ MAIN WORKSPACE ═══ */}
      <div className="mx-auto w-full max-w-7xl min-h-[75vh] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
        {/* Team Head Banner */}
        {isTeamHead && (
          <div
            className="border-2 border-[#070707] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            style={{ backgroundColor: SIGNAL.lime, color: SIGNAL.obsidian }}
          >
            <div className="space-y-1">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] opacity-75">
                Team Head Access
              </p>
              <h2 className="font-display font-bold text-xl sm:text-2xl">
                You head a team this session
              </h2>
              <p className="text-sm opacity-80 max-w-xl">
                Manage members, assign tasks, post notices, and broadcast updates from the Team Head Portal.
              </p>
            </div>
            <Link
              href="/dashboard/team-head"
              className={`${TACTILE_DARK} shrink-0 px-5 py-3 font-mono text-xs font-bold uppercase tracking-wider`}
            >
              Open Portal →
            </Link>
          </div>
        )}

        {/* ── OVERVIEW ──────────────────────────────────────── */}
        {tab === "overview" && (
          <div className="space-y-6">
            {memberships.length > 0 ? (
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display font-bold text-xl sm:text-2xl text-[#070707]">
                    My Teams
                  </h2>
                  <span className="font-mono text-[11px] uppercase text-black/55">
                    {memberships.length} active
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {memberships.map((m) => {
                    const accent = TEAM_COLORS[m.unitSlug] || SIGNAL.teal;
                    return (
                      <article
                        key={m.unitSlug}
                        className="bg-white border-2 border-[#070707] p-5 sm:p-6 flex flex-col justify-between gap-4"
                        style={{ borderTopWidth: 4, borderTopColor: accent }}
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="font-display font-bold text-lg text-[#070707]">
                              {m.unitLabel}
                            </h3>
                            <span className="font-mono text-[10px] font-bold uppercase px-2 py-0.5 bg-[#F2F2F2] border border-[#070707]/30 shrink-0">
                              {m.memberCount} member{m.memberCount !== 1 ? "s" : ""}
                            </span>
                          </div>
                          {m.joinedAt && (
                            <p className="font-mono text-[11px] text-black/50 uppercase">
                              Joined {formatDate(m.joinedAt)}
                            </p>
                          )}
                        </div>

                        {m.head && (
                          <div className="pt-3 border-t border-black/10 flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-mono text-[10px] uppercase tracking-wider text-black/45">
                                Team Head
                              </p>
                              <p className="text-sm font-bold text-[#070707] truncate">
                                {m.head.firstName} {m.head.lastName}
                              </p>
                            </div>
                            {m.head.userId !== userProfile?.id && (
                              <Link
                                href={buildMessagesHref({
                                  userId: m.head.userId,
                                  userName: `${m.head.firstName} ${m.head.lastName}`,
                                  userEmail: m.head.email,
                                  context: "team_head",
                                  contextId: m.unitSlug,
                                  contextLabel: m.unitLabel,
                                })}
                                className={`${TACTILE_LIGHT} px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider shrink-0`}
                              >
                                Message →
                              </Link>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              </section>
            ) : (
              <section className="bg-white border-2 border-[#070707] border-t-4 border-t-[#8E74D1] p-8 sm:p-10 text-center space-y-3">
                <span className="inline-block font-mono text-[10px] font-bold uppercase px-2 py-0.5 bg-[#070707] text-white">
                  No Memberships Yet
                </span>
                <h3 className="font-display font-bold text-xl text-[#070707]">
                  You&apos;re not in any team yet
                </h3>
                <p className="text-sm text-black/60 max-w-md mx-auto">
                  Browse open committee and press roles on the Applications page to get started.
                </p>
                <div className="pt-2">
                  <Link
                    href="/dashboard/applications"
                    className={`${TACTILE_DARK} px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-wider`}
                  >
                    Browse Applications →
                  </Link>
                </div>
              </section>
            )}

            {/* Quick preview grid: Tasks + Notices */}
            {memberships.length > 0 && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <section className="bg-white border-2 border-[#070707] border-t-4 border-t-[#8E74D1] p-5 sm:p-6">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-black/10">
                    <h3 className="font-display font-bold text-lg">Active Tasks</h3>
                    <button
                      onClick={() => setTab("tasks")}
                      className="font-mono text-[11px] font-bold uppercase hover:text-[#F02B42] transition-colors"
                    >
                      View all →
                    </button>
                  </div>
                  {activeTasks.length === 0 ? (
                    <p className="py-6 text-sm text-black/55">No active tasks assigned.</p>
                  ) : (
                    <div className="divide-y divide-black/10">
                      {activeTasks.slice(0, 4).map((t) => {
                        const overdue = isOverdue(t.dueDate, t.status);
                        return (
                          <div
                            key={`${t.unitSlug}-${t.id}`}
                            className="py-3 flex items-start justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="font-display font-bold text-sm text-[#070707] truncate">
                                {t.title}
                              </p>
                              <p className="font-mono text-[10px] uppercase text-black/50 mt-0.5">
                                {t.unitLabel}
                                {t.dueDate ? ` · Due ${formatDate(t.dueDate)}` : ""}
                              </p>
                            </div>
                            <span
                              className="shrink-0 font-mono text-[10px] font-bold uppercase px-2 py-0.5"
                              style={{
                                backgroundColor: overdue
                                  ? SIGNAL.crimson
                                  : (PRIORITY_BADGE[t.priority]?.bg ?? "#E5E5E5"),
                                color: overdue
                                  ? "#FFFFFF"
                                  : (PRIORITY_BADGE[t.priority]?.color ?? SIGNAL.obsidian),
                              }}
                            >
                              {overdue ? "Overdue" : t.priority}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                <section className="bg-white border-2 border-[#070707] border-t-4 border-t-[#E0B434] p-5 sm:p-6">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-black/10">
                    <h3 className="font-display font-bold text-lg">Latest Notices</h3>
                    <button
                      onClick={() => setTab("notices")}
                      className="font-mono text-[11px] font-bold uppercase hover:text-[#F02B42] transition-colors"
                    >
                      View all →
                    </button>
                  </div>
                  {allNotices.length === 0 ? (
                    <p className="py-6 text-sm text-black/55">No team notices yet.</p>
                  ) : (
                    <div className="divide-y divide-black/10">
                      {allNotices.slice(0, 4).map((n) => (
                        <div key={`${n.unitSlug}-${n.id}`} className="py-3 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-[10px] font-bold uppercase text-black/55">
                              {n.unitLabel}
                            </span>
                            {n.isPinned && (
                              <span
                                className="font-mono text-[9px] font-bold uppercase px-1.5 py-0.5"
                                style={{ backgroundColor: SIGNAL.sunny, color: SIGNAL.obsidian }}
                              >
                                Pinned
                              </span>
                            )}
                          </div>
                          <p className="font-display font-bold text-sm text-[#070707] truncate">
                            {n.title}
                          </p>
                          <p className="text-xs text-black/60 line-clamp-1">{n.content}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* Quick Access row */}
            {visibleCards.length > 0 && (
              <section className="space-y-3">
                <h2 className="font-display font-bold text-xl text-[#070707]">Quick Access</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {visibleCards.map((card) => (
                    <Link
                      key={card.name}
                      href={card.href}
                      className="group bg-white border-2 border-[#070707] p-5 sm:p-6 hover:bg-[#070707] hover:text-white transition-colors flex flex-col justify-between gap-4"
                      style={{ borderTopWidth: 4, borderTopColor: card.accent }}
                    >
                      <div className="space-y-1.5">
                        <span
                          className="inline-block font-mono text-[10px] font-bold uppercase px-2 py-0.5"
                          style={{
                            backgroundColor: card.accent,
                            color: "#FFFFFF",
                          }}
                        >
                          {card.tag}
                        </span>
                        <h3 className="font-display font-bold text-xl">{card.name}</h3>
                        <p className="text-sm opacity-70 leading-relaxed">{card.description}</p>
                      </div>
                      <span className="font-mono text-[11px] font-bold uppercase tracking-wider">
                        Open →
                      </span>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* ── TASKS ─────────────────────────────────────────── */}
        {tab === "tasks" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex border-2 border-[#070707] bg-white p-1 gap-1">
                {(["active", "done", "all"] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => setTaskFilter(f)}
                    className={`px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider transition-colors ${
                      taskFilter === f
                        ? "bg-[#070707] text-white"
                        : "text-black/65 hover:text-[#070707]"
                    }`}
                  >
                    {f === "active"
                      ? `Active (${activeTasks.length})`
                      : f === "done"
                        ? `Done (${allTasks.length - activeTasks.length})`
                        : `All (${allTasks.length})`}
                  </button>
                ))}
              </div>
            </div>

            {filteredTasks.length === 0 ? (
              <div className="bg-white border-2 border-[#070707] p-10 text-center text-sm text-black/55">
                No {taskFilter === "all" ? "" : `${taskFilter} `}tasks found.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredTasks.map((t) => {
                  const status = STATUS_META[t.status] || STATUS_META.pending;
                  const prio = PRIORITY_BADGE[t.priority] || PRIORITY_BADGE.normal;
                  const overdue = isOverdue(t.dueDate, t.status);
                  const isUpdating = updatingTask === t.id;
                  return (
                    <article
                      key={`${t.unitSlug}-${t.id}`}
                      className="bg-white border-2 border-[#070707] p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                      style={{
                        borderTopWidth: 4,
                        borderTopColor: overdue
                          ? SIGNAL.crimson
                          : TEAM_COLORS[t.unitSlug] || SIGNAL.lavender,
                      }}
                    >
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[10px] font-bold uppercase px-2 py-0.5 bg-[#F2F2F2] border border-[#070707]/25">
                            {t.unitLabel}
                          </span>
                          <span
                            className="font-mono text-[10px] font-bold uppercase px-2 py-0.5"
                            style={{ backgroundColor: prio.bg, color: prio.color }}
                          >
                            {t.priority}
                          </span>
                          {overdue && (
                            <span
                              className="font-mono text-[10px] font-bold uppercase px-2 py-0.5 text-white"
                              style={{ backgroundColor: SIGNAL.crimson }}
                            >
                              Overdue
                            </span>
                          )}
                        </div>
                        <h4 className="font-display font-bold text-base text-[#070707]">
                          {t.title}
                        </h4>
                        {t.description && (
                          <p className="text-sm text-black/70 leading-relaxed">{t.description}</p>
                        )}
                        <p className="font-mono text-[10px] uppercase text-black/50 pt-1">
                          {t.dueDate ? `Due ${formatDate(t.dueDate)}` : "No due date"} ·{" "}
                          {timeAgo(t.createdAt)}
                        </p>
                      </div>

                      <div className="flex sm:flex-col items-center sm:items-end gap-2 shrink-0">
                        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-black/70">
                          <span
                            className="w-2 h-2 inline-block"
                            style={{ backgroundColor: status.dot }}
                          />
                          {status.label}
                        </span>
                        <select
                          value={t.status}
                          disabled={isUpdating}
                          onChange={(e) => updateTaskStatus(t.unitSlug, t.id, e.target.value)}
                          aria-label="Update task status"
                          className="bg-white border-2 border-[#070707] px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-[#070707] focus:outline-none focus:border-[#F02B42] disabled:opacity-40"
                        >
                          <option value="pending">Pending</option>
                          <option value="in_progress">In Progress</option>
                          <option value="done">Done</option>
                        </select>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── NOTICES ───────────────────────────────────────── */}
        {tab === "notices" && (
          <div className="space-y-3">
            {allNotices.length === 0 ? (
              <div className="bg-white border-2 border-[#070707] p-10 text-center text-sm text-black/55">
                No notices posted across your teams yet.
              </div>
            ) : (
              allNotices.map((n) => (
                <article
                  key={`${n.unitSlug}-${n.id}`}
                  className="bg-white border-2 border-[#070707] p-5 sm:p-6 space-y-2"
                  style={{
                    borderTopWidth: 4,
                    borderTopColor: n.isPinned
                      ? SIGNAL.sunny
                      : TEAM_COLORS[n.unitSlug] || SIGNAL.teal,
                  }}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[10px] font-bold uppercase px-2 py-0.5 bg-[#F2F2F2] border border-[#070707]/25">
                      {n.unitLabel}
                    </span>
                    {n.isPinned && (
                      <span
                        className="font-mono text-[10px] font-bold uppercase px-2 py-0.5"
                        style={{ backgroundColor: SIGNAL.sunny, color: SIGNAL.obsidian }}
                      >
                        Pinned
                      </span>
                    )}
                  </div>
                  <h4 className="font-display font-bold text-lg text-[#070707]">{n.title}</h4>
                  <p className="text-sm text-black/75 whitespace-pre-line leading-relaxed">
                    {n.content}
                  </p>
                  <p className="font-mono text-[10px] uppercase text-black/50 pt-1">
                    {n.createdByName} · {timeAgo(n.createdAt)}
                  </p>
                </article>
              ))
            )}
          </div>
        )}

        {/* ── EXPLORE ───────────────────────────────────────── */}
        {tab === "explore" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {visibleCards.map((card) => (
              <Link
                key={card.name}
                href={card.href}
                className="group bg-white border-2 border-[#070707] p-6 sm:p-8 hover:bg-[#070707] hover:text-white transition-colors flex flex-col justify-between gap-5"
                style={{ borderTopWidth: 4, borderTopColor: card.accent }}
              >
                <div className="space-y-2">
                  <span
                    className="inline-block font-mono text-[10px] font-bold uppercase px-2 py-0.5"
                    style={{
                      backgroundColor: card.accent,
                      color: "#FFFFFF",
                    }}
                  >
                    {card.tag}
                  </span>
                  <h3 className="font-display font-bold text-2xl">{card.name}</h3>
                  <p className="text-sm opacity-75 leading-relaxed">{card.description}</p>
                </div>
                <span className="font-mono text-xs font-bold uppercase tracking-wider">
                  Open {card.name} →
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
