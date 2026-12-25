"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { useAuth } from "@/context/AuthContext";
import { getApiUrl } from "@/lib/api";
import { sanitizeRichHtml } from "@/lib/sanitizeHtml";
import { getArticleCategorySignal } from "@/lib/publicPalette";
import { toast } from "sonner";
import { GearSpinner } from "@/components/ui/GearSpinner";
import {
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
} from "@/components/landing/MotionPrimitives";
import { TextReveal } from "@/components/landing/TextReveal";
import { StickyPortalTabs } from "@/components/student/StickyPortalTabs";
import {
  TACTILE_CRIMSON,
  TACTILE_DARK,
  TACTILE_GHOST,
  TACTILE_LAVENDER,
  TACTILE_LIGHT,
  TACTILE_LIME,
  TACTILE_SUNNY,
  TACTILE_TEAL,
} from "@/components/student/StudentPrimitives";
import {
  PRESS_CATEGORIES,
  PRESS_STATUS_META,
  countWords,
  estimateReadTime,
  formatRelativeTime,
  formatShortDate,
  getCategoryAccent,
  getCategoryLabel,
  type PressAccess,
  type PressArticle,
  type PressStats,
} from "@/lib/pressUtils";

type DeskTab = "queue" | "approved" | "published" | "all";

