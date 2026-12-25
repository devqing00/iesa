"use client";

import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { getApiUrl } from "@/lib/api";
import { markdownToEditorHtml } from "@/lib/pressUtils";
import { GearSpinner } from "@/components/ui/GearSpinner";

interface AIDraftButtonProps {
  onDraftGenerated: (content: string) => void;
  type?: "announcement" | "event" | "press";
  className?: string;
  defaultTopic?: string;
  convertToHtml?: boolean;
}

const TONE_OPTIONS = [
  { value: "professional", label: "Editorial & Sharp" },
  { value: "exciting", label: "Energetic / Feature" },
  { value: "formal", label: "Formal & Official" },
  { value: "friendly", label: "Warm & Conversational" },
];

const LENGTH_OPTIONS = [
  { value: "short", label: "Brief (~200 words)" },
  { value: "medium", label: "Standard (~450 words)" },
  { value: "long", label: "In-Depth (~800+ words)" },
];

export default function AIDraftButton({
  onDraftGenerated,
  type = "announcement",
  className = "",
  defaultTopic = "",
  convertToHtml,
}: AIDraftButtonProps) {
  const { getAccessToken } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [topic, setTopic] = useState(defaultTopic);
  const [context, setContext] = useState("");
  const [tone, setTone] = useState("professional");
  const [length, setLength] = useState("medium");
  const [isLoading, setIsLoading] = useState(false);

  // Sync defaultTopic when opening if topic is empty
  useEffect(() => {
    if (isOpen && !topic.trim() && defaultTopic.trim()) {
      setTopic(defaultTopic.trim());
    }
  }, [isOpen, defaultTopic, topic]);

  // Body scroll lock & Escape handler while open
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isLoading) setIsOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen, isLoading]);

  const handleGenerate = async () => {
    if (!topic.trim()) {
      toast.error("Please enter a topic first");
      return;
    }

    setIsLoading(true);
    try {
      const token = await getAccessToken();
      const response = await fetch(getApiUrl("/api/v1/iesa-ai/draft"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          topic: topic.trim(),
          context: context.trim(),
          type,
          tone,
          length,
        }),
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.detail || "Failed to generate draft");
      }

      const data = await response.json();
      const rawContent = String(data.content || "");
      const shouldConvert = convertToHtml ?? type === "press";
      onDraftGenerated(shouldConvert ? markdownToEditorHtml(rawContent) : rawContent);
      setIsOpen(false);
      toast.success("AI draft inserted into editor");
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Failed to generate draft";
      toast.error(msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className={`nd-tactile nd-tactile-light inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#070707] cursor-pointer ${className}`}
      >
        <svg aria-hidden="true" className="w-3.5 h-3.5 text-[#8E74D1]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
        </svg>
        Draft with AI
      </button>

      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-[#070707]/65 backdrop-blur-[2px]"
            onClick={() => !isLoading && setIsOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Draft ${type} with AI`}
            className="relative w-full max-w-lg bg-white border-2 border-[#070707] shadow-[6px_6px_0_0_#070707] flex flex-col max-h-[90vh]"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 px-6 py-4 bg-[#070707] text-white border-b-2 border-[#070707]">
              <div className="flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 bg-[#8E74D1] shrink-0" />
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/55">
                    IESA CO-WRITER
                  </p>
                  <h3 className="font-display font-bold text-base text-white leading-tight">
                    Draft {type === "press" ? "Press Article" : type.charAt(0).toUpperCase() + type.slice(1)}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isLoading && setIsOpen(false)}
                disabled={isLoading}
                aria-label="Close AI draft modal"
                className="w-8 h-8 flex items-center justify-center border border-white/25 text-white/80 hover:text-white hover:border-white transition-colors cursor-pointer disabled:opacity-40"
              >
                <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Body */}
            <div data-lenis-prevent className="p-6 space-y-5 overflow-y-auto minimal-scroll">
              <div>
                <label className="block font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-[#070707] mb-1.5">
                  Topic / Headline <span className="text-[#F02B42]">*</span>
                </label>
                <input
                  type="text"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && topic.trim() && !isLoading) {
                      e.preventDefault();
                      handleGenerate();
                    }
                  }}
                  placeholder={
                    type === "press"
                      ? "e.g., How IPE 400L students redesigned campus waste logistics"
                      : "e.g., Upcoming departmental dues deadline"
                  }
                  className="w-full px-3.5 py-2.5 bg-[#F8F8F6] border-2 border-[#070707] text-sm text-[#070707] placeholder:text-[#070707]/35 focus:outline-none focus:bg-white transition-colors"
                />
              </div>

              <div>
                <label className="block font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-[#070707] mb-1.5">
                  Key Facts, Quotes, or Angle{" "}
                  <span className="text-[#070707]/45 font-normal normal-case">(optional)</span>
                </label>
                <textarea
                  value={context}
                  onChange={(e) => setContext(e.target.value)}
                  placeholder="Add names, dates, interview quotes, key takeaways, or structure you want covered..."
                  rows={4}
                  className="w-full px-3.5 py-2.5 bg-[#F8F8F6] border-2 border-[#070707] text-sm text-[#070707] placeholder:text-[#070707]/35 focus:outline-none focus:bg-white transition-colors resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-[#070707] mb-1.5">
                    Voice &amp; Tone
                  </label>
                  <select
                    value={tone}
                    onChange={(e) => setTone(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#F8F8F6] border-2 border-[#070707] text-sm text-[#070707] focus:outline-none focus:bg-white cursor-pointer"
                  >
                    {TONE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-[#070707] mb-1.5">
                    Target Length
                  </label>
                  <select
                    value={length}
                    onChange={(e) => setLength(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#F8F8F6] border-2 border-[#070707] text-sm text-[#070707] focus:outline-none focus:bg-white cursor-pointer"
                  >
                    {LENGTH_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Footer — Joined tactile rail */}
            <div className="px-6 py-4 border-t-2 border-[#070707] bg-[#F5F5F3] flex items-center justify-end">
              <div className="inline-flex gap-0">
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  disabled={isLoading}
                  className="nd-tactile nd-tactile-light nd-tactile-join-left px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.08em] text-[#070707] cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleGenerate}
                  disabled={isLoading || !topic.trim()}
                  className="nd-tactile nd-tactile-dark nd-tactile-join-right inline-flex items-center gap-2 px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.08em] text-white cursor-pointer disabled:opacity-50"
                >
                  {isLoading ? (
                    <>
                      <GearSpinner size={14} accentColor="#FFFFFF" />
                      Drafting...
                    </>
                  ) : (
                    <>
                      <svg aria-hidden="true" className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
                      </svg>
                      Generate Draft
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
