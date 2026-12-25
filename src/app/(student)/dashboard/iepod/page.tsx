"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useAuth } from "@/context/AuthContext";
import { usePermissions } from "@/context/PermissionsContext";
import { useRouter } from "next/navigation";
import Link from "next/link";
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
  TACTILE_DARK,
  TACTILE_LIGHT,
  TACTILE_LIME,
  TACTILE_TEAL,
  TACTILE_LAVENDER,
  TACTILE_CRIMSON,
} from "@/components/student/StudentPrimitives";
import {
  getMyIepodProfile,
  registerForIepod,
  resubmitIepodRegistration,
  listSocieties,
  commitToSociety,
  getLeaderboard,
  getQuizSystemLeaderboard,
  getHiddenTreasureForStudent,
  claimHiddenTreasure,
  PHASE_LABELS,
} from "@/lib/api";
import type {
  MyIepodProfile,
  Society,
  LeaderboardEntry,
  QuizSystemLeaderboardEntry,
  IepodPhase,
  HiddenTreasureStudentState,
} from "@/lib/api";

/* ─── Signal Palette & Constants ─────────────────────────── */

const SIGNAL = {
  crimson: "#F02B42",
  teal: "#3EA898",
  lavender: "#8E74D1",
  sunny: "#E0B434",
  lime: "#84CC3D",
  obsidian: "#070707",
} as const;

type Tab = "overview" | "tasks" | "leaderboard";

const TABS: { key: Tab; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "tasks", label: "Tasks & Challenges" },
  { key: "leaderboard", label: "Leaderboard" },
];

const PHASES: IepodPhase[] = ["stimulate", "carve", "pitch"];

const INPUT_CLS =
  "w-full bg-white border-2 border-[#070707] px-3.5 py-2.5 text-sm font-medium text-[#070707] placeholder:text-black/40 focus:outline-none focus:border-[#F02B42] transition-colors";

const INTEREST_OPTIONS = [
  "Manufacturing Systems",
  "Operations Research",
  "Supply Chain",
  "Quality Engineering",
  "Ergonomics & Human Factors",
  "Project Management",
  "Renewable Energy & Sustainability",
  "Robotics",
  "Electronics & Electrical Systems",
  "AI & Automation",
  "Data Science",
  "Agricultural Engineering",
  "Entrepreneurship & Innovation",
  "Finance & Investment",
  "Intellectual Property & Tech Law",
  "International Relations & Policy",
  "Engineering Diversity & Inclusion",
  "Startup Culture",
];

function hasSocietyName(
  entry: LeaderboardEntry | QuizSystemLeaderboardEntry,
): entry is LeaderboardEntry {
  return "societyName" in entry;
}

/* ─── Phase Timeline ─────────────────────────────────────── */