export default function PressReviewDeskPage() {
  const { user, getAccessToken } = useAuth();
  const mountedRef = useRef(true);

  const [access, setAccess] = useState<PressAccess | null>(null);
  const [articles, setArticles] = useState<PressArticle[]>([]);
  const [stats, setStats] = useState<PressStats | null>(null);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<DeskTab>("queue");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  // Slide-over Reader & Decision Drawer state
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [noteText, setNoteText] = useState("");
  const [acting, setActing] = useState<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchDesk = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const token = await getAccessToken();
      const headers = { Authorization: `Bearer ${token}` };

      const accessRes = await fetch(getApiUrl("/api/v1/press/me/access"), { headers });
      if (!mountedRef.current) return;

      if (!accessRes.ok) {
        setAccess({
          isMember: false,
          isHead: false,
          canReview: false,
          canPublish: false,
          canManage: false,
        });
        return;
      }

      const accessData: PressAccess = await accessRes.json();
      if (!mountedRef.current) return;
      setAccess(accessData);

      if (!accessData.isHead) return;

      const [allRes, statsRes] = await Promise.all([
        fetch(getApiUrl("/api/v1/press/all"), { headers }),
        fetch(getApiUrl("/api/v1/press/stats/overview"), { headers }),
      ]);
      if (!mountedRef.current) return;

      if (allRes.ok) {
        setArticles(await allRes.json());
      }
      if (statsRes.ok) {
        setStats(await statsRes.json());
      }
    } catch {
      if (mountedRef.current) toast.error("Failed to load Editorial Review Desk");
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [user, getAccessToken]);

  useEffect(() => {
    fetchDesk();
  }, [fetchDesk]);

  /* ── Unfiltered counts for tabs & signal strip ── */
  const counts = useMemo(() => {
    let queue = 0;
    let approved = 0;
    let published = 0;
    for (const a of articles) {
      if (a.status === "submitted" || a.status === "in_review") queue++;
      else if (a.status === "approved") approved++;
      else if (a.status === "published") published++;
    }
    return {
      queue,
      approved,
      published,
      all: articles.length,
    };
  }, [articles]);

  /* ── Filtered list ── */
  const filteredArticles = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = articles.filter((a) => {
      if (activeTab === "queue" && a.status !== "submitted" && a.status !== "in_review") {
        return false;
      }
      if (activeTab === "approved" && a.status !== "approved") return false;
      if (activeTab === "published" && a.status !== "published") return false;
      if (activeTab === "all" && statusFilter !== "all" && a.status !== statusFilter) {
        return false;
      }
      if (categoryFilter !== "all" && a.category !== categoryFilter) return false;
      if (q) {
        const hay = `${a.title} ${a.authorName} ${a.excerpt || ""} ${(a.tags || []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    // Queue tab sorts oldest submission first (FIFO editorial queue); others newest updated first
    return [...list].sort((a, b) => {
      if (activeTab === "queue") {
        const ta = new Date(a.submittedAt || a.updatedAt).getTime();
        const tb = new Date(b.submittedAt || b.updatedAt).getTime();
        return ta - tb;
      }
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }, [articles, activeTab, categoryFilter, statusFilter, search]);

  const selectedArticle = useMemo(
    () => articles.find((a) => a._id === selectedId) || null,
    [articles, selectedId],
  );

  const selectedIdxInFiltered = useMemo(
    () => (selectedId ? filteredArticles.findIndex((a) => a._id === selectedId) : -1),
    [filteredArticles, selectedId],
  );

  // Body scroll lock & Escape handler when Reader Drawer is open
  useEffect(() => {
    if (!selectedArticle) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !acting) {
        setSelectedId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [selectedArticle, acting]);

  /* ── Editorial Workflow Actions ── */
  const performAction = async (
    articleId: string,
    action:
      | "start-review"
      | "approve"
      | "reject"
      | "request-revision"
      | "feedback"
      | "publish"
      | "unpublish"
      | "archive",
    message?: string,
  ) => {
    const requiresNote = action === "request-revision" || action === "reject" || action === "feedback";
    const trimmedMsg = (message ?? noteText).trim();

    if (requiresNote && !trimmedMsg) {
      toast.error(
        action === "request-revision"
          ? "Add revision notes explaining what the writer should update"
          : action === "reject"
            ? "Add a brief reason for rejecting this article"
            : "Write a feedback note first",
      );
      return;
    }

    setActing(action);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/press/${articleId}/${action}`), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: requiresNote ? JSON.stringify({ message: trimmedMsg }) : undefined,
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || `Failed to run ${action}`);
      }

      toast.success(data.message || "Editorial action saved");
      if (requiresNote) setNoteText("");
      await fetchDesk();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    } finally {
      setActing(null);
    }
  };

  const tabs = useMemo(
    () => [
      { key: "queue" as DeskTab, label: `Queue (${counts.queue})` },
      { key: "approved" as DeskTab, label: `Approved (${counts.approved})` },
      { key: "published" as DeskTab, label: `Published (${counts.published})` },
      { key: "all" as DeskTab, label: `All (${counts.all})` },
    ],
    [counts],
  );

  const sanitizedDrawerHtml = useMemo(
    () => sanitizeRichHtml(selectedArticle?.content || ""),
    [selectedArticle?.content],
  );
  const drawerSignal = getArticleCategorySignal(selectedArticle?.category);

  /* ── Loading ── */
  if (loading && !access) {
    return (
      <main id="main-content" className="min-h-screen bg-[#F2F2F2] flex flex-col items-center justify-center gap-4 p-6">
        <GearSpinner size={68} className="text-[#070707]" accentColor="#F02B42" label="Loading editorial desk" />
        <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-black/60">
          Loading Editorial Desk…
        </p>
      </main>
    );
  }

  /* ── Not Press Head / Reviewer ── */
  if (access && !access.isHead) {
    return (
      <main id="main-content" className="min-h-[70vh] bg-[#F2F2F2] flex items-center justify-center px-4 py-16">
        <div className="max-w-md w-full bg-white border-2 border-[#070707] border-t-4 border-t-[#F02B42] p-8 text-center">
          <span className="inline-block px-2.5 py-1 bg-[#FEE9EC] border border-[#F02B42] text-[#A81124] font-mono text-[10px] font-bold uppercase tracking-[0.12em]">
            Editorial Clearance Required
          </span>
          <h1 className="font-display font-bold text-2xl text-[#070707] mt-4">
            Editorial Review Desk
          </h1>
          <p className="text-sm text-[#070707]/65 mt-2 leading-relaxed">
            This desk is reserved for Press Editors, Reviewers, and Press Unit Heads.
          </p>
          <div className="mt-6">
            <Link
              href="/dashboard/press"
              className={`${TACTILE_DARK} px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.09em] inline-flex items-center gap-2`}
            >
              ← Back to Newsroom
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main id="main-content" className="min-h-screen bg-[#F2F2F2] text-[#070707]">
      {/* ═══ FULL-VIEWPORT INITIAL FOLD: CENTERED HERO + 4-TILE SIGNAL STRIP ═══ */}
      <div className="flex flex-col min-h-[calc(100svh-44px)]">
        <section className="relative flex-1 flex flex-col justify-center bg-[#070707] text-white border-b border-white/[0.12] overflow-x-clip">
          <HeroToroidalVortexCanvas variant="hero" />
          <FilmGrainOverlay opacity={0.48} />
          <LinedGrid dark withTicks />

          <div className="relative z-10 mx-auto w-full min-w-0 max-w-[1440px] px-4 sm:px-8 lg:px-10 py-14 sm:py-20 overflow-hidden">
            <div className="w-full min-w-0 max-w-3xl mx-auto flex flex-col items-center text-center space-y-4">
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/45">
                IESA Press · Editorial Review Desk
              </span>

              <TextReveal
                as="h1"
                trigger="onAppear"
                duration={140}
                pause={0}
                delay={0}
                text="Editorial Desk."
                revealColor="#F02B42"
                revealColor2="#FFFFFF"
                beforeColor="rgba(255,255,255,0.14)"
                afterColor="#FFFFFF"
                className="font-display font-normal tracking-[-0.035em] text-4xl sm:text-5xl lg:text-6xl leading-[1.02] text-white"
              />

              <p className="text-sm sm:text-base text-white/65 max-w-lg leading-relaxed">
                Read full manuscripts in the side reader, leave targeted revision notes, approve drafts, and publish straight to the IESA Blog.
              </p>

              <div className="inline-flex items-center gap-0 pt-1">
                <Link
                  href="/dashboard/press"
                  className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2.5 font-mono text-[11px] font-bold uppercase tracking-[0.09em] inline-flex items-center gap-1.5`}
                >
                  ← My Newsroom
                </Link>
                <Link
                  href="/dashboard/press/write"
                  className={`${TACTILE_CRIMSON} nd-tactile-join-right px-5 py-2.5 font-mono text-[11px] font-bold uppercase tracking-[0.09em] inline-flex items-center gap-1.5`}
                >
                  + Write Story
                </Link>
              </div>

              <StickyPortalTabs
                tabs={tabs}
                activeTab={activeTab}
                onChange={setActiveTab}
                label="Editorial Queue"
                accentColor="#F02B42"
              />
            </div>
          </div>
        </section>

        {/* Full-width 4-tile signal strip */}
        <div className="w-full grid grid-cols-2 lg:grid-cols-4 border-b-2 border-[#070707]">
          <button
            type="button"
            onClick={() => setActiveTab("queue")}
            className="text-left bg-[#E0B434] text-[#070707] px-5 sm:px-7 py-5 sm:py-6 border-r border-b lg:border-b-0 border-[#070707]/25 hover:brightness-95 transition-all cursor-pointer"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-75">
              Pending Review
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {stats?.pendingReview ?? counts.queue}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("approved")}
            className="text-left bg-[#8E74D1] text-white px-5 sm:px-7 py-5 sm:py-6 lg:border-r border-b lg:border-b-0 border-[#070707]/25 hover:brightness-95 transition-all cursor-pointer"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-85">
              Approved Ready
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {counts.approved}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("published")}
            className="text-left bg-[#3EA898] text-[#070707] px-5 sm:px-7 py-5 sm:py-6 border-r border-[#070707]/25 hover:brightness-95 transition-all cursor-pointer"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-75">
              Published Live
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {stats?.totalPublished ?? counts.published}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("published")}
            className="text-left bg-[#84CC3D] text-[#070707] px-5 sm:px-7 py-5 sm:py-6 hover:brightness-95 transition-all cursor-pointer"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-75">
              Total Blog Reads
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {(stats?.totalViews ?? 0).toLocaleString()}
            </p>
          </button>
        </div>
      </div>

      {/* ═══ DRAFTING WORKSPACE CANVAS ═══ */}
      <section className="relative overflow-x-clip bg-[#F2F2F2]">
        <LinedGrid withTicks />
        <div className="relative z-10 mx-auto w-full max-w-7xl min-h-[75vh] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
        <div className="nd-tactile-static bg-white border-2 border-[#070707] p-3 sm:p-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
            <div className={activeTab === "all" ? "md:col-span-6 relative" : "md:col-span-8 relative"}>
              <svg
                aria-hidden="true"
                className="w-4 h-4 text-[#070707]/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
              >
                <circle cx="11" cy="11" r="8" />
                <path strokeLinecap="round" d="m21 21-4.35-4.35" />
              </svg>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by headline, writer name, or tag..."
                className="w-full pl-10 pr-8 py-2.5 bg-[#F8F8F6] border-2 border-[#070707] text-sm text-[#070707] placeholder:text-[#070707]/40 focus:outline-none focus:bg-white"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#070707]/50 hover:text-[#070707] p-1 cursor-pointer"
                >
                  ×
                </button>
              )}
            </div>

            <div className={activeTab === "all" ? "md:col-span-3" : "md:col-span-4"}>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by category"
                className="w-full px-3 py-2.5 bg-[#F8F8F6] border-2 border-[#070707] text-sm font-medium text-[#070707] focus:outline-none focus:bg-white cursor-pointer"
              >
                <option value="all">All Categories</option>
                {PRESS_CATEGORIES.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            {activeTab === "all" && (
              <div className="md:col-span-3">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  aria-label="Filter by status"
                  className="w-full px-3 py-2.5 bg-[#F8F8F6] border-2 border-[#070707] text-sm font-medium text-[#070707] focus:outline-none focus:bg-white cursor-pointer"
                >
                  <option value="all">All Statuses</option>
                  {Object.entries(PRESS_STATUS_META).map(([key, meta]) => (
                    <option key={key} value={key}>
                      {meta.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Queue Rows */}
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3">
            <GearSpinner size={34} accentColor="#070707" />
            <span className="font-mono text-xs uppercase tracking-[0.12em] text-[#070707]/55">
              Loading submissions...
            </span>
          </div>
        ) : filteredArticles.length === 0 ? (
          <div className="bg-white border-2 border-[#070707] p-12 text-center">
            <h3 className="font-display font-bold text-xl text-[#070707]">
              {activeTab === "queue" ? "Review queue is all clear" : "No articles match this filter"}
            </h3>
            <p className="text-sm text-[#070707]/60 mt-2 max-w-md mx-auto">
              {activeTab === "queue"
                ? "Every submitted manuscript has been reviewed. Check Approved to publish ready pieces or browse All."
                : "Try adjusting your search or category filter."}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredArticles.map((article) => {
              const statusMeta = PRESS_STATUS_META[article.status] || PRESS_STATUS_META.draft;
              const catAccent = getCategoryAccent(article.category);
              const words = countWords(article.content);
              const readMin = estimateReadTime(article.content);

              return (
                <div
                  key={article._id}
                  className="bg-white border-2 border-[#070707] hover:shadow-[4px_4px_0_0_#070707] transition-shadow overflow-hidden"
                >
                  <div className="flex flex-col md:flex-row">
                    {/* Thumbnail */}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(article._id);
                        setNoteText("");
                      }}
                      className="md:w-56 lg:w-64 shrink-0 relative aspect-[16/9] md:aspect-auto bg-[#111111] border-b-2 md:border-b-0 md:border-r-2 border-[#070707] overflow-hidden text-left cursor-pointer group"
                    >
                      {article.coverImageUrl ? (
                        <Image
                          unoptimized
                          src={article.coverImageUrl}
                          alt={article.title}
                          fill
                          sizes="260px"
                          className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                        />
                      ) : (
                        <div className="w-full h-full min-h-[140px] flex flex-col justify-between p-4 bg-[#141414] text-white relative">
                          <div
                            aria-hidden="true"
                            className="absolute inset-x-0 top-0 h-1.5"
                            style={{ backgroundColor: catAccent }}
                          />
                          <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-white/45">
                            NO COVER
                          </span>
                          <span className="font-display font-bold text-base text-white/85 line-clamp-2">
                            {article.title}
                          </span>
                        </div>
                      )}
                      <span
                        className="absolute top-2.5 left-2.5 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.1em] text-white border border-black/40"
                        style={{ backgroundColor: catAccent }}
                      >
                        {getCategoryLabel(article.category)}
                      </span>
                    </button>

                    {/* Details */}
                    <div className="flex-1 min-w-0 p-5 flex flex-col justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 mb-2">
                          <span
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] border"
                            style={{
                              backgroundColor: statusMeta.bg,
                              color: statusMeta.text,
                              borderColor: statusMeta.border,
                            }}
                          >
                            <span className="w-1.5 h-1.5" style={{ backgroundColor: statusMeta.dot }} />
                            {statusMeta.label}
                          </span>

                          <span className="font-mono text-[11px] text-[#070707]/60">
                            By <strong className="text-[#070707]">{article.authorName}</strong>
                          </span>
                          <span className="text-[#070707]/25">·</span>
                          <span className="font-mono text-[11px] text-[#070707]/55">
                            {words} words · {readMin} min
                          </span>
                          {article.submittedAt && (
                            <>
                              <span className="text-[#070707]/25 hidden sm:inline">·</span>
                              <span className="font-mono text-[11px] text-[#070707]/50 hidden sm:inline">
                                Submitted {formatRelativeTime(article.submittedAt)}
                              </span>
                            </>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setSelectedId(article._id);
                            setNoteText("");
                          }}
                          className="text-left font-display font-bold text-xl text-[#070707] hover:text-[#F02B42] transition-colors leading-snug cursor-pointer"
                        >
                          {article.title}
                        </button>

                        {article.excerpt && (
                          <p className="text-sm text-[#070707]/65 mt-1.5 line-clamp-2 leading-relaxed">
                            {article.excerpt}
                          </p>
                        )}
                      </div>

                      {/* Bottom row */}
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#070707]/10">
                        <div className="flex items-center gap-3 font-mono text-[11px] text-[#070707]/55">
                          {article.feedback?.length > 0 && (
                            <span>
                              {article.feedback.length} note{article.feedback.length === 1 ? "" : "s"}
                            </span>
                          )}
                          {article.status === "published" && (
                            <>
                              <span>{article.viewCount} views</span>
                              <span>♥ {article.likeCount}</span>
                            </>
                          )}
                        </div>

                        {/* Quick Actions */}
                        <div className="inline-flex items-center gap-0 flex-wrap">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedId(article._id);
                              setNoteText("");
                            }}
                            className={`${TACTILE_DARK} ${
                              (article.status === "approved" && access?.canPublish) ||
                              article.status === "published"
                                ? "nd-tactile-join-left"
                                : ""
                            } px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer`}
                          >
                            Read &amp; Review →
                          </button>

                          {article.status === "approved" && access?.canPublish && (
                            <button
                              type="button"
                              disabled={Boolean(acting)}
                              onClick={() => performAction(article._id, "publish")}
                              className={`${TACTILE_LIME} nd-tactile-join-right px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-50`}
                            >
                              Publish Live
                            </button>
                          )}

                          {article.status === "published" && (
                            <Link
                              href={`/blog/${article.slug}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`${TACTILE_TEAL} nd-tactile-join-right px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em]`}
                            >
                              Live ↗
                            </Link>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        </div>
      </section>

      {/* ═══ SLIDE-OVER FULL-ARTICLE READER & DECISION DRAWER ═══ */}
      {selectedArticle && (
        <div className="fixed inset-0 z-[95] flex justify-end">
          <div
            className="absolute inset-0 bg-[#070707]/65 backdrop-blur-[2px]"
            onClick={() => !acting && setSelectedId(null)}
          />

          <aside
            role="dialog"
            aria-modal="true"
            aria-label={`Reviewing ${selectedArticle.title}`}
            className="relative w-full max-w-3xl bg-white border-l-2 border-[#070707] h-full flex flex-col shadow-[-8px_0_32px_rgba(0,0,0,0.28)]"
          >
            {/* Sticky Drawer Top Bar */}
            <div className="shrink-0 bg-[#070707] text-white px-5 py-3.5 border-b-2 border-[#070707] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] border shrink-0"
                  style={{
                    backgroundColor: (PRESS_STATUS_META[selectedArticle.status] || PRESS_STATUS_META.draft).bg,
                    color: (PRESS_STATUS_META[selectedArticle.status] || PRESS_STATUS_META.draft).text,
                    borderColor: (PRESS_STATUS_META[selectedArticle.status] || PRESS_STATUS_META.draft).border,
                  }}
                >
                  {(PRESS_STATUS_META[selectedArticle.status] || PRESS_STATUS_META.draft).shortLabel}
                </span>
                <span className="font-mono text-[11px] text-white/65 truncate">
                  {selectedArticle.authorName} · {countWords(selectedArticle.content)} words
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {/* Queue Prev / Next Navigation */}
                {filteredArticles.length > 1 && selectedIdxInFiltered >= 0 && (
                  <div className="inline-flex items-center border border-white/20">
                    <button
                      type="button"
                      disabled={selectedIdxInFiltered <= 0}
                      onClick={() => {
                        const prev = filteredArticles[selectedIdxInFiltered - 1];
                        if (prev) {
                          setSelectedId(prev._id);
                          setNoteText("");
                        }
                      }}
                      title="Previous article in queue"
                      className="px-2.5 py-1 font-mono text-xs text-white/80 hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                    >
                      ←
                    </button>
                    <span className="px-2 font-mono text-[10px] text-white/55 border-x border-white/20">
                      {selectedIdxInFiltered + 1}/{filteredArticles.length}
                    </span>
                    <button
                      type="button"
                      disabled={selectedIdxInFiltered >= filteredArticles.length - 1}
                      onClick={() => {
                        const next = filteredArticles[selectedIdxInFiltered + 1];
                        if (next) {
                          setSelectedId(next._id);
                          setNoteText("");
                        }
                      }}
                      title="Next article in queue"
                      className="px-2.5 py-1 font-mono text-xs text-white/80 hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                    >
                      →
                    </button>
                  </div>
                )}

                <Link
                  href={`/dashboard/press/${selectedArticle._id}`}
                  className="px-2.5 py-1 border border-white/25 font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-white/85 hover:text-white hover:border-white transition-colors"
                >
                  Full Page ↗
                </Link>

                <button
                  type="button"
                  onClick={() => !acting && setSelectedId(null)}
                  disabled={Boolean(acting)}
                  aria-label="Close review reader"
                  className="w-8 h-8 flex items-center justify-center border border-white/25 text-white/80 hover:text-white hover:border-white transition-colors cursor-pointer disabled:opacity-40"
                >
                  ×
                </button>
              </div>
            </div>

            {/* Scrollable Article Content */}
            <div
              data-lenis-prevent
              className="flex-1 min-h-0 overflow-y-auto minimal-scroll px-5 sm:px-8 py-7 space-y-6 bg-white"
            >
              {/* Category + Headline + Excerpt */}
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-3">
                  <span
                    className="px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-white"
                    style={{ backgroundColor: getCategoryAccent(selectedArticle.category) }}
                  >
                    {getCategoryLabel(selectedArticle.category)}
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#070707]/50">
                    ~{estimateReadTime(selectedArticle.content)} min read
                  </span>
                  {selectedArticle.submittedAt && (
                    <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#070707]/45">
                      · Submitted {formatShortDate(selectedArticle.submittedAt)}
                    </span>
                  )}
                </div>

                <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#070707] tracking-[-0.025em] leading-tight">
                  {selectedArticle.title}
                </h2>

                {selectedArticle.excerpt && (
                  <p className="mt-3 text-base text-[#070707]/65 leading-relaxed">
                    {selectedArticle.excerpt}
                  </p>
                )}
              </div>

              {/* Cover Photo */}
              {selectedArticle.coverImageUrl && (
                <div className="relative aspect-[16/9] w-full bg-[#EAEAEA] border-2 border-[#070707] overflow-hidden">
                  <Image
                    unoptimized
                    src={selectedArticle.coverImageUrl}
                    alt={selectedArticle.title}
                    fill
                    sizes="(max-width: 768px) 100vw, 720px"
                    className="object-cover"
                  />
                </div>
              )}

              {/* Full Formatted Prose */}
              <article
                style={{ ["--article-accent" as string]: drawerSignal.deepHex }}
                className="prose prose-sm sm:prose-base max-w-none leading-[1.8] text-[#171717]
                  [&_h2]:font-display [&_h2]:font-bold [&_h2]:text-[#070707] [&_h2]:text-xl sm:[&_h2]:text-2xl [&_h2]:mt-7 [&_h2]:mb-2.5
                  [&_h3]:font-display [&_h3]:font-bold [&_h3]:text-[#070707] [&_h3]:text-lg [&_h3]:mt-5 [&_h3]:mb-2
                  [&_p]:mb-4
                  [&_blockquote]:border-l-[3px] [&_blockquote]:border-[var(--article-accent)] [&_blockquote]:pl-4 [&_blockquote]:italic [&_blockquote]:text-[#070707]/75 [&_blockquote]:my-5
                  [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5
                  [&_a]:text-[var(--article-accent)] [&_a]:underline"
                dangerouslySetInnerHTML={{ __html: sanitizedDrawerHtml }}
              />

              {/* Tags */}
              {selectedArticle.tags && selectedArticle.tags.length > 0 && (
                <div className="pt-4 border-t border-[#070707]/12 flex flex-wrap gap-1.5">
                  {selectedArticle.tags.map((tag) => (
                    <span
                      key={tag}
                      className="px-2.5 py-1 bg-[#F5F5F3] border border-[#070707]/15 font-mono text-[10px] font-bold text-[#070707]/75"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}

              {/* Previous Feedback History */}
              {selectedArticle.feedback && selectedArticle.feedback.length > 0 && (
                <div className="pt-5 border-t-2 border-[#070707]">
                  <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#070707] mb-3">
                    Editorial Notes History ({selectedArticle.feedback.length})
                  </h3>
                  <div className="space-y-2.5">
                    {[...selectedArticle.feedback].reverse().map((fb) => (
                      <div key={fb.id} className="bg-[#FAFAF8] border border-[#070707]/20 p-3.5 text-xs">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="font-bold text-[#070707]">{fb.reviewerName}</span>
                          <span className="font-mono text-[10px] text-[#070707]/45">
                            {formatShortDate(fb.createdAt)}
                          </span>
                        </div>
                        <p className="text-[#070707]/80 leading-relaxed whitespace-pre-wrap">
                          {fb.message}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Sticky Bottom Editorial Decision Dock */}
            <div className="shrink-0 bg-[#F5F5F3] border-t-2 border-[#070707] px-5 py-4 space-y-3">
              {access?.canReview && (
                <div>
                  <label className="block font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#070707]/65 mb-1.5">
                    Editorial Note / Revision Guidance
                  </label>
                  <textarea
                    rows={2}
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder="Write feedback for the author (required for Request Revision, Reject, or Add Note)..."
                    className="w-full px-3 py-2 bg-white border-2 border-[#070707] text-xs sm:text-sm text-[#070707] placeholder:text-[#070707]/35 focus:outline-none resize-none"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {/* Submitted / In Review actions */}
                  {selectedArticle.status === "submitted" && access?.canReview && (
                    <button
                      type="button"
                      disabled={Boolean(acting)}
                      onClick={() => performAction(selectedArticle._id, "start-review")}
                      className={`${TACTILE_LAVENDER} px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5`}
                    >
                      {acting === "start-review" && <GearSpinner size={12} accentColor="#FFFFFF" />}
                      Start Review
                    </button>
                  )}

                  {(selectedArticle.status === "submitted" || selectedArticle.status === "in_review") &&
                    access?.canReview && (
                      <>
                        <button
                          type="button"
                          disabled={Boolean(acting)}
                          onClick={() => performAction(selectedArticle._id, "approve")}
                          className={`${TACTILE_LIME} px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5`}
                        >
                          {acting === "approve" && <GearSpinner size={12} accentColor="#070707" />}
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(acting)}
                          onClick={() => performAction(selectedArticle._id, "request-revision")}
                          className={`${TACTILE_SUNNY} px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5`}
                        >
                          {acting === "request-revision" && <GearSpinner size={12} accentColor="#070707" />}
                          Request Revision
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(acting)}
                          onClick={() => performAction(selectedArticle._id, "reject")}
                          className={`${TACTILE_CRIMSON} px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5`}
                        >
                          {acting === "reject" && <GearSpinner size={12} accentColor="#FFFFFF" />}
                          Reject
                        </button>
                      </>
                    )}

                  {/* Approved actions */}
                  {selectedArticle.status === "approved" && access?.canPublish && (
                    <button
                      type="button"
                      disabled={Boolean(acting)}
                      onClick={() => performAction(selectedArticle._id, "publish")}
                      className={`${TACTILE_LIME} px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5`}
                    >
                      {acting === "publish" && <GearSpinner size={12} accentColor="#070707" />}
                      Publish Live
                    </button>
                  )}

                  {/* Published actions */}
                  {selectedArticle.status === "published" && (
                    <>
                      <Link
                        href={`/blog/${selectedArticle.slug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`${TACTILE_TEAL} px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em]`}
                      >
                        View Live ↗
                      </Link>
                      {access?.canPublish && (
                        <button
                          type="button"
                          disabled={Boolean(acting)}
                          onClick={() => performAction(selectedArticle._id, "unpublish")}
                          className={`${TACTILE_LIGHT} px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-50`}
                        >
                          Unpublish
                        </button>
                      )}
                    </>
                  )}
                </div>

                {/* Secondary actions: Add Note / Archive */}
                <div className="flex items-center gap-2">
                  {access?.canReview && (
                    <button
                      type="button"
                      disabled={Boolean(acting) || !noteText.trim()}
                      onClick={() => performAction(selectedArticle._id, "feedback")}
                      className={`${TACTILE_LIGHT} px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-40`}
                    >
                      Add Note
                    </button>
                  )}
                  {access?.canManage && selectedArticle.status !== "archived" && (
                    <button
                      type="button"
                      disabled={Boolean(acting)}
                      onClick={() => performAction(selectedArticle._id, "archive")}
                      className={`${TACTILE_DARK} px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-50`}
                    >
                      Archive
                    </button>
                  )}
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}
    </main>
  );
}
