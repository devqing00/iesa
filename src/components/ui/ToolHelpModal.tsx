"use client";

import { useState, useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, CheckCircle2, HelpCircle, Lightbulb, X } from "lucide-react";
import { useScrollLock } from "@/hooks/useScrollLock";
import { useAuth } from "@/context/AuthContext";
import { ALL_PAGE_HELP } from "./PageHelpContent";

/* ─── Step icon SVGs (stroke-based, 24×24 viewBox) ─────────── */
const STEP_ICONS: Record<string, ReactNode> = {
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 1v3m0 16v3m11-11h-3M4 12H1m17.36-7.36l-2.12 2.12M6.76 17.24l-2.12 2.12m0-14.72l2.12 2.12m10.48 10.48l2.12 2.12" />
    </>
  ),
  pencil: <path d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />,
  chart: <path d="M3 20h18M5 20V10m4 10V4m4 16v-8m4 8V8" />,
  target: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1" />
    </>
  ),
  save: <path d="M19 14v4a2 2 0 01-2 2H7a2 2 0 01-2-2v-4m7-8v12m0-12L8 10m4-4l4 4" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 3" />
    </>
  ),
  play: <path d="M6.5 4.5v15l12-7.5z" />,
  pause: <path d="M10 5v14M14 5v14" />,
  trending: <path d="M3 17l6-6 4 4 8-8m0 0h-6m6 0v6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  check: <path d="M5 13l4 4L19 7" />,
  fire: <path d="M17.66 11.2C17.43 10.9 14 7 12 5c-2 2-5.43 5.9-5.66 6.2C5.14 12.7 4 14.4 4 16.5 4 20.08 7.58 23 12 23s8-2.92 8-6.5c0-2.1-1.14-3.8-2.34-5.3z" />,
  calendar: (
    <>
      <rect x="3" y="4" width="18" height="18" rx="0" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M21 21l-4.35-4.35" />
    </>
  ),
  users: <path d="M17 20c0-2.76-2.24-4-5-4s-5 1.24-5 4m5-7a3 3 0 100-6 3 3 0 000 6zm7.5 7c0-1.38-1.12-2.5-2.5-2.5m0-4a2 2 0 100-4M2 20c0-1.38 1.12-2.5 2.5-2.5m0-4a2 2 0 110-4" />,
  pin: (
    <>
      <path d="M12 21c-4-4-7-7.5-7-11a7 7 0 0114 0c0 3.5-3 7-7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  list: <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />,
  book: <path d="M12 6.5a8.5 8.5 0 00-6-2.5C4.5 4 3 4.5 3 4.5v14s1.5-.5 3-.5a8.5 8.5 0 016 2.5m0-14.5a8.5 8.5 0 016-2.5c1.5 0 3 .5 3 .5v14s-1.5-.5-3-.5a8.5 8.5 0 00-6 2.5m0-14.5v14.5" />,
  sparkle: <path d="M12 3l1.5 5.5L19 10l-5.5 1.5L12 17l-1.5-5.5L5 10l5.5-1.5z" />,
  heart: <path d="M12 21s-9-5.5-9-12a5.5 5.5 0 0110-3 5.5 5.5 0 0110 3c0 6.5-9 12-9 12z" />,
  filter: <path d="M3 4h18l-7 8v5l-4 2V12z" />,
  cube: <path d="M21 16V8l-9-5-9 5v8l9 5zm-9-3l8.7-5M3.3 8L12 13m0 0v9.5" />,
  bulb: (
    <>
      <path d="M12 2a7 7 0 00-4 12.7V17a1 1 0 001 1h6a1 1 0 001-1v-2.3A7 7 0 0012 2z" />
      <path d="M9 21h6" />
    </>
  ),
  star: <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z" />,
};

/* ─── Help content definitions ──────────────────────────────── */
export interface ToolHelpContent {
  toolId: string;
  title: string;
  subtitle: string;
  accentColor: string;
  steps: { icon: string; title: string; desc: string }[];
  tips?: string[];
}