function PhaseTimeline({
  current,
  completed,
}: {
  current: IepodPhase;
  completed: IepodPhase[];
}) {
  return (
    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
      {PHASES.map((p, i) => {
        const isDone = completed.includes(p);
        const isCurrent = current === p;
        const bg = isDone
          ? SIGNAL.lime
          : isCurrent
            ? SIGNAL.teal
            : "#F2F2F2";
        return (
          <div key={p} className="flex items-center gap-2 shrink-0">
            <div
              className="flex items-center gap-2.5 px-4 py-2.5 border-2 border-[#070707]"
              style={{ backgroundColor: bg, color: SIGNAL.obsidian }}
            >
              <span className="font-mono text-xs font-bold">
                {isDone ? "✓" : `0${i + 1}`}
              </span>
              <span className="font-display font-bold text-xs uppercase tracking-wide whitespace-nowrap">
                {PHASE_LABELS[p]}
              </span>
            </div>
            {i < PHASES.length - 1 && (
              <div
                className="hidden sm:block w-6 h-1"
                style={{ backgroundColor: isDone ? SIGNAL.lime : "#D4D4D4" }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ─── Hidden Treasure Spot ───────────────────────────────── */

function HiddenTreasureSpot({
  isVisible,
  isClaimed,
  isClaiming,
  onClaim,
}: {
  isVisible: boolean;
  isClaimed: boolean;
  isClaiming: boolean;
  onClaim: () => void;
}) {
  if (!isVisible || isClaimed) return null;
  return (
    <button
      onClick={onClaim}
      disabled={isClaiming}
      title="Hidden treasure"
      className="group relative z-20 w-8 h-8 border-2 border-[#070707] flex items-center justify-center transition-transform hover:scale-110"
      style={{ backgroundColor: SIGNAL.sunny, color: SIGNAL.obsidian }}
    >
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 0l1.5 7.5L21 9l-7.5 1.5L12 18l-1.5-7.5L3 9l7.5-1.5z" />
      </svg>
      <span className="absolute top-9 right-0 whitespace-nowrap bg-[#070707] text-white font-mono text-[10px] font-bold uppercase px-2 py-1 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
        {isClaiming ? "Claiming…" : "Claim"}
      </span>
    </button>
  );
}

/* ─── Registration Form ──────────────────────────────────── */

function RegistrationForm({
  societies,
  onSubmit,
  submitLabel,
}: {
  societies: Society[];
  onSubmit: (data: {
    interests: string[];
    whyJoin: string;
    priorExperience?: string;
    preferredSocietyId?: string;
  }) => Promise<void>;
  submitLabel?: string;
}) {
  const [interests, setInterests] = useState<string[]>([]);
  const [whyJoin, setWhyJoin] = useState("");
  const [priorExperience, setPriorExperience] = useState("");
  const [preferredSociety, setPreferredSociety] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const isValid = interests.length > 0 && whyJoin.trim().length >= 10;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid || submitting) return;
    setSubmitting(true);
    try {
      await onSubmit({
        interests,
        whyJoin: whyJoin.trim(),
        priorExperience: priorExperience.trim() || undefined,
        preferredSocietyId: preferredSociety || undefined,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div>
        <div className="flex items-center justify-between gap-2 mb-2">
          <label className="font-mono text-[11px] font-bold uppercase text-black/70">
            Interest Areas * (pick 1–5)
          </label>
          <span className="font-mono text-[10px] text-black/50">{interests.length}/5 selected</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {INTEREST_OPTIONS.map((opt) => {
            const selected = interests.includes(opt);
            return (
              <button
                key={opt}
                type="button"
                onClick={() => {
                  if (selected) setInterests(interests.filter((i) => i !== opt));
                  else if (interests.length < 5) setInterests([...interests, opt]);
                }}
                className="px-2.5 py-1.5 border-2 font-mono text-[10px] font-bold uppercase transition-colors"
                style={{
                  backgroundColor: selected ? SIGNAL.lime : "#FFFFFF",
                  borderColor: selected ? SIGNAL.obsidian : "#D4D4D4",
                  color: SIGNAL.obsidian,
                }}
              >
                {selected ? "✓ " : ""}
                {opt}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <label className="font-mono text-[11px] font-bold uppercase text-black/70 mb-1.5 block">
          Why do you want to join IEPOD? * (min 10 chars)
        </label>
        <textarea
          value={whyJoin}
          onChange={(e) => setWhyJoin(e.target.value)}
          rows={4}
          maxLength={1000}
          placeholder="Share what you hope to build or learn…"
          className={`${INPUT_CLS} resize-none`}
        />
      </div>

      <div>
        <label className="font-mono text-[11px] font-bold uppercase text-black/70 mb-1.5 block">
          Prior Experience (optional)
        </label>
        <textarea
          value={priorExperience}
          onChange={(e) => setPriorExperience(e.target.value)}
          rows={3}
          maxLength={1000}
          placeholder="Any relevant projects, competitions, or skills…"
          className={`${INPUT_CLS} resize-none`}
        />
      </div>

      <div>
        <label
          htmlFor="preferred-society"
          className="font-mono text-[11px] font-bold uppercase text-black/70 mb-1.5 block"
        >
          Preferred Society (optional)
        </label>
        <select
          id="preferred-society"
          aria-label="Preferred Society"
          value={preferredSociety}
          onChange={(e) => setPreferredSociety(e.target.value)}
          className={INPUT_CLS}
        >
          <option value="">No preference yet</option>
          {societies.map((s) => (
            <option key={s._id} value={s._id}>
              {s.name} ({s.shortName})
            </option>
          ))}
        </select>
      </div>

      <button
        type="submit"
        disabled={!isValid || submitting}
        className={`${TACTILE_DARK} w-full justify-center px-6 py-3.5 font-mono text-xs font-bold uppercase tracking-wider disabled:opacity-40 disabled:cursor-not-allowed disabled:pointer-events-none`}
      >
        {submitting ? "Submitting…" : submitLabel || "Apply for IEPOD"}
      </button>
    </form>
  );
}

/* ─── Page ───────────────────────────────────────────────── */

export default function IepodStudentPage() {
  const { user } = useAuth();
  const { hasAnyPermission, loading: permissionsLoading } = usePermissions();
  const router = useRouter();

  const [profile, setProfile] = useState<MyIepodProfile | null>(null);
  const [societies, setSocieties] = useState<Society[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [quizLeaderboard, setQuizLeaderboard] = useState<QuizSystemLeaderboardEntry[]>([]);
  const [leaderboardView, setLeaderboardView] = useState<"general" | "quiz">("general");
  const [showPointsModal, setShowPointsModal] = useState(false);
  const [pointsHistoryView, setPointsHistoryView] = useState<"all" | "general" | "quiz">("all");
  const [treasureState, setTreasureState] = useState<HiddenTreasureStudentState | null>(null);
  const [claimingTreasure, setClaimingTreasure] = useState(false);
  const [loading, setLoading] = useState(true);
  const [committingSociety, setCommittingSociety] = useState<string | null>(null);
  const [showAlreadySubmittedBadge, setShowAlreadySubmittedBadge] = useState(false);
  const [activeTab, setActiveTab] = useState<Tab>("overview");

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchData = useCallback(async () => {
    try {
      const [profileData, societyData, lbData, quizLbData, treasureData] =
        await Promise.allSettled([
          getMyIepodProfile(),
          listSocieties(),
          getLeaderboard(50),
          getQuizSystemLeaderboard(50),
          getHiddenTreasureForStudent(),
        ]);

      if (!mountedRef.current) return;
      if (profileData.status === "fulfilled") setProfile(profileData.value);
      if (societyData.status === "fulfilled") setSocieties(societyData.value);
      if (lbData.status === "fulfilled") setLeaderboard(lbData.value);
      if (quizLbData.status === "fulfilled") setQuizLeaderboard(quizLbData.value);
      if (treasureData.status === "fulfilled") setTreasureState(treasureData.value);
    } catch {
      if (mountedRef.current) toast.error("Failed to load IEPOD data");
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) void fetchData();
  }, [user, fetchData]);

  useEffect(() => {
    if (permissionsLoading) return;
    if (hasAnyPermission(["iepod:manage", "iepod:view"])) {
      router.replace("/dashboard/iepod/manage");
    }
  }, [hasAnyPermission, permissionsLoading, router]);

  const handleRegister = async (data: {
    interests: string[];
    whyJoin: string;
    priorExperience?: string;
    preferredSocietyId?: string;
  }) => {
    try {
      const result = await registerForIepod(data);
      if (result?.alreadyRegistered || result?.reason === "already_registered") {
        toast.info("You are already registered for IEPOD this session.");
        setShowAlreadySubmittedBadge(true);
      } else {
        toast.success("Application submitted! You'll be notified once approved.");
        setShowAlreadySubmittedBadge(false);
      }
      await fetchData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Registration failed");
    }
  };

  const handleResubmit = async (data: {
    interests: string[];
    whyJoin: string;
    priorExperience?: string;
    preferredSocietyId?: string;
  }) => {
    try {
      await resubmitIepodRegistration(data);
      toast.success("Application resubmitted for review.");
      setShowAlreadySubmittedBadge(false);
      await fetchData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Resubmission failed");
    }
  };

  const handleCommitSociety = async (societyId: string) => {
    setCommittingSociety(societyId);
    try {
      const res = await commitToSociety(societyId);
      toast.success(res.message);
      await fetchData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to commit");
    } finally {
      setCommittingSociety(null);
    }
  };

  const handleClaimTreasure = async () => {
    if (!treasureState?.active || !treasureState.locationKey || claimingTreasure) return;
    setClaimingTreasure(true);
    try {
      const res = await claimHiddenTreasure(treasureState.locationKey);
      const rankHint = typeof res.rank === "number" ? ` (Rank #${res.rank})` : "";
      toast.success(`${res.message}${rankHint}`);
      setTreasureState((prev) =>
        prev ? { ...prev, claimed: true, claimedAt: new Date().toISOString() } : prev,
      );
      await fetchData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not claim treasure");
    } finally {
      setClaimingTreasure(false);
    }
  };

  const reg = profile?.registration;
  const isRegistered = Boolean(profile?.registered);
  const isApproved = isRegistered && reg?.status === "approved";
  const currentPhase = reg?.phase;
  const canAccessNicheAudit = currentPhase === "carve" || currentPhase === "pitch";
  const canAccessTeamEcosystem = currentPhase === "pitch";
  const preferredSociety =
    !profile?.society && reg?.preferredSocietyId
      ? societies.find((s) => s._id === reg.preferredSocietyId)
      : null;

  const activeLeaderboard = leaderboardView === "general" ? leaderboard : quizLeaderboard;
  const myLeaderboardEntry = activeLeaderboard.find((entry) => entry.userId === user?.id);
  const showMyPosition = Boolean(myLeaderboardEntry && myLeaderboardEntry.rank > 5);

  const allPointsHistory = useMemo(() => {
    const general = (profile?.pointsHistory ?? []).map((entry) => ({
      id: entry._id,
      board: "general" as const,
      label: entry.action,
      description: entry.description,
      points: entry.points,
      awardedAt: entry.awardedAt,
    }));
    const quiz = (profile?.quizPointsHistory ?? []).map((entry) => ({
      id: entry._id,
      board: "quiz" as const,
      label: entry.source,
      description: entry.description,
      points: entry.points,
      awardedAt: entry.awardedAt,
    }));
    return [...general, ...quiz].sort(
      (a, b) => new Date(b.awardedAt).getTime() - new Date(a.awardedAt).getTime(),
    );
  }, [profile]);

  const filteredPointsHistory =
    pointsHistoryView === "all"
      ? allPointsHistory
      : allPointsHistory.filter((entry) => entry.board === pointsHistoryView);

  const activeTreasureLocation = treasureState?.active ? treasureState.locationKey || "" : "";
  const treasureClaimed = Boolean(treasureState?.claimed);

  if (permissionsLoading || loading) {
    return (
      <main id="main-content" className="min-h-screen bg-[#F2F2F2] flex flex-col items-center justify-center gap-4 p-6">
        <GearSpinner size={68} className="text-[#070707]" accentColor="#84CC3D" label="Loading IEPOD" />
        <span className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-black/60">
          Loading IEPOD Hub…
        </span>
      </main>
    );
  }

  return (
    <main id="main-content" className="min-h-screen bg-[#F2F2F2] text-[#070707]">
      {/* ═══ FULL-VIEWPORT HERO + 4-TILE SIGNAL STRIP ═══ */}
      <div className="flex flex-col min-h-[calc(100svh-44px)]">
        <section className="relative flex-1 flex flex-col justify-center bg-[#070707] text-white border-b border-white/[0.12] overflow-x-clip">
          <HeroToroidalVortexCanvas variant="hero" />
          <FilmGrainOverlay opacity={0.48} />
          <LinedGrid dark withTicks />

          <div className="relative z-10 mx-auto w-full min-w-0 max-w-[1440px] px-4 sm:px-8 lg:px-10 py-14 sm:py-20 overflow-hidden">
            <div className="w-full min-w-0 max-w-3xl mx-auto flex flex-col items-center text-center space-y-4">
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/45">
                Process Drivers · Career Track
              </span>

              <TextReveal
                as="h1"
                trigger="onAppear"
                duration={140}
                pause={0}
                delay={0}
                text="IEPOD."
                revealColor="#84CC3D"
                revealColor2="#FFFFFF"
                beforeColor="rgba(255,255,255,0.14)"
                afterColor="#FFFFFF"
                className="font-display font-normal tracking-[-0.035em] text-4xl sm:text-5xl lg:text-6xl leading-[1.02] text-white"
              />

              <p className="text-sm sm:text-base text-white/65 max-w-lg leading-relaxed">
                Pick a society, run your niche audit, play live quizzes, and pitch real engineering ideas.
              </p>

              {isApproved && (
                <StickyPortalTabs
                  tabs={TABS}
                  activeTab={activeTab}
                  onChange={setActiveTab}
                  accentColor={SIGNAL.lime}
                />
              )}
            </div>
          </div>
        </section>

        {/* Full-width 4-tile signal strip */}
        <div className="w-full grid grid-cols-2 lg:grid-cols-4 border-b-2 border-[#070707]">
          <div
            style={{ backgroundColor: SIGNAL.lime, color: SIGNAL.obsidian }}
            className="px-5 sm:px-7 py-5 sm:py-6 border-r border-b lg:border-b-0 border-[#070707]/25"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-75">
              Points
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {isApproved ? (reg?.points ?? 0) : "—"}
            </p>
          </div>

          <div
            style={{ backgroundColor: SIGNAL.teal, color: SIGNAL.obsidian }}
            className="px-5 sm:px-7 py-5 sm:py-6 lg:border-r border-b lg:border-b-0 border-[#070707]/25"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-75">
              Phase
            </p>
            <p className="font-display font-bold text-xl sm:text-2xl mt-1 leading-none truncate">
              {isApproved && currentPhase ? PHASE_LABELS[currentPhase] : isRegistered ? reg?.status : "Open"}
            </p>
          </div>

          <div
            style={{ backgroundColor: SIGNAL.lavender, color: "#FFFFFF" }}
            className="px-5 sm:px-7 py-5 sm:py-6 border-r border-[#070707]/25"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-85">
              Leaderboard Rank
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {myLeaderboardEntry ? `#${myLeaderboardEntry.rank}` : "—"}
            </p>
          </div>

          <div
            style={{ backgroundColor: SIGNAL.sunny, color: SIGNAL.obsidian }}
            className="px-5 sm:px-7 py-5 sm:py-6"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-75">
              Society
            </p>
            <p className="font-display font-bold text-xl sm:text-2xl mt-1 leading-none truncate">
              {profile?.society?.shortName ?? preferredSociety?.shortName ?? "Unpicked"}
            </p>
          </div>
        </div>
      </div>

      {/* ═══ MAIN WORKSPACE ═══ */}
      <div className="mx-auto w-full max-w-7xl min-h-[75vh] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
        {/* NOT REGISTERED */}
        {!isRegistered && (
          <div className="grid lg:grid-cols-5 gap-6">
            <div className="lg:col-span-2 space-y-5">
              <div className="bg-[#070707] text-white border-2 border-[#070707] border-t-4 border-t-[#84CC3D] p-6 sm:p-8 space-y-5">
                <h2 className="font-display font-bold text-2xl" style={{ color: SIGNAL.lime }}>
                  How It Works
                </h2>
                <p className="text-sm text-white/70 leading-relaxed">
                  Three phases built to move you from curiosity to a pitched engineering solution.
                </p>
                <div className="space-y-3">
                  {PHASES.map((p, i) => (
                    <div key={p} className="flex items-center gap-3">
                      <span
                        className="w-8 h-8 flex items-center justify-center font-mono text-xs font-bold shrink-0"
                        style={{ backgroundColor: SIGNAL.lime, color: SIGNAL.obsidian }}
                      >
                        0{i + 1}
                      </span>
                      <span className="font-display font-bold text-sm">{PHASE_LABELS[p]}</span>
                    </div>
                  ))}
                </div>
              </div>
              <Link
                href="/iepod"
                className={`${TACTILE_LIGHT} w-full justify-between px-5 py-3 font-mono text-xs font-bold uppercase tracking-wider`}
              >
                <span>Learn more about IEPOD</span>
                <span>→</span>
              </Link>
            </div>

            <div className="lg:col-span-3 bg-white border-2 border-[#070707] border-t-4 border-t-[#3EA898] p-6 sm:p-8">
              <h3 className="font-display font-bold text-xl mb-5">Apply for IEPOD</h3>
              <RegistrationForm societies={societies} onSubmit={handleRegister} />
            </div>
          </div>
        )}

        {/* PENDING */}
        {isRegistered && reg?.status === "pending" && (
          <section className="max-w-2xl mx-auto bg-white border-2 border-[#070707] border-t-4 border-t-[#E0B434] p-8 text-center space-y-3">
            {showAlreadySubmittedBadge && (
              <span
                className="inline-block font-mono text-[10px] font-bold uppercase px-2.5 py-1"
                style={{ backgroundColor: SIGNAL.lime, color: SIGNAL.obsidian }}
              >
                Already Submitted
              </span>
            )}
            <h2 className="font-display font-bold text-2xl">Application Pending</h2>
            <p className="text-sm text-black/65">
              Your IEPOD application is in review. You&apos;ll get notified once a decision is made.
            </p>
            {reg.adminNote && (
              <p className="text-sm bg-[#F2F2F2] border-l-4 border-[#070707] p-3 text-left italic">
                {reg.adminNote}
              </p>
            )}
          </section>
        )}

        {/* REJECTED */}
        {isRegistered && reg?.status === "rejected" && (
          <section className="max-w-2xl mx-auto bg-white border-2 border-[#070707] border-t-4 border-t-[#F02B42] p-6 sm:p-8 space-y-5">
            <div className="space-y-1.5">
              <span className="inline-block font-mono text-[10px] font-bold uppercase px-2 py-0.5 bg-[#F02B42] text-white">
                Not Approved
              </span>
              <h2 className="font-display font-bold text-2xl">Update & Re-submit</h2>
              <p className="text-sm text-black/65">
                Review the note below, adjust your answers, and send it back in.
              </p>
            </div>
            {reg.adminNote && (
              <p className="text-sm bg-[#F2F2F2] border-l-4 border-[#F02B42] p-3 italic">
                {reg.adminNote}
              </p>
            )}
            <RegistrationForm
              societies={societies}
              onSubmit={handleResubmit}
              submitLabel="Re-submit IEPOD Application"
            />
          </section>
        )}

        {/* APPROVED — OVERVIEW */}
        {isApproved && activeTab === "overview" && (
          <div className="space-y-5">
            <div className="bg-white border-2 border-[#070707] border-t-4 border-t-[#84CC3D] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h3 className="font-display font-bold text-lg">Participants WhatsApp Group</h3>
                <p className="text-sm text-black/60">
                  Join the official IEPOD group for announcements and session reminders.
                </p>
              </div>
              <a
                href="https://chat.whatsapp.com/Cbx4hDBzlCKKg9FDW8bmiz"
                target="_blank"
                rel="noopener noreferrer"
                className={`${TACTILE_LIME} shrink-0 px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-wider`}
              >
                Join WhatsApp Group
              </a>
            </div>

            {treasureState?.active && (
              <div className="bg-white border-2 border-[#070707] border-t-4 border-t-[#E0B434] p-5 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <h4 className="font-display font-bold text-base">
                    {treasureState.title || "Hidden Treasure"}
                  </h4>
                  <p className="text-sm text-black/65">
                    {treasureState.clue || "A hidden spark is waiting somewhere on this page."}
                  </p>
                  <p className="font-mono text-[11px] font-bold uppercase text-black/70">
                    Reward: +{treasureState.points || 0} pts
                  </p>
                </div>
                <span
                  className="shrink-0 font-mono text-[10px] font-bold uppercase px-2.5 py-1"
                  style={{
                    backgroundColor: treasureClaimed ? SIGNAL.teal : SIGNAL.crimson,
                    color: treasureClaimed ? SIGNAL.obsidian : "#FFFFFF",
                  }}
                >
                  {treasureClaimed ? "Claimed" : "Active"}
                </span>
              </div>
            )}

            {reg?.isExternalStudent && (
              <div className="bg-white border-2 border-[#070707] border-t-4 border-t-[#3EA898] p-5">
                <h4 className="font-display font-bold text-sm">Cross-Department Participant</h4>
                <p className="text-sm text-black/65 mt-1">
                  Welcome from <strong>{reg.department}</strong>. You have full access to Niche Audit, team work, and quizzes.
                </p>
              </div>
            )}

            {/* Phase timeline */}
            <section className="bg-white border-2 border-[#070707] border-t-4 border-t-[#3EA898] p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-display font-bold text-xl">Your Journey</h3>
                <div className="flex items-center gap-2">
                  <span
                    className="font-mono text-xs font-bold px-2.5 py-1"
                    style={{ backgroundColor: SIGNAL.lime, color: SIGNAL.obsidian }}
                  >
                    {reg?.points ?? 0} pts
                  </span>
                  <HiddenTreasureSpot
                    isVisible={activeTreasureLocation === "phase_timeline"}
                    isClaimed={treasureClaimed}
                    isClaiming={claimingTreasure}
                    onClaim={handleClaimTreasure}
                  />
                </div>
              </div>
              {reg && <PhaseTimeline current={reg.phase} completed={reg.completedPhases} />}
            </section>

            {/* Society card */}
            <section className="bg-white border-2 border-[#070707] border-t-4 border-t-[#8E74D1] p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-display font-bold text-xl">
                  {profile?.society
                    ? "Your Society"
                    : preferredSociety
                      ? "Preferred Society"
                      : "Choose Your Society"}
                </h3>
                <HiddenTreasureSpot
                  isVisible={activeTreasureLocation === "society_card"}
                  isClaimed={treasureClaimed}
                  isClaiming={claimingTreasure}
                  onClaim={handleClaimTreasure}
                />
              </div>

              {profile?.society || preferredSociety ? (
                <div className="space-y-3">
                  <div>
                    <p className="font-display font-bold text-2xl">
                      {(profile?.society || preferredSociety)?.shortName}
                    </p>
                    <p className="text-sm text-black/75 mt-0.5">
                      {(profile?.society || preferredSociety)?.name}
                    </p>
                    <p className="font-mono text-[11px] uppercase text-black/50 mt-1">
                      {(profile?.society || preferredSociety)?.focusArea}
                    </p>
                  </div>
                  {!profile?.society && preferredSociety && (
                    <button
                      onClick={() => void handleCommitSociety(preferredSociety._id)}
                      disabled={committingSociety !== null}
                      className={`${TACTILE_DARK} px-5 py-2.5 font-mono text-xs font-bold uppercase disabled:opacity-40`}
                    >
                      {committingSociety === preferredSociety._id
                        ? "Confirming…"
                        : "Confirm Society"}
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {societies.slice(0, 4).map((s) => (
                    <button
                      key={s._id}
                      onClick={() => void handleCommitSociety(s._id)}
                      disabled={committingSociety !== null}
                      className="text-left bg-[#F2F2F2] border-2 border-[#070707] p-4 hover:bg-[#070707] hover:text-white transition-colors disabled:opacity-50"
                    >
                      <p className="font-display font-bold text-base">{s.shortName}</p>
                      <p className="font-mono text-[10px] uppercase opacity-65 mt-1">
                        {committingSociety === s._id ? "Joining…" : "Commit →"}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* APPROVED — TASKS & CHALLENGES */}
        {isApproved && activeTab === "tasks" && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Niche Audit */}
              <article className="bg-white border-2 border-[#070707] border-t-4 border-t-[#8E74D1] p-6 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display font-bold text-xl">Niche Audit</h3>
                    <HiddenTreasureSpot
                      isVisible={activeTreasureLocation === "niche_audit_card"}
                      isClaimed={treasureClaimed}
                      isClaiming={claimingTreasure}
                      onClaim={handleClaimTreasure}
                    />
                  </div>
                  {!canAccessNicheAudit ? (
                    <div className="space-y-2">
                      <span
                        className="inline-block font-mono text-[10px] font-bold uppercase px-2 py-0.5"
                        style={{ backgroundColor: SIGNAL.sunny, color: SIGNAL.obsidian }}
                      >
                        Unlocks in Carve Phase
                      </span>
                      <p className="text-sm text-black/65">
                        Current phase: {PHASE_LABELS[currentPhase || "stimulate"]}.
                      </p>
                    </div>
                  ) : profile?.nicheAudit ? (
                    <div className="space-y-2">
                      <span
                        className="inline-block font-mono text-[10px] font-bold uppercase px-2 py-0.5"
                        style={{ backgroundColor: SIGNAL.teal, color: SIGNAL.obsidian }}
                      >
                        Completed
                      </span>
                      <p className="text-sm text-black/75 line-clamp-3">
                        {profile.nicheAudit.focusProblem}
                      </p>
                    </div>
                  ) : (
                    <p className="text-sm text-black/65">
                      Define your focus area, constraints, and target problem.
                    </p>
                  )}
                </div>
                {canAccessNicheAudit && (
                  <Link
                    href="/dashboard/iepod/niche-audit"
                    className={`${TACTILE_LAVENDER} w-fit px-5 py-2.5 font-mono text-xs font-bold uppercase`}
                  >
                    {profile?.nicheAudit ? "Edit Audit →" : "Start Audit →"}
                  </Link>
                )}
              </article>

              {/* Hackathon Team */}
              <article className="bg-white border-2 border-[#070707] border-t-4 border-t-[#F02B42] p-6 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display font-bold text-xl">Hackathon Team</h3>
                    <HiddenTreasureSpot
                      isVisible={activeTreasureLocation === "team_card"}
                      isClaimed={treasureClaimed}
                      isClaiming={claimingTreasure}
                      onClaim={handleClaimTreasure}
                    />
                  </div>
                  {!canAccessTeamEcosystem ? (
                    <div className="space-y-2">
                      <span
                        className="inline-block font-mono text-[10px] font-bold uppercase px-2 py-0.5"
                        style={{ backgroundColor: SIGNAL.sunny, color: SIGNAL.obsidian }}
                      >
                        Opens in Pitch Phase
                      </span>
                      <p className="text-sm text-black/65">
                        Current phase: {PHASE_LABELS[currentPhase || "stimulate"]}.
                      </p>
                    </div>
                  ) : profile?.team ? (
                    <div className="space-y-1">
                      <p className="font-display font-bold text-lg">{profile.team.name}</p>
                      <p className="font-mono text-[11px] uppercase text-black/55">
                        {profile.team.members.length}/{profile.team.maxMembers} members ·{" "}
                        {profile.team.submissionCount} submission
                        {profile.team.submissionCount !== 1 ? "s" : ""}
                      </p>
                    </div>
                  ) : (
                    <p className="text-sm text-black/65">
                      Form or join a team for the finale pitch.
                    </p>
                  )}
                </div>
                {canAccessTeamEcosystem && (
                  <Link
                    href="/dashboard/iepod/team"
                    className={`${TACTILE_CRIMSON} w-fit px-5 py-2.5 font-mono text-xs font-bold uppercase`}
                  >
                    {profile?.team ? "Manage Team →" : "Find a Team →"}
                  </Link>
                )}
              </article>
            </div>

            {/* Quizzes & Challenges */}
            <section className="bg-white border-2 border-[#070707] border-t-4 border-t-[#3EA898] p-6 space-y-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display font-bold text-xl">Quizzes & Challenges</h3>
                <div className="flex items-center gap-3">
                  <HiddenTreasureSpot
                    isVisible={activeTreasureLocation === "quizzes_card"}
                    isClaimed={treasureClaimed}
                    isClaiming={claimingTreasure}
                    onClaim={handleClaimTreasure}
                  />
                  <Link
                    href="/dashboard/iepod/quizzes"
                    className="font-mono text-[11px] font-bold uppercase hover:text-[#F02B42]"
                  >
                    View all →
                  </Link>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div className="bg-[#F2F2F2] border border-[#070707]/20 p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-1">
                    <p className="font-mono text-[10px] font-bold uppercase text-black/50">
                      Live Arena
                    </p>
                    <p className="text-sm text-black/75">
                      Join host-led quiz rounds with live standings and timed reveals.
                    </p>
                  </div>
                  <Link
                    href="/dashboard/iepod/quizzes"
                    className={`${TACTILE_CRIMSON} w-full justify-center px-4 py-2.5 font-mono text-xs font-bold uppercase`}
                  >
                    Join Live Arena
                  </Link>
                </div>

                <div className="bg-[#F2F2F2] border border-[#070707]/20 p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-1">
                    <p className="font-mono text-[10px] font-bold uppercase text-black/50">
                      Practice Decks
                    </p>
                    <p className="text-sm text-black/75">
                      Run regular quiz sets, track your pace, and review past scores.
                    </p>
                  </div>
                  <Link
                    href="/dashboard/iepod/quizzes"
                    className={`${TACTILE_TEAL} w-full justify-center px-4 py-2.5 font-mono text-xs font-bold uppercase`}
                  >
                    Open Practice
                  </Link>
                </div>
              </div>

              {profile?.quizResults && profile.quizResults.length > 0 && (
                <div className="grid sm:grid-cols-2 gap-3 pt-2 border-t border-black/10">
                  {profile.quizResults.slice(0, 2).map((qr) => (
                    <div
                      key={qr._id}
                      className="flex items-center justify-between bg-[#F2F2F2] px-4 py-3 border border-[#070707]/15"
                    >
                      <div>
                        <p className="font-bold text-sm">Recent Score</p>
                        <p className="font-mono text-[10px] text-black/50">
                          {new Date(qr.submittedAt).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="font-display font-bold text-lg">
                          {qr.score}/{qr.maxScore}
                        </span>
                        <p className="font-mono text-[10px] text-black/55">{qr.percentage}%</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* APPROVED — LEADERBOARD */}
        {isApproved && activeTab === "leaderboard" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="bg-[#070707] text-white border-2 border-[#070707] border-t-4 border-t-[#84CC3D] p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-display font-bold text-xl" style={{ color: SIGNAL.lime }}>
                  Leaderboard
                </h3>
                <div className="flex items-center gap-2">
                  <HiddenTreasureSpot
                    isVisible={activeTreasureLocation === "leaderboard_card"}
                    isClaimed={treasureClaimed}
                    isClaiming={claimingTreasure}
                    onClaim={handleClaimTreasure}
                  />
                  <div className="inline-flex border border-white/25 p-1 gap-1">
                    {(["general", "quiz"] as const).map((view) => (
                      <button
                        key={view}
                        onClick={() => setLeaderboardView(view)}
                        className="px-3 py-1 font-mono text-[10px] font-bold uppercase transition-colors"
                        style={{
                          backgroundColor:
                            leaderboardView === view ? SIGNAL.lime : "transparent",
                          color:
                            leaderboardView === view ? SIGNAL.obsidian : "rgba(255,255,255,0.7)",
                        }}
                      >
                        {view}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {activeLeaderboard.length === 0 ? (
                <p className="py-8 text-center text-sm text-white/50">No rankings yet.</p>
              ) : (
                <div className="space-y-2">
                  {activeLeaderboard.slice(0, 5).map((entry) => {
                    const isMe = entry.userId === user?.id;
                    return (
                      <div
                        key={entry.userId}
                        className="flex items-center gap-3 px-3.5 py-2.5 border"
                        style={{
                          backgroundColor: isMe ? `${SIGNAL.lime}22` : "rgba(255,255,255,0.05)",
                          borderColor: isMe ? SIGNAL.lime : "rgba(255,255,255,0.12)",
                        }}
                      >
                        <span
                          className="font-mono text-xs font-bold w-7 text-center"
                          style={{ color: entry.rank <= 3 ? SIGNAL.sunny : "rgba(255,255,255,0.5)" }}
                        >
                          #{entry.rank}
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="font-bold text-sm truncate">
                            {entry.userName} {isMe ? "(You)" : ""}
                          </p>
                          {hasSocietyName(entry) && entry.societyName && (
                            <p className="font-mono text-[10px] uppercase text-white/45 truncate">
                              {entry.societyName}
                            </p>
                          )}
                        </div>
                        <span className="font-mono text-sm font-bold" style={{ color: SIGNAL.lime }}>
                          {entry.totalPoints}
                        </span>
                      </div>
                    );
                  })}
                  {showMyPosition && myLeaderboardEntry && (
                    <p
                      className="pt-2 font-mono text-[11px] uppercase"
                      style={{ color: SIGNAL.lime }}
                    >
                      Your position: #{myLeaderboardEntry.rank} ({myLeaderboardEntry.totalPoints} pts)
                    </p>
                  )}
                </div>
              )}
            </section>

            <section className="bg-white border-2 border-[#070707] border-t-4 border-t-[#E0B434] p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display font-bold text-xl">Recent Points</h3>
                <div className="flex items-center gap-2">
                  <HiddenTreasureSpot
                    isVisible={activeTreasureLocation === "points_history_card"}
                    isClaimed={treasureClaimed}
                    isClaiming={claimingTreasure}
                    onClaim={handleClaimTreasure}
                  />
                  {allPointsHistory.length > 0 && (
                    <button
                      onClick={() => setShowPointsModal(true)}
                      className={`${TACTILE_LIGHT} px-3.5 py-1.5 font-mono text-[10px] font-bold uppercase`}
                    >
                      Full History
                    </button>
                  )}
                </div>
              </div>

              {allPointsHistory.length === 0 ? (
                <p className="py-8 text-center text-sm text-black/55">
                  Complete quizzes and activities to earn points.
                </p>
              ) : (
                <div className="divide-y divide-black/10">
                  {allPointsHistory.slice(0, 6).map((p) => (
                    <div key={p.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-bold text-sm truncate">{p.description}</p>
                        <p className="font-mono text-[10px] uppercase text-black/50">
                          {p.board} · {p.label.replace(/_/g, " ")} ·{" "}
                          {new Date(p.awardedAt).toLocaleDateString()}
                        </p>
                      </div>
                      <span
                        className="shrink-0 font-mono text-xs font-bold px-2 py-1"
                        style={{ backgroundColor: SIGNAL.lime, color: SIGNAL.obsidian }}
                      >
                        {p.points > 0 ? "+" : ""}
                        {p.points}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {/* Points History Modal */}
      <Modal
        isOpen={showPointsModal}
        onClose={() => setShowPointsModal(false)}
        title="IEPOD Points History"
        size="lg"
      >
        <div className="space-y-4">
          <div className="inline-flex border-2 border-[#070707] bg-white p-1 gap-1">
            {(["all", "general", "quiz"] as const).map((view) => (
              <button
                key={view}
                onClick={() => setPointsHistoryView(view)}
                className={`px-3 py-1 font-mono text-[10px] font-bold uppercase ${
                  pointsHistoryView === view ? "bg-[#070707] text-white" : "text-black/60"
                }`}
              >
                {view}
              </button>
            ))}
          </div>

          <div className="max-h-[60vh] overflow-y-auto border-2 border-[#070707] divide-y divide-black/10">
            {filteredPointsHistory.length === 0 ? (
              <p className="p-8 text-center text-sm text-black/55">No points history found.</p>
            ) : (
              filteredPointsHistory.map((entry) => (
                <div key={entry.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold text-sm truncate">{entry.description}</p>
                    <p className="font-mono text-[10px] uppercase text-black/50">
                      {entry.board} · {entry.label.replace(/_/g, " ")} ·{" "}
                      {new Date(entry.awardedAt).toLocaleString()}
                    </p>
                  </div>
                  <span
                    className="shrink-0 font-mono text-xs font-bold px-2 py-1"
                    style={{ backgroundColor: SIGNAL.lime, color: SIGNAL.obsidian }}
                  >
                    {entry.points > 0 ? "+" : ""}
                    {entry.points}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>
    </main>
  );
}
