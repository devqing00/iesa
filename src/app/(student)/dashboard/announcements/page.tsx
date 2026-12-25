"use client";

import FullScreenLoader from "@/components/ui/FullScreenLoader";
import Pagination from "@/components/ui/Pagination";
import { Modal } from "@/components/ui/Modal";
import { useState, useEffect, Suspense, useMemo } from "react";
import { useAuth } from "@/context/AuthContext";
import { usePermissions } from "@/context/PermissionsContext";
import { getApiUrl } from "@/lib/api";
import { useSearchParams } from "next/navigation";
import DOMPurify from "isomorphic-dompurify";
import type { AnnouncementAttachment } from "@/lib/api/types";
import { interpolatePersonalization } from "@/lib/personalization";
import {
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
  ScrollFocusReveal,
} from "@/components/landing/MotionPrimitives";
import { TextReveal } from "@/components/landing/TextReveal";
import {
  TACTILE_DARK,
  TACTILE_LIGHT,
} from "@/components/student/StudentPrimitives";

/* ─── Types ─────────────────────────────────────────────────────── */

interface Announcement {
  id: string;
  title: string;
  content: string;
  category: string;
  priority: string;
  targetAudience?:
    | "all"
    | "ipe"
    | "external"
    | "exco_only"
    | "team_leads_only"
    | "class_rep_and_assistant"
    | "specific_students"
    | "specific_levels";
  authorName?: string;
  author?: {
    firstName: string;
    lastName: string;
    role: string;
  };
  attachments?: AnnouncementAttachment[];
  createdAt: string;
  updatedAt: string;
  viewCount: number;
}

interface BellNotice {
  _id: string;
  title: string;
  message: string;
  type: string;
  link?: string | null;
  createdAt: string;
  isRead: boolean;
}

const PRIORITY_STYLE: Record<string, { bg: string; ink: string; bar: string }> = {
  urgent: { bg: "#F02B42", ink: "#FFFFFF", bar: "#F02B42" },
  high: { bg: "#E0B434", ink: "#070707", bar: "#E0B434" },
  normal: { bg: "#3EA898", ink: "#070707", bar: "#3EA898" },
  low: { bg: "#8E74D1", ink: "#FFFFFF", bar: "#8E74D1" },
};

