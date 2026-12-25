"use client";

import React, { useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Info,
  RefreshCw,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { getApiUrl } from "@/lib/api";
import { GearSpinner } from "@/components/ui/GearSpinner";
import {
  ADMIN_INPUT,
  ADMIN_LABEL,
  ADMIN_SELECT,
  AdminModal,
} from "@/components/admin/AdminModal";
import {
  TACTILE_CRIMSON,
  TACTILE_GHOST,
  TACTILE_SNOW,
} from "@/components/student/StudentPrimitives";

interface GeneratedDraft {
  title: string;
  content: string;
  tags?: string[];
  tone: string;
  timestamp: number;
}

interface AnnouncementAIDraftModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTitle?: string;
  currentTitle?: string;
  initialContent?: string;
  currentContent?: string;
  targetAudience?: string;
  audience?: string;
  targetLevels?: string[];
  priority?: string;
  onAccept?: (result: { title: string; content: string }) => void;
  onApply?: (result: { title: string; content: string }) => void;
}

function AIDraftModalInner({
  effectiveTitle,
  effectiveContent,
  effectiveAudience,
  targetLevels,
  priority,
  draftsHistory,
  setDraftsHistory,
  activeDraftIndex,
  setActiveDraftIndex,
  onClose,
  dispatchApply,
}: {
  effectiveTitle: string;
  effectiveContent: string;
  effectiveAudience: string;
  targetLevels: string[];
  priority: string;
  draftsHistory: GeneratedDraft[];
  setDraftsHistory: React.Dispatch<React.SetStateAction<GeneratedDraft[]>>;
  activeDraftIndex: number;
  setActiveDraftIndex: React.Dispatch<React.SetStateAction<number>>;
  onClose: () => void;
  dispatchApply: (res: { title: string; content: string }) => void;
}) {
  const { getAccessToken } = useAuth();

  const [topic, setTopic] = useState(effectiveTitle || "");
  const [context, setContext] = useState(
    effectiveContent
      ? effectiveContent.replace(/<[^>]+>/g, " ").slice(0, 500).trim()
      : "",
  );
  const [tone, setTone] = useState("professional");
  const [length, setLength] = useState("medium");
  const [includePersonalization, setIncludePersonalization] = useState(true);
  const [refinementInstructions, setRefinementInstructions] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [viewMode, setViewMode] = useState<"config" | "review">(
    draftsHistory.length > 0 ? "review" : "config",
  );
  const [showOriginal, setShowOriginal] = useState(false);

  const handleGenerate = async (isRegenerating = false) => {
    const effectiveTopic = topic.trim() || effectiveTitle.trim();
    if (!effectiveTopic && !context.trim() && !refinementInstructions.trim()) {
      toast.error("Please enter a subject, notes, or instructions.");
      return;
    }

    setIsLoading(true);
    try {
      const token = await getAccessToken();
      const response = await fetch(getApiUrl("/api/v1/iesa-ai/draft"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          topic: effectiveTopic || "Departmental Announcement",
          context: context.trim() || undefined,
          type: "announcement",
          tone,
          length,
          initial_title: effectiveTitle || undefined,
          initial_content: effectiveContent || undefined,
          target_audience: effectiveAudience,
          target_levels: targetLevels.length > 0 ? targetLevels : undefined,
          priority,
          include_personalization: includePersonalization,
          refinement_instructions: refinementInstructions.trim() || undefined,
        }),
      });

      if (!response.ok) throw new Error("Failed to generate draft");

      const data = (await response.json()) as {
        title?: string;
        content?: string;
        personalization_tags?: string[];
      };

      const newDraft: GeneratedDraft = {
        title: data.title || effectiveTopic || "Important Announcement",
        content: data.content || "<p>Announcement update</p>",
        tags: data.personalization_tags || [],
        tone,
        timestamp: Date.now(),
      };

      setDraftsHistory((prev) => {
        const next = [...prev, newDraft];
        setActiveDraftIndex(next.length - 1);
        return next;
      });
      setViewMode("review");
      setRefinementInstructions("");
      toast.success(isRegenerating ? "New variation generated" : "Draft generated");
    } catch {
      toast.error("Failed to generate draft. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const currentDraft = draftsHistory[activeDraftIndex];

  const handleApplyAll = () => {
    if (!currentDraft) return;
    dispatchApply({ title: currentDraft.title, content: currentDraft.content });
    onClose();
    toast.success("Draft applied to announcement form");
  };

  const handleApplyTitleOnly = () => {
    if (!currentDraft) return;
    dispatchApply({ title: currentDraft.title, content: effectiveContent });
    onClose();
    toast.success("Draft title applied");
  };

  const handleApplyContentOnly = () => {
    if (!currentDraft) return;
    dispatchApply({ title: effectiveTitle, content: currentDraft.content });
    onClose();
    toast.success("Draft content applied");
  };

  return (
    <AdminModal
      isOpen
      onClose={() => !isLoading && onClose()}
      title="Draft Studio"
      description="Draft, refine, and personalize without losing your manual work."
      kicker="CO-WRITER"
      accentColor="#8E74D1"
      size="xl"
      closeOnOverlayClick={!isLoading}
      closeOnEscape={!isLoading}
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className={`${TACTILE_GHOST} px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-50 cursor-pointer`}
          >
            Discard
          </button>

          {viewMode === "config" ? (
            <button
              type="button"
              onClick={() => handleGenerate(false)}
              disabled={isLoading || (!topic.trim() && !context.trim())}
              className={`${TACTILE_CRIMSON} inline-flex items-center gap-2 px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-50 cursor-pointer`}
            >
              {isLoading ? (
                <>
                  <GearSpinner size={13} tone="light" label="Generating" />
                  <span>Generating...</span>
                </>
              ) : (
                <>
                  <Zap className="h-3.5 w-3.5" />
                  <span>Generate Draft</span>
                </>
              )}
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-[6px]">
              <button
                type="button"
                onClick={handleApplyTitleOnly}
                className={`${TACTILE_GHOST} nd-tactile-join-left px-3 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] cursor-pointer`}
              >
                Title Only
              </button>
              <button
                type="button"
                onClick={handleApplyContentOnly}
                className={`${TACTILE_GHOST} nd-tactile-join-mid px-3 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] cursor-pointer`}
              >
                Content Only
              </button>
              <button
                type="button"
                onClick={handleApplyAll}
                className={`${TACTILE_SNOW} nd-tactile-join-right inline-flex items-center gap-1.5 px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] cursor-pointer`}
              >
                <Check className="h-3.5 w-3.5" />
                <span>Apply All</span>
              </button>
            </div>
          )}
        </div>
      }
    >
      <div className="space-y-5">
        {draftsHistory.length > 0 && (
          <div className="inline-flex border border-white/15 bg-[#0B0B0E] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("config")}
              className={`px-3.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] transition-colors cursor-pointer ${
                viewMode === "config"
                  ? "bg-white text-[#070707]"
                  : "text-white/60 hover:text-white"
              }`}
            >
              Configure
            </button>
            <button
              type="button"
              onClick={() => setViewMode("review")}
              className={`px-3.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] transition-colors cursor-pointer ${
                viewMode === "review"
                  ? "bg-white text-[#070707]"
                  : "text-white/60 hover:text-white"
              }`}
            >
              Review ({draftsHistory.length})
            </button>
          </div>
        )}

        {viewMode === "config" ? (
          <div className="space-y-4">
            {(effectiveTitle || effectiveContent) && (
              <div className="p-3.5 border border-[#E0B434]/35 bg-[#E0B434]/10 text-xs space-y-1">
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#E0B434] flex items-center gap-1.5">
                  <Info className="h-3.5 w-3.5 shrink-0" />
                  Drafting from your current input
                </p>
                <p className="text-white/75 line-clamp-2 italic">
                  &quot;{effectiveTitle}
                  {effectiveContent
                    ? ` — ${effectiveContent.replace(/<[^>]+>/g, " ").slice(0, 120)}`
                    : ""}
                  &quot;
                </p>
              </div>
            )}

            <div>
              <label className={ADMIN_LABEL}>
                Announcement Subject <span className="text-[#F02B42]">*</span>
              </label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. Second Semester timetable revision or dues deadline"
                className={ADMIN_INPUT}
              />
            </div>

            <div>
              <label className={ADMIN_LABEL}>
                Key Points / Notes{" "}
                <span className="text-white/35 normal-case font-normal">(optional)</span>
              </label>
              <textarea
                value={context}
                onChange={(e) => setContext(e.target.value)}
                placeholder="Dates, venue changes, instructions, or deadlines..."
                rows={4}
                className={`${ADMIN_INPUT} resize-none`}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={ADMIN_LABEL}>Tone</label>
                <select
                  value={tone}
                  onChange={(e) => setTone(e.target.value)}
                  className={ADMIN_SELECT}
                >
                  <option value="professional">Professional &amp; Informative</option>
                  <option value="exciting">Energetic (Events / Programs)</option>
                  <option value="formal">Urgent &amp; Formal (Deadlines)</option>
                  <option value="friendly">Friendly &amp; Warm</option>
                </select>
              </div>
              <div>
                <label className={ADMIN_LABEL}>Length</label>
                <select
                  value={length}
                  onChange={(e) => setLength(e.target.value)}
                  className={ADMIN_SELECT}
                >
                  <option value="short">Short &amp; Punchy</option>
                  <option value="medium">Standard Announcement</option>
                  <option value="long">Comprehensive &amp; Detailed</option>
                </select>
              </div>
            </div>

            <label className="flex items-start gap-3 p-3.5 border border-white/12 bg-[#0B0B0E] hover:border-[#84CC3D]/50 transition-colors cursor-pointer">
              <input
                type="checkbox"
                checked={includePersonalization}
                onChange={(e) => setIncludePersonalization(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#84CC3D] cursor-pointer"
              />
              <div>
                <p className="text-xs font-medium text-white">
                  Personalize for each student automatically
                </p>
                <p className="text-[11px] text-white/55 mt-0.5">
                  Includes tags like{" "}
                  <code className="px-1 py-0.5 bg-white/10 font-mono text-[10px] text-[#84CC3D]">
                    {"{{first_name}}"}
                  </code>{" "}
                  and{" "}
                  <code className="px-1 py-0.5 bg-white/10 font-mono text-[10px] text-[#84CC3D]">
                    {"{{level}}"}
                  </code>{" "}
                  in generated emails.
                </p>
              </div>
            </label>
          </div>
        ) : (
          <div className="space-y-4">
            {draftsHistory.length > 1 && (
              <div className="flex items-center justify-between px-3.5 py-2.5 bg-[#0B0B0E] border border-white/12">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-white/70 tabular-nums">
                  Variation {activeDraftIndex + 1} of {draftsHistory.length}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={activeDraftIndex === 0}
                    onClick={() => setActiveDraftIndex((i) => Math.max(0, i - 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 border border-white/15 text-xs text-white/75 hover:border-white disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={activeDraftIndex === draftsHistory.length - 1}
                    onClick={() =>
                      setActiveDraftIndex((i) => Math.min(draftsHistory.length - 1, i + 1))
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 border border-white/15 text-xs text-white/75 hover:border-white disabled:opacity-30 cursor-pointer"
                  >
                    Next
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className={ADMIN_LABEL + " !mb-0"}>Proposed Title</span>
                <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] text-[#84CC3D]">
                  Ready
                </span>
              </div>
              <div className="p-3.5 bg-[#0B0B0E] border border-white/15 text-white font-display font-medium text-base leading-snug">
                {currentDraft?.title}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
                <span className={ADMIN_LABEL + " !mb-0"}>Proposed Content</span>
                {currentDraft?.tags && currentDraft.tags.length > 0 && (
                  <div className="flex items-center gap-1 flex-wrap">
                    {currentDraft.tags.map((t) => (
                      <span
                        key={t}
                        className="px-1.5 py-0.5 bg-[#8E74D1]/15 border border-[#8E74D1]/40 font-mono text-[9.5px] text-[#C4B5FD]"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div
                data-lenis-prevent
                className="p-4 bg-white text-[#141418] border border-white/15 max-h-64 overflow-y-auto minimal-scroll prose prose-sm max-w-none leading-relaxed [&_p]:mb-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_hr]:border-black/15"
                dangerouslySetInnerHTML={{ __html: currentDraft?.content || "" }}
              />
            </div>

            {(effectiveTitle || effectiveContent) && (
              <div>
                <button
                  type="button"
                  onClick={() => setShowOriginal((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-white/55 hover:text-white transition-colors cursor-pointer"
                >
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${
                      showOriginal ? "rotate-180" : ""
                    }`}
                  />
                  <span>{showOriginal ? "Hide original draft" : "Compare with original"}</span>
                </button>
                {showOriginal && (
                  <div className="mt-2 p-3.5 bg-[#0B0B0E] border border-white/12 text-xs space-y-2">
                    <p className="text-white/80">
                      <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-white/45 mr-2">
                        Title:
                      </span>
                      {effectiveTitle || "—"}
                    </p>
                    <div
                      className="text-white/60 max-h-32 overflow-y-auto minimal-scroll prose prose-invert prose-sm max-w-none"
                      dangerouslySetInnerHTML={{ __html: effectiveContent || "—" }}
                    />
                  </div>
                )}
              </div>
            )}

            <div className="p-3.5 bg-[#0B0B0E] border border-white/12 space-y-2.5">
              <label className={ADMIN_LABEL + " !mb-0"}>
                Quick refinement instructions
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={refinementInstructions}
                  onChange={(e) => setRefinementInstructions(e.target.value)}
                  placeholder="e.g. Make it shorter, emphasize Friday 5PM deadline..."
                  className={ADMIN_INPUT}
                />
                <button
                  type="button"
                  onClick={() => handleGenerate(true)}
                  disabled={isLoading}
                  className={`${TACTILE_GHOST} shrink-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.12em] disabled:opacity-45 cursor-pointer`}
                >
                  {isLoading ? (
                    <GearSpinner size={12} tone="light" label="Regenerating" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  <span>Regenerate</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminModal>
  );
}

export default function AnnouncementAIDraftModal({
  isOpen,
  onClose,
  initialTitle,
  currentTitle,
  initialContent,
  currentContent,
  targetAudience = "all",
  audience,
  targetLevels = [],
  priority = "normal",
  onAccept,
  onApply,
}: AnnouncementAIDraftModalProps) {
  const [draftsHistory, setDraftsHistory] = useState<GeneratedDraft[]>([]);
  const [activeDraftIndex, setActiveDraftIndex] = useState(0);

  if (!isOpen) return null;

  const effectiveTitle = currentTitle ?? initialTitle ?? "";
  const effectiveContent = currentContent ?? initialContent ?? "";
  const effectiveAudience = audience ?? targetAudience;
  const dispatchApply = (res: { title: string; content: string }) => {
    if (onApply) onApply(res);
    else if (onAccept) onAccept(res);
  };

  return (
    <AIDraftModalInner
      key={`${effectiveTitle.slice(0, 24)}:${effectiveAudience}`}
      effectiveTitle={effectiveTitle}
      effectiveContent={effectiveContent}
      effectiveAudience={effectiveAudience}
      targetLevels={targetLevels}
      priority={priority}
      draftsHistory={draftsHistory}
      setDraftsHistory={setDraftsHistory}
      activeDraftIndex={activeDraftIndex}
      setActiveDraftIndex={setActiveDraftIndex}
      onClose={onClose}
      dispatchApply={dispatchApply}
    />
  );
}
