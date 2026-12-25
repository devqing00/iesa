"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { toast } from "sonner";
import { TextReveal } from "@/components/landing/TextReveal";
import {
  ChevronEyebrow,
  LinedGrid,
  NeidenCursor,
  ProgressiveBottomBlur,
  RollingText,
  ScrollEdgeProgressAndTopBtn,
  SmoothScrollController,
  StaggerReveal,
} from "@/components/landing/MotionPrimitives";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { Alumni3DIcon } from "@/components/alumni/AlumniPrimitives";
import { LetsTalkSection } from "@/components/landing/SharedSections";
import { getApiUrl } from "@/lib/api";
import {
  CURATED_PRESS_ARTICLES,
  type ArticlePublic,
} from "@/lib/pressFallback";
import { getArticleCategorySignal } from "@/lib/publicPalette";
import "@/styles/neiden.css";

const CATEGORIES = [
  "all",
  "news",
  "feature",
  "opinion",
  "interview",
  "event_coverage",
  "academic",
  "campus_life",
  "tech",
  "sports",
];

function formatArticleDate(dateStr?: string): string {
  if (!dateStr) return "RECENT";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "RECENT";
  return d
    .toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    })
    .toUpperCase();
}

function estimateReadMinutes(article: ArticlePublic): string {
  const words = (article.content || article.excerpt || "").split(/\s+/).length;
  const mins = Math.max(3, Math.ceil(words / 180) + 2);
  return `${mins} MIN. READ`;
}

function resolveCover(category: string, coverImageUrl?: string): string {
  if (coverImageUrl && coverImageUrl.trim()) return coverImageUrl;
  const fallback = CURATED_PRESS_ARTICLES.find(
    (a) => a.category.toLowerCase() === category.toLowerCase(),
  );
  return fallback?.coverImageUrl || "/images/landing/innovation-team.jpg";
}

