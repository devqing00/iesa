"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { useAuth } from "@/context/AuthContext";
import { getApiUrl } from "@/lib/api";
import { sanitizeRichHtml } from "@/lib/sanitizeHtml";
import { getArticleCategorySignal } from "@/lib/publicPalette";
import { toast } from "sonner";
import RichTextEditor from "@/components/ui/RichTextEditor";
import { Modal } from "@/components/ui/Modal";
import { GearSpinner } from "@/components/ui/GearSpinner";
import {
  TACTILE_CRIMSON,
  TACTILE_DARK,
  TACTILE_GHOST,
  TACTILE_LIGHT,
  TACTILE_LIME,
  TACTILE_SNOW,
} from "@/components/student/StudentPrimitives";
import {
  PRESS_CATEGORIES,
  PRESS_STATUS_META,
  PRESS_SUGGESTED_TAGS,
  countWords,
  estimateReadTime,
  extractPlainText,
  formatRelativeTime,
  formatShortDate,
  generateAutoExcerpt,
  getCategoryAccent,
  getCategoryLabel,
  type PressAccess,
  type PressArticleCategory,
  type PressArticleStatus,
  type PressFeedbackItem,
} from "@/lib/pressUtils";
import {
  DEFAULT_PRESS_VIBE,
  PRESS_VIBE_PRESETS,
  buildExternalPressPrompt,
  parseImportedPressPayload,
  type PressDraftLength,
  type PressDraftMode,
} from "@/lib/pressPromptStudio";

interface LocalDraftSnapshot {
  title: string;
  content: string;
  excerpt: string;
  category: PressArticleCategory;
  tags: string[];
  coverImageUrl: string;
  savedAt: string;
}

function draftStorageKey(editId: string | null): string {
  return `iesa_press_studio_draft_${editId || "new"}`;
}