export const TOOL_HELP: Record<string, ToolHelpContent> = {
  cgpa: {
    toolId: "cgpa",
    title: "CGPA Calculator",
    subtitle: "Calculate your cumulative GPA semester by semester",
    accentColor: "bg-teal",
    steps: [
      { icon: "gear", title: "Choose Grading System", desc: "Select 5-point (Nigerian) or 4-point (US) scale" },
      { icon: "pencil", title: "Add Your Courses", desc: "Enter course names, credit units, and select your grade for each" },
      { icon: "chart", title: "Previous Record (Optional)", desc: "Enter your previous CGPA and total credits to calculate cumulative" },
      { icon: "target", title: "Set a Target", desc: "Set a target CGPA to track your progress toward your goal" },
      { icon: "save", title: "Save to History", desc: "Save your semester result to track your progress over time" },
    ],
    tips: [
      "All data is stored locally on your device — private and secure",
      "Your history is limited to 20 records. Oldest records are removed first",
      "Switch grading systems anytime — grades will reset to 'A' as a starting point",
    ],
  },
  timer: {
    toolId: "timer",
    title: "Pomodoro Timer",
    subtitle: "Focus with timed study sessions and structured breaks",
    accentColor: "bg-coral",
    steps: [
      { icon: "clock", title: "Set Durations", desc: "Customize focus, short break, and long break lengths" },
      { icon: "play", title: "Start Focusing", desc: "Hit play to start a focus session — stay off distractions!" },
      { icon: "pause", title: "Take Breaks", desc: "Short breaks after each session, long break after every 4" },
      { icon: "trending", title: "Track Sessions", desc: "Your completed focus sessions are logged automatically" },
    ],
    tips: [
      "A standard Pomodoro is 25 min focus + 5 min break",
      "Toggle sound to get notified when a session ends",
      "Sessions save to your history so you can review your study patterns",
    ],
  },
  habits: {
    toolId: "habits",
    title: "Habit Tracker",
    subtitle: "Build positive routines with daily habit tracking",
    accentColor: "bg-lavender",
    steps: [
      { icon: "plus", title: "Create a Habit", desc: "Name it, pick a color and icon, and set how often (daily, weekdays, custom)" },
      { icon: "check", title: "Check Off Daily", desc: "Tap a habit to mark it complete for today" },
      { icon: "fire", title: "Build Streaks", desc: "Consecutive days form streaks — don't break the chain!" },
      { icon: "calendar", title: "Review Progress", desc: "See your completion history and consistency over time" },
    ],
    tips: [
      "Start small — 2-3 habits is easier to maintain than 10",
      "Use custom frequency for habits that happen on specific days",
    ],
  },
  "study-groups": {
    toolId: "study-groups",
    title: "Study Groups",
    subtitle: "Find and organize study sessions with classmates",
    accentColor: "bg-teal",
    steps: [
      { icon: "search", title: "Browse Groups", desc: "See existing study groups for your courses" },
      { icon: "plus", title: "Create a Group", desc: "Start a new group with a course code, description, and schedule" },
      { icon: "users", title: "Join Groups", desc: "Join groups to connect with other students in your course" },
      { icon: "pin", title: "Set Meetings", desc: "Add meeting times and locations so everyone stays in sync" },
    ],
    tips: [
      "This tool syncs with the server — your groups are visible to others",
      "Add clear meeting schedules so members know when and where to show up",
    ],
  },
  goals: {
    toolId: "goals",
    title: "Goal Tracker",
    subtitle: "Set academic and personal goals with milestones",
    accentColor: "bg-sunny",
    steps: [
      { icon: "target", title: "Create a Goal", desc: "Set a clear title, category (academic, career, personal, skill), and priority" },
      { icon: "list", title: "Add Milestones", desc: "Break your goal into smaller, checkable milestones" },
      { icon: "calendar", title: "Set Deadlines", desc: "Add an optional deadline to stay accountable" },
      { icon: "check", title: "Track Progress", desc: "Check off milestones as you complete them" },
    ],
    tips: [
      "Use milestones to break large goals into clear steps",
      "Review and update goals regularly — priorities change!",
    ],
  },
  journal: {
    toolId: "journal",
    title: "Weekly Journal",
    subtitle: "Reflect on your week with structured prompts",
    accentColor: "bg-lavender",
    steps: [
      { icon: "book", title: "Start a New Entry", desc: "Create a journal entry for the current week" },
      { icon: "sparkle", title: "What Went Well", desc: "Note your wins and positive moments" },
      { icon: "trending", title: "Areas to Improve", desc: "Identify what you can do better next week" },
      { icon: "target", title: "Next Week's Focus", desc: "Set intentions for the upcoming week" },
      { icon: "heart", title: "Gratitude", desc: "Write something you're grateful for" },
    ],
    tips: [
      "Journal at the end of each week for the best reflection",
      "Be honest — this is private and stored only on your device",
      "Rate your mood each week to spot patterns over time",
    ],
  },
  planner: {
    toolId: "planner",
    title: "Task Planner",
    subtitle: "Organize your assignments, projects, and to-dos",
    accentColor: "bg-lime",
    steps: [
      { icon: "plus", title: "Create a Task", desc: "Add a title, category (study, assignment, exam, etc.), and priority" },
      { icon: "calendar", title: "Set Due Dates", desc: "Add deadlines to keep track of when things are due" },
      { icon: "check", title: "Mark Complete", desc: "Check off tasks as you finish them" },
      { icon: "filter", title: "Filter & Organize", desc: "Filter by category, priority, or status" },
    ],
    tips: [
      "Use categories to separate coursework from personal tasks",
      "Tackle high-priority tasks first thing in the day",
    ],
  },
  courses: {
    toolId: "courses",
    title: "Course Progress",
    subtitle: "Track topic-by-topic progress through your courses",
    accentColor: "bg-teal",
    steps: [
      { icon: "book", title: "Add a Course", desc: "Enter the course code, name, and credit units" },
      { icon: "list", title: "List Topics", desc: "Add all topics or chapters covered in the course" },
      { icon: "check", title: "Check Topics Off", desc: "Mark topics as done when you've studied them" },
      { icon: "chart", title: "See Progress", desc: "View your completion percentage for each course" },
    ],
    tips: [
      "Add topics from your course outline at the start of the semester",
      "Different colors help you visually distinguish courses at a glance",
    ],
  },
  flashcards: {
    toolId: "flashcards",
    title: "Flashcards (SM-2)",
    subtitle: "Study with spaced repetition for long-term retention",
    accentColor: "bg-sunny",
    steps: [
      { icon: "cube", title: "Create a Deck", desc: "Organize flashcards by subject or topic" },
      { icon: "plus", title: "Add Cards", desc: "Write a question on the front and answer on the back" },
      { icon: "bulb", title: "Study Mode", desc: "Cards appear based on the SM-2 spaced repetition schedule" },
      { icon: "star", title: "Rate Recall", desc: "After each card, rate how well you remembered (0-5)" },
    ],
    tips: [
      "SM-2 spaces out reviews — cards you know well appear less often",
      "Study a little every day rather than cramming before exams",
      "Keep cards simple — one concept per card works best",
    ],
  },
  ...ALL_PAGE_HELP,
};