export default function BlogPage() {
  const [apiArticles, setApiArticles] = useState<ArticlePublic[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeCategory, setActiveCategory] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const [subscribeEmail, setSubscribeEmail] = useState("");
  const [subscribed, setSubscribed] = useState(false);
  const [subscribing, setSubscribing] = useState(false);

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = subscribeEmail.trim();
    if (!email) return;
    setSubscribing(true);
    try {
      const res = await fetch(getApiUrl("/api/v1/contact"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Newsletter Subscriber",
          email,
          subject: "Blog Newsletter Signup",
          message: `Please add ${email} to the IESA Press blog updates and IEPOD notices list.`,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.detail || "Could not subscribe right now.");
      }
      setSubscribed(true);
      setSubscribeEmail("");
      toast.success("Subscribed to IESA Press updates.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Subscription failed.");
    } finally {
      setSubscribing(false);
    }
  };

  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery), 260);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const fetchArticles = useCallback(async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (activeCategory !== "all") params.set("category", activeCategory);
      if (debouncedSearch) params.set("search", debouncedSearch);
      const qs = params.toString();
      const res = await fetch(
        getApiUrl(`/api/v1/press/published${qs ? `?${qs}` : ""}`),
        { signal: controller.signal },
      );
      if (res.ok) {
        const data: ArticlePublic[] = await res.json();
        setApiArticles(Array.isArray(data) ? data : []);
      } else {
        setApiArticles([]);
      }
    } catch {
      setApiArticles([]);
    } finally {
      clearTimeout(timer);
      setLoading(false);
    }
  }, [activeCategory, debouncedSearch]);

  useEffect(() => {
    fetchArticles();
  }, [fetchArticles]);

  useEffect(() => {
    const handleDown = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDropdownOpen(false);
    };
    window.addEventListener("mousedown", handleDown);
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("mousedown", handleDown);
      window.removeEventListener("keydown", handleKey);
    };
  }, []);

  // Use live press articles whenever available; if backend returns empty cleanly fall back to curated IESA Press showcase
  const articles = useMemo(() => {
    if (apiArticles && apiArticles.length > 0) return apiArticles;
    const q = debouncedSearch.trim().toLowerCase();
    return CURATED_PRESS_ARTICLES.filter((a) => {
      const catMatch =
        activeCategory === "all" || a.category === activeCategory;
      const textMatch =
        !q ||
        a.title.toLowerCase().includes(q) ||
        (a.excerpt || "").toLowerCase().includes(q) ||
        a.authorName.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q);
      return catMatch && textMatch;
    });
  }, [apiArticles, activeCategory, debouncedSearch]);

  const featured = articles[0];
  const rest = articles.slice(1);
  const activeCatLabel =
    activeCategory === "all"
      ? "ALL CATEGORIES"
      : activeCategory.replace(/_/g, " ").toUpperCase();

  return (
    <div className="nd-root nd-font-sans relative min-h-screen bg-white text-black selection:bg-[#F02B42] selection:text-white overflow-x-clip">
      <SmoothScrollController />
      <NeidenCursor />
      <ProgressiveBottomBlur />
      <ScrollEdgeProgressAndTopBtn />
      <LandingHeader />

      <main id="main-content" className="relative">
        {/* 1. Light Architectural Hero + Edge Filter Strip (page_105) */}
        <section className="relative z-30 bg-white text-black pt-24 sm:pt-36 lg:pt-44 overflow-visible">
          <LinedGrid />

          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
            <div className="grid grid-cols-1 lg:grid-cols-3 lg:gap-0 pb-14 sm:pb-20">
              <div className="hidden lg:flex flex-col justify-end pb-1 pr-6">
                <p className="nd-label text-black/45">IESA PRESS ARCHIVE</p>
                <p className="text-xs text-black/55 mt-1">
                  {articles.length}{" "}
                  {articles.length === 1 ? "Article" : "Articles"}
                </p>
              </div>

              <div className="lg:col-span-2">
                <ChevronEyebrow tag="BLOG" sub="IESA PRESS" />
                <TextReveal
                  as="h1"
                  text="Blog Insights"
                  revealColor="#8E74D1"
                  revealColor2="#111111"
                  beforeColor="rgba(17,17,17,0.14)"
                  afterColor="#111111"
                  className="nd-display-lg text-black mt-5 mb-5"
                />
                <p className="text-sm sm:text-base text-black/55 max-w-lg leading-relaxed">
                  Stories, internship reflections, study guides, and news from
                  IESA UI students and alumni.
                </p>
              </div>
            </div>

            {/* Bottom Edge Filter Row matching page_105 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 lg:gap-0 border-t border-black/[0.08]">
              {/* Col 1: Interactive Frosted Category Dropdown */}
              <div ref={dropdownRef} className="relative">
                <button
                  type="button"
                  aria-expanded={dropdownOpen}
                  aria-haspopup="listbox"
                  onClick={() => setDropdownOpen((o) => !o)}
                  data-cursor="button"
                  className="w-full h-full bg-[#F2F2F2] hover:bg-[#EAEAEA] px-5 sm:px-6 py-4 flex items-center justify-between text-left transition-colors duration-300"
                >
                  <span className="nd-label text-black">{activeCatLabel}</span>
                  <span
                    aria-hidden="true"
                    className={`text-xs text-black/65 transition-transform duration-300 ${
                      dropdownOpen ? "rotate-180 text-[#F02B42]" : ""
                    }`}
                  >
                    ▾
                  </span>
                </button>

                {dropdownOpen && (
                  <div
                    role="listbox"
                    aria-label="Filter articles by category"
                    className="nd-dropdown-in absolute left-0 top-full w-full z-50 backdrop-blur-2xl bg-white/90 border-x border-b border-black/[0.10] shadow-[0_24px_48px_rgba(0,0,0,0.22)] max-h-[320px] overflow-y-auto"
                  >
                    {CATEGORIES.map((cat) => {
                      const isActive = activeCategory === cat;
                      const label =
                        cat === "all"
                          ? "ALL CATEGORIES"
                          : cat.replace(/_/g, " ").toUpperCase();
                      return (
                        <button
                          key={cat}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          onClick={() => {
                            setActiveCategory(cat);
                            setDropdownOpen(false);
                          }}
                          className={`w-full px-5 sm:px-6 py-3 flex items-center justify-between text-left nd-label text-[11px] border-b border-black/[0.05] last:border-b-0 transition-colors duration-200 ${
                            isActive
                              ? cat === "all"
                                ? "bg-[#8E74D1] text-white"
                                : getArticleCategorySignal(cat).badgeCls
                              : "text-black/80 hover:bg-black/[0.06] hover:text-black"
                          }`}
                        >
                          <span>{label}</span>
                          {isActive && <span aria-hidden="true">●</span>}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="hidden lg:block bg-[#F7F7F7]/65" />

              {/* Col 3: Right Search Input */}
              <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-3.5 border-t sm:border-t-0 sm:border-l lg:border-l-0 border-black/[0.08] bg-white">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="SEARCH ARTICLES"
                  aria-label="Search blog articles"
                  className="w-full bg-transparent nd-label text-[11px] text-black placeholder:text-black/60 focus:outline-none"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear search"
                    className="nd-label text-black/45 hover:text-[#F02B42] transition-colors shrink-0"
                  >
                    ✕
                  </button>
                ) : (
                  <svg
                    aria-hidden="true"
                    className="w-4 h-4 text-black/65 shrink-0"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={1.75}
                  >
                    <circle cx="11" cy="11" r="7" />
                    <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
                  </svg>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 2. Articles Feed Band matching page_105 & page_117 */}
        <section className="relative bg-[#F5F5F5] text-black py-10 sm:py-14 border-t border-black/[0.08]">
          <LinedGrid />

          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10 space-y-10 sm:space-y-14">
            {loading ? (
              <div className="grid grid-cols-1 lg:grid-cols-3 border border-black/[0.08] bg-white animate-pulse">
                <div className="lg:col-span-2 aspect-[16/10] bg-black/[0.06]" />
                <div className="p-8 space-y-4">
                  <div className="h-3 w-28 bg-black/[0.08]" />
                  <div className="h-7 w-full bg-black/[0.08]" />
                  <div className="h-4 w-4/5 bg-black/[0.06]" />
                </div>
              </div>
            ) : articles.length === 0 ? (
              <div className="bg-white border border-black/[0.08] py-20 px-6 text-center max-w-lg mx-auto">
                <p className="nd-label text-[#F02B42] mb-2">NO ARTICLES FOUND</p>
                <h2 className="text-2xl font-semibold tracking-[-0.03em] text-black mb-3">
                  Nothing matches that filter.
                </h2>
                <p className="text-sm text-black/55 mb-6">
                  Reset the category filter or clear your search query to browse
                  all published IESA articles.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setActiveCategory("all");
                    setSearchQuery("");
                  }}
                  className="nd-tactile nd-tactile-dark px-7 py-3.5 nd-label"
                >
                  SHOW ALL ARTICLES ↺
                </button>
              </div>
            ) : (
              <>
                {/* Featured Lead Article: Col 1..2 Image + Col 3 Editorial Summary with Perspective Depth */}
                {featured && (() => {
                  const featuredSignal = getArticleCategorySignal(featured.category);
                  return (
                  <StaggerReveal index={0} className="pb-2">
                    <Link
                      href={`/blog/${featured.slug}`}
                      data-cursor="article"
                      className={`nd-roll-trigger nd-depth ${featuredSignal.depthCls} group relative grid grid-cols-1 lg:grid-cols-3 lg:gap-0 bg-white`}
                    >
                      <div className="lg:col-span-2 relative aspect-[16/10] sm:aspect-[16/9.5] overflow-hidden bg-[#eaeaea]">
                        <Image
                          unoptimized
                          src={resolveCover(
                            featured.category,
                            featured.coverImageUrl,
                          )}
                          alt={featured.title}
                          fill
                          sizes="(max-width: 1024px) 100vw, 900px"
                          className="object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.03]"
                        />
                        <span
                          className={`absolute top-4 left-4 px-3 py-1 nd-label text-[10px] ${featuredSignal.badgeCls}`}
                        >
                          {featured.category.replace(/_/g, " ").toUpperCase()}
                        </span>
                      </div>

                      <div className="p-6 sm:p-10 flex flex-col justify-between gap-8 border-t lg:border-t-0 lg:border-l border-black/[0.08]">
                        <div>
                          <p className="nd-label text-black/45 mb-4">
                            {formatArticleDate(
                              featured.publishedAt || featured.createdAt,
                            )}{" "}
                            · {estimateReadMinutes(featured)}
                          </p>
                          <h2
                            className={`text-2xl sm:text-3xl font-semibold tracking-[-0.03em] leading-[1.15] text-black ${featuredSignal.hoverTextLightCls} transition-colors duration-500`}
                          >
                            {featured.title}
                          </h2>
                        </div>

                        <div className="space-y-5">
                          {featured.excerpt && (
                            <p className="text-sm text-black/55 leading-relaxed line-clamp-3">
                              {featured.excerpt}
                            </p>
                          )}

                          <div className="flex items-center justify-between pt-4 border-t border-black/[0.06]">
                            <div className="flex items-center gap-3">
                              <div className="relative h-8 w-8 rounded-full overflow-hidden bg-[#EAEAEA] shrink-0">
                                {featured.authorProfilePicture ? (
                                  <Image
                                    unoptimized
                                    src={featured.authorProfilePicture}
                                    alt={featured.authorName}
                                    fill
                                    sizes="32px"
                                    className="object-cover"
                                  />
                                ) : (
                                  <span className="flex h-full w-full items-center justify-center text-xs font-bold text-black">
                                    {featured.authorName[0]}
                                  </span>
                                )}
                              </div>
                              <div>
                                <p className="text-[11px] text-black/45 leading-none">
                                  Article by
                                </p>
                                <p className="text-xs font-semibold text-black mt-0.5">
                                  {featured.authorName}
                                </p>
                              </div>
                            </div>

                            <span
                              className={`nd-label text-black/40 ${featuredSignal.hoverTextLightCls} transition-colors duration-500`}
                            >
                              <RollingText text="READ" /> →
                            </span>
                          </div>
                        </div>
                      </div>
                    </Link>
                  </StaggerReveal>
                  );
                })()}

                {/* Remaining Articles Architectural Grid with Calm Perspective Depth */}
                {rest.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                    {rest.map((article, idx) => {
                      const signal = getArticleCategorySignal(article.category);
                      return (
                      <StaggerReveal
                        key={article._id}
                        index={idx % 3}
                        stepMs={70}
                        className="pb-1.5 h-full"
                      >
                        <Link
                          href={`/blog/${article.slug}`}
                          data-cursor="article"
                          className="nd-depth-sm group relative flex flex-col justify-between h-full p-5 sm:p-6 bg-white hover:bg-[#FAFAFA] transition-colors duration-500"
                        >
                          <div>
                            <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#EAEAEA] mb-5">
                              <Image
                                unoptimized
                                src={resolveCover(
                                  article.category,
                                  article.coverImageUrl,
                                )}
                                alt={article.title}
                                fill
                                sizes="(max-width: 768px) 100vw, 440px"
                                className="object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.04]"
                              />
                              <span
                                className={`absolute top-3 left-3 px-2.5 py-1 nd-label text-[10px] ${signal.badgeCls}`}
                              >
                                {article.category
                                  .replace(/_/g, " ")
                                  .toUpperCase()}
                              </span>
                            </div>

                            <p className="nd-label text-black/45 text-[10px] mb-2">
                              {formatArticleDate(
                                article.publishedAt || article.createdAt,
                              )}{" "}
                              · {estimateReadMinutes(article)}
                            </p>
                            <h3
                              className={`text-lg sm:text-xl font-semibold tracking-[-0.025em] leading-[1.25] text-black ${signal.hoverTextLightCls} transition-colors duration-500`}
                            >
                              {article.title}
                            </h3>
                            {article.excerpt && (
                              <p className="mt-2.5 text-xs sm:text-sm text-black/55 leading-relaxed line-clamp-2">
                                {article.excerpt}
                              </p>
                            )}
                          </div>

                          <div className="mt-6 pt-4 border-t border-black/[0.06] flex items-center justify-between">
                            <span className="text-xs font-medium text-black/65">
                              {article.authorName}
                            </span>
                            <span
                              className={`nd-label text-black/35 ${signal.hoverTextLightCls} transition-colors duration-500`}
                            >
                              ↗
                            </span>
                          </div>
                        </Link>
                      </StaggerReveal>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </section>

        {/* 3. White Subscribe Strip matching page_117 */}
        <section className="relative bg-white text-black py-16 sm:py-24 border-t border-black/[0.08] overflow-hidden">
          <LinedGrid />

          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
            <div className="mb-4">
              <ChevronEyebrow tag="STAY UPDATED" sub="CHAPTER NOTES" />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-8 lg:gap-0 items-center">
              <div className="lg:pr-8">
                <TextReveal
                  as="h2"
                  text="Subscribe"
                  revealColor="#3EA898"
                  revealColor2="#111111"
                  beforeColor="rgba(17,17,17,0.14)"
                  afterColor="#111111"
                  className="nd-display-lg text-black"
                />
              </div>

              <form
                onSubmit={handleSubscribe}
                className="flex flex-col gap-2"
              >
                <label htmlFor="blog-subscribe-email" className="nd-label text-black/45 text-[10px]">
                  ENTER YOUR EMAIL
                </label>
                <div className="flex items-stretch">
                  <input
                    id="blog-subscribe-email"
                    type="email"
                    required
                    value={subscribeEmail}
                    onChange={(e) => {
                      setSubscribeEmail(e.target.value);
                      if (subscribed) setSubscribed(false);
                    }}
                    placeholder="student@ui.edu.ng"
                    className="flex-1 h-12 bg-[#F2F2F2] px-4 text-xs text-black placeholder:text-black/35 focus:outline-none focus:bg-[#EAEAEA] transition-colors"
                  />
                  <button
                    type="submit"
                    disabled={subscribing || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(subscribeEmail.trim())}
                    aria-label="Subscribe to IESA Press updates"
                    data-cursor="button"
                    className={`h-12 w-12 shrink-0 flex items-center justify-center text-sm font-bold ${
                      subscribed
                        ? "nd-tactile nd-tactile-lime nd-tactile-sm"
                        : "nd-tactile nd-tactile-lavender nd-tactile-sm"
                    }`}
                  >
                    {subscribed ? "✓" : "↗"}
                  </button>
                </div>
              </form>

              <div className="lg:pl-10 flex items-center gap-5">
                <div className="hidden sm:block shrink-0">
                  <Alumni3DIcon kind="mentorship" size={76} highlight="dark" />
                </div>
                <p className="text-xs text-black/50 leading-relaxed max-w-xs">
                  {subscribed
                    ? "You're subscribed to IESA Press updates and IEPOD notices."
                    : "New articles, past-question updates, and IEPOD reminders. No spam."}
                </p>
              </div>
            </div>
          </div>
        </section>

        <LetsTalkSection eyebrowTag="CONTRIBUTE" eyebrowSub="WRITE FOR US" accentHex="#8E74D1" accentVariant="lavender" />
      </main>

      <LandingFooter />
    </div>
  );
}