function WriteArticleStudio() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get("edit");
  const { user, getAccessToken } = useAuth();

  /* ── Strict Super-Admin Access Gate (NEVER visible to regular admins, president, or writers) ── */
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);

  /* ── Form state ── */
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [category, setCategory] = useState<PressArticleCategory>("news");
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [coverImageUrl, setCoverImageUrl] = useState("");

  /* ── Editorial metadata ── */
  const [articleStatus, setArticleStatus] = useState<PressArticleStatus>("draft");
  const [existingFeedback, setExistingFeedback] = useState<PressFeedbackItem[]>([]);
  const [loadingArticle, setLoadingArticle] = useState(Boolean(editId));

  /* ── Studio UI state ── */
  const [mode, setMode] = useState<"write" | "preview">("write");
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [coverDragOver, setCoverDragOver] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);

  /* ── Super-Admin-Only Rich AI Editorial Studio state ── */
  const [aiStudioOpen, setAiStudioOpen] = useState(true);
  const [draftMode, setDraftMode] = useState<PressDraftMode>("ai-draft");
  const [aiTopic, setAiTopic] = useState("");
  const [aiVibe, setAiVibe] = useState(DEFAULT_PRESS_VIBE);
  const [aiNotes, setAiNotes] = useState("");
  const [aiLength, setAiLength] = useState<PressDraftLength>("medium");
  const [aiBusy, setAiBusy] = useState<string | null>(null);
  const [aiPolishing, setAiPolishing] = useState(false);
  const [promptCopied, setPromptCopied] = useState(false);
  const [pastedHtml, setPastedHtml] = useState("");
  const [overwriteMetaOnImport, setOverwriteMetaOnImport] = useState(true);

  /* ── Autosave & recovery ── */
  const [isDirty, setIsDirty] = useState(false);
  const [lastLocalSavedAt, setLastLocalSavedAt] = useState<string | null>(null);
  const [recoveryDraft, setRecoveryDraft] = useState<LocalDraftSnapshot | null>(null);

  const hydratedRef = useRef(false);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  /* ── Resolve authoritative strict Super-Admin flag from backend ── */
  useEffect(() => {
    if (!user) return;
    let active = true;
    (async () => {
      try {
        const token = await getAccessToken();
        const res = await fetch(getApiUrl("/api/v1/press/me/access"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok || !active) return;
        const data: PressAccess = await res.json();
        if (active) setIsSuperAdmin(Boolean(data.isSuperAdmin));
      } catch {
        if (active) setIsSuperAdmin(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [user, getAccessToken]);

  // Auto-resize headline textarea
  useEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [title, mode]);

  /* ── Load existing article when editing ── */
  const loadArticle = useCallback(async () => {
    if (!editId) {
      try {
        const raw = localStorage.getItem(draftStorageKey(null));
        if (raw) {
          const parsed: LocalDraftSnapshot = JSON.parse(raw);
          if (parsed && (parsed.title || extractPlainText(parsed.content).length > 0)) {
            setRecoveryDraft(parsed);
          }
        }
      } catch {
        /* ignore storage errors */
      }
      hydratedRef.current = true;
      return;
    }

    setLoadingArticle(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/press/${editId}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Failed to load article");
      const data = await res.json();

      setTitle(data.title || "");
      setContent(data.content || "");
      setExcerpt(data.excerpt || "");
      setCategory((data.category as PressArticleCategory) || "news");
      setTags(Array.isArray(data.tags) ? data.tags : []);
      setCoverImageUrl(data.coverImageUrl || "");
      setArticleStatus((data.status as PressArticleStatus) || "draft");
      setExistingFeedback(Array.isArray(data.feedback) ? data.feedback : []);

      try {
        const raw = localStorage.getItem(draftStorageKey(editId));
        if (raw) {
          const parsed: LocalDraftSnapshot = JSON.parse(raw);
          const localTs = new Date(parsed.savedAt).getTime();
          const serverTs = new Date(data.updatedAt || 0).getTime();
          if (
            localTs > serverTs + 2000 &&
            (parsed.title !== data.title || parsed.content !== data.content)
          ) {
            setRecoveryDraft(parsed);
          }
        }
      } catch {
        /* ignore */
      }
    } catch {
      toast.error("Could not load article for editing");
      router.push("/dashboard/press");
    } finally {
      hydratedRef.current = true;
      setLoadingArticle(false);
    }
  }, [editId, getAccessToken, router]);

  useEffect(() => {
    loadArticle();
  }, [loadArticle]);

  /* ── Debounced local autosave ── */
  useEffect(() => {
    if (!hydratedRef.current || !isDirty) return;
    const timer = window.setTimeout(() => {
      try {
        const snapshot: LocalDraftSnapshot = {
          title,
          content,
          excerpt,
          category,
          tags,
          coverImageUrl,
          savedAt: new Date().toISOString(),
        };
        localStorage.setItem(draftStorageKey(editId), JSON.stringify(snapshot));
        setLastLocalSavedAt(snapshot.savedAt);
      } catch {
        /* ignore quota errors */
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [title, content, excerpt, category, tags, coverImageUrl, editId, isDirty]);

  /* ── Warn before unloading tab with unsaved changes ── */
  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  const clearLocalDraft = useCallback(() => {
    try {
      localStorage.removeItem(draftStorageKey(editId));
    } catch {
      /* ignore */
    }
  }, [editId]);

  const applyRecoveredDraft = () => {
    if (!recoveryDraft) return;
    setTitle(recoveryDraft.title);
    setContent(recoveryDraft.content);
    setExcerpt(recoveryDraft.excerpt);
    setCategory(recoveryDraft.category);
    setTags(recoveryDraft.tags || []);
    setCoverImageUrl(recoveryDraft.coverImageUrl || "");
    setIsDirty(true);
    setRecoveryDraft(null);
    toast.success("Restored unsaved local draft");
  };

  /* ── Super-Admin External LLM Prompt & HTML Importer ── */
  const authorDisplayName = useMemo(
    () => (user ? `${user.firstName || ""} ${user.lastName || ""}`.trim() : "") || "IESA Press",
    [user],
  );

  const generatedExternalPrompt = useMemo(
    () =>
      isSuperAdmin
        ? buildExternalPressPrompt({
            topic: aiTopic,
            workingTitle: title,
            vibe: aiVibe,
            notes: aiNotes,
            category: getCategoryLabel(category),
            tags: tags.join(", "),
            length: aiLength,
            authorName: authorDisplayName,
          })
        : "",
    [isSuperAdmin, aiTopic, title, aiVibe, aiNotes, category, tags, aiLength, authorDisplayName],
  );

  const parsedImportPreview = useMemo(
    () => (isSuperAdmin && pastedHtml.trim() ? parseImportedPressPayload(pastedHtml) : null),
    [isSuperAdmin, pastedHtml],
  );

  const handleCopyExternalPrompt = async () => {
    try {
      await navigator.clipboard.writeText(generatedExternalPrompt);
      setPromptCopied(true);
      toast.success("Prompt copied! Paste into ChatGPT, Claude, or Gemini, then paste the HTML back.");
      window.setTimeout(() => setPromptCopied(false), 2400);
    } catch {
      toast.info("Select and copy the prompt directly from the box.");
    }
  };

  const handleApplyImportedHtml = () => {
    const parsed = parseImportedPressPayload(pastedHtml);
    if (!parsed) {
      toast.info("Paste the HTML returned by your LLM first before applying.");
      return;
    }

    if (parsed.title && (overwriteMetaOnImport || !title.trim())) {
      setTitle(parsed.title);
    }
    if (parsed.summary && (overwriteMetaOnImport || !excerpt.trim())) {
      setExcerpt(parsed.summary);
    }
    if (parsed.tags.length > 0 && (overwriteMetaOnImport || tags.length === 0)) {
      setTags(parsed.tags.slice(0, 10));
    }

    setContent(parsed.contentHtml);
    setPastedHtml("");
    setIsDirty(true);
    toast.success(`Imported ${parsed.wordCount.toLocaleString()} words of clean HTML into your story.`);
  };

  /* ── Super-Admin In-App AI Studio Actions ── */
  const runSuperAdminAiAction = async (action: "draft" | "summary" | "tags") => {
    if (!isSuperAdmin || aiBusy) return;
    setAiBusy(action);
    try {
      const token = await getAccessToken();
      const plainContent = extractPlainText(content);
      const cleanVibe = aiVibe.trim() || DEFAULT_PRESS_VIBE;

      if (action === "draft") {
        const topic = (aiTopic || title).trim();
        if (topic.length < 3) {
          toast.info("Enter a topic or headline first to generate a full draft.");
          return;
        }
        const res = await fetch(getApiUrl("/api/v1/iesa-ai/press/generate-article"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            topic,
            vibe: cleanVibe,
            notes: aiNotes.trim() || undefined,
            category: getCategoryLabel(category),
            length: aiLength,
          }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.detail || "AI draft failed.");
        }
        const data = await res.json();
        if (data.title && !title.trim()) setTitle(data.title);
        if (data.excerpt) setExcerpt(data.excerpt);
        if (data.content) {
          const safe = /<(p|h[1-6]|ul|ol|blockquote)\b/i.test(data.content)
            ? sanitizeRichHtml(data.content)
            : data.content
                .split(/\n{2,}/)
                .map((p: string) => `<p>${p.trim()}</p>`)
                .join("");
          setContent(safe);
        }
        if (Array.isArray(data.tags) && data.tags.length > 0) {
          setTags(data.tags.slice(0, 10));
        }
        setIsDirty(true);
        toast.success("Humanized draft populated into editor.");
      } else if (action === "summary") {
        if (!title.trim()) {
          toast.info("Enter a headline before generating a summary.");
          return;
        }
        const res = await fetch(getApiUrl("/api/v1/iesa-ai/press/generate-summary"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            title: title.trim(),
            content: plainContent,
            vibe: cleanVibe,
          }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.detail || "AI summary failed.");
        }
        const data = await res.json();
        if (data.summary) {
          setExcerpt(data.summary);
          setIsDirty(true);
          toast.success("Humanized standfirst updated.");
        }
      } else if (action === "tags") {
        if (!title.trim()) {
          toast.info("Enter a headline before suggesting tags.");
          return;
        }
        const res = await fetch(getApiUrl("/api/v1/iesa-ai/press/generate-tags"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            title: title.trim(),
            content: plainContent,
            max_tags: 6,
          }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.detail || "AI tags failed.");
        }
        const data = await res.json();
        if (Array.isArray(data.tags) && data.tags.length > 0) {
          setTags(data.tags.slice(0, 10));
          setIsDirty(true);
          toast.success("Suggested tags applied.");
        }
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "AI studio action unavailable.");
    } finally {
      setAiBusy(null);
    }
  };

  /* ── Super-Admin Toolbar AI Polish ── */
  const handleSuperAdminPolish = useCallback(
    async (sourceText: string): Promise<string | null> => {
      if (!isSuperAdmin) return null;
      setAiPolishing(true);
      try {
        const token = await getAccessToken();
        const res = await fetch(getApiUrl("/api/v1/iesa-ai/press/improve"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            text: sourceText,
            title: title.trim() || undefined,
            vibe: aiVibe.trim() || DEFAULT_PRESS_VIBE,
          }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.detail || "AI Polish failed.");
        }
        const data = await res.json();
        if (!data?.improved) throw new Error("Empty response from AI Polish.");
        setIsDirty(true);
        toast.success("AI Polish applied to editor.");
        return String(data.improved);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not run AI Polish.");
        return null;
      } finally {
        setAiPolishing(false);
      }
    },
    [isSuperAdmin, getAccessToken, title, aiVibe],
  );

  /* ── Cover upload helper (button + drag-and-drop) ── */
  const uploadCoverFile = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("Please select a JPEG, PNG, WebP, or GIF image");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Cover image must be under 5MB");
      return;
    }
    setUploadingCover(true);
    try {
      const token = await getAccessToken();
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(getApiUrl("/api/v1/press/upload-cover"), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Cover upload failed");
      }
      const data = await res.json();
      setCoverImageUrl(data.url);
      setIsDirty(true);
      toast.success("Cover image uploaded");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to upload cover image");
    } finally {
      setUploadingCover(false);
    }
  };

  /* ── Tag chip helpers ── */
  const addTag = (raw: string) => {
    const cleaned = raw
      .toLowerCase()
      .replace(/^#+/, "")
      .replace(/[^a-z0-9-\s]/g, "")
      .trim()
      .replace(/\s+/g, "-");
    if (!cleaned) return;
    if (tags.includes(cleaned)) {
      setTagInput("");
      return;
    }
    if (tags.length >= 10) {
      toast.error("Maximum 10 tags per story");
      return;
    }
    setTags((prev) => [...prev, cleaned]);
    setTagInput("");
    setIsDirty(true);
  };

  const removeTag = (tag: string) => {
    setTags((prev) => prev.filter((t) => t !== tag));
    setIsDirty(true);
  };

  /* ── Save Draft / Submit for Review ── */
  const handleSave = useCallback(
    async (andSubmit = false) => {
      const trimmedTitle = title.trim();
      const plainBody = extractPlainText(content);

      if (trimmedTitle.length < 3) {
        toast.error("Add a headline of at least 3 characters");
        titleRef.current?.focus();
        return;
      }
      if (plainBody.length < 10) {
        toast.error("Write a bit more story content before saving");
        return;
      }

      if (andSubmit) setSubmitting(true);
      else setSaving(true);

      try {
        const token = await getAccessToken();
        const computedExcerpt = excerpt.trim() || generateAutoExcerpt(content, 220);

        const payload = {
          title: trimmedTitle,
          content,
          excerpt: computedExcerpt,
          category,
          tags,
          coverImageUrl: coverImageUrl || null,
        };

        let savedId = editId;

        if (editId) {
          const res = await fetch(getApiUrl(`/api/v1/press/${editId}`), {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify(payload),
          });
          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.detail || "Failed to update story");
          }
        } else {
          const res = await fetch(getApiUrl("/api/v1/press/"), {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify(payload),
          });
          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.detail || "Failed to create draft");
          }
          const created = await res.json();
          savedId = created._id || created.id;
        }

        if (andSubmit && savedId) {
          const submitRes = await fetch(getApiUrl(`/api/v1/press/${savedId}/submit`), {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
          });
          if (!submitRes.ok) {
            const err = await submitRes.json().catch(() => ({}));
            throw new Error(err.detail || "Saved draft, but submit failed");
          }
          clearLocalDraft();
          setIsDirty(false);
          setConfirmSubmitOpen(false);
          toast.success("Story submitted to the Editorial Desk!");
          router.push("/dashboard/press");
          return;
        }

        clearLocalDraft();
        setIsDirty(false);
        toast.success(editId ? "Draft saved" : "Draft created");
        if (!editId && savedId) {
          router.replace(`/dashboard/press/write?edit=${savedId}`);
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not save story");
      } finally {
        setSaving(false);
        setSubmitting(false);
      }
    },
    [title, content, excerpt, category, tags, coverImageUrl, editId, getAccessToken, clearLocalDraft, router],
  );

  /* ── Ctrl+S / Cmd+S Shortcut ── */
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!saving && !submitting) {
          void handleSave(false);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSave, saving, submitting]);

  /* ── Readiness Checklist & Metrics ── */
  const words = useMemo(() => countWords(content), [content]);
  const readMin = useMemo(() => estimateReadTime(content), [content]);

  const checklist = useMemo(
    () => [
      { label: "Headline written", done: title.trim().length >= 3 },
      { label: "Story body (50+ words)", done: words >= 50 },
      { label: "Category selected", done: Boolean(category) },
      { label: "Summary / Excerpt added", done: excerpt.trim().length >= 20 },
      { label: "Cover image uploaded", done: Boolean(coverImageUrl) },
    ],
    [title, words, category, excerpt, coverImageUrl],
  );
  const completedChecks = checklist.filter((c) => c.done).length;
  const readinessPct = Math.round((completedChecks / checklist.length) * 100);

  const sanitizedPreview = useMemo(() => sanitizeRichHtml(content || ""), [content]);
  const previewSignal = getArticleCategorySignal(category);
  const statusMeta = PRESS_STATUS_META[articleStatus] || PRESS_STATUS_META.draft;

  if (loadingArticle) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center gap-4 bg-[#F7F7F5]">
        <GearSpinner size={40} accentColor="#070707" />
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-[#070707]/60">
          Loading studio manuscript...
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F7F5] text-[#070707] pb-20">
      {/* ═══ TOP STUDIO COMMAND BAR ═══ */}
      <header className="bg-[#070707] text-white border-b-2 border-[#070707]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-wrap items-center justify-between gap-3">
          {/* Left: Back + Status + Save Indicator */}
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/dashboard/press"
              className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-white/70 hover:text-white transition-colors shrink-0"
            >
              <span aria-hidden="true">←</span>
              <span>Newsroom</span>
            </Link>

            <span className="text-white/20">|</span>

            <span
              className="inline-flex items-center gap-1.5 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] border shrink-0"
              style={{
                backgroundColor: statusMeta.bg,
                color: statusMeta.text,
                borderColor: statusMeta.border,
              }}
            >
              <span className="w-1.5 h-1.5" style={{ backgroundColor: statusMeta.dot }} />
              {statusMeta.shortLabel}
            </span>

            <span className="hidden md:inline font-mono text-[11px] text-white/50 truncate">
              {saving
                ? "Saving to newsroom..."
                : isDirty
                  ? lastLocalSavedAt
                    ? `Local backup · ${formatRelativeTime(lastLocalSavedAt)}`
                    : "Unsaved changes"
                  : editId
                    ? "All changes saved"
                    : "New manuscript"}
            </span>
          </div>

          {/* Center: Write | Live Preview Switch */}
          <div className="inline-flex gap-0">
            <button
              type="button"
              onClick={() => setMode("write")}
              className={`${
                mode === "write" ? TACTILE_SNOW : TACTILE_GHOST
              } nd-tactile-join-left px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.09em] cursor-pointer`}
            >
              Write
            </button>
            <button
              type="button"
              onClick={() => setMode("preview")}
              className={`${
                mode === "preview" ? TACTILE_SNOW : TACTILE_GHOST
              } nd-tactile-join-right px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.09em] cursor-pointer`}
            >
              Live Preview
            </button>
          </div>

          {/* Right: ONE unified joined rail — FOCUS MODE | SAVE DRAFT | SUBMIT */}
          <div className="inline-flex items-center gap-0">
            {mode === "write" && (
              <button
                type="button"
                onClick={() => setInspectorOpen((v) => !v)}
                className={`${TACTILE_GHOST} nd-tactile-join-left px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer`}
                title={inspectorOpen ? "Hide sidebar for focus mode" : "Show story settings sidebar"}
              >
                {inspectorOpen ? "Focus Mode" : "Story Settings"}
              </button>
            )}

            <button
              type="button"
              disabled={saving || submitting}
              onClick={() => handleSave(false)}
              className={`${TACTILE_SNOW} ${
                mode === "write" ? "nd-tactile-join-mid" : "nd-tactile-join-left"
              } px-4 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5`}
            >
              {saving && <GearSpinner size={12} accentColor="#070707" />}
              Save Draft
            </button>

            <button
              type="button"
              disabled={saving || submitting}
              onClick={() => setConfirmSubmitOpen(true)}
              className={`${TACTILE_CRIMSON} nd-tactile-join-right px-4 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-50`}
            >
              Submit
            </button>
          </div>
        </div>
      </header>

      {/* ═══ LOCAL DRAFT RECOVERY BANNER ═══ */}
      {recoveryDraft && (
        <div className="bg-[#FEF6DB] border-b-2 border-[#E0B434]">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs sm:text-sm font-medium text-[#070707]">
              <strong className="font-mono uppercase tracking-[0.08em] text-[#7A5900] mr-2">
                Local Backup Found
              </strong>
              An unsaved version from {formatRelativeTime(recoveryDraft.savedAt)} is available on this device.
            </p>
            <div className="inline-flex gap-0">
              <button
                type="button"
                onClick={applyRecoveredDraft}
                className={`${TACTILE_DARK} nd-tactile-join-left px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer`}
              >
                Restore Draft
              </button>
              <button
                type="button"
                onClick={() => {
                  clearLocalDraft();
                  setRecoveryDraft(null);
                }}
                className={`${TACTILE_LIGHT} nd-tactile-join-right px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer`}
              >
                Discard
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══ WRITE MODE ═══ */}
      {mode === "write" ? (
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 space-y-6">
          {/* ═══════════════════════════════════════════════════════════════
              RICH AI EDITORIAL STUDIO — STRICTLY SUPER ADMIN ONLY
              Hidden completely from writers, press heads, admins & president
          ═══════════════════════════════════════════════════════════════ */}
          {isSuperAdmin && (
            <section
              aria-label="Super Admin Rich AI Editorial Studio"
              className="bg-[#0B0B0B] text-white border-2 border-[#070707] shadow-[5px_5px_0_0_#070707]"
            >
              {/* Studio Header Bar */}
              <div className="px-5 sm:px-6 py-4 border-b border-dashed border-white/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="w-8 h-8 bg-[#F02B42]/20 border border-[#F02B42] text-[#F02B42] flex items-center justify-center shrink-0">
                    <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
                    </svg>
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-white">
                        Rich AI Editorial Studio
                      </span>
                      <span className="px-1.5 py-0.5 bg-[#F02B42] text-white font-mono text-[9px] font-bold uppercase tracking-[0.12em]">
                        Super Admin
                      </span>
                    </div>
                    <p className="text-xs text-white/55 mt-0.5">
                      Set your exact voice, draft directly here, or export a custom prompt for ChatGPT, Claude, or Gemini and paste the HTML back.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {aiStudioOpen && (
                    <div role="tablist" aria-label="AI drafting mode" className="inline-flex gap-0">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={draftMode === "ai-draft"}
                        onClick={() => setDraftMode("ai-draft")}
                        className={`${
                          draftMode === "ai-draft" ? TACTILE_CRIMSON : TACTILE_GHOST
                        } nd-tactile-join-left px-3.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.09em] cursor-pointer`}
                      >
                        In-App AI Draft
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={draftMode === "external-prompt"}
                        onClick={() => setDraftMode("external-prompt")}
                        className={`${
                          draftMode === "external-prompt" ? TACTILE_CRIMSON : TACTILE_GHOST
                        } nd-tactile-join-right px-3.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.09em] cursor-pointer`}
                      >
                        External LLM + HTML
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setAiStudioOpen((v) => !v)}
                    className="px-2.5 py-1.5 border border-white/20 text-white/75 hover:text-white hover:border-white font-mono text-[10px] font-bold uppercase tracking-[0.1em] cursor-pointer"
                  >
                    {aiStudioOpen ? "Hide" : "Expand"}
                  </button>
                </div>
              </div>

              {aiStudioOpen && (
                <div className="p-5 sm:p-6 space-y-5">
                  {/* Shared Topic + Target Length */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                    <div className="lg:col-span-7">
                      <label
                        htmlFor="press-ai-topic"
                        className="block font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-white/60 mb-1.5"
                      >
                        Topic or Core Idea
                      </label>
                      <input
                        id="press-ai-topic"
                        type="text"
                        value={aiTopic}
                        onChange={(e) => setAiTopic(e.target.value)}
                        placeholder="What is this piece really about? (or leave blank to use your Headline)"
                        className="w-full bg-[#151517] border border-white/20 px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 focus:border-[#F02B42] focus:outline-none"
                      />
                    </div>

                    <div className="lg:col-span-5">
                      <span className="block font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-white/60 mb-1.5">
                        Target Length
                      </span>
                      <div className="grid grid-cols-3 gap-0">
                        {(
                          [
                            { id: "short", label: "Short", sub: "~950w" },
                            { id: "medium", label: "Medium", sub: "~1.6k" },
                            { id: "long", label: "Long", sub: "~2.5k" },
                          ] as const
                        ).map((opt, idx) => {
                          const active = aiLength === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setAiLength(opt.id)}
                              className={`border py-2 px-2 text-center transition-colors cursor-pointer ${
                                idx > 0 ? "-ml-px" : ""
                              } ${
                                active
                                  ? "border-[#F02B42] bg-[#F02B42]/20 text-white z-10"
                                  : "border-white/20 bg-[#151517] text-white/65 hover:text-white hover:border-white/40"
                              }`}
                            >
                              <div className="font-mono text-[10px] font-bold uppercase tracking-[0.08em]">
                                {opt.label}
                              </div>
                              <div className="font-mono text-[10px] text-white/50">{opt.sub}</div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Vibe & Voice Presets + Custom Voice Box */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="press-ai-vibe"
                        className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#F02B42]"
                      >
                        Desired Vibe &amp; Voice (Zero Corporate / Startup Slop)
                      </label>
                      <span className="text-[11px] text-white/45">
                        Pick a preset or describe your own voice freely
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {PRESS_VIBE_PRESETS.map((preset) => {
                        const isSelected = aiVibe.trim() === preset.vibeText;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => setAiVibe(preset.vibeText)}
                            title={preset.description}
                            className={`px-3 py-1 border font-mono text-[10px] font-bold uppercase tracking-[0.08em] transition-colors cursor-pointer ${
                              isSelected
                                ? "border-[#F02B42] bg-[#F02B42] text-white"
                                : "border-white/20 bg-[#151517] text-white/70 hover:border-white/45 hover:text-white"
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>

                    <textarea
                      id="press-ai-vibe"
                      rows={2}
                      value={aiVibe}
                      onChange={(e) => setAiVibe(e.target.value)}
                      placeholder="Describe the exact voice, cadence, and atmosphere you want..."
                      className="w-full resize-y bg-[#151517] border border-white/20 px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 focus:border-[#F02B42] focus:outline-none"
                    />
                  </div>

                  {/* Personal Stories, Points or Angle */}
                  <div>
                    <label
                      htmlFor="press-ai-notes"
                      className="block font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-white/60 mb-1.5"
                    >
                      Personal Stories, Quotes, or Angle to Weave In (Optional)
                    </label>
                    <textarea
                      id="press-ai-notes"
                      rows={2}
                      value={aiNotes}
                      onChange={(e) => setAiNotes(e.target.value)}
                      placeholder="Drop rough bullet points, student quotes, event dates, or a moment that sparked this story..."
                      className="w-full resize-y bg-[#151517] border border-white/20 px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 focus:border-[#F02B42] focus:outline-none"
                    />
                  </div>

                  {/* Mode 1: In-App AI Draft Actions */}
                  {draftMode === "ai-draft" ? (
                    <div className="pt-4 border-t border-dashed border-white/15 flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs text-white/55">
                        Generates a humanized draft, headline, standfirst, and tags matching your exact vibe.
                      </span>

                      <div className="inline-flex gap-0 flex-wrap">
                        <button
                          type="button"
                          disabled={Boolean(aiBusy)}
                          onClick={() => runSuperAdminAiAction("draft")}
                          className={`${TACTILE_CRIMSON} nd-tactile-join-left px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5`}
                        >
                          {aiBusy === "draft" && <GearSpinner size={12} accentColor="#FFFFFF" />}
                          {aiBusy === "draft" ? "Drafting..." : "AI Full Draft"}
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(aiBusy)}
                          onClick={() => runSuperAdminAiAction("summary")}
                          className={`${TACTILE_GHOST} nd-tactile-join-mid px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-50`}
                        >
                          {aiBusy === "summary" ? "Writing..." : "AI Summary"}
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(aiBusy)}
                          onClick={() => runSuperAdminAiAction("tags")}
                          className={`${TACTILE_GHOST} nd-tactile-join-right px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-50`}
                        >
                          {aiBusy === "tags" ? "Tagging..." : "AI Tags"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    /* Mode 2: External LLM Prompt Builder + Paste HTML Importer */
                    <div className="pt-4 border-t border-dashed border-white/15 grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {/* Step 1: Copy Master Prompt */}
                      <div className="bg-[#151517] border border-white/15 p-4 flex flex-col gap-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#F02B42]">
                              Step 1 · Copy Prompt for Any LLM
                            </p>
                            <p className="text-xs text-white/55 mt-0.5">
                              Updates live from your topic, vibe, notes, section, and length.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={handleCopyExternalPrompt}
                            className={`${TACTILE_SNOW} px-3.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.09em] cursor-pointer`}
                          >
                            {promptCopied ? "✓ Copied!" : "Copy Prompt"}
                          </button>
                        </div>

                        <textarea
                          readOnly
                          data-lenis-prevent
                          aria-label="Generated prompt for external LLMs"
                          value={generatedExternalPrompt}
                          rows={9}
                          className="w-full bg-[#0A0A0B] border border-white/15 p-3 font-mono text-[11px] leading-[1.55] text-white/80 focus:border-[#F02B42] focus:outline-none minimal-scroll"
                        />
                      </div>

                      {/* Step 2: Paste Returned HTML Back */}
                      <div className="bg-[#151517] border border-white/15 p-4 flex flex-col gap-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#3EA898]">
                              Step 2 · Paste HTML Back Here
                            </p>
                            <p className="text-xs text-white/55 mt-0.5">
                              Accepts IESA_PRESS_META HTML, full HTML docs, or JSON.
                            </p>
                          </div>
                          {pastedHtml.trim() && (
                            <button
                              type="button"
                              onClick={() => setPastedHtml("")}
                              className="font-mono text-[10px] uppercase tracking-[0.08em] text-white/55 hover:text-white cursor-pointer"
                            >
                              Clear
                            </button>
                          )}
                        </div>

                        <textarea
                          data-lenis-prevent
                          aria-label="Paste HTML returned by external LLM"
                          value={pastedHtml}
                          onChange={(e) => setPastedHtml(e.target.value)}
                          rows={7}
                          placeholder="Paste the HTML output from ChatGPT, Claude, or Gemini here — Headline, Standfirst, Tags, and sanitized body will auto-fill..."
                          className="w-full bg-[#0A0A0B] border border-white/15 p-3 font-mono text-[11px] leading-[1.55] text-white placeholder:text-white/30 focus:border-[#3EA898] focus:outline-none minimal-scroll"
                        />

                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <label className="inline-flex items-center gap-2 text-white/75 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={overwriteMetaOnImport}
                              onChange={(e) => setOverwriteMetaOnImport(e.target.checked)}
                              className="h-3.5 w-3.5 accent-[#F02B42]"
                            />
                            <span>Auto-fill Headline, Summary &amp; Tags</span>
                          </label>

                          {parsedImportPreview && (
                            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-[#84CC3D]">
                              {[
                                parsedImportPreview.title ? "Title" : null,
                                parsedImportPreview.summary ? "Summary" : null,
                                parsedImportPreview.tags.length > 0
                                  ? `${parsedImportPreview.tags.length} Tags`
                                  : null,
                                `${parsedImportPreview.wordCount} Words`,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={!pastedHtml.trim()}
                          onClick={handleApplyImportedHtml}
                          className={`${TACTILE_CRIMSON} mt-auto w-full py-2.5 font-mono text-[11px] font-bold uppercase tracking-[0.09em] cursor-pointer disabled:opacity-40`}
                        >
                          Apply HTML to Story
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* ═══ MAIN EDITORIAL CANVAS + INSPECTOR ═══ */}
          <div
            className={`grid grid-cols-1 gap-6 items-start ${
              inspectorOpen ? "lg:grid-cols-12" : "max-w-4xl mx-auto"
            }`}
          >
            {/* ── LEFT: WRITING CANVAS ── */}
            <div className={inspectorOpen ? "lg:col-span-8" : "w-full"}>
              <div className="bg-white border-2 border-[#070707] p-5 sm:p-8 lg:p-10 space-y-6">
                {/* Inline Cover Image Preview / Quick Dropzone */}
                <input
                  ref={coverInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void uploadCoverFile(file);
                  }}
                  className="hidden"
                />

                {coverImageUrl ? (
                  <div className="relative aspect-[16/9] w-full bg-[#111111] border-2 border-[#070707] overflow-hidden group">
                    <Image
                      unoptimized
                      src={coverImageUrl}
                      alt="Article cover preview"
                      fill
                      sizes="(max-width: 1024px) 100vw, 820px"
                      className="object-cover"
                    />
                    <div className="absolute top-3 right-3 inline-flex gap-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={() => coverInputRef.current?.click()}
                        disabled={uploadingCover}
                        className={`${TACTILE_SNOW} nd-tactile-join-left px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.08em] cursor-pointer`}
                      >
                        Replace
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCoverImageUrl("");
                          setIsDirty(true);
                        }}
                        className={`${TACTILE_CRIMSON} nd-tactile-join-right px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.08em] cursor-pointer`}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setCoverDragOver(true);
                    }}
                    onDragLeave={() => setCoverDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setCoverDragOver(false);
                      const file = e.dataTransfer.files?.[0];
                      if (file) void uploadCoverFile(file);
                    }}
                    onClick={() => !uploadingCover && coverInputRef.current?.click()}
                    className={`border-2 border-dashed px-5 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 cursor-pointer transition-colors ${
                      coverDragOver
                        ? "border-[#3EA898] bg-[#E9F6F3]"
                        : "border-[#070707]/25 bg-[#FAFAF8] hover:border-[#070707]"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-[#070707] text-white flex items-center justify-center shrink-0">
                        {uploadingCover ? (
                          <GearSpinner size={18} accentColor="#FFFFFF" />
                        ) : (
                          <svg aria-hidden="true" className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                            <rect x="3" y="3" width="18" height="18" rx="1" />
                            <circle cx="8.5" cy="8.5" r="1.5" />
                            <polyline points="21 15 16 10 5 21" />
                          </svg>
                        )}
                      </div>
                      <div>
                        <p className="text-xs sm:text-sm font-bold text-[#070707]">
                          {uploadingCover ? "Uploading cover image..." : "Add a cover photograph"}
                        </p>
                        <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#070707]/50 mt-0.5">
                          Drag &amp; drop or click · 16:9 recommended · Max 5MB
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] px-3 py-1.5 border border-[#070707] bg-white text-[#070707]">
                      Choose Image
                    </span>
                  </div>
                )}

                {/* Category pill + Headline + Subtitle */}
                <div className="space-y-3 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-white"
                      style={{ backgroundColor: getCategoryAccent(category) }}
                    >
                      {getCategoryLabel(category)}
                    </span>
                    <span className="font-mono text-[10px] text-[#070707]/40">
                      {title.length}/300
                    </span>
                  </div>

                  <textarea
                    ref={titleRef}
                    rows={1}
                    maxLength={300}
                    value={title}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      setIsDirty(true);
                    }}
                    placeholder="Write an unforgettable headline..."
                    className="w-full resize-none overflow-hidden bg-transparent font-display font-bold text-3xl sm:text-4xl lg:text-[42px] leading-[1.12] tracking-[-0.03em] text-[#070707] placeholder:text-[#070707]/22 focus:outline-none"
                  />

                  <div className="flex items-start gap-2 pt-1">
                    <textarea
                      rows={2}
                      maxLength={500}
                      value={excerpt}
                      onChange={(e) => {
                        setExcerpt(e.target.value);
                        setIsDirty(true);
                      }}
                      placeholder="Add a sharp standfirst or summary (shown on article cards and search previews)..."
                      className="flex-1 resize-none bg-transparent text-base sm:text-lg text-[#070707]/65 placeholder:text-[#070707]/28 leading-relaxed focus:outline-none"
                    />
                    {words >= 15 && (
                      <button
                        type="button"
                        onClick={() => {
                          setExcerpt(generateAutoExcerpt(content, 220));
                          setIsDirty(true);
                          toast.success("Summary drafted from opening paragraph");
                        }}
                        className="shrink-0 px-2.5 py-1 border border-[#070707]/25 hover:border-[#070707] font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-[#070707]/70 hover:text-[#070707] transition-colors cursor-pointer"
                        title="Generate summary from your opening text"
                      >
                        Auto-fill
                      </button>
                    )}
                  </div>
                </div>

                {/* Story Body */}
                <div className="pt-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#070707]/45">
                      Story Body · Ctrl+S to save
                    </span>
                  </div>

                  <RichTextEditor
                    variant="studio"
                    content={content}
                    onChange={(html) => {
                      setContent(html);
                      setIsDirty(true);
                    }}
                    placeholder="Start telling your story... Use H2 for sections, pull quotes for standout voices, and drag images right onto the page."
                    minHeight="min-h-[460px]"
                    uploadEndpoint="/api/v1/press/upload-cover"
                    showStatsBar
                    toolbarStickyClass="sticky top-16"
                    onAiPolish={isSuperAdmin ? handleSuperAdminPolish : undefined}
                    aiPolishing={aiPolishing}
                  />
                </div>
              </div>
            </div>

            {/* ── RIGHT: STORY INSPECTOR SIDEBAR ── */}
            {inspectorOpen && (
              <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-20">
                {/* Editorial Feedback Panel (pinned at top when revising!) */}
                {existingFeedback.length > 0 && (
                  <div className="bg-[#FEE9EC] border-2 border-[#F02B42] p-5">
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-2">
                        <span className="w-2 h-2 bg-[#F02B42]" />
                        <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#A81124]">
                          Editorial Feedback ({existingFeedback.length})
                        </h3>
                      </div>
                    </div>
                    <div
                      data-lenis-prevent
                      className="space-y-3 max-h-64 overflow-y-auto minimal-scroll pr-1"
                    >
                      {[...existingFeedback].reverse().map((fb) => (
                        <div
                          key={fb.id}
                          className="bg-white border border-[#F02B42]/40 p-3 text-xs text-[#070707]"
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="font-bold">{fb.reviewerName}</span>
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

                {/* Story Readiness Card */}
                <div className="bg-white border-2 border-[#070707] p-5">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#070707]">
                      Publish Readiness
                    </h3>
                    <span className="font-mono text-xs font-bold text-[#070707]">
                      {readinessPct}%
                    </span>
                  </div>
                  <div className="h-2 w-full bg-[#EAEAE6] overflow-hidden mb-4">
                    <div
                      className="h-full transition-all duration-300"
                      style={{
                        width: `${readinessPct}%`,
                        backgroundColor: readinessPct === 100 ? "#84CC3D" : "#3EA898",
                      }}
                    />
                  </div>
                  <ul className="space-y-2">
                    {checklist.map((item) => (
                      <li key={item.label} className="flex items-center gap-2.5 text-xs">
                        <span
                          className={`w-4 h-4 flex items-center justify-center border text-[10px] font-bold shrink-0 ${
                            item.done
                              ? "bg-[#84CC3D] border-[#070707] text-[#070707]"
                              : "bg-white border-[#070707]/30 text-transparent"
                          }`}
                        >
                          ✓
                        </span>
                        <span className={item.done ? "text-[#070707]" : "text-[#070707]/50"}>
                          {item.label}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-4 pt-3 border-t border-[#070707]/10 flex items-center justify-between font-mono text-[11px] text-[#070707]/60">
                    <span>{words} words</span>
                    <span>~{readMin} min read</span>
                  </div>
                </div>

                {/* Category Selector */}
                <div className="bg-white border-2 border-[#070707] p-5">
                  <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#070707] mb-3">
                    Section / Category
                  </h3>
                  <div className="grid grid-cols-2 gap-1.5">
                    {PRESS_CATEGORIES.map((cat) => {
                      const active = category === cat.value;
                      return (
                        <button
                          key={cat.value}
                          type="button"
                          onClick={() => {
                            setCategory(cat.value);
                            setIsDirty(true);
                          }}
                          className={`px-2.5 py-2 text-left text-xs font-semibold border transition-colors flex items-center gap-2 cursor-pointer ${
                            active
                              ? "bg-[#070707] text-white border-[#070707]"
                              : "bg-[#F8F8F6] text-[#070707]/80 border-[#070707]/15 hover:border-[#070707]"
                          }`}
                        >
                          <span
                            className="w-2 h-2 shrink-0"
                            style={{ backgroundColor: cat.accent }}
                          />
                          <span className="truncate">{cat.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Interactive Tag Chips */}
                <div className="bg-white border-2 border-[#070707] p-5">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#070707]">
                      Topic Tags
                    </h3>
                    <span className="font-mono text-[10px] text-[#070707]/45">
                      {tags.length}/10
                    </span>
                  </div>

                  <div className="flex gap-0">
                    <input
                      type="text"
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === ",") {
                          e.preventDefault();
                          addTag(tagInput);
                        }
                      }}
                      placeholder="Type a tag & press Enter"
                      className="flex-1 px-3 py-2 bg-[#F8F8F6] border-2 border-[#070707] text-xs text-[#070707] placeholder:text-[#070707]/40 focus:outline-none focus:bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => addTag(tagInput)}
                      disabled={!tagInput.trim()}
                      className="px-3 py-2 bg-[#070707] text-white border-y-2 border-r-2 border-[#070707] font-mono text-[10px] font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-40"
                    >
                      Add
                    </button>
                  </div>

                  {tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-3">
                      {tags.map((tag) => (
                        <span
                          key={tag}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#070707] text-white font-mono text-[10px] font-bold"
                        >
                          #{tag}
                          <button
                            type="button"
                            onClick={() => removeTag(tag)}
                            aria-label={`Remove tag ${tag}`}
                            className="text-white/60 hover:text-[#F02B42] cursor-pointer"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Quick Suggested Tags */}
                  <div className="mt-3 pt-3 border-t border-[#070707]/10">
                    <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#070707]/45 mb-2">
                      Quick add
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {PRESS_SUGGESTED_TAGS.filter((t) => !tags.includes(t))
                        .slice(0, 6)
                        .map((suggested) => (
                          <button
                            key={suggested}
                            type="button"
                            onClick={() => addTag(suggested)}
                            className="px-2 py-0.5 bg-[#F5F5F3] border border-[#070707]/15 hover:border-[#070707] font-mono text-[10px] text-[#070707]/70 hover:text-[#070707] transition-colors cursor-pointer"
                          >
                            + #{suggested}
                          </button>
                        ))}
                    </div>
                  </div>
                </div>
              </aside>
            )}
          </div>
        </div>
      ) : (
        /* ═══ LIVE BLOG PREVIEW MODE (matches real /blog/[slug]) ═══ */
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8">
          <div className="border-2 border-[#070707] bg-white overflow-hidden shadow-[6px_6px_0_0_#070707]">
            {/* Dark Magazine Hero */}
            <div className="relative bg-[#111111] text-white px-6 sm:px-12 py-12 sm:py-16 overflow-hidden">
              {coverImageUrl && (
                <div aria-hidden="true" className="absolute inset-0">
                  <Image
                    unoptimized
                    src={coverImageUrl}
                    alt={title || "Cover preview"}
                    fill
                    sizes="100vw"
                    className="object-cover opacity-40"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0D0D0D] via-[#0D0D0D]/65 to-black/45" />
                </div>
              )}

              <div className="relative z-10 max-w-3xl">
                <div className="flex flex-wrap items-center gap-3">
                  <span
                    className={`inline-block px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.12em] ${previewSignal.badgeCls}`}
                  >
                    {getCategoryLabel(category).toUpperCase()}
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-white/55">
                    LIVE BLOG PREVIEW · {readMin} MIN READ
                  </span>
                </div>

                <h1 className="font-display font-bold text-3xl sm:text-5xl tracking-[-0.03em] leading-[1.08] text-white mt-5">
                  {title.trim() || "Untitled Story"}
                </h1>

                {(excerpt.trim() || extractPlainText(content)) && (
                  <p className="mt-4 text-sm sm:text-base text-white/75 leading-relaxed max-w-2xl">
                    {excerpt.trim() || generateAutoExcerpt(content, 220)}
                  </p>
                )}

                <div className="mt-6 pt-5 border-t border-white/15 flex items-center gap-3">
                  <div className="w-8 h-8 bg-white/15 flex items-center justify-center font-mono text-xs font-bold text-white">
                    {(user?.firstName?.[0] || "I").toUpperCase()}
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-white">{authorDisplayName}</p>
                    <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-white/50">
                      IESA PRESS · {formatShortDate(new Date().toISOString())}
                    </p>
                  </div>
                </div>
              </div>
              <div
                aria-hidden="true"
                className={`absolute bottom-0 inset-x-0 h-[3px] ${previewSignal.barCls}`}
              />
            </div>

            {/* White Editorial Body */}
            <div className="px-6 sm:px-12 py-10 sm:py-12 max-w-3xl mx-auto">
              {coverImageUrl && (
                <div className="relative aspect-[16/9] w-full mb-8 bg-[#EAEAEA] border border-[#070707]/15 overflow-hidden">
                  <Image
                    unoptimized
                    src={coverImageUrl}
                    alt={title || "Cover"}
                    fill
                    sizes="(max-width: 1024px) 100vw, 800px"
                    className="object-cover"
                  />
                </div>
              )}

              {sanitizedPreview ? (
                <article
                  style={{ ["--article-accent" as string]: previewSignal.deepHex }}
                  className="prose prose-base sm:prose-lg max-w-none leading-[1.8] text-[#171717]
                    [&_h2]:font-display [&_h2]:font-bold [&_h2]:text-[#070707] [&_h2]:text-2xl [&_h2]:mt-8 [&_h2]:mb-3
                    [&_h3]:font-display [&_h3]:font-bold [&_h3]:text-[#070707] [&_h3]:text-xl [&_h3]:mt-6 [&_h3]:mb-2
                    [&_p]:mb-5
                    [&_blockquote]:border-l-[3px] [&_blockquote]:border-[var(--article-accent)] [&_blockquote]:pl-5 [&_blockquote]:italic [&_blockquote]:text-[#070707]/75 [&_blockquote]:my-6
                    [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6
                    [&_a]:text-[var(--article-accent)] [&_a]:underline"
                  dangerouslySetInnerHTML={{ __html: sanitizedPreview }}
                />
              ) : (
                <p className="text-sm text-[#070707]/45 italic py-10 text-center">
                  Start writing in Write mode to preview your article here.
                </p>
              )}

              {tags.length > 0 && (
                <div className="mt-10 pt-6 border-t border-[#070707]/12 flex flex-wrap gap-2">
                  {tags.map((tag) => (
                    <span
                      key={tag}
                      className={`border px-2.5 py-1 font-mono text-[10px] font-bold uppercase ${previewSignal.softTagCls}`}
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ═══ SUBMIT FOR REVIEW PRE-FLIGHT MODAL ═══ */}
      <Modal
        isOpen={confirmSubmitOpen}
        onClose={() => !submitting && setConfirmSubmitOpen(false)}
        title="Ready to Submit Story?"
        size="sm"
      >
        <div className="space-y-5">
          <p className="text-sm text-[#070707]/75 leading-relaxed">
            Your manuscript will be saved and sent straight to the Editorial Review Desk.
          </p>

          <div className="bg-[#F8F8F6] border-2 border-[#070707] p-4 space-y-2 text-xs">
            <div className="flex justify-between gap-2">
              <span className="font-mono uppercase text-[#070707]/55">Headline</span>
              <span className="font-bold text-[#070707] text-right truncate max-w-[200px]">
                {title.trim() || "Missing"}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="font-mono uppercase text-[#070707]/55">Section</span>
              <span className="font-bold text-[#070707]">{getCategoryLabel(category)}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="font-mono uppercase text-[#070707]/55">Length</span>
              <span className="font-bold text-[#070707]">
                {words} words (~{readMin} min)
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="font-mono uppercase text-[#070707]/55">Cover Image</span>
              <span className={`font-bold ${coverImageUrl ? "text-[#35610B]" : "text-[#7A5900]"}`}>
                {coverImageUrl ? "Attached" : "None (optional)"}
              </span>
            </div>
          </div>

          <div className="flex justify-end">
            <div className="inline-flex gap-0">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmSubmitOpen(false)}
                className={`${TACTILE_LIGHT} nd-tactile-join-left px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-50`}
              >
                Keep Editing
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleSave(true)}
                className={`${TACTILE_LIME} nd-tactile-join-right inline-flex items-center gap-2 px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-50`}
              >
                {submitting && <GearSpinner size={14} accentColor="#070707" />}
                Submit Now
              </button>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default function WriteArticlePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[70vh] flex flex-col items-center justify-center gap-4 bg-[#F7F7F5]">
          <GearSpinner size={40} accentColor="#070707" />
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-[#070707]/60">
            Preparing Writing Studio...
          </p>
        </div>
      }
    >
      <WriteArticleStudio />
    </Suspense>
  );
}
