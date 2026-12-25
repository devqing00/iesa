"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useAuth } from "@/context/AuthContext";
import { usePermissions } from "@/context/PermissionsContext";
import Link from "next/link";
import Image from "next/image";
import { toast } from "sonner";
import {
  getMyTimpInfo,
  applyAsMentor,
  updateMyTimpApplication,
  withdrawMyTimpApplication,
  submitTimpFeedback,
  getPairFeedback,
} from "@/lib/api";
import type { MyTimpInfo, MentorshipPair, TimpFeedback } from "@/lib/api";
import { resolveProfileImageUrl } from "@/lib/profileImage";
import { openChatDock } from "@/components/dashboard/FloatingMessagesWidget";
import { Modal } from "@/components/ui/Modal";
import { GearSpinner } from "@/components/ui/GearSpinner";
import {
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
} from "@/components/landing/MotionPrimitives";
import { TextReveal } from "@/components/landing/TextReveal";
import {
  TACTILE_DARK,
  TACTILE_LIGHT,
  TACTILE_LAVENDER,
  TACTILE_LIME,
  TACTILE_CRIMSON,
} from "@/components/student/StudentPrimitives";

/* ─── Signal Palette & Constants ─────────────────────────── */

const SIGNAL = {
  crimson: "#F02B42",
  teal: "#3EA898",
  lavender: "#8E74D1",
  sunny: "#E0B434",
  lime: "#84CC3D",
  obsidian: "#070707",
} as const;

const INPUT_CLS =
  "w-full bg-white border-2 border-[#070707] px-3.5 py-2.5 text-sm font-medium text-[#070707] placeholder:text-black/40 focus:outline-none focus:border-[#F02B42] transition-colors";

const BTN_PRIMARY_CLS =
  `${TACTILE_DARK} px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-wider disabled:opacity-40 disabled:cursor-not-allowed disabled:pointer-events-none`;

const BTN_SECONDARY_CLS =
  `${TACTILE_LIGHT} px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-wider disabled:opacity-40 disabled:cursor-not-allowed disabled:pointer-events-none`;

const APP_STATUS_BADGE: Record<string, { label: string; bg: string; color: string }> = {
  pending: { label: "Pending Review", bg: SIGNAL.sunny, color: SIGNAL.obsidian },
  approved: { label: "Approved", bg: SIGNAL.lime, color: SIGNAL.obsidian },
  rejected: { label: "Not Selected", bg: SIGNAL.crimson, color: "#FFFFFF" },
  withdrawn: { label: "Withdrawn", bg: "#E5E5E5", color: SIGNAL.obsidian },
};

const PAIR_STATUS_BADGE: Record<string, { label: string; bg: string; color: string }> = {
  active: { label: "Active", bg: SIGNAL.teal, color: SIGNAL.obsidian },
  completed: { label: "Completed", bg: SIGNAL.lavender, color: "#FFFFFF" },
  paused: { label: "Paused", bg: SIGNAL.sunny, color: SIGNAL.obsidian },
  dissolved: { label: "Ended", bg: "#E5E5E5", color: SIGNAL.obsidian },
};

/* ─── Helpers ────────────────────────────────────────────── */

function formatDate(d: string) {
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" });
}

function Stars({ rating }: { rating: number }) {
  return (
    <div className="flex gap-0.5" role="img" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((s) => (
        <svg
          key={s}
          aria-hidden="true"
          className="w-3.5 h-3.5"
          style={{ color: s <= rating ? SIGNAL.sunny : "#D4D4D4" }}
          viewBox="0 0 24 24"
          fill="currentColor"
        >
          <path d="M12 0l1.5 7.5L21 9l-7.5 1.5L12 18l-1.5-7.5L3 9l7.5-1.5z" />
        </svg>
      ))}
    </div>
  );
}

function formatLevel(level?: string | number | null): string | null {
  if (level === null || level === undefined) return null;
  if (typeof level === "number") return `${level}L`;
  const trimmed = level.trim();
  if (!trimmed) return null;
  return /^\d+$/.test(trimmed) ? `${trimmed}L` : trimmed.toUpperCase();
}

function buildWhatsAppHref(phone?: string | null): string | null {
  if (!phone) return null;
  const digits = String(phone).replace(/\D/g, "");
  if (!digits) return null;
  const normalized =
    digits.startsWith("0") && digits.length === 11 ? `234${digits.slice(1)}` : digits;
  return `https://wa.me/${normalized}`;
}

