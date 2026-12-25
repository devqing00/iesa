"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  listMentorApplications,
  reviewMentorApplication,
  createPair,
  listPairs,
  updatePairStatus,
  getPairFeedback,
  getEnrichedMentors,
  getMenteeCandidates,
  getTimpUserDetails,
  getTimpSettings,
  updateTimpSettings,
  getTimpAnalytics,
} from "@/lib/api";
import type {
  MentorApplication,
  MentorshipPair,
  TimpFeedback,
  PairStatus,
  EnrichedMentor,
  MenteeCandidate,
  TimpUserDetails,
  TimpAnalytics,
} from "@/lib/api";
import { PermissionGate } from "@/lib/withAuth";
import { Modal } from "@/components/ui/Modal";
import Pagination from "@/components/ui/Pagination";
import { GearSpinner } from "@/components/ui/GearSpinner";
import {
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
} from "@/components/landing/MotionPrimitives";
import { TextReveal } from "@/components/landing/TextReveal";
import { StickyPortalTabs } from "@/components/student/StickyPortalTabs";
import {
  TACTILE_DARK,
  TACTILE_LIGHT,
  TACTILE_LIME,
  TACTILE_CRIMSON,
  TACTILE_SUNNY,
  TACTILE_LAVENDER,
  TACTILE_TEAL,
} from "@/components/student/StudentPrimitives";
import Image from "next/image";
import { toast } from "sonner";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  RadialBarChart,
  RadialBar,
  PolarAngleAxis,
} from "recharts";

/* ─── Types & Constants ──────────────────────────────────── */

type Tab = "applications" | "assignment" | "pairs" | "analytics";
type InferredGender = "female" | "male" | "unknown";

interface AutoPairDraft {
  menteeId: string;
  mentorId: string;
  reason: string;
}

const SUB_TABS = ["pending", "approved", "rejected"] as const;
const PAIR_TABS = ["active", "paused", "completed"] as const;
const PAGE_SIZE = 10;

const TABS: { key: Tab; label: string }[] = [
  { key: "applications", label: "Applications" },
  { key: "assignment", label: "Assignment" },
  { key: "pairs", label: "Pairs" },
  { key: "analytics", label: "Analytics" },
];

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

const APP_BADGE: Record<string, { label: string; bg: string; color: string }> = {
  pending: { label: "Pending", bg: SIGNAL.sunny, color: SIGNAL.obsidian },
  approved: { label: "Approved", bg: SIGNAL.lime, color: SIGNAL.obsidian },
  rejected: { label: "Rejected", bg: SIGNAL.crimson, color: "#FFFFFF" },
};

const PAIR_BADGE: Record<string, { label: string; bg: string; color: string }> = {
  active: { label: "Active", bg: SIGNAL.teal, color: SIGNAL.obsidian },
  paused: { label: "Paused", bg: SIGNAL.sunny, color: SIGNAL.obsidian },
  completed: { label: "Completed", bg: SIGNAL.lavender, color: "#FFFFFF" },
};

/* ─── Helpers ────────────────────────────────────────────── */

function formatDate(d: string) {
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" });
}

function formatRelativeTime(d: string) {
  const ts = new Date(d).getTime();
  if (!Number.isFinite(ts)) return "unknown";
  const diff = Date.now() - ts;
  if (diff < 60_000) return "just now";
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return formatDate(d);
}

function parseLevelNumber(level?: string | number | null): number {
  if (typeof level === "number") return level;
  if (!level) return 0;
  const num = Number(String(level).replace(/[^0-9]/g, ""));
  return Number.isFinite(num) ? num : 0;
}

function inferGender(value?: string | null): InferredGender {
  const raw = (value || "").toLowerCase().trim();
  if (["f", "female", "woman", "girl"].includes(raw)) return "female";
  if (["m", "male", "man", "boy"].includes(raw)) return "male";
  return "unknown";
}

/**
 * Pure smart pairing draft builder.
 * Tracks remaining slots & active pairs in local Maps without mutating React state objects.
 */
function buildSmartDraft(
  mentors: EnrichedMentor[],
  mentees: MenteeCandidate[],
): AutoPairDraft[] {
  const availableMentors = mentors.filter((m) => !m.isFull);
  const availableMentees = mentees.filter((m) => !m.alreadyPaired);

  const remainingSlots = new Map<string, number>(
    availableMentors.map((m) => [m.userId, Math.max(0, m.maxMentees - m.activePairs)]),
  );
  const activeCountMap = new Map<string, number>(
    availableMentors.map((m) => [m.userId, m.activePairs]),
  );

  const sortedMentees = [...availableMentees].sort((left, right) => {
    const lg = inferGender(left.gender);
    const rg = inferGender(right.gender);
    if (lg === rg) {
      return `${left.firstName} ${left.lastName}`.localeCompare(`${right.firstName} ${right.lastName}`);
    }
    if (lg === "female") return -1;
    if (rg === "female") return 1;
    return 0;
  });

  const drafts: AutoPairDraft[] = [];

  for (const mentee of sortedMentees) {
    const menteeGender = inferGender(mentee.gender);
    const menteeLevel = parseLevelNumber(mentee.level);

    let candidates = availableMentors.filter((m) => (remainingSlots.get(m.userId) || 0) > 0);
    if (menteeGender === "female") {
      candidates = candidates.filter((m) => inferGender(m.gender) !== "male");
    }
    if (candidates.length === 0) continue;

    let bestMentor: EnrichedMentor | null = null;
    let bestScore = Number.POSITIVE_INFINITY;

    for (const mentor of candidates) {
      const mentorGender = inferGender(mentor.gender);
      const mentorLevel = parseLevelNumber(mentor.level);
      const remaining = remainingSlots.get(mentor.userId) || 0;
      const activeCount = activeCountMap.get(mentor.userId) || 0;

      let score = 0;
      score += Math.max(0, menteeLevel - mentorLevel) * 10;
      score += Math.abs(mentorLevel - menteeLevel);
      score += activeCount * 2;
      score += (mentor.maxMentees - remaining) * 0.5;
      if (menteeGender === "female" && mentorGender === "male") score += 1000;

      if (score < bestScore) {
        bestScore = score;
        bestMentor = mentor;
      }
    }

    if (!bestMentor) continue;

    const matchedOnGender = menteeGender === "female" && inferGender(bestMentor.gender) === "female";
    drafts.push({
      menteeId: mentee.userId,
      mentorId: bestMentor.userId,
      reason: matchedOnGender
        ? "Level proximity & female-mentor match"
        : "Level proximity & balanced workload",
    });

    remainingSlots.set(bestMentor.userId, Math.max(0, (remainingSlots.get(bestMentor.userId) || 0) - 1));
    activeCountMap.set(bestMentor.userId, (activeCountMap.get(bestMentor.userId) || 0) + 1);
  }

  return drafts;
}

function Stars({ rating }: { rating: number }) {
  return (
    <div className="flex gap-0.5" role="img" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((s) => (
        <svg
          key={s}
          className="w-3.5 h-3.5"
          style={{ color: s <= rating ? SIGNAL.sunny : "#D4D4D4" }}
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M12 0l1.5 7.5L21 9l-7.5 1.5L12 18l-1.5-7.5L3 9l7.5-1.5z" />
        </svg>
      ))}
    </div>
  );
}

