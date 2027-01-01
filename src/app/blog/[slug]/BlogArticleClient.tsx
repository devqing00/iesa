"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { toast } from "sonner";
import { TextReveal } from "@/components/landing/TextReveal";
import {
  ChevronEyebrow,
  FilmGrainOverlay,
  LinedGrid,
  NeidenCursor,
  ParallaxPlate,
  ProgressiveBottomBlur,
  RollingText,
  ScrollEdgeProgressAndTopBtn,
  SmoothScrollController,
} from "@/components/landing/MotionPrimitives";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { LetsTalkSection } from "@/components/landing/SharedSections";
import { getApiUrl } from "@/lib/api";
import { sanitizeRichHtml } from "@/lib/sanitizeHtml";
import { useAuth } from "@/context/AuthContext";
import {
  CURATED_PRESS_ARTICLES,
  type ArticlePublic,
} from "@/lib/pressFallback";
import { getArticleCategorySignal } from "@/lib/publicPalette";
import "@/styles/neiden.css";

interface ArticleFull extends ArticlePublic {
  content: string;
  userHasLiked?: boolean;
}

function formatLongDate(dateStr?: string): string {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-NG", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

export default function BlogArticleClient() {
  const params = useParams();
  const slug = params?.slug as string;
  const { user, getAccessToken } = useAuth();

  const [article, setArticle] = useState<ArticleFull | null>(null);
  const [liveRelated, setLiveRelated] = useState<ArticlePublic[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [liked, setLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);

  const fetchArticle = useCallback(async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      setLoading(true);
      const headers: Record<string, string> = {};
      if (user) {
        try {
          const token = await getAccessToken();
          if (token) headers["Authorization"] = `Bearer ${token}`;
        } catch {
          /* serve public view */
        }
      }

      const res = await fetch(
        getApiUrl(`/api/v1/press/published/${slug}`),
        { headers, signal: controller.signal },
      );

      if (res.ok) {
        const data: ArticleFull = await res.json();
        setArticle(data);
        setLikeCount(data.likeCount || 0);
        if (data.userHasLiked) setLiked(true);
        return;
      }
    } catch {
      /* fallback below */
    } finally {
      clearTimeout(timer);
      setLoading(false);
    }

    const fallback = CURATED_PRESS_ARTICLES.find((a) => a.slug === slug);
    if (fallback) {
      setArticle({
        ...fallback,
        content: fallback.content || `<p>${fallback.excerpt || ""}</p>`,
      });
      setLikeCount(fallback.likeCount);
    } else {
      setArticle(null);
    }
  }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (slug) fetchArticle();
  }, [slug, fetchArticle]);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(getApiUrl("/api/v1/press/published?limit=6"), {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const json = await res.json();
        const items: ArticlePublic[] = Array.isArray(json)
          ? json
          : Array.isArray(json?.articles)
            ? json.articles
            : Array.isArray(json?.items)
              ? json.items
              : [];
        const filtered = items.filter((a) => a.slug !== slug).slice(0, 3);
        if (filtered.length > 0) setLiveRelated(filtered);
      } catch {
        // Fallback to curated showcase articles below
      }
    })();
    return () => controller.abort();
  }, [slug]);

  const sanitizedContent = useMemo(
    () => sanitizeRichHtml(article?.content || ""),
    [article?.content],
  );

  const readTimeMin = useMemo(() => {
    const plain = (article?.content || "").replace(/<[^>]+>/g, " ").trim();
    const words = plain ? plain.split(/\s+/).length : 0;
    return Math.max(1, Math.round(words / 220));
  }, [article?.content]);

  const relatedArticles = useMemo(
    () =>
      liveRelated && liveRelated.length > 0
        ? liveRelated
        : CURATED_PRESS_ARTICLES.filter((a) => a.slug !== slug).slice(0, 3),
    [liveRelated, slug],
  );

  const handleShare = useCallback(async () => {
    if (typeof window === "undefined") return;
    const url = window.location.href;
    const shareTitle = article?.title || "IESA Press Article";
    try {
      if (navigator.share) {
        await navigator.share({ title: shareTitle, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast.success("Article link copied");
    } catch {
      try {
        await navigator.clipboard.writeText(url);
        toast.success("Article link copied");
      } catch {
        // User cancelled share or clipboard blocked
      }
    }
  }, [article?.title]);

  const signal = getArticleCategorySignal(article?.category);

  const handleLike = async () => {
    if (!user) {
      toast.info("Log in to like this article");
      return;
    }
    if (!article || article._id.startsWith("press-")) {
      setLiked((prev) => !prev);
      setLikeCount((c) => (liked ? Math.max(0, c - 1) : c + 1));
      return;
    }
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/press/${article._id}/like`), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setLiked(data.liked);
        setLikeCount(data.likeCount);
      }
    } catch {
      toast.error("Failed to toggle like");
    }
  };

  return (
    <div className="nd-root nd-font-sans relative min-h-screen bg-[#111111] text-white selection:bg-[#F02B42] selection:text-white overflow-x-clip">
      <SmoothScrollController />
      <NeidenCursor />
      <ProgressiveBottomBlur />
      <ScrollEdgeProgressAndTopBtn />
      <LandingHeader />

      <main id="main-content" className="relative">
        {loading ? (
          <section className="relative bg-white text-black pt-40 pb-28 min-h-[70vh]">
            <LinedGrid />
            <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10 animate-pulse space-y-6">
              <div className="h-4 w-32 bg-black/10" />
              <div className="h-14 w-3/4 bg-black/10" />
              <div className="h-72 w-full bg-black/[0.06]" />
            </div>
          </section>
        ) : !article ? (
          <section className="relative bg-white text-black pt-40 pb-28">
            <LinedGrid />
            <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
              <div className="lg:w-2/3 lg:ml-[33.33%]">
                <ChevronEyebrow tag="POST" sub="NOT FOUND" />
                <TextReveal
                  as="h1"
                  text="Article not found"
                  revealColor="#F02B42"
                  revealColor2="#111111"
                  beforeColor="rgba(17,17,17,0.14)"
                  afterColor="#111111"
                  className="nd-display-lg text-black mt-5 mb-4"
                />
                <p className="text-sm text-black/55 max-w-md mb-8">
                  This article may have been moved or removed. Browse all
                  published articles in the IESA Press index.
                </p>
                <Link
                  href="/blog"
                  data-cursor="button"
                  className="nd-tactile nd-tactile-dark nd-roll-trigger inline-flex items-center gap-4 px-7 py-4 nd-label"
                >
                  ↩ BACK TO ARTICLES
                </Link>
              </div>
            </div>
          </section>
        ) : (
          <>
            {/* 1. Full-bleed Atmospheric Hero matching page_127 */}
            <section className="relative min-h-[72svh] sm:min-h-[82svh] flex items-end pt-36 pb-16 sm:pb-24 bg-[#111111] text-white overflow-hidden">
              <div aria-hidden="true" className="absolute inset-0 z-0">
                <Image
                  unoptimized
                  src={
                    article.coverImageUrl ||
                    "/images/landing/innovation-team.jpg"
                  }
                  alt={article.title}
                  fill
                  priority
                  sizes="100vw"
                  className="object-cover opacity-55 brightness-[0.75] scale-[1.03]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0D0D0D] via-[#0D0D0D]/55 to-black/40" />
              </div>
              <FilmGrainOverlay opacity={0.54} />
              <LinedGrid dark />

              <div className="relative z-10 mx-auto max-w-[1440px] w-full px-5 sm:px-10">
                <div className="grid grid-cols-1 lg:grid-cols-3 lg:gap-0">
                  <div className="hidden lg:block" />
                  <div className="lg:col-span-2">
                    <div className="flex flex-wrap items-center gap-3">
                      <span
                        className={`inline-block px-2.5 py-1 nd-label text-[10px] ${signal.badgeCls}`}
                      >
                        {article.category.replace(/_/g, " ").toUpperCase()}
                      </span>
                      <span className="nd-label text-[10px] text-white/55">
                        ARTICLE · IESA PRESS
                      </span>
                    </div>
                    <h1 className="text-3xl sm:text-5xl lg:text-[54px] font-semibold tracking-[-0.04em] leading-[1.06] text-white mt-5 mb-5">
                      {article.title}
                    </h1>
                    {article.excerpt && (
                      <p className="text-sm sm:text-base text-white/75 max-w-2xl leading-relaxed mb-8">
                        {article.excerpt}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-6 pt-5 border-t border-white/15">
                      <div className="flex items-center gap-3">
                        <div className="relative h-9 w-9 rounded-full overflow-hidden bg-white/15 shrink-0">
                          {article.authorProfilePicture ? (
                            <Image
                              unoptimized
                              src={article.authorProfilePicture}
                              alt={article.authorName}
                              fill
                              sizes="36px"
                              className="object-cover"
                            />
                          ) : (
                            <span className="flex h-full w-full items-center justify-center text-xs font-bold text-white">
                              {article.authorName[0]}
                            </span>
                          )}
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-white">
                            {article.authorName}
                          </p>
                          <p className="nd-label text-[10px] text-white/50">
                            IESA PRESS{" "}
                            {article.publishedAt
                              ? `· ${formatLongDate(article.publishedAt)}`
                              : ""}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-5 sm:ml-auto nd-label text-white/65">
                        <span>{readTimeMin} MIN READ</span>
                        <span>{article.viewCount} VIEWS</span>
                        <button
                          type="button"
                          onClick={handleLike}
                          className={`inline-flex items-center gap-1.5 transition-colors duration-300 ${
                            liked
                              ? "text-[#F02B42]"
                              : "text-white/75 hover:text-[#F02B42]"
                          }`}
                        >
                          <span>{liked ? "♥" : "♡"}</span>
                          <span>{likeCount}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleShare()}
                          className="text-white/75 hover:text-white transition-colors duration-300 cursor-pointer"
                        >
                          SHARE ↗
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div
                aria-hidden="true"
                className={`absolute bottom-0 inset-x-0 h-[3px] z-20 ${signal.barCls}`}
              />
            </section>

            {/* 2. Article Body Column Grid matching page_133 */}
            <section className="relative bg-[#F5F5F5] text-black py-16 sm:py-24 border-t border-black/[0.08]">
              <LinedGrid />

              <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-10 lg:gap-0">
                  {/* Col 1: Sticky Back + Tags */}
                  <div className="lg:pr-10 lg:sticky lg:top-20 self-start space-y-6">
                    <Link
                      href="/blog"
                      data-cursor="link"
                      className="nd-roll-trigger inline-flex items-center gap-3 nd-label text-black/75 hover:text-[#F02B42] transition-colors"
                    >
                      <span>↩</span>
                      <RollingText text="BACK TO ARTICLES" />
                    </Link>

                    <button
                      type="button"
                      onClick={() => void handleShare()}
                      className="block nd-label text-[10px] text-black/55 hover:text-[#F02B42] transition-colors cursor-pointer"
                    >
                      SHARE / COPY LINK ↗
                    </button>

                    {article.tags && article.tags.length > 0 && (
                      <div className="pt-4 border-t border-black/[0.08] flex flex-wrap gap-2">
                        {article.tags.map((tag) => (
                          <span
                            key={tag}
                            className={`border px-2.5 py-1 nd-label text-[10px] ${signal.softTagCls}`}
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Col 2..3: Feature Plate + Clean Prose with Perspective Depth */}
                  <div className={`lg:col-span-2 nd-depth ${signal.depthCls} bg-white p-6 sm:p-12`}>
                    {article.coverImageUrl && (
                      <ParallaxPlate speed={16} className="mb-10">
                        <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#EAEAEA]">
                          <Image
                            unoptimized
                            src={article.coverImageUrl}
                            alt={article.title}
                            fill
                            sizes="(max-width: 1024px) 100vw, 880px"
                            className="object-cover"
                          />
                        </div>
                      </ParallaxPlate>
                    )}

                    <article
                      style={{ ["--article-accent" as string]: signal.deepHex }}
                      className="prose prose-base sm:prose-lg max-w-none leading-[1.75] text-black/80
                        [&_h2]:text-black [&_h2]:font-semibold [&_h2]:tracking-[-0.03em] [&_h2]:mt-10 [&_h2]:mb-4 [&_h2]:text-2xl sm:[&_h2]:text-3xl
                        [&_h3]:text-black [&_h3]:font-semibold [&_h3]:tracking-[-0.02em] [&_h3]:mt-8 [&_h3]:mb-3
                        [&_p]:mb-5
                        [&_blockquote]:border-l-2 [&_blockquote]:border-[var(--article-accent)] [&_blockquote]:pl-5 [&_blockquote]:italic [&_blockquote]:text-black/75 [&_blockquote]:my-7
                        [&_a]:text-[var(--article-accent)] [&_a]:underline"
                      dangerouslySetInnerHTML={{ __html: sanitizedContent }}
                    />
                  </div>
                </div>
              </div>
              <div
                aria-hidden="true"
                className={`absolute bottom-0 inset-x-0 h-[3px] z-20 ${signal.barCls}`}
              />
            </section>

            {/* 3. More Articles Strip matching page_135 */}
            <section className="relative bg-white text-black py-16 sm:py-24 border-t border-black/[0.08]">
              <LinedGrid />

              <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-6 lg:gap-0 items-end pb-10">
                  <div className="lg:pr-8">
                    <ChevronEyebrow tag="KEEP READING" sub="MORE STORIES" />
                    <p className="mt-3 text-sm text-black/55 max-w-xs">
                      Additional perspectives from IESA Press &amp; student
                      researchers.
                    </p>
                  </div>
                  <div className="lg:col-span-2 flex items-end justify-between gap-4">
                    <TextReveal
                      as="h2"
                      text="More Articles."
                      revealColor="#F02B42"
                      revealColor2="#111111"
                      beforeColor="rgba(17,17,17,0.14)"
                      afterColor="#111111"
                      className="nd-display-lg text-black"
                    />
                    <Link
                      href="/blog"
                      className="nd-label text-black hover:text-[#F02B42] transition-colors shrink-0"
                    >
                      VIEW ALL →
                    </Link>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {relatedArticles.map((item) => {
                    const itemSignal = getArticleCategorySignal(item.category);
                    return (
                    <Link
                      key={item._id}
                      href={`/blog/${item.slug}`}
                      data-cursor="article"
                      className="nd-depth-sm group relative p-5 bg-white hover:bg-[#FAFAFA] transition-colors duration-500"
                    >
                      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#EAEAEA] mb-4">
                        <Image
                          unoptimized
                          src={
                            item.coverImageUrl ||
                            "/images/landing/innovation-team.jpg"
                          }
                          alt={item.title}
                          fill
                          sizes="420px"
                          className="object-cover transition-transform duration-700 group-hover:scale-[1.04]"
                        />
                        <span
                          className={`absolute top-3 left-3 px-2 py-0.5 nd-label text-[10px] ${itemSignal.badgeCls}`}
                        >
                          {item.category.replace(/_/g, " ").toUpperCase()}
                        </span>
                      </div>
                      <p className="nd-label text-[10px] text-black/45 mb-2">
                        {formatLongDate(item.publishedAt || item.createdAt)}
                      </p>
                      <h3
                        className={`text-base sm:text-lg font-semibold tracking-[-0.02em] text-black ${itemSignal.hoverTextLightCls} transition-colors duration-500`}
                      >
                        {item.title}
                      </h3>
                    </Link>
                    );
                  })}
                </div>
              </div>
            </section>
          </>
        )}

        <LetsTalkSection accentHex={signal.hex} accentVariant={signal.key} />
      </main>

      <LandingFooter />
    </div>
  );
}