function resolveAccentHex(accentClass: string): string {
  const lower = accentClass.toLowerCase();
  if (lower.includes("coral") || lower.includes("crimson")) return "#F02B42";
  if (lower.includes("teal")) return "#3EA898";
  if (lower.includes("lavender")) return "#8E74D1";
  if (lower.includes("sunny") || lower.includes("amber") || lower.includes("yellow")) return "#E0B434";
  if (lower.includes("lime")) return "#84CC3D";
  return "#F02B42";
}

/* ─── Help trigger button ───────────────────────────────────── */
export function HelpButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="h-9 w-9 border border-white/15 bg-white/[0.04] inline-flex items-center justify-center text-white/70 hover:text-white hover:border-white transition-colors cursor-pointer"
      aria-label="Open guide"
      title="Guide"
    >
      <HelpCircle className="h-4 w-4" />
    </button>
  );
}

/* ─── Help modal component (sharp 0px obsidian) ─────────────── */
interface ToolHelpModalProps {
  toolId: string;
  isOpen: boolean;
  onClose: () => void;
}

export function ToolHelpModal({ toolId, isOpen, onClose }: ToolHelpModalProps) {
  const content = TOOL_HELP[toolId];
  const sessionKey = `${toolId}:${isOpen}`;
  const [stepState, setStepState] = useState<{ key: string; index: number }>({
    key: sessionKey,
    index: 0,
  });

  const currentStepIndex = stepState.key === sessionKey ? stepState.index : 0;
  const setCurrentStepIndex = (next: number | ((prev: number) => number)) => {
    setStepState((prev) => {
      const base = prev.key === sessionKey ? prev.index : 0;
      const index = typeof next === "function" ? next(base) : next;
      return { key: sessionKey, index };
    });
  };

  const hasTips = Boolean(content?.tips && content.tips.length > 0);
  const totalSteps = content ? content.steps.length + (hasTips ? 1 : 0) : 0;
  const isTipsStep = content ? currentStepIndex === content.steps.length : false;

  useScrollLock(Boolean(content && isOpen));

  useEffect(() => {
    if (!isOpen || !content) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") {
        setStepState((prev) => {
          const base = prev.key === sessionKey ? prev.index : 0;
          return { key: sessionKey, index: base < totalSteps - 1 ? base + 1 : base };
        });
      } else if (e.key === "ArrowLeft") {
        setStepState((prev) => {
          const base = prev.key === sessionKey ? prev.index : 0;
          return { key: sessionKey, index: base > 0 ? base - 1 : base };
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, content, onClose, totalSteps, sessionKey]);

  if (!content || !isOpen || typeof document === "undefined") return null;

  const accent = resolveAccentHex(content.accentColor);
  const activeStep = !isTipsStep ? content.steps[currentStepIndex] : null;

  const handleNext = () => {
    if (currentStepIndex < totalSteps - 1) setCurrentStepIndex((prev) => prev + 1);
    else onClose();
  };

  const handlePrev = () => {
    if (currentStepIndex > 0) setCurrentStepIndex((prev) => prev - 1);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${content.title} guide`}
        data-lenis-prevent
        className="relative w-full max-w-lg bg-[#141418] text-white border border-white/15 shadow-[0_32px_90px_rgba(0,0,0,0.85)] overflow-hidden flex flex-col"
        style={{ borderTopWidth: 2, borderTopColor: accent }}
      >
        {/* Header */}
        <div className="px-6 py-5 border-b border-dashed border-white/15 bg-[#101014] flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div
              className="font-mono text-[9.5px] font-bold uppercase tracking-[0.18em] mb-1"
              style={{ color: accent }}
            >
              {isTipsStep
                ? "GUIDE · PRO TIPS"
                : `GUIDE · STEP ${currentStepIndex + 1} OF ${content.steps.length}`}
            </div>
            <h2 className="font-display !font-medium text-xl tracking-[-0.02em] text-white truncate">
              {content.title}
            </h2>
            <p className="text-xs text-white/55 mt-1">{content.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guide"
            className="h-8 w-8 shrink-0 border border-white/15 bg-white/[0.04] inline-flex items-center justify-center text-white/70 hover:border-[#F02B42] hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content Pane */}
        <div className="px-6 py-7 min-h-[220px] max-h-[55vh] overflow-y-auto minimal-scroll flex flex-col justify-center">
          {activeStep ? (
            <div
              key={`step-${currentStepIndex}`}
              className="flex flex-col items-center text-center gap-4"
            >
              <div
                className="h-14 w-14 border bg-white/[0.04] flex items-center justify-center"
                style={{ borderColor: `${accent}66`, color: accent }}
              >
                <svg
                  className="h-6 w-6"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.6}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  {STEP_ICONS[activeStep.icon] ?? <circle cx="12" cy="12" r="4" />}
                </svg>
              </div>
              <div className="space-y-1.5 max-w-sm">
                <h3 className="font-display !font-medium text-lg text-white">
                  {activeStep.title}
                </h3>
                <p className="text-sm text-white/65 leading-relaxed">
                  {activeStep.desc}
                </p>
              </div>
            </div>
          ) : (
            <div key="tips" className="space-y-3">
              <div className="flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white/55">
                <Lightbulb className="h-3.5 w-3.5" style={{ color: accent }} />
                <span>Quick Tips</span>
              </div>
              <div className="space-y-2">
                {content.tips?.map((tip, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-2.5 border border-white/10 bg-[#0B0B0E] px-3.5 py-2.5 text-sm text-white/80"
                  >
                    <CheckCircle2
                      className="h-4 w-4 shrink-0 mt-0.5"
                      style={{ color: accent }}
                    />
                    <span className="leading-snug">{tip}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer with clickable step bars */}
        <div className="px-6 py-4 border-t border-dashed border-white/15 bg-[#101014] flex items-center justify-between gap-4">
          <div className="flex items-center gap-1.5">
            {Array.from({ length: totalSteps }).map((_, idx) => {
              const active = idx === currentStepIndex;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setCurrentStepIndex(idx)}
                  aria-label={`Jump to step ${idx + 1}`}
                  className="h-1.5 transition-all cursor-pointer"
                  style={{
                    width: active ? 24 : 10,
                    backgroundColor: active ? accent : "rgba(255,255,255,0.18)",
                  }}
                />
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            {currentStepIndex > 0 && (
              <button
                type="button"
                onClick={handlePrev}
                className="inline-flex items-center gap-1 px-3 py-2 border border-white/15 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-white/75 hover:border-white hover:text-white transition-colors cursor-pointer"
              >
                <ArrowLeft className="h-3 w-3" />
                <span>Back</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-white text-[#070707] font-mono text-[10px] font-bold uppercase tracking-[0.12em] hover:bg-[#F02B42] hover:text-white transition-colors cursor-pointer"
            >
              <span>{currentStepIndex === totalSteps - 1 ? "Got It" : "Next"}</span>
              {currentStepIndex < totalSteps - 1 && <ArrowRight className="h-3 w-3" />}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/* ─── Hook for one-time-ever help (synced across devices) ───── */

export function useToolHelp(toolId: string) {
  const { userProfile, loading, markGuideSeen } = useAuth();
  const [showHelp, setShowHelp] = useState(false);

  const userKey = userProfile?.id ?? "anon";
  const storageKey = `iesa-help-seen-v2-${userKey}-${toolId}`;
  const legacyKey = `iesa-help-seen-${toolId}`;
  const serverSeen = Boolean(userProfile?.seenGuides?.includes(toolId));

  useEffect(() => {
    if (loading) return;

    try {
      // Already recorded on the user's account — never auto-open again on any device
      if (serverSeen) {
        try {
          localStorage.setItem(storageKey, "1");
        } catch {
          // ignore
        }
        return;
      }

      const localSeen = localStorage.getItem(storageKey) || localStorage.getItem(legacyKey);
      if (localSeen) {
        // Silently sync legacy localStorage flag to the backend so other devices honor it too
        try {
          localStorage.setItem(storageKey, "1");
        } catch {
          // ignore
        }
        if (userProfile?.id) {
          void markGuideSeen(toolId);
        }
        return;
      }

      const timeout = setTimeout(() => {
        setShowHelp(true);
        try {
          localStorage.setItem(storageKey, "1");
        } catch {
          // ignore
        }
        if (userProfile?.id) {
          void markGuideSeen(toolId);
        }
      }, 600);

      return () => clearTimeout(timeout);
    } catch {
      // localStorage not available
    }
  }, [loading, serverSeen, storageKey, legacyKey, toolId, userProfile?.id, markGuideSeen]);

  const openHelp = () => setShowHelp(true);
  const closeHelp = () => setShowHelp(false);

  return { showHelp, openHelp, closeHelp };
}