function Avatar({ name, url, size = "md" }: { name: string; url?: string | null; size?: "sm" | "md" | "lg" }) {
  const sz = size === "sm" ? "w-8 h-8 text-[10px]" : size === "lg" ? "w-14 h-14 text-sm" : "w-10 h-10 text-xs";
  const dim = size === "sm" ? 32 : size === "lg" ? 56 : 40;
  const initials = name
    .split(" ")
    .map((w) => w.trim())
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  if (url) {
    return (
      <Image
        src={url}
        alt={name}
        width={dim}
        height={dim}
        className={`${sz} object-cover border-2 border-[#070707] shrink-0`}
      />
    );
  }
  return (
    <div
      className={`${sz} border-2 border-[#070707] flex items-center justify-center font-mono font-bold text-white shrink-0`}
      style={{ backgroundColor: SIGNAL.lavender }}
    >
      {initials}
    </div>
  );
}

function LoadingBlock({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="bg-white border-2 border-[#070707] py-16 flex flex-col items-center justify-center gap-3.5">
      <GearSpinner size={56} className="text-[#070707]" accentColor="#3EA898" label={label} />
      <span className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-black/55">
        {label}
      </span>
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="bg-white border-2 border-[#070707] p-10 text-center">
      <p className="text-sm text-black/55 font-medium">{message}</p>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   ADMIN TIMP PAGE
   ═══════════════════════════════════════════════════════════ */

export function AdminTimpPage() {
  const [tab, setTab] = useState<Tab>("applications");

  /* Form toggle */
  const [formOpen, setFormOpen] = useState(true);
  const [togglingForm, setTogglingForm] = useState(false);

  useEffect(() => {
    getTimpSettings()
      .then((s) => setFormOpen(s.formOpen))
      .catch(() => toast.error("Failed to load TIMP settings"));
  }, []);

  const handleToggleForm = async () => {
    setTogglingForm(true);
    try {
      const updated = await updateTimpSettings(!formOpen);
      setFormOpen(updated.formOpen);
      toast.success(`Mentor applications ${updated.formOpen ? "opened" : "closed"}`);
    } catch {
      toast.error("Failed to toggle application form");
    } finally {
      setTogglingForm(false);
    }
  };

  /* Applications */
  const [apps, setApps] = useState<MentorApplication[]>([]);
  const [totalApps, setTotalApps] = useState(0);
  const [appSubTab, setAppSubTab] = useState<string>("pending");
  const [loadingApps, setLoadingApps] = useState(true);
  const [appPage, setAppPage] = useState(1);

  const [reviewApp, setReviewApp] = useState<MentorApplication | null>(null);
  const [reviewAction, setReviewAction] = useState<"approved" | "rejected">("approved");
  const [reviewFeedback, setReviewFeedback] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);

  /* Assignment */
  const [mentors, setMentors] = useState<EnrichedMentor[]>([]);
  const [mentees, setMentees] = useState<MenteeCandidate[]>([]);
  const [loadingAssignment, setLoadingAssignment] = useState(true);
  const [mentorSearch, setMentorSearch] = useState("");
  const [menteeSearch, setMenteeSearch] = useState("");
  const [selectedMentor, setSelectedMentor] = useState<EnrichedMentor | null>(null);
  const [selectedMentee, setSelectedMentee] = useState<MenteeCandidate | null>(null);
  const [creatingPair, setCreatingPair] = useState(false);
  const [showMenteeFilter, setShowMenteeFilter] = useState<"all" | "available" | "paired">("available");
  const [autoDraft, setAutoDraft] = useState<AutoPairDraft[]>([]);
  const [autoAssigning, setAutoAssigning] = useState(false);
  const [applyingAuto, setApplyingAuto] = useState(false);

  /* User Detail Modal */
  const [detailUser, setDetailUser] = useState<TimpUserDetails | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  /* Pairs */
  const [pairs, setPairs] = useState<MentorshipPair[]>([]);
  const [totalPairs, setTotalPairs] = useState(0);
  const [pairSubTab, setPairSubTab] = useState<string>("active");
  const [loadingPairs, setLoadingPairs] = useState(true);
  const [pairPage, setPairPage] = useState(1);
  const [feedbackPairId, setFeedbackPairId] = useState<string | null>(null);
  const [feedbackHistory, setFeedbackHistory] = useState<TimpFeedback[]>([]);
  const [loadingFeedback, setLoadingFeedback] = useState(false);
  const activeFeedbackPairRef = useRef<string | null>(null);

  /* Analytics */
  const [analytics, setAnalytics] = useState<TimpAnalytics | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(true);

  useEffect(() => setAppPage(1), [appSubTab]);
  useEffect(() => setPairPage(1), [pairSubTab]);

  const fetchApps = useCallback(async () => {
    setLoadingApps(true);
    try {
      const data = await listMentorApplications({
        status: appSubTab,
        limit: PAGE_SIZE,
        skip: (appPage - 1) * PAGE_SIZE,
      });
      setApps(data.items ?? []);
      setTotalApps(data.total ?? 0);
    } catch {
      toast.error("Failed to load applications");
    } finally {
      setLoadingApps(false);
    }
  }, [appSubTab, appPage]);

  const fetchAssignment = useCallback(async () => {
    setLoadingAssignment(true);
    try {
      const [mentorsRes, menteesRes] = await Promise.all([
        getEnrichedMentors(),
        getMenteeCandidates(),
      ]);
      setMentors(mentorsRes.items ?? []);
      setMentees(menteesRes.items ?? []);
    } catch {
      toast.error("Failed to load assignment data");
    } finally {
      setLoadingAssignment(false);
    }
  }, []);

  const fetchPairs = useCallback(async () => {
    setLoadingPairs(true);
    try {
      const data = await listPairs({
        status: pairSubTab,
        limit: PAGE_SIZE,
        skip: (pairPage - 1) * PAGE_SIZE,
      });
      setPairs(data.items ?? []);
      setTotalPairs(data.total ?? 0);
    } catch {
      toast.error("Failed to load pairs");
    } finally {
      setLoadingPairs(false);
    }
  }, [pairSubTab, pairPage]);

  const fetchAnalytics = useCallback(async () => {
    setLoadingAnalytics(true);
    try {
      const data = await getTimpAnalytics();
      setAnalytics(data);
    } catch {
      toast.error("Failed to load analytics");
    } finally {
      setLoadingAnalytics(false);
    }
  }, []);

  useEffect(() => {
    if (tab === "applications") void fetchApps();
  }, [tab, fetchApps]);
  useEffect(() => {
    if (tab === "assignment") void fetchAssignment();
  }, [tab, fetchAssignment]);
  useEffect(() => {
    if (tab === "pairs") void fetchPairs();
  }, [tab, fetchPairs]);
  useEffect(() => {
    if (tab === "analytics") void fetchAnalytics();
  }, [tab, fetchAnalytics]);

  // Preload lightweight analytics once for hero signal strip
  useEffect(() => {
    getTimpAnalytics()
      .then((d) => setAnalytics((prev) => prev ?? d))
      .catch(() => {});
  }, []);

  const filteredMentors = useMemo(() => {
    if (!mentorSearch.trim()) return mentors;
    const q = mentorSearch.toLowerCase();
    return mentors.filter(
      (m) =>
        m.userName.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.matricNumber.toLowerCase().includes(q),
    );
  }, [mentors, mentorSearch]);

  const filteredMentees = useMemo(() => {
    let list = mentees;
    if (showMenteeFilter === "available") list = list.filter((m) => !m.alreadyPaired);
    else if (showMenteeFilter === "paired") list = list.filter((m) => m.alreadyPaired);
    if (!menteeSearch.trim()) return list;
    const q = menteeSearch.toLowerCase();
    return list.filter(
      (m) =>
        `${m.firstName} ${m.lastName}`.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.matricNumber.toLowerCase().includes(q),
    );
  }, [mentees, menteeSearch, showMenteeFilter]);

  /* Handlers */
  const handleReview = async () => {
    if (!reviewApp) return;
    setSubmittingReview(true);
    try {
      await reviewMentorApplication(reviewApp.id, {
        status: reviewAction,
        feedback: reviewFeedback.trim() || undefined,
      });
      setReviewApp(null);
      setReviewFeedback("");
      await Promise.all([fetchApps(), fetchAnalytics()]);
      toast.success(`Application ${reviewAction}`);
    } catch {
      toast.error("Failed to review application");
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleCreatePair = async () => {
    if (!selectedMentor || !selectedMentee) return;
    setCreatingPair(true);
    try {
      await createPair({ mentorId: selectedMentor.userId, menteeId: selectedMentee.userId });
      setSelectedMentor(null);
      setSelectedMentee(null);
      await Promise.all([fetchAssignment(), fetchAnalytics()]);
      toast.success("Mentorship pair created");
    } catch {
      toast.error("Failed to create pair");
    } finally {
      setCreatingPair(false);
    }
  };

  const handleGenerateAutoDraft = () => {
    setAutoAssigning(true);
    try {
      const draft = buildSmartDraft(mentors, mentees);
      if (draft.length === 0) {
        toast.info("No eligible auto-assignment candidates found");
        setAutoDraft([]);
        return;
      }
      setAutoDraft(draft);
      toast.success(`Drafted ${draft.length} mentor-mentee assignments`);
    } finally {
      setAutoAssigning(false);
    }
  };

  const handleApplyAutoDraft = async () => {
    if (autoDraft.length === 0) return;
    setApplyingAuto(true);
    let successCount = 0;
    let failureCount = 0;
    let skippedRule = 0;
    try {
      for (const row of autoDraft) {
        const mentor = mentors.find((m) => m.userId === row.mentorId);
        const mentee = mentees.find((m) => m.userId === row.menteeId);
        if (inferGender(mentee?.gender) === "female" && inferGender(mentor?.gender) === "male") {
          skippedRule += 1;
          continue;
        }
        try {
          await createPair({ mentorId: row.mentorId, menteeId: row.menteeId });
          successCount += 1;
        } catch {
          failureCount += 1;
        }
      }
      await Promise.all([fetchAssignment(), fetchPairs(), fetchAnalytics()]);
      if (successCount > 0) {
        toast.success(
          `Applied ${successCount} assignment${successCount !== 1 ? "s" : ""}${
            failureCount ? ` (${failureCount} failed)` : ""
          }`,
        );
      } else {
        toast.error("No assignments were applied");
      }
      if (skippedRule > 0) {
        toast.info(`${skippedRule} skipped by the female-mentee rule`);
      }
      setAutoDraft([]);
    } finally {
      setApplyingAuto(false);
    }
  };

  const handleUpdatePairStatus = async (pairId: string, status: PairStatus) => {
    try {
      await updatePairStatus(pairId, status);
      await Promise.all([fetchPairs(), fetchAnalytics()]);
      toast.success(`Pair updated to ${status}`);
    } catch {
      toast.error("Failed to update pair status");
    }
  };

  const loadFeedback = async (pairId: string) => {
    if (feedbackPairId === pairId) {
      activeFeedbackPairRef.current = null;
      setFeedbackPairId(null);
      return;
    }
    activeFeedbackPairRef.current = pairId;
    setFeedbackPairId(pairId);
    setLoadingFeedback(true);
    try {
      const fb = await getPairFeedback(pairId);
      if (activeFeedbackPairRef.current === pairId) setFeedbackHistory(fb);
    } catch {
      if (activeFeedbackPairRef.current === pairId) {
        toast.error("Failed to load feedback");
        setFeedbackPairId(null);
      }
    } finally {
      if (activeFeedbackPairRef.current === pairId) setLoadingFeedback(false);
    }
  };

  const openUserDetail = async (userId: string) => {
    setLoadingDetail(true);
    setDetailUser(null);
    try {
      const detail = await getTimpUserDetails(userId);
      setDetailUser(detail);
    } catch {
      toast.error("Failed to load user details");
    } finally {
      setLoadingDetail(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F2F2F2] text-[#070707]">
      {/* ═══ FULL-VIEWPORT HERO + 4-TILE SIGNAL STRIP ═══ */}
      <div className="flex flex-col min-h-[calc(100svh-44px)]">
        <section className="relative flex-1 flex flex-col justify-between bg-[#070707] text-white border-b border-white/[0.12] overflow-x-clip">
          <HeroToroidalVortexCanvas variant="hero" />
          <FilmGrainOverlay opacity={0.48} />
          <LinedGrid dark withTicks />

          <div className="relative z-10 flex-1 flex flex-col justify-center mx-auto w-full min-w-0 max-w-[1440px] px-4 sm:px-8 lg:px-10 py-14 sm:py-20 overflow-hidden">
            <div className="w-full min-w-0 max-w-3xl mx-auto flex flex-col items-center text-center space-y-4">
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/45">
                The IESA Mentoring Project · Lead Console
              </span>

              <TextReveal
                as="h1"
                trigger="onAppear"
                duration={140}
                pause={0}
                delay={0}
                text="TIMP Console."
                revealColor="#3EA898"
                revealColor2="#FFFFFF"
                beforeColor="rgba(255,255,255,0.14)"
                afterColor="#FFFFFF"
                className="font-display font-normal tracking-[-0.035em] text-3xl sm:text-5xl lg:text-6xl leading-[1.05] text-white max-w-full break-words"
              />

              <p className="text-sm sm:text-base text-white/65 max-w-lg leading-relaxed">
                Review mentor applications, run smart pairings, monitor active mentorships, and track feedback health.
              </p>

              <StickyPortalTabs tabs={TABS} activeTab={tab} onChange={setTab} />
            </div>
          </div>

          {/* Grounded Mentor Intake bar flush above the 4-tile strip */}
          <PermissionGate permission="timp:manage">
            <div className="relative z-10 w-full border-t border-white/15 bg-black/60 backdrop-blur-sm">
              <div className="mx-auto w-full max-w-[1440px] px-4 sm:px-8 lg:px-10 py-2.5 flex items-center justify-center sm:justify-between gap-3">
                <span className="hidden sm:inline font-mono text-[10px] uppercase tracking-[0.16em] text-white/45">
                  Control whether students can submit new mentor applications
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={formOpen}
                  aria-label="Toggle mentor applications intake form"
                  onClick={handleToggleForm}
                  disabled={togglingForm}
                  className="inline-flex items-center gap-3 px-3 py-1.5 border border-white/25 hover:border-white/55 transition-colors disabled:opacity-50"
                >
                  <span className="flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/85">
                    <span
                      className="w-2 h-2 inline-block"
                      style={{ backgroundColor: formOpen ? SIGNAL.lime : SIGNAL.crimson }}
                    />
                    Mentor Intake:{" "}
                    <span style={{ color: formOpen ? SIGNAL.lime : SIGNAL.crimson }}>
                      {togglingForm ? "Updating…" : formOpen ? "Open" : "Closed"}
                    </span>
                  </span>
                  <span
                    className="relative w-9 h-5 border border-white/30 transition-colors flex items-center"
                    style={{ backgroundColor: formOpen ? SIGNAL.lime : "#262626" }}
                  >
                    <span
                      className="block w-3.5 h-3.5 transition-transform"
                      style={{
                        backgroundColor: formOpen ? SIGNAL.obsidian : "#FFFFFF",
                        transform: formOpen ? "translateX(17px)" : "translateX(2px)",
                      }}
                    />
                  </span>
                </button>
              </div>
            </div>
          </PermissionGate>
        </section>

        {/* Full-width 4-tile signal strip */}
        <div className="w-full grid grid-cols-2 lg:grid-cols-4 border-b-2 border-[#070707]">
          <button
            onClick={() => {
              setAppSubTab("pending");
              setTab("applications");
            }}
            style={{ backgroundColor: SIGNAL.sunny, color: SIGNAL.obsidian }}
            className="text-left px-5 sm:px-7 py-5 sm:py-6 border-r border-b lg:border-b-0 border-[#070707]/25 hover:brightness-95 transition-all"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-75">
              Pending Apps
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {analytics?.applications.pending ?? "—"}
            </p>
          </button>

          <button
            onClick={() => setTab("assignment")}
            style={{ backgroundColor: SIGNAL.teal, color: SIGNAL.obsidian }}
            className="text-left px-5 sm:px-7 py-5 sm:py-6 lg:border-r border-b lg:border-b-0 border-[#070707]/25 hover:brightness-95 transition-all"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-75">
              Approved Mentors
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {analytics?.applications.approved ?? "—"}
            </p>
          </button>

          <button
            onClick={() => {
              setPairSubTab("active");
              setTab("pairs");
            }}
            style={{ backgroundColor: SIGNAL.lavender, color: "#FFFFFF" }}
            className="text-left px-5 sm:px-7 py-5 sm:py-6 border-r border-[#070707]/25 hover:brightness-95 transition-all"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-85">
              Active Pairs
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {analytics?.pairs.active ?? "—"}
            </p>
          </button>

          <button
            onClick={() => setTab("analytics")}
            style={{ backgroundColor: SIGNAL.crimson, color: "#FFFFFF" }}
            className="text-left px-5 sm:px-7 py-5 sm:py-6 hover:brightness-95 transition-all"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-85">
              Avg Rating
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {analytics?.feedback.averageRating ?? "—"}
            </p>
          </button>
        </div>
      </div>

      {/* ═══ MAIN WORKSPACE ═══ */}
      <main className="mx-auto w-full max-w-7xl min-h-[75vh] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
        {/* ── APPLICATIONS ── */}
        {tab === "applications" && (
          <div className="space-y-4">
            <div className="inline-flex border-2 border-[#070707] bg-white p-1 gap-1">
              {SUB_TABS.map((st) => (
                <button
                  key={st}
                  onClick={() => setAppSubTab(st)}
                  className={`px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider transition-colors ${
                    appSubTab === st ? "bg-[#070707] text-white" : "text-black/65 hover:text-[#070707]"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            {loadingApps ? (
              <LoadingBlock label="Loading applications…" />
            ) : apps.length === 0 ? (
              <EmptyState message={`No ${appSubTab} applications found.`} />
            ) : (
              <div className="space-y-4">
                {apps.map((app) => {
                  const badge = APP_BADGE[app.status] ?? { label: app.status, bg: "#E5E5E5", color: SIGNAL.obsidian };
                  return (
                    <article
                      key={app.id}
                      className="bg-white border-2 border-[#070707] p-5 sm:p-6 space-y-4"
                      style={{ borderTopWidth: 4, borderTopColor: badge.bg }}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                        <div className="space-y-2 flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              onClick={() => void openUserDetail(app.userId)}
                              className="font-display font-bold text-lg text-[#070707] hover:text-[#F02B42] transition-colors text-left"
                            >
                              {app.userName}
                            </button>
                            <span
                              className="font-mono text-[10px] font-bold uppercase px-2 py-0.5"
                              style={{ backgroundColor: badge.bg, color: badge.color }}
                            >
                              {badge.label}
                            </span>
                            {app.userLevel != null && (
                              <span className="font-mono text-[10px] font-bold uppercase px-2 py-0.5 bg-[#F2F2F2] border border-[#070707]/25">
                                {typeof app.userLevel === "number" ? `${app.userLevel}L` : app.userLevel}
                              </span>
                            )}
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
                            <div className="bg-[#F2F2F2] p-3">
                              <p className="font-mono text-[10px] uppercase text-black/45 mb-0.5">Motivation</p>
                              <p className="text-black/80 line-clamp-3">{app.motivation}</p>
                            </div>
                            <div className="bg-[#F2F2F2] p-3">
                              <p className="font-mono text-[10px] uppercase text-black/45 mb-0.5">Skills</p>
                              <p className="text-black/80">{app.skills}</p>
                            </div>
                            <div className="bg-[#F2F2F2] p-3">
                              <p className="font-mono text-[10px] uppercase text-black/45 mb-0.5">Availability</p>
                              <p className="text-black/80">{app.availability}</p>
                            </div>
                          </div>

                          <p className="font-mono text-[10px] uppercase text-black/50">
                            Max mentees: {app.maxMentees} · Applied {formatDate(app.createdAt)}
                          </p>
                          {app.feedback && (
                            <p className="text-sm text-black/75 bg-[#F2F2F2] border-l-4 border-[#070707] p-3 italic">
                              {app.feedback}
                            </p>
                          )}
                        </div>

                        {app.status === "pending" && (
                          <PermissionGate permission="timp:manage">
                            <div className="flex gap-1 shrink-0">
                              <button
                                onClick={() => {
                                  setReviewApp(app);
                                  setReviewAction("approved");
                                  setReviewFeedback("");
                                }}
                                className={`${TACTILE_LIME} nd-tactile-join-left px-4 py-2 font-mono text-[11px] font-bold uppercase`}
                              >
                                Approve
                              </button>
                              <button
                                onClick={() => {
                                  setReviewApp(app);
                                  setReviewAction("rejected");
                                  setReviewFeedback("");
                                }}
                                className={`${TACTILE_CRIMSON} nd-tactile-join-right px-4 py-2 font-mono text-[11px] font-bold uppercase`}
                              >
                                Reject
                              </button>
                            </div>
                          </PermissionGate>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            <Pagination page={appPage} totalPages={Math.ceil(totalApps / PAGE_SIZE)} onPage={setAppPage} />
          </div>
        )}

        {/* ── ASSIGNMENT ── */}
        {tab === "assignment" && (
          loadingAssignment ? (
            <LoadingBlock label="Loading mentors & freshmen…" />
          ) : (
            <div className="space-y-5">
              {/* Selection bar */}
              <div className="bg-[#070707] text-white border-2 border-[#070707] p-4 sm:p-5">
                <div className="flex flex-col lg:flex-row lg:items-center gap-3">
                  <div className="flex-1 min-w-0">
                    {selectedMentor ? (
                      <div className="flex items-center gap-2.5 bg-white/10 border border-white/20 px-3 py-2">
                        <Avatar name={selectedMentor.userName} url={selectedMentor.profilePictureUrl} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold truncate">{selectedMentor.userName}</p>
                          <p className="font-mono text-[10px]" style={{ color: SIGNAL.lime }}>
                            {selectedMentor.activePairs}/{selectedMentor.maxMentees} mentees
                          </p>
                        </div>
                        <button
                          onClick={() => setSelectedMentor(null)}
                          className="font-mono text-xs text-white/60 hover:text-white px-1"
                          aria-label="Clear mentor"
                        >
                          ×
                        </button>
                      </div>
                    ) : (
                      <div className="border border-dashed border-white/30 px-3 py-3 text-center font-mono text-[11px] uppercase text-white/45">
                        Select a mentor
                      </div>
                    )}
                  </div>

                  <span className="font-mono text-lg text-center" style={{ color: SIGNAL.lime }}>
                    →
                  </span>

                  <div className="flex-1 min-w-0">
                    {selectedMentee ? (
                      <div className="flex items-center gap-2.5 bg-white/10 border border-white/20 px-3 py-2">
                        <Avatar name={`${selectedMentee.firstName} ${selectedMentee.lastName}`} url={selectedMentee.profilePictureUrl} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold truncate">
                            {selectedMentee.firstName} {selectedMentee.lastName}
                          </p>
                          <p className="font-mono text-[10px]" style={{ color: SIGNAL.teal }}>
                            {selectedMentee.level} · {selectedMentee.matricNumber}
                          </p>
                        </div>
                        <button
                          onClick={() => setSelectedMentee(null)}
                          className="font-mono text-xs text-white/60 hover:text-white px-1"
                          aria-label="Clear mentee"
                        >
                          ×
                        </button>
                      </div>
                    ) : (
                      <div className="border border-dashed border-white/30 px-3 py-3 text-center font-mono text-[11px] uppercase text-white/45">
                        Select a mentee
                      </div>
                    )}
                  </div>

                  <PermissionGate permission="timp:manage">
                    <div className="flex flex-wrap gap-2 shrink-0">
                      <button
                        onClick={handleGenerateAutoDraft}
                        disabled={autoAssigning || applyingAuto}
                        className="px-4 py-2.5 border border-white/35 bg-white/10 font-mono text-[11px] font-bold uppercase text-white hover:bg-white hover:text-[#070707] transition-colors disabled:opacity-40"
                      >
                        {autoAssigning ? "Building…" : "Smart Auto-Assign"}
                      </button>
                      <button
                        onClick={() => void handleCreatePair()}
                        disabled={!selectedMentor || !selectedMentee || creatingPair}
                        className="px-5 py-2.5 font-mono text-[11px] font-bold uppercase transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        style={{ backgroundColor: SIGNAL.lime, color: SIGNAL.obsidian }}
                      >
                        {creatingPair ? "Pairing…" : "Create Pair"}
                      </button>
                    </div>
                  </PermissionGate>
                </div>
              </div>

              {/* Smart Draft */}
              {autoDraft.length > 0 && (
                <section className="bg-white border-2 border-[#070707] border-t-4 border-t-[#3EA898] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-black/50">
                        Smart Auto-Assign Draft
                      </p>
                      <p className="text-sm text-[#070707]">Review or tweak before applying.</p>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => setAutoDraft([])} className={BTN_SECONDARY_CLS}>
                        Clear
                      </button>
                      <button
                        onClick={() => void handleApplyAutoDraft()}
                        disabled={applyingAuto}
                        className={BTN_PRIMARY_CLS}
                      >
                        {applyingAuto ? "Applying…" : `Apply ${autoDraft.length} Pairs`}
                      </button>
                    </div>
                  </div>
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {autoDraft.map((row) => {
                      const mentee = mentees.find((item) => item.userId === row.menteeId);
                      if (!mentee) return null;
                      return (
                        <div
                          key={row.menteeId}
                          className="bg-[#F2F2F2] border border-[#070707]/20 p-3 grid grid-cols-1 md:grid-cols-[1fr_auto_1fr_auto] gap-2.5 items-center"
                        >
                          <div>
                            <p className="font-mono text-[10px] uppercase text-black/45">Mentee</p>
                            <p className="text-sm font-bold text-[#070707]">
                              {mentee.firstName} {mentee.lastName}
                            </p>
                            <p className="text-[11px] text-black/55">{row.reason}</p>
                          </div>
                          <span className="hidden md:block font-mono text-black/40">→</span>
                          <select
                            aria-label={`Select mentor for ${mentee.firstName} ${mentee.lastName}`}
                            value={row.mentorId}
                            onChange={(e) =>
                              setAutoDraft((prev) =>
                                prev.map((r) =>
                                  r.menteeId === row.menteeId ? { ...r, mentorId: e.target.value } : r,
                                ),
                              )
                            }
                            className={INPUT_CLS}
                          >
                            {mentors
                              .filter((item) => {
                                if (item.isFull && item.userId !== row.mentorId) return false;
                                if (
                                  inferGender(mentee.gender) === "female" &&
                                  inferGender(item.gender) === "male"
                                ) {
                                  return item.userId === row.mentorId;
                                }
                                return true;
                              })
                              .map((item) => (
                                <option key={item.userId} value={item.userId}>
                                  {item.userName} ({item.activePairs}/{item.maxMentees})
                                </option>
                              ))}
                          </select>
                          <button
                            onClick={() => setAutoDraft((prev) => prev.filter((r) => r.menteeId !== row.menteeId))}
                            className="px-3 py-2 border-2 border-[#F02B42] text-[#F02B42] font-mono text-[10px] font-bold uppercase hover:bg-[#F02B42] hover:text-white transition-colors"
                          >
                            Remove
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Two-column lists */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Mentors */}
                <div className="space-y-3">
                  <h2 className="font-display font-bold text-lg">
                    Approved Mentors <span className="font-mono text-xs text-black/50">({filteredMentors.length})</span>
                  </h2>
                  <input
                    type="text"
                    value={mentorSearch}
                    onChange={(e) => setMentorSearch(e.target.value)}
                    placeholder="Search mentors…"
                    className={INPUT_CLS}
                  />
                  <div className="space-y-2 max-h-[60vh] overflow-y-auto pr-1">
                    {filteredMentors.length === 0 ? (
                      <EmptyState message="No approved mentors found." />
                    ) : (
                      filteredMentors.map((m) => {
                        const isSelected = selectedMentor?.userId === m.userId;
                        return (
                          <button
                            key={m.userId}
                            onClick={() => setSelectedMentor(isSelected ? null : m)}
                            disabled={m.isFull}
                            className={`w-full text-left bg-white border-2 p-4 transition-colors ${
                              isSelected
                                ? "border-[#3EA898]"
                                : m.isFull
                                  ? "border-black/15 opacity-55 cursor-not-allowed"
                                  : "border-[#070707] hover:bg-[#F2F2F2]"
                            }`}
                            style={{
                              borderLeftWidth: isSelected ? 6 : 2,
                              borderLeftColor: isSelected ? SIGNAL.teal : undefined,
                            }}
                          >
                            <div className="flex items-center gap-3">
                              <Avatar name={m.userName} url={m.profilePictureUrl} />
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2">
                                  <p className="font-display font-bold text-sm truncate">{m.userName}</p>
                                  {m.isFull && (
                                    <span
                                      className="font-mono text-[9px] font-bold uppercase px-1.5 py-0.5 text-white shrink-0"
                                      style={{ backgroundColor: SIGNAL.crimson }}
                                    >
                                      Full
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-black/55 truncate">{m.email}</p>
                                <p className="font-mono text-[10px] uppercase text-black/50 mt-0.5">
                                  {[m.level, m.gender, m.matricNumber].filter(Boolean).join(" · ")}
                                </p>
                              </div>
                              <div className="text-right shrink-0">
                                <p className="font-mono text-xs font-bold">
                                  {m.activePairs}/{m.maxMentees}
                                </p>
                                <span
                                  role="button"
                                  tabIndex={0}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void openUserDetail(m.userId);
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                      e.stopPropagation();
                                      void openUserDetail(m.userId);
                                    }
                                  }}
                                  className="font-mono text-[10px] uppercase underline hover:text-[#F02B42]"
                                >
                                  Profile
                                </span>
                              </div>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Mentees */}
                <div className="space-y-3">
                  <h2 className="font-display font-bold text-lg">
                    100L Freshmen <span className="font-mono text-xs text-black/50">({filteredMentees.length})</span>
                  </h2>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={menteeSearch}
                      onChange={(e) => setMenteeSearch(e.target.value)}
                      placeholder="Search freshmen…"
                      className={`${INPUT_CLS} flex-1`}
                    />
                    <div className="inline-flex border-2 border-[#070707] bg-white p-1 gap-1 shrink-0">
                      {(["available", "all", "paired"] as const).map((f) => (
                        <button
                          key={f}
                          onClick={() => setShowMenteeFilter(f)}
                          className={`px-2.5 py-1 font-mono text-[10px] font-bold uppercase ${
                            showMenteeFilter === f ? "bg-[#070707] text-white" : "text-black/60"
                          }`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-2 max-h-[60vh] overflow-y-auto pr-1">
                    {filteredMentees.length === 0 ? (
                      <EmptyState message="No freshmen found." />
                    ) : (
                      filteredMentees.map((m) => {
                        const name = `${m.firstName} ${m.lastName}`;
                        const isSelected = selectedMentee?.userId === m.userId;
                        return (
                          <button
                            key={m.userId}
                            onClick={() => setSelectedMentee(isSelected ? null : m)}
                            disabled={m.alreadyPaired}
                            className={`w-full text-left bg-white border-2 p-4 transition-colors ${
                              isSelected
                                ? "border-[#8E74D1]"
                                : m.alreadyPaired
                                  ? "border-black/15 opacity-55 cursor-not-allowed"
                                  : "border-[#070707] hover:bg-[#F2F2F2]"
                            }`}
                            style={{
                              borderLeftWidth: isSelected ? 6 : 2,
                              borderLeftColor: isSelected ? SIGNAL.lavender : undefined,
                            }}
                          >
                            <div className="flex items-center gap-3">
                              <Avatar name={name} url={m.profilePictureUrl} />
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2">
                                  <p className="font-display font-bold text-sm truncate">{name}</p>
                                  {m.alreadyPaired && (
                                    <span
                                      className="font-mono text-[9px] font-bold uppercase px-1.5 py-0.5 shrink-0"
                                      style={{ backgroundColor: SIGNAL.teal, color: SIGNAL.obsidian }}
                                    >
                                      Paired
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-black/55 truncate">{m.email}</p>
                                <p className="font-mono text-[10px] uppercase text-black/50 mt-0.5">
                                  {[m.level, m.gender, m.matricNumber].filter(Boolean).join(" · ")}
                                </p>
                              </div>
                              <span
                                role="button"
                                tabIndex={0}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void openUserDetail(m.userId);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" || e.key === " ") {
                                    e.stopPropagation();
                                    void openUserDetail(m.userId);
                                  }
                                }}
                                className="font-mono text-[10px] uppercase underline hover:text-[#F02B42] shrink-0"
                              >
                                Profile
                              </span>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>
          )
        )}

        {/* ── PAIRS ── */}
        {tab === "pairs" && (
          <div className="space-y-4">
            <div className="inline-flex border-2 border-[#070707] bg-white p-1 gap-1">
              {PAIR_TABS.map((st) => (
                <button
                  key={st}
                  onClick={() => setPairSubTab(st)}
                  className={`px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider transition-colors ${
                    pairSubTab === st ? "bg-[#070707] text-white" : "text-black/65 hover:text-[#070707]"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            {loadingPairs ? (
              <LoadingBlock label="Loading mentorship pairs…" />
            ) : pairs.length === 0 ? (
              <EmptyState message={`No ${pairSubTab} pairs found.`} />
            ) : (
              <div className="space-y-4">
                {pairs.map((pair) => {
                  const badge = PAIR_BADGE[pair.status] ?? { label: pair.status, bg: "#E5E5E5", color: SIGNAL.obsidian };
                  const streak = pair.feedbackStreak ?? 0;
                  return (
                    <article
                      key={pair.id}
                      className="bg-white border-2 border-[#070707] p-5 space-y-4"
                      style={{ borderTopWidth: 4, borderTopColor: badge.bg }}
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="font-mono text-[10px] font-bold uppercase px-2 py-0.5"
                              style={{ backgroundColor: badge.bg, color: badge.color }}
                            >
                              {badge.label}
                            </span>
                            <span className="font-mono text-[10px] uppercase text-black/55">
                              {pair.feedbackCount} check-in{pair.feedbackCount !== 1 ? "s" : ""}
                            </span>
                            <span className="font-mono text-[10px] uppercase px-2 py-0.5 bg-[#F2F2F2] border border-[#070707]/20">
                              {pair.lastActivityAt
                                ? `Active ${formatRelativeTime(pair.lastActivityAt)}`
                                : "No activity yet"}
                            </span>
                            {streak > 0 && (
                              <span
                                className="font-mono text-[10px] font-bold uppercase px-2 py-0.5"
                                style={{ backgroundColor: SIGNAL.lime, color: SIGNAL.obsidian }}
                              >
                                {streak}w streak
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-3">
                            <button
                              onClick={() => void openUserDetail(pair.mentorId)}
                              className="font-display font-bold text-base hover:text-[#3EA898] transition-colors"
                            >
                              {pair.mentorName}
                            </button>
                            <span className="font-mono text-black/40">→</span>
                            <button
                              onClick={() => void openUserDetail(pair.menteeId)}
                              className="font-display font-bold text-base hover:text-[#8E74D1] transition-colors"
                            >
                              {pair.menteeName}
                            </button>
                          </div>
                          <p className="font-mono text-[10px] uppercase text-black/45">
                            Paired {formatDate(pair.createdAt)}
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-1 shrink-0">
                          <button
                            onClick={() => void loadFeedback(pair.id)}
                            className={`${BTN_SECONDARY_CLS} ${
                              pair.status === "active" || pair.status === "paused"
                                ? "nd-tactile-join-left"
                                : ""
                            }`}
                          >
                            {feedbackPairId === pair.id ? "Hide Feedback" : "Feedback"}
                          </button>
                          {pair.status === "active" && (
                            <PermissionGate permission="timp:manage">
                              <button
                                onClick={() => void handleUpdatePairStatus(pair.id, "paused")}
                                className={`${TACTILE_SUNNY} nd-tactile-join-mid px-3.5 py-2 font-mono text-[11px] font-bold uppercase`}
                              >
                                Pause
                              </button>
                              <button
                                onClick={() => void handleUpdatePairStatus(pair.id, "completed")}
                                className={`${TACTILE_LAVENDER} nd-tactile-join-right px-3.5 py-2 font-mono text-[11px] font-bold uppercase`}
                              >
                                Complete
                              </button>
                            </PermissionGate>
                          )}
                          {pair.status === "paused" && (
                            <PermissionGate permission="timp:manage">
                              <button
                                onClick={() => void handleUpdatePairStatus(pair.id, "active")}
                                className={`${TACTILE_TEAL} nd-tactile-join-right px-3.5 py-2 font-mono text-[11px] font-bold uppercase`}
                              >
                                Resume
                              </button>
                            </PermissionGate>
                          )}
                        </div>
                      </div>

                      {feedbackPairId === pair.id && (
                        <div className="pt-4 border-t border-black/10 space-y-2.5">
                          {loadingFeedback ? (
                            <p className="text-xs text-black/55">Loading feedback…</p>
                          ) : feedbackHistory.length === 0 ? (
                            <p className="text-sm text-black/55">No feedback submitted yet.</p>
                          ) : (
                            feedbackHistory.map((fb) => (
                              <div key={fb.id} className="bg-[#F2F2F2] border border-[#070707]/20 p-4 space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono text-xs font-bold">Week {fb.weekNumber}</span>
                                    <span
                                      className="font-mono text-[10px] font-bold uppercase px-2 py-0.5"
                                      style={{
                                        backgroundColor: fb.submitterRole === "mentor" ? SIGNAL.teal : SIGNAL.lavender,
                                        color: fb.submitterRole === "mentor" ? SIGNAL.obsidian : "#FFFFFF",
                                      }}
                                    >
                                      {fb.submitterName} · {fb.submitterRole}
                                    </span>
                                  </div>
                                  <Stars rating={fb.rating} />
                                </div>
                                <p className="text-sm text-[#070707]">{fb.notes}</p>
                                {fb.concerns && (
                                  <p className="text-xs italic font-medium" style={{ color: SIGNAL.crimson }}>
                                    Concern: {fb.concerns}
                                  </p>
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
            )}

            <Pagination page={pairPage} totalPages={Math.ceil(totalPairs / PAGE_SIZE)} onPage={setPairPage} />
          </div>
        )}

        {/* ── ANALYTICS (RECHARTS) ── */}
        {tab === "analytics" && (
          loadingAnalytics ? (
            <LoadingBlock label="Loading analytics…" />
          ) : !analytics ? (
            <EmptyState message="No analytics data available." />
          ) : (
            (() => {
              const appData = [
                { name: "Approved", value: analytics.applications.approved, color: SIGNAL.lime },
                { name: "Pending", value: analytics.applications.pending, color: SIGNAL.sunny },
                { name: "Rejected", value: analytics.applications.rejected, color: SIGNAL.crimson },
              ];
              const pairData = [
                { name: "Active", count: analytics.pairs.active, color: SIGNAL.teal },
                { name: "Paused", count: analytics.pairs.paused, color: SIGNAL.sunny },
                { name: "Completed", count: analytics.pairs.completed, color: SIGNAL.lavender },
              ];
              const ratingPct = Math.max(0, Math.min(100, Math.round((analytics.feedback.averageRating / 5) * 100)));
              const gaugeData = [
                { name: "Rating Score", value: ratingPct, fill: SIGNAL.sunny },
                { name: "Approval Rate", value: analytics.applications.approvalRate, fill: SIGNAL.teal },
              ];
              const hasApps = analytics.applications.total > 0;
              const tooltipStyle = {
                backgroundColor: "#070707",
                border: "2px solid #070707",
                borderRadius: "0px",
                color: "#FFFFFF",
                fontSize: "12px",
                fontFamily: "var(--font-mono, monospace)",
              };

              return (
                <div className="space-y-6">
                  {/* Top KPI row */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    {[
                      {
                        label: "Total Applications",
                        val: analytics.applications.total,
                        sub: `${analytics.applications.pending} pending review`,
                        accent: SIGNAL.teal,
                      },
                      {
                        label: "Approval Rate",
                        val: `${analytics.applications.approvalRate}%`,
                        sub: `${analytics.applications.approved} approved`,
                        accent: SIGNAL.lime,
                      },
                      {
                        label: "Total Pairs",
                        val: analytics.pairs.total,
                        sub: `${analytics.pairs.active} active now`,
                        accent: SIGNAL.lavender,
                      },
                      {
                        label: "Avg Rating",
                        val: analytics.feedback.averageRating > 0 ? analytics.feedback.averageRating.toFixed(1) : "—",
                        sub: `${analytics.feedback.total} check-in${analytics.feedback.total !== 1 ? "s" : ""}`,
                        accent: SIGNAL.sunny,
                      },
                    ].map((kpi) => (
                      <div
                        key={kpi.label}
                        className="bg-white border-2 border-[#070707] p-5 flex flex-col justify-between gap-2"
                        style={{ borderTopWidth: 4, borderTopColor: kpi.accent }}
                      >
                        <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-black/50">
                          {kpi.label}
                        </p>
                        <p className="font-display font-bold text-3xl sm:text-4xl leading-none">
                          {kpi.val}
                        </p>
                        <p className="font-mono text-[10px] uppercase text-black/50">{kpi.sub}</p>
                      </div>
                    ))}
                  </div>

                  {/* Charts grid */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                    {/* Applications Donut Chart */}
                    <section className="bg-white border-2 border-[#070707] border-t-4 border-t-[#84CC3D] p-5 sm:p-6 flex flex-col gap-4">
                      <div>
                        <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-black/45">
                          Pipeline Mix
                        </p>
                        <h3 className="font-display font-bold text-lg text-[#070707]">
                          Applications Status
                        </h3>
                      </div>

                      {hasApps ? (
                        <div className="h-56 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                              <Pie
                                data={appData}
                                dataKey="value"
                                nameKey="name"
                                cx="50%"
                                cy="50%"
                                innerRadius={52}
                                outerRadius={82}
                                paddingAngle={2}
                                stroke="#070707"
                                strokeWidth={2}
                              >
                                {appData.map((entry) => (
                                  <Cell key={entry.name} fill={entry.color} />
                                ))}
                              </Pie>
                              <Tooltip contentStyle={tooltipStyle} itemStyle={{ color: "#FFFFFF" }} />
                            </PieChart>
                          </ResponsiveContainer>
                        </div>
                      ) : (
                        <div className="h-56 flex items-center justify-center bg-[#F2F2F2] border border-[#070707]/15 font-mono text-xs uppercase text-black/45">
                          No applications yet
                        </div>
                      )}

                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-black/10">
                        {appData.map((item) => (
                          <div key={item.name} className="space-y-0.5">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="w-2.5 h-2.5 inline-block border border-[#070707]/30 shrink-0"
                                style={{ backgroundColor: item.color }}
                              />
                              <span className="font-mono text-[10px] uppercase text-black/60 truncate">
                                {item.name}
                              </span>
                            </div>
                            <p className="font-display font-bold text-lg leading-none pl-4">
                              {item.value}
                            </p>
                          </div>
                        ))}
                      </div>
                    </section>

                    {/* Pairs Bar Chart */}
                    <section className="bg-white border-2 border-[#070707] border-t-4 border-t-[#3EA898] p-5 sm:p-6 flex flex-col gap-4">
                      <div>
                        <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-black/45">
                          Mentorships
                        </p>
                        <h3 className="font-display font-bold text-lg text-[#070707]">
                          Pairs Distribution
                        </h3>
                      </div>

                      <div className="h-56 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={pairData} margin={{ top: 10, right: 12, left: -20, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#E5E5E5" vertical={false} />
                            <XAxis
                              dataKey="name"
                              tick={{ fill: "#070707", fontSize: 11, fontWeight: 700 }}
                              axisLine={{ stroke: "#070707", strokeWidth: 2 }}
                              tickLine={false}
                            />
                            <YAxis
                              allowDecimals={false}
                              tick={{ fill: "#525252", fontSize: 11 }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <Tooltip
                              contentStyle={tooltipStyle}
                              itemStyle={{ color: "#FFFFFF" }}
                              cursor={{ fill: "#07070710" }}
                            />
                            <Bar dataKey="count" stroke="#070707" strokeWidth={2} radius={[0, 0, 0, 0]}>
                              {pairData.map((entry) => (
                                <Cell key={entry.name} fill={entry.color} />
                              ))}
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-black/10 font-mono text-[11px] uppercase">
                        <span className="text-black/55">Total Pairs</span>
                        <span className="font-bold text-[#070707]">{analytics.pairs.total}</span>
                      </div>
                    </section>

                    {/* Health Radial Gauges */}
                    <section className="bg-white border-2 border-[#070707] border-t-4 border-t-[#8E74D1] p-5 sm:p-6 flex flex-col gap-4">
                      <div>
                        <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-black/45">
                          Program Health
                        </p>
                        <h3 className="font-display font-bold text-lg text-[#070707]">
                          Approval & Rating
                        </h3>
                      </div>

                      <div className="h-56 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <RadialBarChart
                            cx="50%"
                            cy="52%"
                            innerRadius="36%"
                            outerRadius="92%"
                            barSize={18}
                            data={gaugeData}
                            startAngle={90}
                            endAngle={-270}
                          >
                            <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
                            <RadialBar
                              background={{ fill: "#F2F2F2" }}
                              dataKey="value"
                              stroke="#070707"
                              strokeWidth={1.5}
                            />
                            <Tooltip
                              contentStyle={tooltipStyle}
                              itemStyle={{ color: "#FFFFFF" }}
                              formatter={(value) => [`${value}%`, ""]}
                            />
                          </RadialBarChart>
                        </ResponsiveContainer>
                      </div>

                      <div className="grid grid-cols-2 gap-3 pt-2 border-t border-black/10">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 inline-block" style={{ backgroundColor: SIGNAL.teal }} />
                            <span className="font-mono text-[10px] uppercase text-black/60">Approval</span>
                          </div>
                          <p className="font-display font-bold text-lg leading-none pl-4">
                            {analytics.applications.approvalRate}%
                          </p>
                        </div>
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 inline-block" style={{ backgroundColor: SIGNAL.sunny }} />
                            <span className="font-mono text-[10px] uppercase text-black/60">Rating</span>
                          </div>
                          <p className="font-display font-bold text-lg leading-none pl-4">
                            {analytics.feedback.averageRating > 0
                              ? `${analytics.feedback.averageRating.toFixed(1)} / 5`
                              : "—"}
                          </p>
                        </div>
                      </div>
                    </section>
                  </div>

                  {/* Feedback highlight bar */}
                  <div
                    className="border-2 border-[#070707] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-6"
                    style={{ backgroundColor: SIGNAL.obsidian, color: "#FFFFFF" }}
                  >
                    <div className="flex flex-wrap items-center gap-6 sm:gap-8">
                      <div>
                        <p className="font-display font-bold text-3xl sm:text-4xl leading-none">
                          {analytics.feedback.total}
                        </p>
                        <p className="font-mono text-[10px] uppercase tracking-wider text-white/55 mt-1">
                          Total Check-ins
                        </p>
                      </div>
                      <div className="w-px h-10 bg-white/20 hidden sm:block" />
                      <div>
                        <div className="flex items-center gap-2.5">
                          <p className="font-display font-bold text-3xl sm:text-4xl leading-none">
                            {analytics.feedback.averageRating > 0
                              ? analytics.feedback.averageRating.toFixed(1)
                              : "—"}
                          </p>
                          <Stars rating={Math.round(analytics.feedback.averageRating)} />
                        </div>
                        <p className="font-mono text-[10px] uppercase tracking-wider text-white/55 mt-1">
                          Satisfaction Score
                        </p>
                      </div>
                    </div>
                    <span
                      className="font-mono text-[10px] font-bold uppercase tracking-wider px-3 py-1.5"
                      style={{ backgroundColor: SIGNAL.lime, color: SIGNAL.obsidian }}
                    >
                      This Session
                    </span>
                  </div>
                </div>
              );
            })()
          )
        )}
      </main>

      {/* ─── REVIEW MODAL ──────────────────────────────────────── */}
      <Modal
        isOpen={!!reviewApp}
        onClose={() => setReviewApp(null)}
        title={`${reviewAction === "approved" ? "Approve" : "Reject"} — ${reviewApp?.userName ?? ""}`}
        size="lg"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setReviewAction("approved")}
              className="py-2 border-2 border-[#070707] font-mono text-xs font-bold uppercase"
              style={{
                backgroundColor: reviewAction === "approved" ? SIGNAL.lime : "#FFFFFF",
                color: SIGNAL.obsidian,
              }}
            >
              Approve
            </button>
            <button
              type="button"
              onClick={() => setReviewAction("rejected")}
              className="py-2 border-2 border-[#070707] font-mono text-xs font-bold uppercase"
              style={{
                backgroundColor: reviewAction === "rejected" ? SIGNAL.crimson : "#FFFFFF",
                color: reviewAction === "rejected" ? "#FFFFFF" : SIGNAL.obsidian,
              }}
            >
              Reject
            </button>
          </div>

          {reviewApp && (
            <div className="bg-[#F2F2F2] border border-[#070707]/20 p-4 space-y-2 text-sm">
              <p><span className="font-mono text-[10px] uppercase text-black/50 block">Motivation</span>{reviewApp.motivation}</p>
              <p><span className="font-mono text-[10px] uppercase text-black/50 block">Skills</span>{reviewApp.skills}</p>
              <p><span className="font-mono text-[10px] uppercase text-black/50 block">Availability</span>{reviewApp.availability}</p>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="font-mono text-[11px] font-bold uppercase text-black/70">
              Feedback (optional)
            </label>
            <textarea
              rows={3}
              value={reviewFeedback}
              onChange={(e) => setReviewFeedback(e.target.value)}
              placeholder="Add a note for the applicant…"
              className={`${INPUT_CLS} resize-none`}
            />
          </div>

          <div className="flex gap-2.5 pt-2">
            <button onClick={() => setReviewApp(null)} className={`${BTN_SECONDARY_CLS} flex-1`}>
              Cancel
            </button>
            <button
              onClick={() => void handleReview()}
              disabled={submittingReview}
              className={`${BTN_PRIMARY_CLS} flex-1`}
            >
              {submittingReview ? "Processing…" : `Confirm ${reviewAction === "approved" ? "Approve" : "Reject"}`}
            </button>
          </div>
        </div>
      </Modal>

      {/* ─── USER DETAIL MODAL ─────────────────────────────────── */}
      <Modal
        isOpen={!!detailUser || loadingDetail}
        onClose={() => {
          setDetailUser(null);
          setLoadingDetail(false);
        }}
        title={detailUser ? `${detailUser.firstName} ${detailUser.lastName}` : "Loading…"}
        size="lg"
      >
        {loadingDetail ? (
          <LoadingBlock label="Loading profile…" />
        ) : detailUser ? (
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <Avatar
                name={`${detailUser.firstName} ${detailUser.lastName}`}
                url={detailUser.profilePictureUrl}
                size="lg"
              />
              <div>
                <p className="font-display font-bold text-lg">
                  {detailUser.firstName} {detailUser.lastName}
                </p>
                <p className="text-sm text-black/60">{detailUser.email}</p>
                <p className="font-mono text-[10px] uppercase text-black/50 mt-0.5">
                  {[detailUser.level, detailUser.gender, detailUser.matricNumber].filter(Boolean).join(" · ")}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              {detailUser.phone && (
                <div className="bg-[#F2F2F2] border border-[#070707]/15 p-3">
                  <p className="font-mono text-[10px] uppercase text-black/45">Phone</p>
                  <p className="font-semibold">{detailUser.phone}</p>
                </div>
              )}
              {detailUser.bio && (
                <div className="bg-[#F2F2F2] border border-[#070707]/15 p-3 sm:col-span-2">
                  <p className="font-mono text-[10px] uppercase text-black/45">Bio</p>
                  <p className="text-black/80">{detailUser.bio}</p>
                </div>
              )}
            </div>

            {detailUser.pairs.length > 0 && (
              <div className="space-y-2">
                <p className="font-mono text-[10px] font-bold uppercase text-black/50">
                  Mentorship Pairs ({detailUser.pairs.length})
                </p>
                {detailUser.pairs.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-3 bg-[#F2F2F2] border border-[#070707]/15 px-3.5 py-2.5 text-sm"
                  >
                    <div>
                      <span className="font-bold">{p.mentorName}</span> →{" "}
                      <span className="font-bold">{p.menteeName}</span>
                    </div>
                    <span className="font-mono text-[10px] uppercase text-black/50">
                      {formatDate(p.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
