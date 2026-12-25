"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { useAuth } from "@/context/AuthContext";
import { getApiUrl } from "@/lib/api";
import { toast } from "sonner";
import { Modal } from "@/components/ui/Modal";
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
  TACTILE_LIGHT,
  TACTILE_LIME,
  TACTILE_SNOW,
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

type NewsroomTab = "all" | "draft" | "review" | "revision" | "published";
type SortMode = "updated" | "views" | "likes" | "title";

interface PendingAction {
  type: "submit" | "delete" | "withdraw";
  article: PressArticle;
}

export default function PressDashboardPage() {
  const { user, getAccessToken } = useAuth();
  const mountedRef = useRef(true);

  const [access, setAccess] = useState<PressAccess | null>(null);
  const [articles, setArticles] = useState<PressArticle[]>([]);
  const [stats, setStats] = useState<PressStats | null>(null);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<NewsroomTab>("all");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [sortBy, setSortBy] = useState<SortMode>("updated");

  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchNewsroom = useCallback(async () => {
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
        setArticles([]);
        return;
      }

      const accessData: PressAccess = await accessRes.json();
      if (!mountedRef.current) return;
      setAccess(accessData);

      if (!accessData.isMember) {
        setArticles([]);
        return;
      }

      const requests: Promise<Response>[] = [
        fetch(getApiUrl("/api/v1/press/my-articles"), { headers }),
      ];
      if (accessData.isHead) {
        requests.push(fetch(getApiUrl("/api/v1/press/stats/overview"), { headers }));
      }

      const [articlesRes, statsRes] = await Promise.all(requests);
      if (!mountedRef.current) return;

      if (articlesRes.ok) {
        const list: PressArticle[] = await articlesRes.json();
        setArticles(list);
      }
      if (statsRes && statsRes.ok) {
        setStats(await statsRes.json());
      }
    } catch {
      if (mountedRef.current) toast.error("Could not load newsroom data");
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [user, getAccessToken]);

  useEffect(() => {
    fetchNewsroom();
  }, [fetchNewsroom]);

  /* ── Unfiltered counts (accurate across all tabs) ── */
  const counts = useMemo(() => {
    let drafts = 0;
    let inReview = 0;
    let revision = 0;
    let published = 0;
    let myViews = 0;
    let myLikes = 0;

    for (const a of articles) {
      if (a.status === "draft") drafts++;
      else if (a.status === "submitted" || a.status === "in_review" || a.status === "approved") {
        inReview++;
      } else if (a.status === "revision_requested") revision++;
      else if (a.status === "published") {
        published++;
        myViews += a.viewCount || 0;
        myLikes += a.likeCount || 0;
      }
    }

    return {
      total: articles.length,
      drafts,
      inReview,
      revision,
      published,
      myViews,
      myLikes,
    };
  }, [articles]);

  const revisionArticles = useMemo(
    () => articles.filter((a) => a.status === "revision_requested"),
    [articles],
  );

  /* ── Filtered & sorted articles ── */
  const filteredArticles = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = articles.filter((a) => {
      if (activeTab === "draft" && a.status !== "draft") return false;
      if (
        activeTab === "review" &&
        a.status !== "submitted" &&
        a.status !== "in_review" &&
        a.status !== "approved"
      ) {
        return false;
      }
      if (activeTab === "revision" && a.status !== "revision_requested") return false;
      if (activeTab === "published" && a.status !== "published") return false;

      if (categoryFilter !== "all" && a.category !== categoryFilter) return false;

      if (q) {
        const hay = `${a.title} ${a.excerpt || ""} ${(a.tags || []).join(" ")} ${getCategoryLabel(a.category)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "views") return (b.viewCount || 0) - (a.viewCount || 0);
      if (sortBy === "likes") return (b.likeCount || 0) - (a.likeCount || 0);
      if (sortBy === "title") return a.title.localeCompare(b.title);
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }, [articles, activeTab, categoryFilter, search, sortBy]);

  /* ── Article lifecycle actions ── */
  const executePendingAction = async () => {
    if (!pendingAction) return;
    const { type, article } = pendingAction;
    setBusyId(article._id);
    try {
      const token = await getAccessToken();
      let res: Response;

      if (type === "submit") {
        res = await fetch(getApiUrl(`/api/v1/press/${article._id}/submit`), {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        });
      } else if (type === "withdraw") {
        res = await fetch(getApiUrl(`/api/v1/press/${article._id}/withdraw`), {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        });
      } else {
        res = await fetch(getApiUrl(`/api/v1/press/${article._id}`), {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        });
      }

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Action failed");
      }

      if (type === "submit") {
        toast.success("Story submitted to the Editorial Desk");
      } else if (type === "withdraw") {
        toast.success("Submission withdrawn back to Draft");
      } else {
        toast.success("Draft deleted");
      }

      setPendingAction(null);
      await fetchNewsroom();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusyId(null);
    }
  };

  const tabs = useMemo(
    () => [
      { key: "all" as NewsroomTab, label: `All (${counts.total})` },
      { key: "draft" as NewsroomTab, label: `Drafts (${counts.drafts})` },
      { key: "review" as NewsroomTab, label: `In Review (${counts.inReview})` },
      { key: "revision" as NewsroomTab, label: `Revisions (${counts.revision})` },
      { key: "published" as NewsroomTab, label: `Published (${counts.published})` },
    ],
    [counts],
  );

  /* ── Loading State ── */
  if (loading && !access) {
    return (
      <main id="main-content" className="min-h-screen bg-[#F2F2F2] flex flex-col items-center justify-center gap-4 p-6">
        <GearSpinner size={68} className="text-[#070707]" accentColor="#F02B42" label="Loading press newsroom" />
        <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-black/60">
          Loading Press Newsroom…
        </p>
      </main>
    );
  }

  /* ── Non-Member Onboarding View ── */
  if (access && !access.isMember) {
    return (
      <main id="main-content" className="min-h-screen bg-[#F2F2F2] text-[#070707]">
        <div className="flex flex-col min-h-[calc(100svh-44px)]">
          <section className="relative flex-1 flex flex-col justify-center bg-[#070707] text-white border-b border-white/[0.12] overflow-x-clip">
            <HeroToroidalVortexCanvas variant="hero" />
            <FilmGrainOverlay opacity={0.48} />
            <LinedGrid dark withTicks />

            <div className="relative z-10 mx-auto w-full min-w-0 max-w-[1440px] px-4 sm:px-8 lg:px-10 py-14 sm:py-20 overflow-hidden">
              <div className="w-full min-w-0 max-w-3xl mx-auto flex flex-col items-center text-center space-y-4">
                <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/45">
                  IESA Press · Student Journalism
                </span>

                <TextReveal
                  as="h1"
                  trigger="onAppear"
                  duration={140}
                  pause={0}
                  delay={0}
                  text="Press."
                  revealColor="#F02B42"
                  revealColor2="#FFFFFF"
                  beforeColor="rgba(255,255,255,0.14)"
                  afterColor="#FFFFFF"
                  className="font-display font-normal tracking-[-0.035em] text-4xl sm:text-5xl lg:text-6xl leading-[1.02] text-white"
                />

                <p className="text-sm sm:text-base text-white/65 max-w-lg leading-relaxed">
                  IESA Press covers campus life, engineering breakthroughs, interviews, and student stories on the official IESA Blog.
                </p>

                <div className="inline-flex items-center gap-0 pt-2">
                  <Link
                    href="/dashboard/applications"
                    className={`${TACTILE_CRIMSON} nd-tactile-join-left px-5 py-2.5 font-mono text-[11px] font-bold uppercase tracking-[0.09em] inline-flex items-center gap-2`}
                  >
                    Apply for Press Unit →
                  </Link>
                  <Link
                    href="/blog"
                    className={`${TACTILE_SNOW} nd-tactile-join-right px-5 py-2.5 font-mono text-[11px] font-bold uppercase tracking-[0.09em] inline-flex items-center gap-1.5`}
                  >
                    Read IESA Blog ↗
                  </Link>
                </div>
              </div>
            </div>
          </section>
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
                {access?.isHead ? "IESA Press · Editorial & Newsroom" : "IESA Press · Writer Desk"}
              </span>

              <TextReveal
                as="h1"
                trigger="onAppear"
                duration={140}
                pause={0}
                delay={0}
                text="Press."
                revealColor="#F02B42"
                revealColor2="#FFFFFF"
                beforeColor="rgba(255,255,255,0.14)"
                afterColor="#FFFFFF"
                className="font-display font-normal tracking-[-0.035em] text-4xl sm:text-5xl lg:text-6xl leading-[1.02] text-white"
              />

              <p className="text-sm sm:text-base text-white/65 max-w-lg leading-relaxed">
                Draft stories, polish revisions with live editorial notes, and publish to the official IESA Press blog.
              </p>

              {/* Joined Tactile CTA Rail */}
              <div className="inline-flex items-center gap-0 pt-1">
                <Link
                  href="/dashboard/press/write"
                  className={`${TACTILE_CRIMSON} nd-tactile-join-left px-4 sm:px-5 py-2.5 font-mono text-[11px] font-bold uppercase tracking-[0.09em] inline-flex items-center gap-1.5`}
                >
                  + Write Story
                </Link>

                {access?.isHead && (
                  <Link
                    href="/dashboard/press/review"
                    className={`${TACTILE_SNOW} nd-tactile-join-mid px-4 sm:px-5 py-2.5 font-mono text-[11px] font-bold uppercase tracking-[0.09em] inline-flex items-center gap-2`}
                  >
                    <span>Editorial Desk</span>
                    {stats && stats.pendingReview > 0 && (
                      <span className="px-1.5 py-0.5 bg-[#F02B42] text-white font-mono text-[10px] font-bold leading-none">
                        {stats.pendingReview}
                      </span>
                    )}
                  </Link>
                )}

                <Link
                  href="/blog"
                  className={`${TACTILE_GHOST} nd-tactile-join-right px-4 py-2.5 font-mono text-[11px] font-bold uppercase tracking-[0.09em] inline-flex items-center gap-1.5`}
                >
                  Public Blog ↗
                </Link>
              </div>

              <StickyPortalTabs
                tabs={tabs}
                activeTab={activeTab}
                onChange={setActiveTab}
                label="Filter Stories"
                accentColor="#F02B42"
              />
            </div>
          </div>
        </section>

        {/* Full-width 4-tile signal strip */}
        <div className="w-full grid grid-cols-2 lg:grid-cols-4 border-b-2 border-[#070707]">
          <button
            type="button"
            onClick={() => setActiveTab("all")}
            className="text-left bg-[#84CC3D] text-[#070707] px-5 sm:px-7 py-5 sm:py-6 border-r border-b lg:border-b-0 border-[#070707]/25 hover:brightness-95 transition-all cursor-pointer"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-75">
              My Stories
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {counts.total}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("review")}
            className="text-left bg-[#E0B434] text-[#070707] px-5 sm:px-7 py-5 sm:py-6 lg:border-r border-b lg:border-b-0 border-[#070707]/25 hover:brightness-95 transition-all cursor-pointer"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-75">
              {access?.isHead ? "Desk Queue" : "In Review"}
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {access?.isHead && stats ? stats.pendingReview : counts.inReview}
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
              {counts.published}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("published")}
            className="text-left bg-[#8E74D1] text-white px-5 sm:px-7 py-5 sm:py-6 hover:brightness-95 transition-all cursor-pointer"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-85">
              {access?.isHead && stats ? "Newsroom Reads" : "Your Reads"}
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {(access?.isHead && stats ? stats.totalViews : counts.myViews).toLocaleString()}
            </p>
          </button>
        </div>
      </div>

      {/* ═══ DRAFTING WORKSPACE CANVAS ═══ */}
      <section className="relative overflow-x-clip bg-[#F2F2F2]">
        <LinedGrid withTicks />
        <div className="relative z-10 mx-auto w-full max-w-7xl min-h-[75vh] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
        {/* Urgent Revision Callout Banner */}
        {revisionArticles.length > 0 && activeTab !== "revision" && (
          <div className="bg-[#FEE9EC] border-2 border-[#F02B42] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <span className="w-2.5 h-2.5 bg-[#F02B42] mt-1.5 shrink-0" />
              <div>
                <p className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#A81124]">
                  Editorial Feedback Waiting
                </p>
                <p className="text-sm font-semibold text-[#070707] mt-0.5">
                  You have {revisionArticles.length}{" "}
                  {revisionArticles.length === 1 ? "story" : "stories"} with requested revisions.
                  {revisionArticles[0].feedback?.length > 0 && (
                    <span className="font-normal text-[#070707]/75">
                      {" "}
                      Latest note on &ldquo;{revisionArticles[0].title}&rdquo;: &ldquo;
                      {revisionArticles[0].feedback[revisionArticles[0].feedback.length - 1].message.slice(0, 110)}
                      {revisionArticles[0].feedback[revisionArticles[0].feedback.length - 1].message.length > 110
                        ? "…"
                        : ""}
                      &rdquo;
                    </span>
                  )}
                </p>
              </div>
            </div>
            <Link
              href={`/dashboard/press/write?edit=${revisionArticles[0]._id}`}
              className={`${TACTILE_CRIMSON} px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] shrink-0 self-start sm:self-center`}
            >
              Revise Now →
            </Link>
          </div>
        )}

        {/* Unified Tactile Search & Filter Rail */}
        <div className="nd-tactile-static bg-white border-2 border-[#070707] p-3 sm:p-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
            <div className="md:col-span-6 relative">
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
                placeholder="Search by headline, excerpt, or tag..."
                className="w-full pl-10 pr-9 py-2.5 bg-[#F8F8F6] border-2 border-[#070707] text-sm text-[#070707] placeholder:text-[#070707]/40 focus:outline-none focus:bg-white transition-colors"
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

            <div className="md:col-span-3">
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

            <div className="md:col-span-3">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortMode)}
                aria-label="Sort stories"
                className="w-full px-3 py-2.5 bg-[#F8F8F6] border-2 border-[#070707] text-sm font-medium text-[#070707] focus:outline-none focus:bg-white cursor-pointer"
              >
                <option value="updated">Sort: Recently Updated</option>
                <option value="views">Sort: Most Viewed</option>
                <option value="likes">Sort: Most Liked</option>
                <option value="title">Sort: Headline A–Z</option>
              </select>
            </div>
          </div>
        </div>

        {/* Articles Grid / Empty State */}
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3">
            <GearSpinner size={34} accentColor="#070707" />
            <span className="font-mono text-xs uppercase tracking-[0.12em] text-[#070707]/55">
              Loading your stories...
            </span>
          </div>
        ) : filteredArticles.length === 0 ? (
          <div className="bg-white border-2 border-[#070707] p-10 sm:p-14 text-center">
            <div className="w-12 h-12 mx-auto mb-4 bg-[#070707] text-white flex items-center justify-center">
              <svg aria-hidden="true" className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z" />
              </svg>
            </div>
            <h3 className="font-display font-bold text-xl text-[#070707]">
              {articles.length === 0 ? "Your newsroom desk is fresh" : "No matching stories"}
            </h3>
            <p className="text-sm text-[#070707]/60 mt-2 max-w-md mx-auto">
              {articles.length === 0
                ? "Start your first article — draft at your own pace with local autosave, cover imagery, and live blog preview."
                : "Try switching tabs or clearing your search and category filters."}
            </p>
            <div className="mt-6 flex items-center justify-center gap-3">
              {articles.length === 0 ? (
                <Link
                  href="/dashboard/press/write"
                  className={`${TACTILE_CRIMSON} px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.09em]`}
                >
                  + Write First Story
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("all");
                    setSearch("");
                    setCategoryFilter("all");
                  }}
                  className={`${TACTILE_DARK} px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.09em] cursor-pointer`}
                >
                  Reset Filters
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {filteredArticles.map((article) => {
              const statusMeta = PRESS_STATUS_META[article.status] || PRESS_STATUS_META.draft;
              const catAccent = getCategoryAccent(article.category);
              const words = countWords(article.content);
              const readMin = estimateReadTime(article.content);
              const latestFeedback =
                article.feedback && article.feedback.length > 0
                  ? article.feedback[article.feedback.length - 1]
                  : null;
              const isBusy = busyId === article._id;

              return (
                <article
                  key={article._id}
                  className="bg-white border-2 border-[#070707] flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-[4px_4px_0_0_#070707]"
                >
                  <div>
                    {/* Cover Thumbnail or Editorial Typographic Plate */}
                    <Link
                      href={`/dashboard/press/${article._id}`}
                      className="block relative aspect-[16/9] bg-[#111111] overflow-hidden border-b-2 border-[#070707] group"
                    >
                      {article.coverImageUrl ? (
                        <Image
                          unoptimized
                          src={article.coverImageUrl}
                          alt={article.title}
                          fill
                          sizes="(max-width: 1024px) 100vw, 50vw"
                          className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col justify-between p-5 bg-[#121212] text-white relative">
                          <div
                            aria-hidden="true"
                            className="absolute inset-x-0 top-0 h-1.5"
                            style={{ backgroundColor: catAccent }}
                          />
                          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/45">
                            NO COVER IMAGE YET
                          </span>
                          <p className="font-display font-bold text-xl sm:text-2xl text-white/90 line-clamp-2 leading-snug">
                            {article.title}
                          </p>
                        </div>
                      )}

                      {/* Top overlay badges */}
                      <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                        <span
                          className="px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-white border border-black/40"
                          style={{ backgroundColor: catAccent }}
                        >
                          {getCategoryLabel(article.category)}
                        </span>

                        <span
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.1em] border"
                          style={{
                            backgroundColor: statusMeta.bg,
                            color: statusMeta.text,
                            borderColor: statusMeta.border,
                          }}
                        >
                          <span
                            className="w-1.5 h-1.5"
                            style={{ backgroundColor: statusMeta.dot }}
                          />
                          {statusMeta.shortLabel}
                        </span>
                      </div>
                    </Link>

                    {/* Content Body */}
                    <div className="p-5 sm:p-6">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] uppercase tracking-[0.08em] text-[#070707]/50 mb-2">
                        <span>{words} words · {readMin} min read</span>
                        <span>·</span>
                        <span>Updated {formatRelativeTime(article.updatedAt)}</span>
                      </div>

                      <Link
                        href={`/dashboard/press/${article._id}`}
                        className="block font-display font-bold text-xl text-[#070707] hover:text-[#F02B42] transition-colors leading-snug line-clamp-2"
                      >
                        {article.title}
                      </Link>

                      {article.excerpt && (
                        <p className="text-sm text-[#070707]/65 mt-2 line-clamp-2 leading-relaxed">
                          {article.excerpt}
                        </p>
                      )}

                      {/* Tags */}
                      {article.tags && article.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-3">
                          {article.tags.slice(0, 4).map((tag) => (
                            <span
                              key={tag}
                              className="px-2 py-0.5 bg-[#F5F5F3] border border-[#070707]/15 font-mono text-[10px] text-[#070707]/70"
                            >
                              #{tag}
                            </span>
                          ))}
                          {article.tags.length > 4 && (
                            <span className="font-mono text-[10px] text-[#070707]/45 self-center">
                              +{article.tags.length - 4}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Latest Reviewer Feedback Callout */}
                      {latestFeedback &&
                        (article.status === "revision_requested" || article.status === "rejected") && (
                          <div className="mt-4 p-3 bg-[#FEE9EC] border-l-[3px] border-[#F02B42]">
                            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#A81124]">
                              Editorial Note · {latestFeedback.reviewerName}
                            </p>
                            <p className="text-xs text-[#070707]/85 mt-1 line-clamp-2 leading-relaxed">
                              &ldquo;{latestFeedback.message}&rdquo;
                            </p>
                          </div>
                        )}
                    </div>
                  </div>

                  {/* Card Footer */}
                  <div className="px-5 py-3.5 sm:px-6 border-t-2 border-[#070707] bg-[#FAFAF8] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-4 font-mono text-[11px] text-[#070707]/60">
                      {article.status === "published" ? (
                        <>
                          <span>{article.viewCount} views</span>
                          <span>♥ {article.likeCount}</span>
                          <span className="hidden sm:inline">
                            {formatShortDate(article.publishedAt)}
                          </span>
                        </>
                      ) : (
                        <span>
                          {article.feedback?.length
                            ? `${article.feedback.length} note${article.feedback.length === 1 ? "" : "s"}`
                            : `Created ${formatShortDate(article.createdAt)}`}
                        </span>
                      )}
                    </div>

                    {/* Joined Tactile Action Rail */}
                    <div className="inline-flex items-center gap-0">
                      {(article.status === "draft" || article.status === "revision_requested") && (
                        <>
                          <Link
                            href={`/dashboard/press/write?edit=${article._id}`}
                            className={`${TACTILE_DARK} nd-tactile-join-left px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.07em]`}
                          >
                            {article.status === "revision_requested" ? "Revise" : "Edit"}
                          </Link>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setPendingAction({ type: "submit", article })}
                            className={`${TACTILE_LIME} ${
                              article.status === "draft"
                                ? "nd-tactile-join-mid"
                                : "nd-tactile-join-right"
                            } px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.07em] cursor-pointer disabled:opacity-50`}
                          >
                            Submit
                          </button>
                          {article.status === "draft" && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setPendingAction({ type: "delete", article })}
                              className={`${TACTILE_LIGHT} nd-tactile-join-right px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.07em] text-[#F02B42] cursor-pointer disabled:opacity-50`}
                            >
                              Delete
                            </button>
                          )}
                        </>
                      )}

                      {article.status === "submitted" && (
                        <>
                          <Link
                            href={`/dashboard/press/${article._id}`}
                            className={`${TACTILE_DARK} nd-tactile-join-left px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.07em]`}
                          >
                            Preview
                          </Link>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setPendingAction({ type: "withdraw", article })}
                            className={`${TACTILE_LIGHT} nd-tactile-join-right px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.07em] cursor-pointer disabled:opacity-50`}
                          >
                            Withdraw
                          </button>
                        </>
                      )}

                      {article.status === "published" && (
                        <>
                          <Link
                            href={`/dashboard/press/${article._id}`}
                            className={`${TACTILE_DARK} nd-tactile-join-left px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.07em]`}
                          >
                            Details
                          </Link>
                          <Link
                            href={`/blog/${article.slug}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`${TACTILE_TEAL} nd-tactile-join-right px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.07em]`}
                          >
                            Live ↗
                          </Link>
                        </>
                      )}

                      {(article.status === "in_review" ||
                        article.status === "approved" ||
                        article.status === "archived") && (
                        <Link
                          href={`/dashboard/press/${article._id}`}
                          className={`${TACTILE_DARK} px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.07em]`}
                        >
                          Open Story
                        </Link>
                      )}

                      {article.status === "rejected" && (
                        <>
                          <Link
                            href={`/dashboard/press/${article._id}`}
                            className={`${TACTILE_DARK} nd-tactile-join-left px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.07em]`}
                          >
                            Read Notes
                          </Link>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setPendingAction({ type: "delete", article })}
                            className={`${TACTILE_LIGHT} nd-tactile-join-right px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.07em] text-[#F02B42] cursor-pointer disabled:opacity-50`}
                          >
                            Delete
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        </div>
      </section>

      {/* ═══ CONFIRMATION MODAL (Submit / Withdraw / Delete) ═══ */}
      <Modal
        isOpen={Boolean(pendingAction)}
        onClose={() => !busyId && setPendingAction(null)}
        title={
          pendingAction?.type === "submit"
            ? "Submit for Editorial Review"
            : pendingAction?.type === "withdraw"
              ? "Withdraw to Draft"
              : "Delete Draft Permanently"
        }
        size="sm"
      >
        {pendingAction && (
          <div className="space-y-5">
            <p className="text-sm text-[#070707]/80 leading-relaxed">
              {pendingAction.type === "submit" && (
                <>
                  Send <strong className="text-[#070707]">&ldquo;{pendingAction.article.title}&rdquo;</strong> to the
                  Editorial Desk for review? You can still withdraw it before an editor begins reviewing.
                </>
              )}
              {pendingAction.type === "withdraw" && (
                <>
                  Pull <strong className="text-[#070707]">&ldquo;{pendingAction.article.title}&rdquo;</strong> back from
                  the review queue to your Drafts so you can keep editing?
                </>
              )}
              {pendingAction.type === "delete" && (
                <>
                  Permanently delete <strong className="text-[#070707]">&ldquo;{pendingAction.article.title}&rdquo;</strong>?
                  This action cannot be undone.
                </>
              )}
            </p>

            <div className="flex justify-end">
              <div className="inline-flex gap-0">
                <button
                  type="button"
                  disabled={Boolean(busyId)}
                  onClick={() => setPendingAction(null)}
                  className={`${TACTILE_LIGHT} nd-tactile-join-left px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-50`}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyId)}
                  onClick={executePendingAction}
                  className={`${
                    pendingAction.type === "delete"
                      ? TACTILE_CRIMSON
                      : pendingAction.type === "submit"
                        ? TACTILE_LIME
                        : TACTILE_DARK
                  } nd-tactile-join-right inline-flex items-center gap-2 px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-50`}
                >
                  {busyId && <GearSpinner size={14} accentColor={pendingAction.type === "submit" ? "#070707" : "#FFFFFF"} />}
                  {pendingAction.type === "submit"
                    ? "Submit Story"
                    : pendingAction.type === "withdraw"
                      ? "Withdraw"
                      : "Delete"}
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </main>
  );
}
