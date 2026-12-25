"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { useAuth } from "@/context/AuthContext";
import { getApiUrl } from "@/lib/api";
import { sanitizeRichHtml } from "@/lib/sanitizeHtml";
import { getArticleCategorySignal } from "@/lib/publicPalette";
import { toast } from "sonner";
import { Modal } from "@/components/ui/Modal";
import { GearSpinner } from "@/components/ui/GearSpinner";
import {
  FilmGrainOverlay,
  LinedGrid,
} from "@/components/landing/MotionPrimitives";
import {
  TACTILE_CRIMSON,
  TACTILE_DARK,
  TACTILE_GHOST,
  TACTILE_LAVENDER,
  TACTILE_LIGHT,
  TACTILE_LIME,
  TACTILE_SNOW,
  TACTILE_SUNNY,
  TACTILE_TEAL,
} from "@/components/student/StudentPrimitives";
import {
  PRESS_STATUS_META,
  countWords,
  estimateReadTime,
  formatShortDate,
  getCategoryAccent,
  getCategoryLabel,
  type PressAccess,
  type PressArticle,
} from "@/lib/pressUtils";

export default function ArticleDetailPage() {
  const params = useParams();
  const router = useRouter();
  const articleId = params?.id as string;
  const { user, getAccessToken } = useAuth();
  const mountedRef = useRef(true);

  const [article, setArticle] = useState<PressArticle | null>(null);
  const [access, setAccess] = useState<PressAccess | null>(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState<string | null>(null);
  const [noteText, setNoteText] = useState("");
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchDetail = useCallback(async () => {
    if (!articleId || !user) return;
    setLoading(true);
    try {
      const token = await getAccessToken();
      const headers = { Authorization: `Bearer ${token}` };

      const [artRes, accRes] = await Promise.all([
        fetch(getApiUrl(`/api/v1/press/${articleId}`), { headers }),
        fetch(getApiUrl("/api/v1/press/me/access"), { headers }),
      ]);
      if (!mountedRef.current) return;

      if (!artRes.ok) {
        toast.error("Article not found or access denied");
        router.push("/dashboard/press");
        return;
      }

      setArticle(await artRes.json());
      if (accRes.ok) {
        setAccess(await accRes.json());
      }
    } catch {
      if (mountedRef.current) toast.error("Failed to load article");
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [articleId, user, getAccessToken, router]);

  useEffect(() => {
    fetchDetail();
  }, [fetchDetail]);

  const sanitizedHtml = useMemo(
    () => sanitizeRichHtml(article?.content || ""),
    [article?.content],
  );

  const signal = getArticleCategorySignal(article?.category);

  const runAction = async (
    endpoint: string,
    requiresNote = false,
  ) => {
    if (!article) return;
    const trimmed = noteText.trim();
    if (requiresNote && !trimmed) {
      toast.error("Add an editorial note before continuing");
      return;
    }

    setActing(endpoint);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/press/${article._id}/${endpoint}`), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: requiresNote ? JSON.stringify({ message: trimmed }) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Action failed");

      toast.success(data.message || "Updated");
      if (requiresNote) setNoteText("");
      await fetchDetail();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    } finally {
      setActing(null);
    }
  };

  const handleDelete = async () => {
    if (!article) return;
    setActing("delete");
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/press/${article._id}`), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.detail || "Failed to delete draft");
      }
      toast.success("Draft deleted");
      router.push("/dashboard/press");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete");
    } finally {
      setActing(null);
      setConfirmDeleteOpen(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center gap-4 bg-[#F7F7F5]">
        <GearSpinner size={40} accentColor="#070707" />
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-[#070707]/60">
          Loading manuscript...
        </p>
      </div>
    );
  }

  if (!article) return null;

  const statusMeta = PRESS_STATUS_META[article.status] || PRESS_STATUS_META.draft;
  const catAccent = getCategoryAccent(article.category);
  const words = countWords(article.content);
  const readMin = estimateReadTime(article.content);
  const isAuthor = Boolean(user && article.authorId === user.id);

  return (
    <div className="min-h-screen bg-[#F7F7F5] text-[#070707] pb-20">
      {/* ═══ 1. DARK EDITORIAL HEADER ═══ */}
      <section className="relative bg-[#0D0D0D] text-white pt-8 pb-10 sm:pt-12 sm:pb-14 overflow-hidden">
        {article.coverImageUrl && (
          <div aria-hidden="true" className="absolute inset-0">
            <Image
              unoptimized
              src={article.coverImageUrl}
              alt={article.title}
              fill
              sizes="100vw"
              className="object-cover opacity-30"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0D0D0D] via-[#0D0D0D]/75 to-black/55" />
          </div>
        )}
        <FilmGrainOverlay opacity={0.42} />
        <LinedGrid dark withTicks />

        <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Breadcrumb & Quick Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-7">
            <div className="flex items-center gap-3 font-mono text-[11px] font-bold uppercase tracking-[0.1em]">
              <Link
                href="/dashboard/press"
                className="text-white/70 hover:text-white transition-colors"
              >
                ← Newsroom
              </Link>
              {access?.isHead && (
                <>
                  <span className="text-white/25">/</span>
                  <Link
                    href="/dashboard/press/review"
                    className="text-white/70 hover:text-white transition-colors"
                  >
                    Editorial Desk
                  </Link>
                </>
              )}
            </div>

            {/* Context Actions on Dark Hero */}
            <div className="flex flex-wrap items-center gap-2">
              {isAuthor && (article.status === "draft" || article.status === "revision_requested") && (
                <div className="inline-flex gap-0">
                  <Link
                    href={`/dashboard/press/write?edit=${article._id}`}
                    className={`${TACTILE_SNOW} nd-tactile-join-left px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em]`}
                  >
                    {article.status === "revision_requested" ? "Revise Story" : "Edit Draft"}
                  </Link>
                  <button
                    type="button"
                    disabled={Boolean(acting)}
                    onClick={() => runAction("submit")}
                    className={`${TACTILE_LIME} nd-tactile-join-right px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-50`}
                  >
                    Submit
                  </button>
                </div>
              )}

              {isAuthor && article.status === "submitted" && (
                <button
                  type="button"
                  disabled={Boolean(acting)}
                  onClick={() => runAction("withdraw")}
                  className={`${TACTILE_GHOST} px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-50`}
                >
                  Withdraw to Draft
                </button>
              )}

              {article.status === "published" && (
                <Link
                  href={`/blog/${article.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`${TACTILE_TEAL} px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em]`}
                >
                  View Live Blog ↗
                </Link>
              )}
            </div>
          </div>

          {/* Badges */}
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className="px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-white"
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
              <span className="w-1.5 h-1.5" style={{ backgroundColor: statusMeta.dot }} />
              {statusMeta.label}
            </span>

            <span className="font-mono text-[11px] text-white/55">
              {words} words · ~{readMin} min read
            </span>
          </div>

          {/* Headline & Standfirst */}
          <h1 className="font-display font-bold text-3xl sm:text-5xl text-white tracking-[-0.03em] leading-[1.08] mt-4 max-w-4xl">
            {article.title}
          </h1>

          {article.excerpt && (
            <p className="mt-4 text-sm sm:text-base text-white/75 leading-relaxed max-w-2xl">
              {article.excerpt}
            </p>
          )}

          {/* Author Strip */}
          <div className="mt-6 pt-5 border-t border-white/15 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="relative w-9 h-9 bg-white/15 overflow-hidden shrink-0 flex items-center justify-center font-mono text-xs font-bold text-white">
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
                  article.authorName?.[0]?.toUpperCase() || "A"
                )}
              </div>
              <div>
                <p className="text-xs font-semibold text-white">{article.authorName}</p>
                <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-white/50">
                  Updated {formatShortDate(article.updatedAt)}
                </p>
              </div>
            </div>

            {article.status === "published" && (
              <div className="flex items-center gap-5 font-mono text-xs text-white/70">
                <span>{article.viewCount.toLocaleString()} VIEWS</span>
                <span>♥ {article.likeCount.toLocaleString()}</span>
              </div>
            )}
          </div>
        </div>

        <div
          aria-hidden="true"
          className="absolute bottom-0 inset-x-0 h-[3px]"
          style={{ backgroundColor: catAccent }}
        />
      </section>

      {/* ═══ 2. TWO-COLUMN ARTICLE + EDITORIAL RAIL ═══ */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
          {/* Left 8 Cols: Cover + Formatted Manuscript */}
          <div className="lg:col-span-8 bg-white border-2 border-[#070707] p-6 sm:p-10">
            {article.coverImageUrl && (
              <div className="relative aspect-[16/9] w-full mb-8 bg-[#EAEAEA] border-2 border-[#070707] overflow-hidden">
                <Image
                  unoptimized
                  src={article.coverImageUrl}
                  alt={article.title}
                  fill
                  sizes="(max-width: 1024px) 100vw, 760px"
                  className="object-cover"
                />
              </div>
            )}

            <article
              style={{ ["--article-accent" as string]: signal.deepHex }}
              className="prose prose-base sm:prose-lg max-w-none leading-[1.8] text-[#171717]
                [&_h2]:font-display [&_h2]:font-bold [&_h2]:text-[#070707] [&_h2]:text-2xl [&_h2]:mt-8 [&_h2]:mb-3
                [&_h3]:font-display [&_h3]:font-bold [&_h3]:text-[#070707] [&_h3]:text-xl [&_h3]:mt-6 [&_h3]:mb-2
                [&_p]:mb-5
                [&_blockquote]:border-l-[3px] [&_blockquote]:border-[var(--article-accent)] [&_blockquote]:pl-5 [&_blockquote]:italic [&_blockquote]:text-[#070707]/75 [&_blockquote]:my-6
                [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6
                [&_a]:text-[var(--article-accent)] [&_a]:underline"
              dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
            />

            {article.tags && article.tags.length > 0 && (
              <div className="mt-10 pt-6 border-t border-[#070707]/12 flex flex-wrap gap-2">
                {article.tags.map((tag) => (
                  <span
                    key={tag}
                    className={`border px-2.5 py-1 font-mono text-[10px] font-bold uppercase ${signal.softTagCls}`}
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Right 4 Cols: Editorial Console, Timeline & Feedback */}
          <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-20">
            {/* Editorial Actions Console (for Press Heads/Reviewers/Publishers) */}
            {access?.isHead && (
              <div className="bg-white border-2 border-[#070707] p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 bg-[#F02B42]" />
                  <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#070707]">
                    Editorial Actions
                  </h2>
                </div>

                {access.canReview && (
                  <textarea
                    rows={3}
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder="Add editorial note or revision guidance..."
                    className="w-full px-3 py-2 bg-[#F8F8F6] border-2 border-[#070707] text-xs text-[#070707] placeholder:text-[#070707]/35 focus:outline-none focus:bg-white resize-none"
                  />
                )}

                <div className="flex flex-wrap gap-2">
                  {article.status === "submitted" && access.canReview && (
                    <button
                      type="button"
                      disabled={Boolean(acting)}
                      onClick={() => runAction("start-review")}
                      className={`${TACTILE_LAVENDER} px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-50`}
                    >
                      Start Review
                    </button>
                  )}

                  {(article.status === "submitted" || article.status === "in_review") && access.canReview && (
                    <>
                      <button
                        type="button"
                        disabled={Boolean(acting)}
                        onClick={() => runAction("approve")}
                        className={`${TACTILE_LIME} px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-50`}
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(acting)}
                        onClick={() => runAction("request-revision", true)}
                        className={`${TACTILE_SUNNY} px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-50`}
                      >
                        Request Revision
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(acting)}
                        onClick={() => runAction("reject", true)}
                        className={`${TACTILE_CRIMSON} px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-50`}
                      >
                        Reject
                      </button>
                    </>
                  )}

                  {article.status === "approved" && access.canPublish && (
                    <button
                      type="button"
                      disabled={Boolean(acting)}
                      onClick={() => runAction("publish")}
                      className={`${TACTILE_LIME} px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-50`}
                    >
                      Publish Live
                    </button>
                  )}

                  {article.status === "published" && access.canPublish && (
                    <button
                      type="button"
                      disabled={Boolean(acting)}
                      onClick={() => runAction("unpublish")}
                      className={`${TACTILE_LIGHT} px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-50`}
                    >
                      Unpublish
                    </button>
                  )}

                  {access.canReview && (
                    <button
                      type="button"
                      disabled={Boolean(acting) || !noteText.trim()}
                      onClick={() => runAction("feedback", true)}
                      className={`${TACTILE_LIGHT} px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-40`}
                    >
                      Post Note
                    </button>
                  )}

                  {access.canManage && article.status !== "archived" && (
                    <button
                      type="button"
                      disabled={Boolean(acting)}
                      onClick={() => runAction("archive")}
                      className={`${TACTILE_DARK} px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-50`}
                    >
                      Archive
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Editorial Feedback Timeline */}
            <div className="bg-white border-2 border-[#070707] p-5">
              <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#070707] mb-3">
                Editorial Notes ({article.feedback?.length || 0})
              </h2>

              {article.feedback && article.feedback.length > 0 ? (
                <div className="space-y-3">
                  {[...article.feedback].reverse().map((fb) => (
                    <div
                      key={fb.id}
                      className="p-3.5 bg-[#FAFAF8] border-l-[3px] border-[#F02B42] text-xs"
                    >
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
              ) : (
                <p className="text-xs text-[#070707]/50">
                  No editorial notes have been posted on this manuscript yet.
                </p>
              )}
            </div>

            {/* Publication Metadata */}
            <div className="bg-white border-2 border-[#070707] p-5 space-y-2.5 text-xs">
              <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#070707] mb-3">
                Manuscript Record
              </h2>
              <div className="flex justify-between gap-2">
                <span className="font-mono uppercase text-[#070707]/50">Created</span>
                <span className="font-semibold">{formatShortDate(article.createdAt)}</span>
              </div>
              {article.submittedAt && (
                <div className="flex justify-between gap-2">
                  <span className="font-mono uppercase text-[#070707]/50">Submitted</span>
                  <span className="font-semibold">{formatShortDate(article.submittedAt)}</span>
                </div>
              )}
              {article.reviewedAt && (
                <div className="flex justify-between gap-2">
                  <span className="font-mono uppercase text-[#070707]/50">Reviewed</span>
                  <span className="font-semibold">{formatShortDate(article.reviewedAt)}</span>
                </div>
              )}
              {article.publishedAt && (
                <div className="flex justify-between gap-2">
                  <span className="font-mono uppercase text-[#070707]/50">Published</span>
                  <span className="font-semibold">{formatShortDate(article.publishedAt)}</span>
                </div>
              )}

              {isAuthor && (article.status === "draft" || article.status === "rejected") && (
                <div className="pt-4 mt-2 border-t border-[#070707]/12">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteOpen(true)}
                    className="w-full py-2 border border-[#F02B42] text-[#F02B42] hover:bg-[#FEE9EC] font-mono text-[11px] font-bold uppercase tracking-[0.08em] transition-colors cursor-pointer"
                  >
                    Delete Draft
                  </button>
                </div>
              )}
            </div>
          </aside>
        </div>
      </main>

      {/* Delete Confirm Modal */}
      <Modal
        isOpen={confirmDeleteOpen}
        onClose={() => !acting && setConfirmDeleteOpen(false)}
        title="Delete Manuscript Permanently"
        size="sm"
      >
        <div className="space-y-5">
          <p className="text-sm text-[#070707]/80 leading-relaxed">
            Permanently delete <strong className="text-[#070707]">&ldquo;{article.title}&rdquo;</strong>? This cannot be undone.
          </p>
          <div className="flex justify-end">
            <div className="inline-flex gap-0">
              <button
                type="button"
                disabled={Boolean(acting)}
                onClick={() => setConfirmDeleteOpen(false)}
                className={`${TACTILE_LIGHT} nd-tactile-join-left px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.08em] cursor-pointer`}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(acting)}
                onClick={handleDelete}
                className={`${TACTILE_CRIMSON} nd-tactile-join-right inline-flex items-center gap-2 px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.08em] cursor-pointer`}
              >
                {acting === "delete" && <GearSpinner size={14} accentColor="#FFFFFF" />}
                Delete
              </button>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