function stripHtmlPreview(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function getAuthorLabel(a: Announcement): string {
  return a.authorName || (a.author ? `${a.author.firstName} ${a.author.lastName}` : "IESA Admin");
}

/* ─── Component ─────────────────────────────────────────────────── */

export default function AnnouncementsPage() {
  return (
    <Suspense fallback={<FullScreenLoader size="md" label="Loading announcements..." />}>
      <AnnouncementsContent />
    </Suspense>
  );
}

function AnnouncementsContent() {
  const { user, getAccessToken } = useAuth();
  const { hasPermission, loaded: permissionsLoaded } = usePermissions();
  const searchParams = useSearchParams();
  const highlightId = searchParams.get("highlight") || searchParams.get("announcementId");

  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<"all" | "unread" | "read">("all");
  const [sortBy, setSortBy] = useState<"newest" | "oldest" | "priority">("newest");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [activeAnnouncement, setActiveAnnouncement] = useState<Announcement | null>(null);
  const [readAnnouncements, setReadAnnouncements] = useState<Set<string>>(new Set());
  const [markingAll, setMarkingAll] = useState(false);

  const [bellNotices, setBellNotices] = useState<BellNotice[]>([]);
  const [bellFilter, setBellFilter] = useState<"all" | "timetable">("all");
  const [highlightApplied, setHighlightApplied] = useState(false);
  const [page, setPage] = useState(1);
  const ITEMS_PER_PAGE = 8;

  useEffect(() => {
    setPage(1);
  }, [filter, sortBy, priorityFilter, search]);

  useEffect(() => {
    if (user) {
      fetchAnnouncements();
      fetchReadStatus();
      fetchBellNotices();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  useEffect(() => {
    if (highlightId && announcements.length > 0 && !highlightApplied) {
      const target = announcements.find((a) => a.id === highlightId);
      if (target) {
        setActiveAnnouncement(target);
        markAsRead(target.id);
      }
      setHighlightApplied(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlightId, announcements, highlightApplied]);

  const fetchAnnouncements = async () => {
    if (!user) return;
    try {
      setLoading(true);
      const token = await getAccessToken();
      const response = await fetch(getApiUrl("/api/v1/announcements/"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      const items = data.items ?? data;
      setAnnouncements(
        items.map((item: Announcement & { _id?: string }) => ({
          ...item,
          id: item.id || item._id,
        })),
      );
    } catch {
      setError("Failed to load announcements. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const fetchReadStatus = async () => {
    if (!user) return;
    try {
      const token = await getAccessToken();
      const response = await fetch(getApiUrl("/api/v1/announcements/reads/me"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.ok) {
        const readIds = await response.json();
        setReadAnnouncements(new Set(readIds));
      }
    } catch {
      // non-blocking
    }
  };

  const fetchBellNotices = async () => {
    if (!user) return;
    try {
      const token = await getAccessToken();
      const response = await fetch(getApiUrl("/api/v1/notifications/?limit=30"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) return;
      const data: BellNotice[] = await response.json();
      const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
      const now = Date.now();
      const notices = (Array.isArray(data) ? data : [])
        .filter((n) => {
          const type = (n.type || "").toLowerCase();
          if (
            ![
              "announcement",
              "payment",
              "event",
              "team_task",
              "team_application",
              "planner_reminder",
              "system",
              "timetable",
              "timetable_reminder",
            ].includes(type)
          ) {
            return false;
          }
          const createdTime = new Date(n.createdAt).getTime();
          return !isNaN(createdTime) && now - createdTime <= SEVEN_DAYS_MS;
        })
        .slice(0, 8);
      setBellNotices(notices);
    } catch {
      // non-blocking
    }
  };

  const visibleBellNotices =
    bellFilter === "timetable"
      ? bellNotices.filter((n) => ["timetable", "timetable_reminder"].includes((n.type || "").toLowerCase()))
      : bellNotices;

  const isClassRepOrAssistant = permissionsLoaded && hasPermission("class_rep:view_cohort");
  const canUseCohort = permissionsLoaded && !isClassRepOrAssistant;

  const getNoticeHref = (notice: BellNotice) => {
    if (!notice.link) return "/dashboard/announcements";
    if (notice.type === "announcement" && notice.link.startsWith("/admin/announcements")) {
      const [, query] = notice.link.split("?");
      return query ? `/dashboard/announcements?${query}` : "/dashboard/announcements";
    }
    return notice.link;
  };

  const getNoticeAction = (notice: BellNotice): { label: string; href: string } => {
    const text = `${notice.title || ""} ${notice.message || ""}`.toLowerCase();
    const type = (notice.type || "").toLowerCase();
    if (type.includes("payment") || text.includes("pay")) return { label: "Pay", href: "/dashboard/payments" };
    if ((text.includes("vote") || text.includes("poll")) && canUseCohort) {
      return { label: "Vote", href: "/dashboard/cohort?tab=polls" };
    }
    if ((text.includes("class note") || text.includes("note")) && canUseCohort) {
      return { label: "Note", href: "/dashboard/cohort?tab=notes" };
    }
    if (type.includes("timetable") || type.includes("class_status") || text.includes("class")) {
      return { label: "Schedule", href: "/dashboard/timetable" };
    }
    return { label: "Open", href: getNoticeHref(notice) };
  };

  const trackUsefulAction = async (actionType: string) => {
    if (!user) return;
    try {
      const token = await getAccessToken();
      await fetch(getApiUrl("/api/v1/growth/rewards/action"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ actionType }),
      });
    } catch {
      // non-blocking
    }
  };

  const markAsRead = async (id: string) => {
    if (!user || readAnnouncements.has(id)) return;
    try {
      const token = await getAccessToken();
      await fetch(getApiUrl(`/api/v1/announcements/${id}/read`), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      setReadAnnouncements((prev) => new Set([...prev, id]));
    } catch {
      // non-blocking
    }
  };

  const handleMarkAllRead = async () => {
    const unreadIds = announcements.filter((a) => !readAnnouncements.has(a.id)).map((a) => a.id);
    if (!user || unreadIds.length === 0) return;
    setMarkingAll(true);
    try {
      const token = await getAccessToken();
      await Promise.all(
        unreadIds.slice(0, 25).map((id) =>
          fetch(getApiUrl(`/api/v1/announcements/${id}/read`), {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
          }),
        ),
      );
      setReadAnnouncements((prev) => new Set([...prev, ...unreadIds]));
    } finally {
      setMarkingAll(false);
    }
  };

  const openReader = (announcement: Announcement) => {
    setActiveAnnouncement(announcement);
    void markAsRead(announcement.id);
  };

  const PRIORITY_ORDER: Record<string, number> = { urgent: 4, high: 3, normal: 2, low: 1 };

  const sorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...announcements]
      .filter((a) => {
        if (filter === "read" && !readAnnouncements.has(a.id)) return false;
        if (filter === "unread" && readAnnouncements.has(a.id)) return false;
        if (priorityFilter !== "all" && a.priority?.toLowerCase() !== priorityFilter) return false;
        if (q) {
          const hay = [a.title, stripHtmlPreview(a.content), a.category, getAuthorLabel(a)].join(" ").toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "oldest") return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        if (sortBy === "priority") {
          return (PRIORITY_ORDER[b.priority?.toLowerCase()] || 0) - (PRIORITY_ORDER[a.priority?.toLowerCase()] || 0);
        }
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [announcements, filter, readAnnouncements, priorityFilter, search, sortBy]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pick spotlight memo: highest-priority unread item if available, otherwise first sorted item
  const featured = useMemo(() => {
    if (sorted.length === 0 || search.trim() || page > 1) return null;
    const unreadUrgent = sorted.find(
      (a) => !readAnnouncements.has(a.id) && a.priority?.toLowerCase() === "urgent",
    );
    const firstUnread = sorted.find((a) => !readAnnouncements.has(a.id));
    return unreadUrgent ?? firstUnread ?? sorted[0];
  }, [sorted, readAnnouncements, search, page]);

  const gridItems = useMemo(() => {
    const rest = featured ? sorted.filter((a) => a.id !== featured.id) : sorted;
    return rest;
  }, [sorted, featured]);

  const totalPages = Math.max(1, Math.ceil(gridItems.length / ITEMS_PER_PAGE));
  const paginatedAnnouncements = gridItems.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);
  const unreadCount = Math.max(0, announcements.length - readAnnouncements.size);

  return (
    <div className="min-h-screen bg-[#F2F2F2] text-[#070707]">
      {/* ══════════════════════ FULL-VIEWPORT INITIAL FOLD: CENTERED HERO + 4-TILE STRIP ══════════════════════ */}
      <div className="flex flex-col min-h-[calc(100svh-44px)]">
        <section className="relative flex-1 flex flex-col justify-center bg-[#070707] text-white border-b border-white/[0.12] overflow-x-clip">
          <HeroToroidalVortexCanvas variant="hero" />
          <FilmGrainOverlay opacity={0.48} />
          <LinedGrid dark withTicks />

          <div className="relative z-10 mx-auto w-full max-w-[1440px] px-4 sm:px-8 lg:px-10 py-14 sm:py-20">
            <div className="max-w-3xl mx-auto flex flex-col items-center text-center space-y-4">
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/45">
                Department Feed
              </span>

              <TextReveal
                as="h1"
                trigger="onAppear"
                duration={140}
                pause={0}
                delay={0}
                text="Announcements."
                revealColor="#F02B42"
                revealColor2="#FFFFFF"
                beforeColor="rgba(255,255,255,0.14)"
                afterColor="#FFFFFF"
                className="font-display font-normal tracking-[-0.035em] text-4xl sm:text-5xl lg:text-6xl leading-[1.02] text-white"
              />

              <p className="text-sm sm:text-base text-white/65 max-w-lg leading-relaxed">
                {unreadCount > 0 ? (
                  <>
                    You have{" "}
                    <span className="text-[#F02B42] font-semibold">
                      {unreadCount} unread {unreadCount === 1 ? "update" : "updates"}
                    </span>{" "}
                    from the department.
                  </>
                ) : (
                  "Department memos, exam schedules, and class updates in one place."
                )}
              </p>

              {/* Labeled view switch */}
              <div className="flex flex-col items-center gap-1.5 pt-4 w-full">
                <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-white/45">
                  Switch View
                </span>
                <div
                  role="tablist"
                  aria-label="Announcement read status"
                  className="grid grid-cols-3 sm:inline-flex max-w-full border border-white/20 bg-white/[0.04] p-0.5"
                >
                  {[
                    { key: "all" as const, label: `All (${announcements.length})`, bg: "#FFFFFF", ink: "#070707" },
                    { key: "unread" as const, label: `Unread (${unreadCount})`, bg: "#F02B42", ink: "#FFFFFF" },
                    { key: "read" as const, label: `Read (${readAnnouncements.size})`, bg: "#84CC3D", ink: "#070707" },
                  ].map((tab) => {
                    const active = filter === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        data-cursor="button"
                        onClick={() => setFilter(tab.key)}
                        className="px-3 sm:px-4 py-2 text-[11px] sm:text-xs font-bold whitespace-nowrap transition-colors"
                        style={{
                          backgroundColor: active ? tab.bg : "transparent",
                          color: active ? tab.ink : "rgba(255,255,255,0.75)",
                        }}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Full-width 4-tile signal strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-[#070707]">
          {[
            { label: "Total", value: String(announcements.length), bg: "#8E74D1", ink: "#FFFFFF" },
            { label: "Unread", value: String(unreadCount), bg: "#F02B42", ink: "#FFFFFF" },
            { label: "Read", value: String(readAnnouncements.size), bg: "#84CC3D", ink: "#070707" },
            { label: "Recent Alerts", value: String(bellNotices.length), bg: "#E0B434", ink: "#070707" },
          ].map((tile) => (
            <div
              key={tile.label}
              className="px-4 sm:px-7 py-4 sm:py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-3 border-black/15 border-r [&:nth-child(2n)]:border-r-0 lg:[&:nth-child(2n)]:border-r lg:last:border-r-0 border-b lg:border-b-0 [&:nth-last-child(-n+2)]:border-b-0 min-w-0"
              style={{ backgroundColor: tile.bg, color: tile.ink }}
            >
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-85">
                {tile.label}
              </span>
              <span className="font-display font-bold text-lg sm:text-2xl leading-none truncate">
                {tile.value}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* ── Bento Body Canvas ── */}
      <section className="relative overflow-x-clip bg-[#F2F2F2]">
        <LinedGrid withTicks />
        <div className="relative z-10 mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-10 py-8 sm:py-12 space-y-6">
          {/* Compact Search + Filter + Mark All Read Bar */}
          <div className="bg-white border-2 border-[#070707] p-3 sm:p-3.5 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search memos, topics, or sender…"
                className="w-full sm:max-w-xs bg-[#FAFAFA] border border-black/20 px-3.5 py-2 text-xs text-[#070707] placeholder:text-black/40 focus:border-[#070707] focus:bg-white focus:outline-none"
              />
              <div className="flex flex-wrap gap-1.5">
                {["all", "urgent", "high", "normal", "low"].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPriorityFilter(p)}
                    className={`px-2.5 py-1.5 border font-mono text-[10px] font-bold uppercase transition-colors ${
                      priorityFilter === p
                        ? "border-[#070707] bg-[#0B0B0B] text-white"
                        : "border-black/20 bg-white text-black/60 hover:border-[#070707]"
                    }`}
                  >
                    {p === "all" ? "All" : p}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as "newest" | "oldest" | "priority")}
                aria-label="Sort announcements"
                className="bg-[#FAFAFA] border border-black/25 px-3 py-2 font-mono text-[10px] font-bold uppercase text-[#070707] focus:border-[#070707] focus:outline-none"
              >
                <option value="newest">Newest First</option>
                <option value="oldest">Oldest First</option>
                <option value="priority">By Priority</option>
              </select>
              {unreadCount > 0 && (
                <button
                  type="button"
                  disabled={markingAll}
                  onClick={handleMarkAllRead}
                  className={`${TACTILE_LIGHT} px-3 py-2 text-[10px] font-bold whitespace-nowrap disabled:opacity-45`}
                >
                  {markingAll ? "Updating…" : "Mark All Read"}
                </button>
              )}
            </div>
          </div>

          {error && (
            <div className="bg-[#FFF1F2] border-2 border-[#F02B42] p-4 flex items-center gap-3">
              <span className="px-2 py-0.5 bg-[#F02B42] text-white font-mono text-[10px] font-bold uppercase shrink-0">
                Error
              </span>
              <p className="text-sm text-[#070707]">{error}</p>
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-8 h-64 bg-white border-2 border-black/15 animate-pulse" />
              <div className="lg:col-span-4 h-64 bg-white border-2 border-black/15 animate-pulse" />
            </div>
          ) : (
            <ScrollFocusReveal maxBlur={4} maxShift={10}>
              <div className="space-y-5">
                {/* ═══ BENTO ROW 1: FEATURED MEMO + RECENT ALERTS ═══ */}
                {(featured || bellNotices.length > 0) && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                    {featured ? (
                      <button
                        type="button"
                        onClick={() => openReader(featured)}
                        className={`${
                          bellNotices.length > 0 ? "lg:col-span-8" : "lg:col-span-12"
                        } text-left bg-[#0B0B0B] text-white border-2 border-[#070707] border-t-4 p-6 sm:p-8 flex flex-col justify-between gap-6 hover:bg-[#141414] transition-colors group min-w-0`}
                        style={{
                          borderTopColor:
                            (PRIORITY_STYLE[featured.priority?.toLowerCase()] ?? PRIORITY_STYLE.normal).bar,
                        }}
                      >
                        <div className="space-y-3 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider"
                              style={{
                                backgroundColor:
                                  (PRIORITY_STYLE[featured.priority?.toLowerCase()] ?? PRIORITY_STYLE.normal).bg,
                                color:
                                  (PRIORITY_STYLE[featured.priority?.toLowerCase()] ?? PRIORITY_STYLE.normal).ink,
                              }}
                            >
                              {featured.priority || "normal"}
                            </span>
                            {!readAnnouncements.has(featured.id) && (
                              <span className="px-2 py-0.5 bg-white text-[#070707] font-mono text-[9px] font-bold uppercase">
                                New
                              </span>
                            )}
                            <span className="font-mono text-[10px] text-white/50 uppercase">
                              {featured.category}
                            </span>
                          </div>

                          <h2 className="font-display font-bold text-2xl sm:text-3xl text-white leading-tight break-words">
                            {interpolatePersonalization(featured.title, user)}
                          </h2>

                          <p className="text-sm text-white/70 line-clamp-3 leading-relaxed max-w-2xl">
                            {stripHtmlPreview(interpolatePersonalization(featured.content, user))}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-white/15">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[10px] text-white/55 uppercase">
                            <span>{getAuthorLabel(featured)}</span>
                            <span>·</span>
                            <span>
                              {new Date(featured.createdAt).toLocaleDateString("en-US", {
                                month: "short",
                                day: "numeric",
                                year: "numeric",
                              })}
                            </span>
                            {featured.attachments && featured.attachments.length > 0 && (
                              <span className="text-[#3EA898]">
                                · {featured.attachments.length}{" "}
                                {featured.attachments.length === 1 ? "file" : "files"}
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-xs font-bold text-[#F02B42] group-hover:translate-x-1 transition-transform">
                            Read Memo →
                          </span>
                        </div>
                      </button>
                    ) : null}

                    {bellNotices.length > 0 && (
                      <div
                        className={`${
                          featured ? "lg:col-span-4" : "lg:col-span-12"
                        } bg-white border-2 border-[#070707] border-t-4 border-t-[#E0B434] flex flex-col min-w-0`}
                      >
                        <div className="px-4 py-3 border-b border-black/15 flex items-center justify-between gap-2 shrink-0">
                          <div>
                            <span className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-[#6E5409] block">
                              Last 7 Days
                            </span>
                            <h3 className="font-display font-bold text-base text-[#070707]">Recent Alerts</h3>
                          </div>
                          <div className="inline-flex border border-[#070707]">
                            <button
                              type="button"
                              onClick={() => setBellFilter("all")}
                              className={`px-2 py-1 font-mono text-[9px] font-bold uppercase ${
                                bellFilter === "all" ? "bg-[#0B0B0B] text-white" : "bg-white text-black/60"
                              }`}
                            >
                              All
                            </button>
                            <button
                              type="button"
                              onClick={() => setBellFilter("timetable")}
                              className={`px-2 py-1 font-mono text-[9px] font-bold uppercase border-l border-[#070707] ${
                                bellFilter === "timetable" ? "bg-[#F02B42] text-white" : "bg-white text-black/60"
                              }`}
                            >
                              Classes
                            </button>
                          </div>
                        </div>

                        <div className="divide-y divide-black/10 max-h-[290px] overflow-y-auto flex-1">
                          {visibleBellNotices.length === 0 ? (
                            <p className="p-5 font-mono text-xs text-black/45 text-center">No class alerts this week.</p>
                          ) : (
                            visibleBellNotices.map((notice) => {
                              const act = getNoticeAction(notice);
                              return (
                                <div
                                  key={notice._id}
                                  className={`px-4 py-3 flex items-start justify-between gap-3 ${
                                    notice.isRead ? "bg-[#FAFAFA]" : "bg-white border-l-4 border-l-[#F02B42]"
                                  }`}
                                >
                                  <a href={getNoticeHref(notice)} className="min-w-0 flex-1 hover:opacity-80">
                                    <p className="text-xs font-bold text-[#070707] truncate">
                                      {interpolatePersonalization(notice.title, user)}
                                    </p>
                                    <p className="text-[11px] text-black/55 line-clamp-1 mt-0.5">
                                      {interpolatePersonalization(notice.message, user)}
                                    </p>
                                  </a>
                                  <a
                                    href={act.href}
                                    onClick={() => {
                                      void trackUsefulAction(
                                        `notice_action:${act.label.toLowerCase().replace(/\s+/g, "_")}`,
                                      );
                                    }}
                                    className="px-2 py-1 border border-black/20 font-mono text-[9px] font-bold uppercase hover:border-[#070707] shrink-0"
                                  >
                                    {act.label}
                                  </a>
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* ═══ BENTO ROW 2: 2-COLUMN ANNOUNCEMENT CARDS ═══ */}
                {sorted.length === 0 ? (
                  <div className="bg-[#0B0B0B] text-white border-2 border-[#070707] p-10 sm:p-12 text-center space-y-2">
                    <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#84CC3D]">Empty Feed</span>
                    <h3 className="font-display font-bold text-2xl">
                      {search.trim()
                        ? "No announcements match your search"
                        : filter === "unread"
                          ? "All caught up"
                          : "No announcements yet"}
                    </h3>
                    <p className="text-sm text-white/60">
                      {search.trim()
                        ? "Try a different keyword or clear your filters."
                        : filter === "unread"
                          ? "You have read every announcement."
                          : "Check back later for department updates."}
                    </p>
                  </div>
                ) : paginatedAnnouncements.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                    {paginatedAnnouncements.map((announcement) => {
                      const isRead = readAnnouncements.has(announcement.id);
                      const pri = PRIORITY_STYLE[announcement.priority?.toLowerCase()] ?? PRIORITY_STYLE.normal;
                      const preview = stripHtmlPreview(interpolatePersonalization(announcement.content, user));
                      return (
                        <button
                          key={announcement.id}
                          type="button"
                          onClick={() => openReader(announcement)}
                          className={`text-left border-2 border-[#070707] border-t-4 p-5 flex flex-col justify-between gap-4 hover:bg-[#FAFAFA] transition-colors group min-w-0 ${
                            isRead ? "bg-[#FAFAFA]" : "bg-white"
                          }`}
                          style={{ borderTopColor: isRead ? "#BDBDBD" : pri.bar }}
                        >
                          <div className="space-y-2 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {!isRead && <span className="w-2 h-2 bg-[#F02B42] shrink-0" />}
                                <span className="font-mono text-[9px] font-bold uppercase text-black/50 truncate">
                                  {announcement.category}
                                </span>
                              </div>
                              <span
                                className="px-2 py-0.5 font-mono text-[9px] font-bold uppercase shrink-0"
                                style={{ backgroundColor: isRead ? "#E5E5E5" : pri.bg, color: isRead ? "#555555" : pri.ink }}
                              >
                                {announcement.priority || "normal"}
                              </span>
                            </div>

                            <h3
                              className={`font-display font-bold text-lg leading-snug break-words line-clamp-2 ${
                                isRead ? "text-black/65" : "text-[#070707]"
                              }`}
                            >
                              {interpolatePersonalization(announcement.title, user)}
                            </h3>

                            {preview && (
                              <p className="text-xs text-black/60 line-clamp-2 leading-relaxed">{preview}</p>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-3 border-t border-black/10">
                            <span className="font-mono text-[10px] text-black/45 uppercase truncate">
                              {new Date(announcement.createdAt).toLocaleDateString("en-US", {
                                month: "short",
                                day: "numeric",
                              })}
                              {announcement.attachments && announcement.attachments.length > 0
                                ? ` · ${announcement.attachments.length} file${announcement.attachments.length === 1 ? "" : "s"}`
                                : ""}
                            </span>
                            <span className="font-mono text-[10px] font-bold uppercase text-[#070707] group-hover:translate-x-0.5 transition-transform shrink-0">
                              Read →
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            </ScrollFocusReveal>
          )}

          <Pagination page={page} totalPages={totalPages} onPage={setPage} className="mt-6" />
        </div>
      </section>

      {/* ═══ SHARP 0PX ANNOUNCEMENT READER MODAL ═══ */}
      <Modal
        isOpen={Boolean(activeAnnouncement)}
        onClose={() => setActiveAnnouncement(null)}
        title={activeAnnouncement ? interpolatePersonalization(activeAnnouncement.title, user) : "Announcement"}
        size="lg"
      >
        {activeAnnouncement && (() => {
          const content = interpolatePersonalization(activeAnnouncement.content, user);
          const isHtml = /<[a-z][\s\S]*>/i.test(content);
          const pri = PRIORITY_STYLE[activeAnnouncement.priority?.toLowerCase()] ?? PRIORITY_STYLE.normal;
          return (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-black/10">
                <span
                  className="px-2 py-0.5 font-mono text-[9px] font-bold uppercase"
                  style={{ backgroundColor: pri.bg, color: pri.ink }}
                >
                  {activeAnnouncement.priority || "normal"}
                </span>
                <span className="font-mono text-[10px] font-bold uppercase text-black/55">
                  {activeAnnouncement.category}
                </span>
                <span className="font-mono text-[10px] text-black/45">
                  · {getAuthorLabel(activeAnnouncement)} ·{" "}
                  {new Date(activeAnnouncement.createdAt).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}
                </span>
              </div>

              {isHtml ? (
                <div
                  className="prose prose-sm max-w-none text-black/85 [&_h1]:text-lg [&_h1]:font-bold [&_h1]:text-black [&_p]:mb-4 [&_p]:leading-relaxed [&_a]:text-[#F02B42] [&_a]:underline"
                  dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(content) }}
                />
              ) : (
                <p className="text-sm text-black/85 leading-relaxed whitespace-pre-wrap break-words">{content}</p>
              )}

              {activeAnnouncement.attachments && activeAnnouncement.attachments.length > 0 && (
                <div className="pt-4 border-t border-black/10 space-y-2">
                  <p className="font-mono text-[10px] font-bold uppercase text-black/55">
                    Attachments ({activeAnnouncement.attachments.length})
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {activeAnnouncement.attachments.map((file, i) => (
                      <a
                        key={i}
                        href={file.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        download
                        className={`${TACTILE_LIGHT} justify-between px-4 py-2.5 text-xs font-bold`}
                      >
                        <span className="truncate">{file.name}</span>
                        <span>↓</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end pt-2 border-t border-black/10">
                <button
                  type="button"
                  onClick={() => setActiveAnnouncement(null)}
                  className={`${TACTILE_DARK} px-5 py-2 text-xs font-bold`}
                >
                  Close Reader
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}