function getInitials(name: string): string {
  return name
    .split(" ")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function parseSkills(skills: unknown): string[] {
  if (Array.isArray(skills)) {
    return skills.filter((s): s is string => typeof s === "string" && s.trim().length > 0);
  }
  if (typeof skills === "string" && skills.trim().length > 0) {
    return skills
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function getCheckInCadence(pair: MentorshipPair): { label: string; isDue: boolean } | null {
  if (pair.status !== "active") return null;
  const now = Date.now();
  if (pair.lastFeedbackAt) {
    const then = new Date(pair.lastFeedbackAt).getTime();
    if (!Number.isNaN(then)) {
      const days = Math.floor((now - then) / 86_400_000);
      if (days <= 0) return { label: "Checked in today", isDue: false };
      if (days >= 10) return { label: `Check-in due (${days}d ago)`, isDue: true };
      return { label: `Last check-in ${days}d ago`, isDue: false };
    }
  }
  const created = new Date(pair.createdAt).getTime();
  if (!Number.isNaN(created)) {
    const days = Math.floor((now - created) / 86_400_000);
    if (days >= 7) return { label: "First check-in due", isDue: true };
  }
  return null;
}

/* ─── Journey Progress ───────────────────────────────────── */

type JourneyStep = { label: string; desc: string };

const MENTOR_STEPS: JourneyStep[] = [
  { label: "Applied", desc: "Submitted" },
  { label: "Approved", desc: "Verified" },
  { label: "Paired", desc: "Matched" },
  { label: "Check-in", desc: "First log" },
  { label: "Mentoring", desc: "Active" },
];

const MENTEE_STEPS: JourneyStep[] = [
  { label: "Enrolled", desc: "Joined" },
  { label: "Paired", desc: "Matched" },
  { label: "Check-in", desc: "First log" },
  { label: "Growing", desc: "In progress" },
];

function computeJourneyStep(info: MyTimpInfo): number {
  const totalFb = info.pairs.reduce((s, p) => s + (p.feedbackCount || 0), 0);
  if (info.application) {
    if (totalFb >= 1 && info.pairs.some((p) => p.status === "active")) return 4;
    if (totalFb >= 1) return 3;
    if (info.pairs.length > 0) return 2;
    if (info.application.status === "approved") return 1;
    return 0;
  }
  if (totalFb >= 3) return 3;
  if (totalFb >= 1) return 2;
  if (info.pairs.length > 0) return 1;
  return 0;
}

function getPairMilestones(pair: MentorshipPair): { label: string; bg: string; color: string }[] {
  const m: { label: string; bg: string; color: string }[] = [];
  const count = pair.feedbackCount || 0;
  if (count >= 1) m.push({ label: "First Check-in", bg: SIGNAL.teal, color: SIGNAL.obsidian });
  if (count >= 3) m.push({ label: "Consistent", bg: SIGNAL.lime, color: SIGNAL.obsidian });
  if (count >= 5) m.push({ label: "Dedicated", bg: SIGNAL.sunny, color: SIGNAL.obsidian });
  if (pair.status === "completed")
    m.push({ label: "Completed", bg: SIGNAL.lavender, color: "#FFFFFF" });
  return m;
}

/* ─── Component ──────────────────────────────────────────── */

export default function TimpPage() {
  const { user } = useAuth();
  const { hasPermission, loading: permissionsLoading } = usePermissions();

  const [info, setInfo] = useState<MyTimpInfo | null>(null);
  const [loading, setLoading] = useState(true);

  // Mentor application form
  const [showApply, setShowApply] = useState(false);
  const [applyForm, setApplyForm] = useState({
    motivation: "",
    skills: "",
    availability: "",
    maxMentees: 2,
  });
  const [submitting, setSubmitting] = useState(false);

  // Feedback modal
  const [feedbackPair, setFeedbackPair] = useState<MentorshipPair | null>(null);
  const [feedbackForm, setFeedbackForm] = useState({
    rating: 4,
    notes: "",
    concerns: "",
    topicsCovered: "",
  });
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  // Feedback history (scoped by pairId to prevent cross-pair race conditions)
  const [viewFeedback, setViewFeedback] = useState<string | null>(null);
  const [loadingFeedback, setLoadingFeedback] = useState(false);
  const [feedbackHistory, setFeedbackHistory] = useState<TimpFeedback[]>([]);
  const activeFeedbackPairRef = useRef<string | null>(null);

  // Pending application edit / withdraw modals
  const [editingApp, setEditingApp] = useState(false);
  const [savingAppEdit, setSavingAppEdit] = useState(false);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);

  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchInfo = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      const data = await getMyTimpInfo();
      if (mountedRef.current) setInfo(data);
    } catch {
      if (mountedRef.current) {
        setInfo((prev) =>
          prev ?? {
            application: null,
            pairs: [],
            isMentor: false,
            isMentee: false,
            formOpen: false,
            userLevel: null,
          },
        );
      }
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) void fetchInfo();
  }, [user, fetchInfo]);

  /* Visibility-aware silent background sync (45s when tab is active) */
  useEffect(() => {
    if (!user || loading) return;
    const tick = () => {
      if (document.visibilityState === "visible") void fetchInfo();
    };
    const interval = window.setInterval(tick, 45_000);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [user, loading, fetchInfo]);

  const isApplyValid =
    applyForm.motivation.trim().length >= 20 &&
    applyForm.skills.trim().length > 0 &&
    applyForm.availability.trim().length > 0;

  const isFeedbackValid = feedbackForm.notes.trim().length >= 10;

  const totalFeedback = useMemo(
    () => (info?.pairs ?? []).reduce((acc, p) => acc + (p.feedbackCount || 0), 0),
    [info],
  );

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isApplyValid || submitting) return;
    setSubmitting(true);
    try {
      const result = await applyAsMentor({
        ...applyForm,
        motivation: applyForm.motivation.trim(),
        skills: applyForm.skills.trim(),
        availability: applyForm.availability.trim(),
      });
      if (result.alreadyApplied || result.reason === "already_applied") {
        toast.info("You already have an active TIMP mentor application for this session.");
      } else {
        toast.success("Mentor application submitted!");
      }
      setShowApply(false);
      await fetchInfo();
    } catch {
      toast.error("Failed to submit application");
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isApplyValid || savingAppEdit) return;
    setSavingAppEdit(true);
    try {
      await updateMyTimpApplication({
        ...applyForm,
        motivation: applyForm.motivation.trim(),
        skills: applyForm.skills.trim(),
        availability: applyForm.availability.trim(),
      });
      toast.success("Application updated!");
      setEditingApp(false);
      await fetchInfo();
    } catch {
      toast.error("Failed to update application");
    } finally {
      setSavingAppEdit(false);
    }
  };

  const handleWithdrawApplication = async () => {
    if (withdrawing) return;
    setWithdrawing(true);
    try {
      await withdrawMyTimpApplication();
      toast.success("Application withdrawn");
      setConfirmWithdraw(false);
      await fetchInfo();
    } catch {
      toast.error("Failed to withdraw application");
    } finally {
      setWithdrawing(false);
    }
  };

  const handleFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedbackPair || !isFeedbackValid || submittingFeedback) return;
    setSubmittingFeedback(true);
    try {
      await submitTimpFeedback(feedbackPair.id, {
        rating: feedbackForm.rating,
        notes: feedbackForm.notes.trim(),
        concerns: feedbackForm.concerns.trim() || undefined,
        topicsCovered: feedbackForm.topicsCovered
          ? feedbackForm.topicsCovered
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
          : undefined,
      });
      toast.success("Check-in logged!");
      const submittedPairId = feedbackPair.id;
      setFeedbackPair(null);
      setFeedbackForm({ rating: 4, notes: "", concerns: "", topicsCovered: "" });
      await fetchInfo();
      if (viewFeedback === submittedPairId) {
        const fb = await getPairFeedback(submittedPairId);
        if (activeFeedbackPairRef.current === submittedPairId) setFeedbackHistory(fb);
      }
    } catch {
      toast.error("Failed to submit feedback");
    } finally {
      setSubmittingFeedback(false);
    }
  };

  const loadFeedbackHistory = async (pairId: string) => {
    if (viewFeedback === pairId) {
      activeFeedbackPairRef.current = null;
      setViewFeedback(null);
      return;
    }
    activeFeedbackPairRef.current = pairId;
    setViewFeedback(pairId);
    setLoadingFeedback(true);
    try {
      const fb = await getPairFeedback(pairId);
      if (activeFeedbackPairRef.current === pairId) setFeedbackHistory(fb);
    } catch {
      if (activeFeedbackPairRef.current === pairId) {
        toast.error("Failed to load feedback history");
        setViewFeedback(null);
      }
    } finally {
      if (activeFeedbackPairRef.current === pairId) setLoadingFeedback(false);
    }
  };

  if (permissionsLoading || loading) {
    return (
      <main id="main-content" className="min-h-screen bg-[#F2F2F2] flex flex-col items-center justify-center gap-4 p-6">
        <GearSpinner size={68} className="text-[#070707]" accentColor="#3EA898" label="Loading TIMP" />
        <span className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-black/60">
          Loading TIMP…
        </span>
      </main>
    );
  }

  const hasApplication = info?.application != null;
  const isApproved = info?.application?.status === "approved";
  const formOpen = info?.formOpen ?? false;
  const userLevel = info?.userLevel ?? null;
  const numericUserLevel =
    typeof userLevel === "number"
      ? userLevel
      : typeof userLevel === "string"
        ? parseInt(userLevel.replace(/l/gi, "").trim(), 10)
        : NaN;
  const is100L = Number.isFinite(numericUserLevel) && numericUserLevel < 200;

  const showJourney = info != null && (hasApplication || info.pairs.length > 0);
  const journeySteps = hasApplication ? MENTOR_STEPS : MENTEE_STEPS;
  const currentStep = info ? computeJourneyStep(info) : -1;

  const roleSummary = isApproved
    ? "Mentor"
    : info?.isMentee
      ? "Mentee"
      : is100L
        ? "100L"
        : hasApplication
          ? "Applied"
          : "Member";

  const statusSummary = hasApplication
    ? (APP_STATUS_BADGE[info!.application!.status]?.label ?? info!.application!.status)
    : is100L
      ? "Auto-Match"
      : formOpen
        ? "Open"
        : "Closed";

  return (
    <main id="main-content" className="min-h-screen bg-[#F2F2F2] text-[#070707]">
      {/* ═══ FULL-VIEWPORT HERO + 4-TILE SIGNAL STRIP ═══ */}
      <div className="flex flex-col min-h-[calc(100svh-44px)]">
        <section className="relative flex-1 flex flex-col justify-center bg-[#070707] text-white border-b border-white/[0.12] overflow-x-clip">
          <HeroToroidalVortexCanvas variant="hero" />
          <FilmGrainOverlay opacity={0.48} />
          <LinedGrid dark withTicks />

          <div className="relative z-10 mx-auto w-full max-w-[1440px] px-4 sm:px-8 lg:px-10 py-14 sm:py-20">
            <div className="max-w-3xl mx-auto flex flex-col items-center text-center space-y-4">
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/45">
                The IESA Mentoring Project
              </span>

              <TextReveal
                as="h1"
                trigger="onAppear"
                duration={140}
                pause={0}
                delay={0}
                text="TIMP."
                revealColor="#3EA898"
                revealColor2="#FFFFFF"
                beforeColor="rgba(255,255,255,0.14)"
                afterColor="#FFFFFF"
                className="font-display font-normal tracking-[-0.035em] text-4xl sm:text-5xl lg:text-6xl leading-[1.02] text-white"
              />

              <p className="text-sm sm:text-base text-white/65 max-w-lg leading-relaxed">
                Pair with senior students or guide newcomers through academics, career prep, and campus life.
              </p>

              <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
                {!hasApplication && !is100L && formOpen && (
                  <button
                    onClick={() => {
                      setShowApply(true);
                      document.getElementById("timp-apply")?.scrollIntoView({ behavior: "smooth" });
                    }}
                    className="bg-[#F02B42] text-white border-2 border-[#F02B42] px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-wider hover:bg-white hover:text-[#070707] hover:border-white transition-colors"
                  >
                    Apply as Mentor
                  </button>
                )}
                {hasPermission("timp:manage") && (
                  <Link
                    href="/dashboard/timp/manage"
                    className="border border-white/35 bg-black/50 backdrop-blur-sm px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-white hover:bg-white hover:text-[#070707] transition-colors"
                  >
                    Manage TIMP →
                  </Link>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Full-width 4-tile signal strip */}
        <div className="w-full grid grid-cols-2 lg:grid-cols-4 border-b-2 border-[#070707]">
          <div
            style={{ backgroundColor: SIGNAL.teal, color: SIGNAL.obsidian }}
            className="px-5 sm:px-7 py-5 sm:py-6 border-r border-b lg:border-b-0 border-[#070707]/25"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-75">
              Your Role
            </p>
            <p className="font-display font-bold text-2xl sm:text-3xl mt-1 leading-none">
              {roleSummary}
            </p>
          </div>

          <div
            style={{ backgroundColor: SIGNAL.lavender, color: "#FFFFFF" }}
            className="px-5 sm:px-7 py-5 sm:py-6 lg:border-r border-b lg:border-b-0 border-[#070707]/25"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-85">
              Active Pairs
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {info?.pairs.length ?? 0}
            </p>
          </div>

          <div
            style={{ backgroundColor: SIGNAL.sunny, color: SIGNAL.obsidian }}
            className="px-5 sm:px-7 py-5 sm:py-6 border-r border-[#070707]/25"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-75">
              Check-ins Logged
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {totalFeedback}
            </p>
          </div>

          <div
            style={{ backgroundColor: SIGNAL.crimson, color: "#FFFFFF" }}
            className="px-5 sm:px-7 py-5 sm:py-6"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-85">
              Applications
            </p>
            <p className="font-display font-bold text-2xl sm:text-3xl mt-1 leading-none">
              {statusSummary}
            </p>
          </div>
        </div>
      </div>

      {/* ═══ MAIN WORKSPACE (REFINED BENTO BODY) ═══ */}
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
        {/* Top Row: Journey + Application Status side-by-side on desktop */}
        {(showJourney || hasApplication) && (
          <div
            className={`grid grid-cols-1 gap-5 ${
              showJourney && hasApplication ? "lg:grid-cols-12" : ""
            }`}
          >
            {showJourney && (
              <section
                className={`bg-white border-2 border-[#070707] border-t-4 border-t-[#84CC3D] p-5 sm:p-6 ${
                  hasApplication ? "lg:col-span-7" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-5">
                  <h2 className="font-display font-bold text-lg text-[#070707]">Progress</h2>
                  <span className="font-mono text-[10px] font-bold uppercase text-black/50">
                    Step {Math.max(1, currentStep + 1)} of {journeySteps.length}
                  </span>
                </div>
                <div
                  className="flex items-start gap-2 overflow-x-auto pb-1 sm:overflow-visible sm:pb-0 no-scrollbar"
                  role="list"
                  aria-label="TIMP progress steps"
                >
                  {journeySteps.map((step, i) => {
                    const done = i <= currentStep;
                    const isCurrent = i === currentStep;
                    return (
                      <div
                        key={step.label}
                        className={`flex items-center ${
                          i < journeySteps.length - 1 ? "flex-1" : ""
                        }`}
                        role="listitem"
                      >
                        <div className="flex flex-col items-center text-center min-w-14">
                          <div
                            className="w-8 h-8 border-2 flex items-center justify-center font-mono text-xs font-bold"
                            style={{
                              backgroundColor: done ? SIGNAL.lime : "#F2F2F2",
                              borderColor: done || isCurrent ? SIGNAL.obsidian : "#D4D4D4",
                              color: SIGNAL.obsidian,
                              boxShadow: isCurrent ? `0 0 0 2px ${SIGNAL.obsidian}` : undefined,
                            }}
                          >
                            {done ? "✓" : i + 1}
                          </div>
                          <span
                            className={`font-mono text-[10px] font-bold uppercase mt-1.5 leading-tight ${
                              done ? "text-[#070707]" : "text-black/45"
                            }`}
                          >
                            {step.label}
                          </span>
                          <span className="text-[10px] text-black/45 hidden sm:block leading-tight">
                            {step.desc}
                          </span>
                        </div>
                        {i < journeySteps.length - 1 && (
                          <div
                            className="flex-1 h-1 mx-1 min-w-3 -mt-5"
                            style={{ backgroundColor: i < currentStep ? SIGNAL.lime : "#E5E5E5" }}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {hasApplication && (
              <section
                className={`bg-white border-2 border-[#070707] border-t-4 border-t-[#8E74D1] p-5 sm:p-6 flex flex-col justify-between gap-3 ${
                  showJourney ? "lg:col-span-5" : ""
                }`}
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display font-bold text-lg text-[#070707]">
                      Mentor Application
                    </h2>
                    <span
                      className="font-mono text-[10px] font-bold uppercase px-2.5 py-1"
                      style={{
                        backgroundColor:
                          APP_STATUS_BADGE[info!.application!.status]?.bg ?? "#E5E5E5",
                        color:
                          APP_STATUS_BADGE[info!.application!.status]?.color ?? SIGNAL.obsidian,
                      }}
                    >
                      {APP_STATUS_BADGE[info!.application!.status]?.label ??
                        info!.application!.status}
                    </span>
                  </div>
                  <p className="font-mono text-[10px] uppercase tracking-wider text-black/50">
                    Submitted {formatDate(info!.application!.createdAt)}
                  </p>
                  {info!.application!.feedback && (
                    <p className="text-sm text-black/75 bg-[#F2F2F2] border-l-4 border-[#070707] p-3 italic">
                      {info!.application!.feedback}
                    </p>
                  )}
                </div>
                {info!.application!.status === "pending" && (
                  <div className="flex flex-wrap gap-1 pt-3 border-t border-black/10">
                    <button
                      type="button"
                      onClick={() => {
                        setApplyForm({
                          motivation: info!.application!.motivation || "",
                          skills: info!.application!.skills || "",
                          availability: info!.application!.availability || "",
                          maxMentees: info!.application!.maxMentees || 2,
                        });
                        setEditingApp(true);
                      }}
                      className={`${BTN_SECONDARY_CLS} nd-tactile-join-left`}
                    >
                      Edit Application
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmWithdraw(true)}
                      className={`${TACTILE_CRIMSON} nd-tactile-join-right px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-wider`}
                    >
                      Withdraw
                    </button>
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        {/* Apply / 100L / Closed */}
        {!hasApplication && (
          <section
            id="timp-apply"
            className="bg-white border-2 border-[#070707] p-6 sm:p-8"
            style={{
              borderTopWidth: 4,
              borderTopColor: is100L ? SIGNAL.lavender : formOpen ? SIGNAL.lime : SIGNAL.crimson,
            }}
          >
            {is100L ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <span
                    className="inline-block font-mono text-[10px] font-bold uppercase px-2 py-0.5 text-white"
                    style={{ backgroundColor: SIGNAL.lavender }}
                  >
                    100L Mentee
                  </span>
                  <h2 className="font-display font-bold text-xl text-[#070707]">
                    You&apos;ll be matched automatically
                  </h2>
                  <p className="text-sm text-black/60 max-w-xl">
                    The TIMP lead pairs every 100-level student with an experienced mentor. Once matched, your mentor card appears right here.
                  </p>
                </div>
              </div>
            ) : !formOpen ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <span
                    className="inline-block font-mono text-[10px] font-bold uppercase px-2 py-0.5 text-white"
                    style={{ backgroundColor: SIGNAL.crimson }}
                  >
                    Closed
                  </span>
                  <h2 className="font-display font-bold text-xl text-[#070707]">
                    Mentor applications are closed
                  </h2>
                  <p className="text-sm text-black/60 max-w-xl">
                    Check back next intake or wait to be matched with a mentor.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display font-bold text-xl text-[#070707]">
                      Become a Mentor
                    </h2>
                    <p className="text-sm text-black/60">
                      Guide junior students through courses, projects, and campus life.
                    </p>
                  </div>
                  {!showApply && (
                    <button onClick={() => setShowApply(true)} className={BTN_PRIMARY_CLS}>
                      Apply Now
                    </button>
                  )}
                </div>

                {showApply && (
                  <form onSubmit={handleApply} className="space-y-4 pt-4 border-t border-black/10">
                    <div className="space-y-1.5">
                      <label className="font-mono text-[11px] font-bold uppercase text-black/70">
                        Why do you want to be a mentor? * (min 20 chars)
                      </label>
                      <textarea
                        required
                        minLength={20}
                        maxLength={1000}
                        rows={4}
                        value={applyForm.motivation}
                        onChange={(e) => setApplyForm({ ...applyForm, motivation: e.target.value })}
                        placeholder="Share what you can help junior students navigate…"
                        className={`${INPUT_CLS} resize-none`}
                      />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div className="space-y-1.5 md:col-span-1">
                        <label className="font-mono text-[11px] font-bold uppercase text-black/70">
                          Skills & Expertise *
                        </label>
                        <input
                          required
                          value={applyForm.skills}
                          onChange={(e) => setApplyForm({ ...applyForm, skills: e.target.value })}
                          placeholder="e.g. Python, MATLAB"
                          className={INPUT_CLS}
                        />
                      </div>
                      <div className="space-y-1.5 md:col-span-1">
                        <label className="font-mono text-[11px] font-bold uppercase text-black/70">
                          Availability *
                        </label>
                        <input
                          required
                          value={applyForm.availability}
                          onChange={(e) =>
                            setApplyForm({ ...applyForm, availability: e.target.value })
                          }
                          placeholder="e.g. Weekdays after 4pm"
                          className={INPUT_CLS}
                        />
                      </div>
                      <div className="space-y-1.5 md:col-span-1">
                        <label className="font-mono text-[11px] font-bold uppercase text-black/70">
                          Max Mentees
                        </label>
                        <select
                          value={applyForm.maxMentees}
                          onChange={(e) =>
                            setApplyForm({ ...applyForm, maxMentees: Number(e.target.value) })
                          }
                          title="Maximum number of mentees"
                          className={INPUT_CLS}
                        >
                          {[1, 2, 3, 4, 5].map((n) => (
                            <option key={n} value={n}>
                              {n}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1 pt-1">
                      <button
                        type="button"
                        onClick={() => setShowApply(false)}
                        className={`${BTN_SECONDARY_CLS} nd-tactile-join-left`}
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={!isApplyValid || submitting}
                        className={`${BTN_PRIMARY_CLS} nd-tactile-join-right`}
                      >
                        {submitting ? "Submitting…" : "Submit Application"}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </section>
        )}

        {/* Mentorship Pairs — Clean 2-Column Bento Grid */}
        {info && info.pairs.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display font-bold text-xl sm:text-2xl text-[#070707]">
                {isApproved ? "My Mentees" : "My Mentorship"}
              </h2>
              <span className="font-mono text-[11px] uppercase text-black/50">
                {info.pairs.length} pair{info.pairs.length !== 1 ? "s" : ""}
              </span>
            </div>

            <div
              className={`grid grid-cols-1 gap-5 ${
                info.pairs.length > 1 ? "lg:grid-cols-2" : ""
              }`}
            >
              {info.pairs.map((pair) => {
                const isMentorForPair = pair.mentorId === user?.id;
                const otherName = isMentorForPair ? pair.menteeName : pair.mentorName;
                const otherUserId = isMentorForPair ? pair.menteeId : pair.mentorId;
                const otherRole = isMentorForPair ? "Mentee" : "Mentor";
                const partner = isMentorForPair ? pair.mentee : pair.mentor;
                const partnerName = partner?.name || otherName;
                const partnerLevel = formatLevel(partner?.level);
                const partnerEmail = partner?.email || null;
                const partnerPhone = partner?.phone || null;
                const partnerBio = partner?.bio || null;
                const partnerSkills = parseSkills(partner?.skills);
                const whatsappHref = buildWhatsAppHref(partnerPhone);
                const partnerAvatarUrl = resolveProfileImageUrl(partner);
                const partnerInitials = getInitials(partnerName);
                const statusBadge = PAIR_STATUS_BADGE[pair.status] ?? {
                  label: pair.status,
                  bg: "#E5E5E5",
                  color: SIGNAL.obsidian,
                };
                const milestones = getPairMilestones(pair);
                const cadence = getCheckInCadence(pair);

                return (
                  <article
                    key={pair.id}
                    className="bg-white border-2 border-[#070707] border-t-4 border-t-[#3EA898] flex flex-col justify-between"
                  >
                    {/* Card Top: Identity */}
                    <div className="p-5 sm:p-6 space-y-4">
                      <div className="flex items-start gap-3.5">
                        <div
                          className="w-14 h-14 shrink-0 border-2 border-[#070707] flex items-center justify-center overflow-hidden font-mono text-sm font-bold text-white"
                          style={{ backgroundColor: SIGNAL.lavender }}
                        >
                          {partnerAvatarUrl ? (
                            <Image
                              src={partnerAvatarUrl}
                              alt={partnerName}
                              width={56}
                              height={56}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            partnerInitials
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className="font-mono text-[9px] font-bold uppercase px-2 py-0.5"
                              style={{ backgroundColor: statusBadge.bg, color: statusBadge.color }}
                            >
                              {statusBadge.label}
                            </span>
                            <span className="font-mono text-[10px] font-bold uppercase text-black/50">
                              {otherRole}
                            </span>
                            {partnerLevel && (
                              <span
                                className="font-mono text-[9px] font-bold px-1.5 py-0.5"
                                style={{ backgroundColor: SIGNAL.lime, color: SIGNAL.obsidian }}
                              >
                                {partnerLevel}
                              </span>
                            )}
                          </div>
                          <h3 className="font-display font-bold text-xl text-[#070707] truncate">
                            {partnerName}
                          </h3>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <p className="font-mono text-[10px] uppercase text-black/45">
                              Since {formatDate(pair.createdAt)} · {pair.feedbackCount || 0} check-in
                              {(pair.feedbackCount || 0) !== 1 ? "s" : ""}
                            </p>
                            {cadence && (
                              <span
                                className="font-mono text-[9px] font-bold uppercase px-1.5 py-0.5"
                                style={{
                                  backgroundColor: cadence.isDue ? SIGNAL.sunny : "#F2F2F2",
                                  color: SIGNAL.obsidian,
                                }}
                              >
                                {cadence.label}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Contact & Bio */}
                      <div className="bg-[#F2F2F2] border border-[#070707]/15 p-3.5 space-y-1.5 text-xs text-black/70">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          <p className="break-all">
                            <span className="font-mono text-[10px] uppercase text-black/45 block">
                              Email
                            </span>
                            <span className="font-semibold text-[#070707]">
                              {partnerEmail || "—"}
                            </span>
                          </p>
                          <p>
                            <span className="font-mono text-[10px] uppercase text-black/45 block">
                              Phone
                            </span>
                            <span className="font-semibold text-[#070707]">
                              {partnerPhone || "—"}
                            </span>
                          </p>
                        </div>
                        {partnerBio && (
                          <p className="pt-1.5 border-t border-black/10 leading-relaxed line-clamp-2">
                            {partnerBio}
                          </p>
                        )}
                      </div>

                      {/* Skills & Milestones */}
                      {(partnerSkills.length > 0 || milestones.length > 0) && (
                        <div className="space-y-2">
                          {partnerSkills.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {partnerSkills.slice(0, 6).map((skill, idx) => (
                                <span
                                  key={`${skill}-${idx}`}
                                  className="font-mono text-[10px] font-bold px-2 py-0.5 bg-[#F2F2F2] border border-[#070707]/20 text-[#070707]"
                                >
                                  {skill}
                                </span>
                              ))}
                              {partnerSkills.length > 6 && (
                                <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 text-black/50">
                                  +{partnerSkills.length - 6}
                                </span>
                              )}
                            </div>
                          )}
                          {milestones.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {milestones.map((ms) => (
                                <span
                                  key={ms.label}
                                  className="font-mono text-[9px] font-bold uppercase px-2 py-0.5"
                                  style={{ backgroundColor: ms.bg, color: ms.color }}
                                >
                                  ★ {ms.label}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Card Action Bar */}
                    <div className="px-5 sm:px-6 py-3.5 bg-[#F2F2F2] border-t-2 border-[#070707] flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            openChatDock({ userId: otherUserId, userName: partnerName })
                          }
                          className={`${TACTILE_LAVENDER} ${
                            whatsappHref || partnerEmail ? "nd-tactile-join-left" : ""
                          } px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-wider`}
                        >
                          Open DM
                        </button>
                        {whatsappHref && (
                          <a
                            href={whatsappHref}
                            target="_blank"
                            rel="noreferrer"
                            className={`${TACTILE_LIME} ${
                              partnerEmail ? "nd-tactile-join-mid" : "nd-tactile-join-right"
                            } px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-wider`}
                          >
                            WhatsApp
                          </a>
                        )}
                        {partnerEmail && (
                          <a
                            href={`mailto:${partnerEmail}`}
                            className={`${BTN_SECONDARY_CLS} nd-tactile-join-right`}
                          >
                            Email
                          </a>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1">
                        {pair.status === "active" && (
                          <button
                            type="button"
                            onClick={() => {
                              setFeedbackPair(pair);
                              setFeedbackForm({
                                rating: 4,
                                notes: "",
                                concerns: "",
                                topicsCovered: "",
                              });
                            }}
                            className={`${BTN_PRIMARY_CLS} nd-tactile-join-left`}
                          >
                            Log Check-in
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void loadFeedbackHistory(pair.id)}
                          className={`${BTN_SECONDARY_CLS} ${
                            pair.status === "active" ? "nd-tactile-join-right" : ""
                          }`}
                        >
                          {viewFeedback === pair.id ? "Hide History" : "History"}
                        </button>
                      </div>
                    </div>

                    {/* Expandable Check-in History */}
                    {viewFeedback === pair.id && (
                      <div className="p-5 sm:p-6 bg-white border-t-2 border-[#070707] space-y-2.5">
                        <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-black/50">
                          Check-in History
                        </p>
                        {loadingFeedback ? (
                          <p className="text-xs text-black/55">Loading history…</p>
                        ) : feedbackHistory.length === 0 ? (
                          <p className="text-sm text-black/55">No check-ins submitted yet.</p>
                        ) : (
                          feedbackHistory.map((fb) => (
                            <div
                              key={fb.id}
                              className="bg-[#F2F2F2] border border-[#070707]/20 p-3.5 space-y-1.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-[11px] font-bold text-[#070707]">
                                    Week {fb.weekNumber}
                                  </span>
                                  <span
                                    className="font-mono text-[9px] font-bold uppercase px-1.5 py-0.5"
                                    style={{
                                      backgroundColor:
                                        fb.submitterRole === "mentor"
                                          ? SIGNAL.teal
                                          : SIGNAL.lavender,
                                      color:
                                        fb.submitterRole === "mentor"
                                          ? SIGNAL.obsidian
                                          : "#FFFFFF",
                                    }}
                                  >
                                    {fb.submitterName} · {fb.submitterRole}
                                  </span>
                                </div>
                                <Stars rating={fb.rating} />
                              </div>
                              <p className="text-sm text-[#070707]">{fb.notes}</p>
                              {fb.concerns && (
                                <p
                                  className="text-xs italic font-medium"
                                  style={{ color: SIGNAL.crimson }}
                                >
                                  Concern: {fb.concerns}
                                </p>
                              )}
                              {fb.topicsCovered && fb.topicsCovered.length > 0 && (
                                <div className="flex flex-wrap gap-1.5 pt-0.5">
                                  {fb.topicsCovered.map((t, i) => (
                                    <span
                                      key={i}
                                      className="font-mono text-[10px] font-bold px-2 py-0.5 bg-white border border-[#070707]/20"
                                    >
                                      {t}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {/* ─── FEEDBACK MODAL ──────────────────────────────────── */}
      <Modal
        isOpen={feedbackPair != null}
        onClose={() => setFeedbackPair(null)}
        title="Weekly Check-in Feedback"
        size="lg"
      >
        <form onSubmit={handleFeedback} className="space-y-4">
          <div className="space-y-1.5">
            <label className="font-mono text-[11px] font-bold uppercase text-black/70">
              Rating
            </label>
            <div className="flex gap-2">
              {[1, 2, 3, 4, 5].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setFeedbackForm({ ...feedbackForm, rating: r })}
                  className="w-10 h-10 border-2 border-[#070707] font-mono font-bold text-sm transition-colors"
                  style={{
                    backgroundColor: r <= feedbackForm.rating ? SIGNAL.sunny : "#FFFFFF",
                    color: SIGNAL.obsidian,
                  }}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="font-mono text-[11px] font-bold uppercase text-black/70">
              Notes * (min 10 chars)
            </label>
            <textarea
              required
              minLength={10}
              maxLength={1000}
              rows={3}
              value={feedbackForm.notes}
              onChange={(e) => setFeedbackForm({ ...feedbackForm, notes: e.target.value })}
              placeholder="How did the session go this week?"
              className={`${INPUT_CLS} resize-none`}
            />
          </div>

          <div className="space-y-1.5">
            <label className="font-mono text-[11px] font-bold uppercase text-black/70">
              Topics Covered (comma-separated)
            </label>
            <input
              value={feedbackForm.topicsCovered}
              onChange={(e) =>
                setFeedbackForm({ ...feedbackForm, topicsCovered: e.target.value })
              }
              placeholder="e.g. Python basics, CGPA calculation"
              className={INPUT_CLS}
            />
          </div>

          <div className="space-y-1.5">
            <label className="font-mono text-[11px] font-bold uppercase text-black/70">
              Concerns (optional)
            </label>
            <textarea
              rows={2}
              maxLength={500}
              value={feedbackForm.concerns}
              onChange={(e) => setFeedbackForm({ ...feedbackForm, concerns: e.target.value })}
              placeholder="Any issues or concerns?"
              className={`${INPUT_CLS} resize-none`}
            />
          </div>

          <div className="flex gap-1 pt-2">
            <button
              type="button"
              onClick={() => setFeedbackPair(null)}
              className={`${BTN_SECONDARY_CLS} nd-tactile-join-left flex-1`}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isFeedbackValid || submittingFeedback}
              className={`${BTN_PRIMARY_CLS} nd-tactile-join-right flex-1`}
            >
              {submittingFeedback ? "Submitting…" : "Submit Feedback"}
            </button>
          </div>
        </form>
      </Modal>

      {/* ─── EDIT APPLICATION MODAL ──────────────────────────── */}
      <Modal
        isOpen={editingApp}
        onClose={() => setEditingApp(false)}
        title="Edit Mentor Application"
        size="lg"
      >
        <form onSubmit={handleEditApplication} className="space-y-4">
          <div className="space-y-1.5">
            <label className="font-mono text-[11px] font-bold uppercase text-black/70">
              Motivation * (min 20 chars)
            </label>
            <textarea
              required
              minLength={20}
              maxLength={1000}
              rows={4}
              value={applyForm.motivation}
              onChange={(e) => setApplyForm({ ...applyForm, motivation: e.target.value })}
              className={`${INPUT_CLS} resize-none`}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="font-mono text-[11px] font-bold uppercase text-black/70">
                Skills *
              </label>
              <input
                required
                value={applyForm.skills}
                onChange={(e) => setApplyForm({ ...applyForm, skills: e.target.value })}
                className={INPUT_CLS}
              />
            </div>
            <div className="space-y-1.5">
              <label className="font-mono text-[11px] font-bold uppercase text-black/70">
                Availability *
              </label>
              <input
                required
                value={applyForm.availability}
                onChange={(e) => setApplyForm({ ...applyForm, availability: e.target.value })}
                className={INPUT_CLS}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="font-mono text-[11px] font-bold uppercase text-black/70">
              Max Mentees
            </label>
            <select
              value={applyForm.maxMentees}
              onChange={(e) => setApplyForm({ ...applyForm, maxMentees: Number(e.target.value) })}
              title="Maximum number of mentees"
              className={`${INPUT_CLS} w-28`}
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          <div className="flex gap-1 pt-2">
            <button
              type="button"
              onClick={() => setEditingApp(false)}
              className={`${BTN_SECONDARY_CLS} nd-tactile-join-left flex-1`}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isApplyValid || savingAppEdit}
              className={`${BTN_PRIMARY_CLS} nd-tactile-join-right flex-1`}
            >
              {savingAppEdit ? "Saving…" : "Save Changes"}
            </button>
          </div>
        </form>
      </Modal>

      {/* ─── WITHDRAW CONFIRM MODAL ──────────────────────────── */}
      <Modal
        isOpen={confirmWithdraw}
        onClose={() => setConfirmWithdraw(false)}
        title="Withdraw Mentor Application?"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-black/70">
            This removes your pending mentor application for this session. You can re-apply while applications are still open.
          </p>
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => setConfirmWithdraw(false)}
              className={`${BTN_SECONDARY_CLS} nd-tactile-join-left flex-1`}
            >
              Keep
            </button>
            <button
              type="button"
              onClick={() => void handleWithdrawApplication()}
              disabled={withdrawing}
              className={`${TACTILE_CRIMSON} nd-tactile-join-right flex-1 px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-wider disabled:opacity-40`}
            >
              {withdrawing ? "Withdrawing…" : "Withdraw"}
            </button>
          </div>
        </div>
      </Modal>
    </main>
  );
}
