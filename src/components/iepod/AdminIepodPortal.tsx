"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { PermissionGate } from "@/lib/withAuth";
import { useAuth } from "@/context/AuthContext";
import { Modal, ConfirmModal } from "@/components/ui/Modal";
import Pagination from "@/components/ui/Pagination";
import {
  getWsUrl,
  getIepodStats,
  listRegistrations,
  updateRegistration,
  listSocieties,
  createSociety,
  updateSociety,
  deleteSociety,
  listQuizzes,
  createQuiz,
  startLiveQuizSession,
  advanceLiveQuizQuestion,
  skipLiveQuizQuestion,
  getLiveQuizParticipants,
  pauseLiveQuizSession,
  resumeLiveQuizSession,
  getLiveQuizState,
  forceResyncLiveQuiz,
  getLiveQuizReplay,
  revealLiveQuizFinalTop3,
  endLiveQuizSession,
  updateQuiz,
  deleteQuiz,
  listAllSubmissions,
  reviewSubmission,
  listTeams,
  assignMentor,
  awardBonusPoints,
  getLeaderboardAdmin,
  getQuizSystemLeaderboardAdmin,
  searchIepodMembers,
  listBonusPointHistory,
  reverseBonusPointsByBoard,
  resetIepodUserData,
  getHiddenTreasureAdmin,
  getHiddenTreasureWinnersFeed,
  rotateHiddenTreasureNow,
  setupHiddenTreasure,
  listNicheAudits,
  REG_STATUS_STYLES,
  TEAM_STATUS_STYLES,
  SUBMISSION_STATUS_STYLES,
  PHASE_LABELS,
  QUIZ_TYPE_LABELS,
} from "@/lib/api";
import type {
  IepodStats,
  IepodRegistration,
  Society,
  IepodQuiz,
  IepodSubmission,
  IepodTeam,
  LeaderboardEntry,
  QuizSystemLeaderboardEntry,
  IepodRegistrationStatus,
  IepodPhase,
  IepodSubmissionStatus,
  IepodQuizType,
  QuizQuestion,
  CreateSocietyData,
  CreateQuizData,
  NicheAudit,
  LiveQuizState,
  LiveLeaderboardItem,
  LiveParticipant,
  LiveReplayResponse,
  LiveQuizWsPacket,
  IepodMemberLookupEntry,
  BonusHistoryItem,
  HiddenTreasureAdminState,
  HiddenTreasureWinnersFeed,
} from "@/lib/api";
import { GearSpinner } from "@/components/ui/GearSpinner";
import {
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
} from "@/components/landing/MotionPrimitives";
import { TextReveal } from "@/components/landing/TextReveal";
import { StickyPortalTabs } from "@/components/student/StickyPortalTabs";
import {
  TACTILE_CRIMSON,
  TACTILE_DARK,
  TACTILE_GHOST,
  TACTILE_LIGHT,
  TACTILE_LIME,
  TACTILE_SNOW,
  TACTILE_TEAL,
  TACTILE_LAVENDER,
  TACTILE_SUNNY,
} from "@/components/student/StudentPrimitives";
import { getErrorMessage } from "@/lib/adminApiError";

const SIGNAL = {
  crimson: "#F02B42",
  teal: "#3EA898",
  lavender: "#8E74D1",
  sunny: "#E0B434",
  lime: "#84CC3D",
  obsidian: "#070707",
} as const;

function escapeHtml(value: string | number | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function regStatusBadgeStyle(status: IepodRegistrationStatus): { backgroundColor: string; color: string } {
  if (status === "approved") return { backgroundColor: SIGNAL.teal, color: "#FFFFFF" };
  if (status === "rejected") return { backgroundColor: SIGNAL.crimson, color: "#FFFFFF" };
  return { backgroundColor: SIGNAL.sunny, color: SIGNAL.obsidian };
}

function teamStatusBadgeStyle(status: string): { backgroundColor: string; color: string } {
  if (status === "active" || status === "approved") return { backgroundColor: SIGNAL.teal, color: "#FFFFFF" };
  if (status === "finalist" || status === "completed") return { backgroundColor: SIGNAL.lime, color: SIGNAL.obsidian };
  if (status === "disbanded" || status === "inactive") return { backgroundColor: SIGNAL.crimson, color: "#FFFFFF" };
  return { backgroundColor: SIGNAL.sunny, color: SIGNAL.obsidian };
}

function subStatusBadgeStyle(status: IepodSubmissionStatus): { backgroundColor: string; color: string } {
  if (status === "finalist") return { backgroundColor: SIGNAL.lime, color: SIGNAL.obsidian };
  if (status === "reviewed") return { backgroundColor: SIGNAL.teal, color: "#FFFFFF" };
  return { backgroundColor: SIGNAL.sunny, color: SIGNAL.obsidian };
}

function SwitchToggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex items-center gap-2.5 text-left disabled:opacity-50"
    >
      <span
        className="w-10 h-5 border-2 border-[#070707] p-0.5 flex items-center shrink-0 transition-colors"
        style={{
          backgroundColor: checked ? SIGNAL.teal : "#e4e4e0",
          justifyContent: checked ? "flex-end" : "flex-start",
        }}
      >
        <span className="w-3 h-3 bg-white border border-[#070707]" />
      </span>
      <span className="text-xs font-medium text-[#070707]">{label}</span>
    </button>
  );
}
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
} from "recharts";

/* â”€â”€â”€ Types â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
type Tab = "overview" | "registrations" | "societies" | "quizzes" | "teams" | "submissions" | "niche-audits" | "points";
const TABS: { key: Tab; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "registrations", label: "Registrations" },
  { key: "societies", label: "Societies" },
  { key: "quizzes", label: "Quizzes" },
  { key: "teams", label: "Teams" },
  { key: "submissions", label: "Submissions" },
  { key: "niche-audits", label: "Niche Audits" },
  { key: "points", label: "Points" },
];
const TAB_KEY_SET = new Set<Tab>(TABS.map((t) => t.key));
const REG_SUB_TABS = ["pending", "approved", "rejected"] as const;
const PAGE_SIZE = 20;
const POINTS_PAGE_SIZE = 20;
const HIGH_VALUE_DEDUCTION_CONFIRM_POINTS = 50;

function parseAdminIepodTab(value: string | null): Tab {
  return value && TAB_KEY_SET.has(value as Tab) ? (value as Tab) : "overview";
}

/* â”€â”€â”€ Helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
function formatDate(d: string) {
  return new Date(d).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" });
}
function csvEscape(value: string | number | null | undefined) {
  const raw = String(value ?? "");
  const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`;
  return safe;
}
function Spinner() {
  return (
    <div className="bg-white border-2 border-[#070707] py-16 flex flex-col items-center justify-center gap-3.5">
      <GearSpinner size={56} className="text-[#070707]" accentColor="#84CC3D" label="Loading" />
      <span className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-black/55">
        Loading…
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
function SearchInput({ value, onChange, placeholder, className = "" }: { value: string; onChange: (v: string) => void; placeholder: string; className?: string }) {
  return (
    <div className={`relative ${className}`}>
      <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#070707]/45 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
        <circle cx="11" cy="11" r="8" />
        <path d="m21 21-4.35-4.35" strokeLinecap="round" />
      </svg>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full pl-9 pr-4 py-2 bg-white border-2 border-[#070707] text-sm text-[#070707] placeholder:text-[#070707]/40 focus:outline-none focus:border-[#F02B42] transition-colors"
      />
    </div>
  );
}

/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
   ADMIN IEPOD PAGE
   â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */

export function AdminIepodPage() {
  const { getAccessToken } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<Tab>(() => parseAdminIepodTab(searchParams.get("tab")));
  const tabSyncReadyRef = useRef(false);

  /* â”€â”€ Stats â”€â”€ */
  const [stats, setStats] = useState<IepodStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);

  /* â”€â”€ Registrations â”€â”€ */
  const [registrations, setRegistrations] = useState<IepodRegistration[]>([]);
  const [regTotal, setRegTotal] = useState(0);
  const [regSubTab, setRegSubTab] = useState<string>("pending");
  const [regPhase, setRegPhase] = useState<string>("");
  const [regSearch, setRegSearch] = useState("");
  const [regLoading, setRegLoading] = useState(false);
  const [regPage, setRegPage] = useState(1);
  const [regDept, setRegDept] = useState<string>("");

  /* â”€â”€ Societies â”€â”€ */
  const [societies, setSocieties] = useState<Society[]>([]);
  const [socLoading, setSocLoading] = useState(false);
  const [showSocModal, setShowSocModal] = useState(false);
  const [editingSociety, setEditingSociety] = useState<Society | null>(null);
  const [socForm, setSocForm] = useState<CreateSocietyData>({ name: "", shortName: "", description: "", focusArea: "", color: "#C8F31D" });
  const [socSubmitting, setSocSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ type: string; id: string; name: string } | null>(null);

  /* â”€â”€ Quizzes â”€â”€ */
  const [quizzes, setQuizzes] = useState<IepodQuiz[]>([]);
  const [quizLoading, setQuizLoading] = useState(false);
  const [showQuizModal, setShowQuizModal] = useState(false);
  const [editingQuiz, setEditingQuiz] = useState<IepodQuiz | null>(null);
  const [quizForm, setQuizForm] = useState<CreateQuizData>({
    title: "",
    quizType: "general" as IepodQuizType,
    questions: [],
    isLive: false,
    intermissionSeconds: 8,
    revealResultsSeconds: 6,
    autoAdvance: true,
  });
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);
  const [quizDefaultQuestionTimer, setQuizDefaultQuestionTimer] = useState(20);
  const [quizSubmitting, setQuizSubmitting] = useState(false);
  const [liveJoinByQuizId, setLiveJoinByQuizId] = useState<Record<string, string>>({});
  const [liveActionByQuizId, setLiveActionByQuizId] = useState<Record<string, "start" | "startQuestion" | "skip" | "pause" | "resume" | "reveal" | "end" | "resync" | null>>({});
  const [endedLiveByQuizId, setEndedLiveByQuizId] = useState<Record<string, boolean>>({});
  const [liveStateByCode, setLiveStateByCode] = useState<Record<string, LiveQuizState & { leaderboard?: LiveLeaderboardItem[]; finalPodiumRevealed?: boolean }>>({});
  const [liveParticipantsByCode, setLiveParticipantsByCode] = useState<Record<string, LiveParticipant[]>>({});
  const [liveWsStatusByCode, setLiveWsStatusByCode] = useState<Record<string, "connecting" | "open" | "closed">>({});
  const [hostReceiptByQuizId, setHostReceiptByQuizId] = useState<Record<string, { action: string; actionId?: string; ackAt?: string }>>({});
  const liveWsRef = useRef<Record<string, WebSocket>>({});
  const liveReconnectRef = useRef<Record<string, ReturnType<typeof setTimeout> | null>>({});
  const liveHeartbeatRef = useRef<Record<string, ReturnType<typeof setInterval> | null>>({});
  const liveStateVersionByCodeRef = useRef<Record<string, number>>({});
  const [treasureAdminState, setTreasureAdminState] = useState<HiddenTreasureAdminState | null>(null);
  const [treasureWinnersFeed, setTreasureWinnersFeed] = useState<HiddenTreasureWinnersFeed>({ rounds: [] });
  const [treasureWinnersLoading, setTreasureWinnersLoading] = useState(false);
  const [treasureRotating, setTreasureRotating] = useState(false);
  const [treasureLoading, setTreasureLoading] = useState(false);
  const [treasureSaving, setTreasureSaving] = useState(false);

  /* â”€â”€ Teams â”€â”€ */
  const [teams, setTeams] = useState<IepodTeam[]>([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const [mentorInput, setMentorInput] = useState<Record<string, string>>({});
  const [teamSearch, setTeamSearch] = useState("");

  /* â”€â”€ Submissions â”€â”€ */
  const [submissions, setSubmissions] = useState<IepodSubmission[]>([]);
  const [subLoading, setSubLoading] = useState(false);
  const [subStatusFilter, setSubStatusFilter] = useState("");
  const [reviewingSub, setReviewingSub] = useState<IepodSubmission | null>(null);
  const [reviewForm, setReviewForm] = useState<{ status: IepodSubmissionStatus; feedback: string; score: string }>({ status: "reviewed", feedback: "", score: "" });
  const [reviewSubmitting, setReviewSubmitting] = useState(false);

  /* â”€â”€ Niche Audits â”€â”€ */
  const [nicheAudits, setNicheAudits] = useState<NicheAudit[]>([]);
  const [nicheTotal, setNicheTotal] = useState(0);
  const [nicheLoading, setNicheLoading] = useState(false);
  const [nicheSearch, setNicheSearch] = useState("");
  const [nichePage, setNichePage] = useState(1);
  const [viewingAudit, setViewingAudit] = useState<NicheAudit | null>(null);

  /* â”€â”€ Points/Leaderboard â”€â”€ */
  const [pointsView, setPointsView] = useState<"general" | "quiz" | "bonus-history">("general");
  const [pointsPage, setPointsPage] = useState(1);
  const [pointsTotal, setPointsTotal] = useState(0);
  const [pointsLoading, setPointsLoading] = useState(false);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [quizLeaderboard, setQuizLeaderboard] = useState<QuizSystemLeaderboardEntry[]>([]);
  const [bonusHistory, setBonusHistory] = useState<BonusHistoryItem[]>([]);
  const [reversingPointId, setReversingPointId] = useState<string | null>(null);
  const [bonusUserId, setBonusUserId] = useState("");
  const [bonusUserSearch, setBonusUserSearch] = useState("");
  const [bonusMemberOptions, setBonusMemberOptions] = useState<IepodMemberLookupEntry[]>([]);
  const [bonusMemberSearchLoading, setBonusMemberSearchLoading] = useState(false);
  const [bonusOperation, setBonusOperation] = useState<"add" | "deduct">("add");
  const [bonusTargetBoard, setBonusTargetBoard] = useState<"general" | "quiz">("general");
  const [bonusPoints, setBonusPoints] = useState("");
  const [bonusDesc, setBonusDesc] = useState("");
  const [bonusSubmitting, setBonusSubmitting] = useState(false);
  const [pendingDeductionConfirm, setPendingDeductionConfirm] = useState<{
    userId: string;
    userLabel: string;
    targetBoard: "general" | "quiz";
    points: number;
    description: string;
    currentBalance: number | null;
  } | null>(null);
  const [showResetUserModal, setShowResetUserModal] = useState(false);
  const [resetTargetMember, setResetTargetMember] = useState<IepodMemberLookupEntry | null>(null);
  const [resetReason, setResetReason] = useState("");
  const [resetBlockRejoin, setResetBlockRejoin] = useState(true);
  const [resetSubmitting, setResetSubmitting] = useState(false);

  /* â”€â”€ Reset pages on filter change â”€â”€ */
  useEffect(() => { setRegPage(1); }, [regSubTab, regPhase, regSearch, regDept]);
  useEffect(() => { setNichePage(1); }, [nicheSearch]);
  useEffect(() => { setPointsPage(1); }, [pointsView]);

  /* â”€â”€ Keep tab in sync with URL (?tab=quizzes) â”€â”€ */
  useEffect(() => {
    const nextTab = parseAdminIepodTab(searchParams.get("tab"));
    tabSyncReadyRef.current = true;
    setTab((prev) => (prev === nextTab ? prev : nextTab));
  }, [searchParams]);

  useEffect(() => {
    if (!tabSyncReadyRef.current) return;
    const normalizedCurrent = parseAdminIepodTab(searchParams.get("tab"));
    if (normalizedCurrent === tab) return;

    const params = new URLSearchParams(searchParams.toString());
    if (tab === "overview") params.delete("tab");
    else params.set("tab", tab);

    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [tab, searchParams, router, pathname]);

  /* â”€â”€ Fetchers â”€â”€ */
  const fetchStats = useCallback(async () => {
    setStatsLoading(true);
    try { setStats(await getIepodStats()); } catch (err) { toast.error(getErrorMessage(err, "Failed to load stats")); } finally { setStatsLoading(false); }
  }, []);

  const fetchRegistrations = useCallback(async () => {
    setRegLoading(true);
    try {
      const res = await listRegistrations({ status: regSubTab, phase: regPhase || undefined, department: regDept || undefined, search: regSearch || undefined, limit: PAGE_SIZE, skip: (regPage - 1) * PAGE_SIZE });
      setRegistrations(res.registrations); setRegTotal(res.total);
    } catch (err) { toast.error(getErrorMessage(err, "Failed to load registrations")); } finally { setRegLoading(false); }
  }, [regSubTab, regPhase, regSearch, regPage, regDept]);

  const fetchSocieties = useCallback(async () => {
    setSocLoading(true);
    try { setSocieties(await listSocieties(false)); } catch (err) { toast.error(getErrorMessage(err, "Failed to load societies")); } finally { setSocLoading(false); }
  }, []);

  const fetchQuizzes = useCallback(async () => {
    setQuizLoading(true);
    setTreasureLoading(true);
    setTreasureWinnersLoading(true);
    try {
      const [data, treasure, winnersFeed] = await Promise.all([
        listQuizzes(),
        getHiddenTreasureAdmin(),
        getHiddenTreasureWinnersFeed(5),
      ]);
      setQuizzes(data);
      setTreasureAdminState(treasure);
      setTreasureWinnersFeed(winnersFeed);
      const restored: Record<string, string> = {};
      data.forEach((quiz) => {
        const qId = quiz._id || quiz.id;
        if (qId && quiz.activeLiveJoinCode) {
          restored[qId] = quiz.activeLiveJoinCode;
        }
      });
      if (Object.keys(restored).length > 0) {
        setLiveJoinByQuizId((prev) => ({ ...restored, ...prev }));
      }
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to load quizzes"));
    } finally {
      setQuizLoading(false);
      setTreasureLoading(false);
      setTreasureWinnersLoading(false);
    }
  }, []);

  const refreshTreasureWinners = useCallback(async () => {
    setTreasureWinnersLoading(true);
    try {
      const feed = await getHiddenTreasureWinnersFeed(5);
      setTreasureWinnersFeed(feed);
    } catch {
      // Keep panel stable if feed refresh fails temporarily.
    } finally {
      setTreasureWinnersLoading(false);
    }
  }, []);

  const fetchTeams = useCallback(async () => {
    setTeamLoading(true);
    try { const res = await listTeams({}); setTeams(res.teams); } catch (err) { toast.error(getErrorMessage(err, "Failed to load teams")); } finally { setTeamLoading(false); }
  }, []);

  const fetchSubmissions = useCallback(async () => {
    setSubLoading(true);
    try { const res = await listAllSubmissions({ status: subStatusFilter || undefined, limit: 100 }); setSubmissions(res.submissions); } catch (err) { toast.error(getErrorMessage(err, "Failed to load submissions")); } finally { setSubLoading(false); }
  }, [subStatusFilter]);

  const fetchNicheAudits = useCallback(async () => {
    setNicheLoading(true);
    try { const res = await listNicheAudits({ search: nicheSearch || undefined, limit: PAGE_SIZE, skip: (nichePage - 1) * PAGE_SIZE }); setNicheAudits(res.audits); setNicheTotal(res.total); } catch (err) { toast.error(getErrorMessage(err, "Failed to load niche audits")); } finally { setNicheLoading(false); }
  }, [nicheSearch, nichePage]);

  const fetchPointsPanel = useCallback(async () => {
    setPointsLoading(true);
    try {
      const skip = (pointsPage - 1) * POINTS_PAGE_SIZE;
      if (pointsView === "general") {
        const res = await getLeaderboardAdmin(POINTS_PAGE_SIZE, skip);
        setLeaderboard(res.items);
        setPointsTotal(res.total);
      } else if (pointsView === "quiz") {
        const res = await getQuizSystemLeaderboardAdmin(POINTS_PAGE_SIZE, skip);
        setQuizLeaderboard(res.items);
        setPointsTotal(res.total);
      } else {
        const res = await listBonusPointHistory(POINTS_PAGE_SIZE, skip);
        setBonusHistory(res.items);
        setPointsTotal(res.total);
      }
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to load points panel"));
    } finally {
      setPointsLoading(false);
    }
  }, [pointsPage, pointsView]);

  const clearLocalLiveSession = useCallback((quizId: string, joinCode: string) => {
    setLiveJoinByQuizId((prev) => {
      if (!prev[quizId]) return prev;
      const next = { ...prev };
      delete next[quizId];
      return next;
    });
    setLiveStateByCode((prev) => {
      if (!prev[joinCode]) return prev;
      const next = { ...prev };
      delete next[joinCode];
      return next;
    });
    setLiveWsStatusByCode((prev) => {
      if (!prev[joinCode]) return prev;
      const next = { ...prev };
      delete next[joinCode];
      return next;
    });
    setLiveParticipantsByCode((prev) => {
      if (!prev[joinCode]) return prev;
      const next = { ...prev };
      delete next[joinCode];
      return next;
    });
    setEndedLiveByQuizId((prev) => ({ ...prev, [quizId]: true }));
  }, []);

  function rememberHostReceipt(quizId: string, action: string, data?: { actionId?: string; ackAt?: string }) {
    setHostReceiptByQuizId((prev) => ({
      ...prev,
      [quizId]: {
        action,
        actionId: data?.actionId,
        ackAt: data?.ackAt ?? new Date().toISOString(),
      },
    }));
  }

  async function runWithSilentTimeoutRetry<T>(runner: () => Promise<T>): Promise<T> {
    try {
      return await runner();
    } catch (err) {
      const msg = getErrorMessage(err, "Request failed");
      if (!/timed out|timeout|aborted/i.test(msg)) throw err;
      return await runner();
    }
  }

  const applyLiveStateForCode = useCallback((code: string, nextState: LiveQuizState & { leaderboard?: LiveLeaderboardItem[]; finalPodiumRevealed?: boolean }) => {
    const normalizedCode = code.trim().toUpperCase();
    const nextVersion = Number(nextState.stateVersion ?? 0);
    if (nextVersion > 0) {
      const currentVersion = liveStateVersionByCodeRef.current[normalizedCode] ?? 0;
      if (nextVersion < currentVersion) return false;
      liveStateVersionByCodeRef.current[normalizedCode] = nextVersion;
    }
    setLiveStateByCode((prev) => ({ ...prev, [normalizedCode]: nextState }));
    return true;
  }, []);

  /* â”€â”€ Trigger fetches â”€â”€ */
  useEffect(() => {
    if (tab === "overview") fetchStats();
    if (tab === "registrations") fetchRegistrations();
    if (tab === "societies") fetchSocieties();
    if (tab === "quizzes") fetchQuizzes();
    if (tab === "teams") fetchTeams();
    if (tab === "submissions") fetchSubmissions();
    if (tab === "niche-audits") fetchNicheAudits();
    if (tab === "points") fetchPointsPanel();
  }, [tab, fetchStats, fetchRegistrations, fetchSocieties, fetchQuizzes, fetchTeams, fetchSubmissions, fetchNicheAudits, fetchPointsPanel]);

  /* â”€â”€ Filtered teams (client-side) â”€â”€ */
  const filteredTeams = useMemo(() => {
    if (!teamSearch.trim()) return teams;
    const q = teamSearch.toLowerCase();
    return teams.filter(t => t.name.toLowerCase().includes(q) || t.problemStatement.toLowerCase().includes(q) || t.members.some(m => m.userName.toLowerCase().includes(q)));
  }, [teams, teamSearch]);

  useEffect(() => {
    if (tab !== "points") return;
    const search = bonusUserSearch.trim();
    if (search.length < 2) {
      setBonusMemberOptions([]);
      setResetTargetMember(null);
      return;
    }

    const timer = setTimeout(async () => {
      setBonusMemberSearchLoading(true);
      try {
        const res = await searchIepodMembers(search, 8);
        setBonusMemberOptions(res.items);
      } catch {
        setBonusMemberOptions([]);
      } finally {
        setBonusMemberSearchLoading(false);
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [bonusUserSearch, tab]);

  useEffect(() => {
    if (tab !== "quizzes") return;

    const activeCodes = new Set(
      Object.values(liveJoinByQuizId)
        .map((c) => c.trim().toUpperCase())
        .filter(Boolean),
    );

    const cleanupCode = (code: string) => {
      const socket = liveWsRef.current[code];
      if (socket) {
        socket.onclose = null;
        socket.close();
        delete liveWsRef.current[code];
      }
      if (liveReconnectRef.current[code]) {
        clearTimeout(liveReconnectRef.current[code]!);
        liveReconnectRef.current[code] = null;
      }
      if (liveHeartbeatRef.current[code]) {
        clearInterval(liveHeartbeatRef.current[code]!);
        liveHeartbeatRef.current[code] = null;
      }
      setLiveWsStatusByCode((prev) => {
        const next = { ...prev };
        delete next[code];
        return next;
      });
      setLiveStateByCode((prev) => {
        const next = { ...prev };
        delete next[code];
        return next;
      });
    };

    Object.keys(liveWsRef.current).forEach((code) => {
      if (!activeCodes.has(code)) cleanupCode(code);
    });

    const connectCode = async (code: string, retryToken?: string) => {
      if (liveWsRef.current[code]) return;
      const token = retryToken ?? (await getAccessToken());
      if (!token) return;

      setLiveWsStatusByCode((prev) => ({ ...prev, [code]: "connecting" }));
      const wsUrl = getWsUrl(`/api/v1/iepod/quizzes/live/${encodeURIComponent(code)}/ws?token=${encodeURIComponent(token)}`);
      const ws = new WebSocket(wsUrl);
      liveWsRef.current[code] = ws;

      ws.onopen = () => {
        setLiveWsStatusByCode((prev) => ({ ...prev, [code]: "open" }));
        if (liveHeartbeatRef.current[code]) clearInterval(liveHeartbeatRef.current[code]!);
        liveHeartbeatRef.current[code] = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "ping" }));
          }
        }, 30000);
      };

      ws.onmessage = (event) => {
        try {
          const packet = JSON.parse(event.data) as LiveQuizWsPacket;
          if (packet.type !== "live_state") return;
          const data = packet.data;
          if (!data) return;
          applyLiveStateForCode(code, data);
        } catch {
          // Ignore malformed packets to keep host UI stable.
        }
      };

      ws.onclose = () => {
        setLiveWsStatusByCode((prev) => ({ ...prev, [code]: "closed" }));
        if (liveHeartbeatRef.current[code]) {
          clearInterval(liveHeartbeatRef.current[code]!);
          liveHeartbeatRef.current[code] = null;
        }
        delete liveWsRef.current[code];
        if (activeCodes.has(code)) {
          liveReconnectRef.current[code] = setTimeout(() => {
            void connectCode(code);
          }, 3000);
        }
      };

      ws.onerror = () => ws.close();
    };

    activeCodes.forEach((code) => {
      if (!liveWsRef.current[code]) {
        void connectCode(code);
      }
    });

  }, [liveJoinByQuizId, getAccessToken, tab]);

  useEffect(() => {
    return () => {
      Object.keys(liveWsRef.current).forEach((code) => {
        const socket = liveWsRef.current[code];
        if (socket) {
          socket.onclose = null;
          socket.close();
        }
        if (liveReconnectRef.current[code]) clearTimeout(liveReconnectRef.current[code]!);
        if (liveHeartbeatRef.current[code]) clearInterval(liveHeartbeatRef.current[code]!);
      });
    };
  }, []);

  useEffect(() => {
    if (tab !== "quizzes") return;
    const codes = Array.from(new Set(Object.values(liveJoinByQuizId).filter(Boolean)));
    if (codes.length === 0) return;

    let cancelled = false;
    const hydrateState = async () => {
      await Promise.all(
        codes.map(async (code) => {
          try {
            const next = await getLiveQuizState(code, { showErrorToast: false, timeout: 12000 });
            if (!cancelled) {
              applyLiveStateForCode(code, next);
            }
          } catch {
            // Ignore transient refresh errors; ws and subsequent polls will recover.
          }
        }),
      );
    };

    void hydrateState();
    const timer = setInterval(() => {
      void hydrateState();
    }, 1000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [tab, liveJoinByQuizId]);

  useEffect(() => {
    if (tab !== "quizzes") return;
    let cancelled = false;

    const refresh = async () => {
      try {
        const feed = await getHiddenTreasureWinnersFeed(5);
        if (!cancelled) {
          setTreasureWinnersFeed(feed);
        }
      } catch {
        // Ignore feed poll jitter; next interval will recover.
      }
    };

    void refresh();
    const timer = setInterval(() => {
      void refresh();
    }, 12000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [tab]);

  useEffect(() => {
    if (tab !== "quizzes") return;
    const codes = Array.from(new Set(Object.values(liveJoinByQuizId).filter(Boolean)));
    if (codes.length === 0) return;

    let cancelled = false;
    const hydrateParticipants = async () => {
      await Promise.all(
        codes.map(async (code) => {
          try {
            const roster = await getLiveQuizParticipants(code, { showErrorToast: false, timeout: 12000 });
            if (!cancelled) {
              setLiveParticipantsByCode((prev) => ({ ...prev, [code]: roster.participants || [] }));
            }
          } catch {
            // Ignore transient participant refresh errors; next poll will reconcile.
          }
        }),
      );
    };

    void hydrateParticipants();
    const timer = setInterval(() => {
      void hydrateParticipants();
    }, 2500);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [tab, liveJoinByQuizId]);

  /* â”€â”€ Handlers â”€â”€ */
  async function handleUpdateRegistration(id: string, status: IepodRegistrationStatus, adminNote?: string, phase?: IepodPhase) {
    try { await updateRegistration(id, { status, adminNote, phase }); toast.success(`Registration ${status}`); fetchRegistrations(); } catch (err) { toast.error(getErrorMessage(err, "Failed to update registration")); }
  }

  async function handleStartQuestionOne(quiz: IepodQuiz) {
    const qId = quiz._id || quiz.id;
    if (!qId) return;
    if (liveActionByQuizId[qId]) return;
    const joinCode = liveJoinByQuizId[qId];
    if (!joinCode) {
      toast.error("No live session found for this quiz");
      return;
    }

    setLiveActionByQuizId((prev) => ({ ...prev, [qId]: "startQuestion" }));
    try {
      const expectedStateVersion = liveStateByCode[joinCode]?.stateVersion;
      const next = await runWithSilentTimeoutRetry(() => advanceLiveQuizQuestion(joinCode, {
        showErrorToast: false,
        timeout: 45000,
        actionId: crypto.randomUUID(),
        expectedStateVersion,
      }));
      const recovered = await getLiveQuizState(joinCode, { showErrorToast: false, timeout: 15000 });
      applyLiveStateForCode(joinCode, recovered);
      rememberHostReceipt(qId, "start-question-1", { actionId: next.actionId, ackAt: next.ackAt });
      toast.success("Question 1 started");
    } catch (err) {
      const errMsg = getErrorMessage(err, "Failed to start Question 1");
      const status = (typeof err === "object" && err !== null && "status" in err)
        ? Number((err as { status?: unknown }).status)
        : undefined;
      const staleOrConflict = status === 409 || /stale state|duplicate host action|conflict/i.test(errMsg);
      const timeoutLike = /timed out|timeout|aborted/i.test(errMsg);
      if (staleOrConflict) {
        try {
          const reconciled = await getLiveQuizState(joinCode, { showErrorToast: false, timeout: 15000 });
          applyLiveStateForCode(joinCode, reconciled);

          // If Question 1 already started (race between host action and state hydration), treat as success.
          if ((reconciled.currentQuestionIndex ?? -1) >= 0 || reconciled.status === "ended") {
            toast.success("Question 1 started");
            return;
          }

          // Retry once with fresh stateVersion after reconciliation.
          const retried = await runWithSilentTimeoutRetry(() => advanceLiveQuizQuestion(joinCode, {
            showErrorToast: false,
            timeout: 45000,
            actionId: crypto.randomUUID(),
            expectedStateVersion: reconciled.stateVersion,
          }));
          const recovered = await getLiveQuizState(joinCode, { showErrorToast: false, timeout: 15000 });
          applyLiveStateForCode(joinCode, recovered);
          rememberHostReceipt(qId, "start-question-1", { actionId: retried.actionId, ackAt: retried.ackAt });
          toast.success("Question 1 started");
          return;
        } catch {
          // Fall through to timeout/general handling below.
        }
      }
      if (timeoutLike) {
        try {
          const recovered = await getLiveQuizState(joinCode, { showErrorToast: false, timeout: 20000 });
          applyLiveStateForCode(joinCode, recovered);
          if ((recovered.currentQuestionIndex ?? -1) >= 0 || recovered.status === "ended") {
            toast.success("Question start applied (confirmed after timeout)");
            return;
          }
        } catch {
          // Fall through to the original error toast if reconciliation fails.
        }
      }
      toast.error(errMsg);
    } finally {
      setLiveActionByQuizId((prev) => ({ ...prev, [qId]: null }));
    }
  }

  async function handleSaveSociety(e: React.FormEvent) {
    e.preventDefault();
    if (!socForm.name || !socForm.shortName || !socForm.description || !socForm.focusArea) { toast.error("All required fields must be filled"); return; }
    setSocSubmitting(true);
    try {
      if (editingSociety) { await updateSociety(editingSociety._id, socForm); toast.success("Society updated"); }
      else { await createSociety(socForm); toast.success("Society created"); }
      await fetchSocieties(); closeSocModal();
    } catch (err) { toast.error(getErrorMessage(err, "Failed to save society")); } finally { setSocSubmitting(false); }
  }

  function closeSocModal() {
    setShowSocModal(false); setEditingSociety(null);
    setSocForm({ name: "", shortName: "", description: "", focusArea: "", color: "#C8F31D" });
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return;
    try {
      if (deleteTarget.type === "society") { await deleteSociety(deleteTarget.id); toast.success("Society deleted"); await fetchSocieties(); }
      else if (deleteTarget.type === "quiz") { await deleteQuiz(deleteTarget.id); toast.success("Quiz deleted"); await fetchQuizzes(); }
    } catch (err) { toast.error(getErrorMessage(err, "Failed to delete item")); } finally { setDeleteTarget(null); }
  }

  async function handleSaveQuiz(e: React.FormEvent) {
    e.preventDefault();
    if (!quizForm.title || quizQuestions.length === 0) { toast.error("Title and at least one question required"); return; }
    setQuizSubmitting(true);
    try {
      const normalizedQuestions = quizQuestions.map((question) => ({
        ...question,
        // Keep quiz scoring deterministic across quiz types.
        points: 10,
      }));
      const payload = { ...quizForm, questions: normalizedQuestions, autoAdvance: true };
      const editingQuizId = editingQuiz?._id || editingQuiz?.id;
      if (editingQuizId) {
        await updateQuiz(editingQuizId, payload);
        toast.success("Quiz updated");
      } else {
        await createQuiz(payload);
        toast.success("Quiz created");
      }
      await fetchQuizzes(); closeQuizModal();
    } catch (err) { toast.error(getErrorMessage(err, "Failed to save quiz")); } finally { setQuizSubmitting(false); }
  }

  function openQuizModalForEdit(quiz: IepodQuiz) {
    setEditingQuiz(quiz);
    setQuizForm({
      title: quiz.title,
      description: quiz.description || "",
      quizType: (quiz.quizType || "general") as IepodQuizType,
      questions: quiz.questions || [],
      isLive: Boolean(quiz.isLive),
      intermissionSeconds: quiz.intermissionSeconds ?? 8,
      revealResultsSeconds: quiz.revealResultsSeconds ?? 6,
      autoAdvance: true,
      phase: quiz.phase || undefined,
      timeLimitMinutes: quiz.timeLimitMinutes ?? undefined,
    });
    setQuizQuestions((quiz.questions || []).map((q) => ({
      ...q,
      timeLimitSeconds: Number(q.timeLimitSeconds || 20),
    })));
    setQuizDefaultQuestionTimer(Number(quiz.questions?.[0]?.timeLimitSeconds || 20));
    setShowQuizModal(true);
  }

  function closeQuizModal() {
    setShowQuizModal(false);
    setEditingQuiz(null);
    setQuizForm({
      title: "",
      quizType: "general",
      questions: [],
      isLive: false,
      intermissionSeconds: 8,
      revealResultsSeconds: 6,
      autoAdvance: true,
    });
    setQuizQuestions([]);
    setQuizDefaultQuestionTimer(20);
  }

  async function handleSaveTreasure(config: {
    isEnabled: boolean;
    title: string;
    clue: string;
    points: number;
    locationPool: string[];
    autoRotateDaily: boolean;
    placementDifficulty: "easy" | "balanced" | "hard";
    dailyWindowEnabled: boolean;
    dailyStartHourUtc: number;
    dailyEndHourUtc: number;
    campaignStartAt?: string | null;
    campaignEndAt?: string | null;
    finderMode: "unlimited" | "first_bonus" | "top_n";
    firstFinderBonusPoints: number;
    topNFinders: number;
    antiAbuseEnabled: boolean;
    claimCooldownSeconds: number;
    maxAttemptsPerMinutePerIp: number;
    maxAttemptsPerMinutePerUser: number;
  }) {
    setTreasureSaving(true);
    try {
      const updated = await setupHiddenTreasure(config);
      setTreasureAdminState(updated);
      await refreshTreasureWinners();
      toast.success(updated.isEnabled ? "Hidden treasure configured" : "Hidden treasure disabled");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to save hidden treasure"));
    } finally {
      setTreasureSaving(false);
    }
  }

  async function handleRotateTreasureNow() {
    setTreasureRotating(true);
    try {
      const result = await rotateHiddenTreasureNow();
      const [freshTreasure, winnersFeed] = await Promise.all([
        getHiddenTreasureAdmin(),
        getHiddenTreasureWinnersFeed(5),
      ]);
      setTreasureAdminState(freshTreasure);
      setTreasureWinnersFeed(winnersFeed);
      toast.success(`Treasure rotated: ${result.locationLabel}`);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to rotate treasure round"));
    } finally {
      setTreasureRotating(false);
    }
  }

  async function handleToggleQuizLive(quiz: IepodQuiz) {
    const qId = quiz._id || quiz.id;
    if (!qId) return;
    try { await updateQuiz(qId, { isLive: !quiz.isLive }); toast.success(quiz.isLive ? "Quiz unpublished" : "Quiz published"); fetchQuizzes(); } catch (err) { toast.error(getErrorMessage(err, "Failed to update quiz")); }
  }

  async function handleStartLive(quiz: IepodQuiz) {
    const qId = quiz._id || quiz.id;
    if (!qId) return;
    if (liveActionByQuizId[qId]) return;
    setLiveActionByQuizId((prev) => ({ ...prev, [qId]: "start" }));
    try {
      const started = await runWithSilentTimeoutRetry(() => startLiveQuizSession(qId, 20, { showErrorToast: false, timeout: 45000 }));
      setEndedLiveByQuizId((prev) => {
        if (!prev[qId]) return prev;
        const next = { ...prev };
        delete next[qId];
        return next;
      });
      setLiveJoinByQuizId((prev) => ({ ...prev, [qId]: started.joinCode }));
      rememberHostReceipt(qId, "start-live", { actionId: started.actionId, ackAt: started.ackAt });
      try {
        const state = await getLiveQuizState(started.joinCode, { showErrorToast: false, timeout: 12000 });
        applyLiveStateForCode(started.joinCode, state);
      } catch {
        // WebSocket state push will hydrate shortly.
      }
      toast.success(`Live session started. Code: ${started.joinCode}`);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to start live session"));
    } finally {
      setLiveActionByQuizId((prev) => ({ ...prev, [qId]: null }));
    }
  }

  async function handleRevealLiveFinalTop3(quiz: IepodQuiz) {
    const qId = quiz._id || quiz.id;
    if (!qId) return;
    if (liveActionByQuizId[qId]) return;
    const joinCode = liveJoinByQuizId[qId];
    if (!joinCode) {
      toast.error("Start a live session first");
      return;
    }
    setLiveActionByQuizId((prev) => ({ ...prev, [qId]: "reveal" }));
    try {
      const cached = liveStateByCode[joinCode];
      const before = cached || await getLiveQuizState(joinCode, { showErrorToast: false, timeout: 6000 });
      if (before.status !== "ended") {
        toast.info("Final Top 3 reveal is available after session end.");
        return;
      }
      if (before.finalPodiumRevealed) {
        toast.info("Final podium is already revealed.");
        return;
      }
      const expectedStateVersion = before.stateVersion;
      const revealed = await revealLiveQuizFinalTop3(joinCode, {
        showErrorToast: false,
        timeout: 20000,
        actionId: crypto.randomUUID(),
        expectedStateVersion,
      });
      applyLiveStateForCode(joinCode, {
        ...before,
        finalPodiumRevealed: true,
      });
      rememberHostReceipt(qId, "reveal-top-3", { actionId: revealed.actionId, ackAt: revealed.ackAt });
      toast.success("Final Top 3 reveal is now live");

      // Reconcile in background; do not block host success path on follow-up fetch latency.
      void (async () => {
        try {
          const recovered = await getLiveQuizState(joinCode, { showErrorToast: false, timeout: 8000 });
          applyLiveStateForCode(joinCode, recovered);
        } catch {
          // WebSocket push and subsequent polls will converge state.
        }
      })();
    } catch (err) {
      const optimistic = liveStateByCode[joinCode];
      if (optimistic?.finalPodiumRevealed) {
        rememberHostReceipt(qId, "reveal-top-3", { ackAt: new Date().toISOString() });
        toast.success("Final Top 3 reveal already applied");
        return;
      }
      const errMsg = getErrorMessage(err, "Failed to reveal final top 3");
      const status = (typeof err === "object" && err !== null && "status" in err)
        ? Number((err as { status?: unknown }).status)
        : undefined;
      const staleOrConflict = status === 409 || /stale state|duplicate host action|conflict/i.test(errMsg);
      const timeoutLike = /timed out|timeout|aborted/i.test(errMsg);

      if (staleOrConflict) {
        try {
          const reconciled = await getLiveQuizState(joinCode, { showErrorToast: false, timeout: 10000 });
          applyLiveStateForCode(joinCode, reconciled);

          if (reconciled.finalPodiumRevealed) {
            rememberHostReceipt(qId, "reveal-top-3", { ackAt: new Date().toISOString() });
            toast.success("Final Top 3 reveal already applied");
            return;
          }

          if (reconciled.status !== "ended") {
            toast.info("Final Top 3 reveal is available after session end.");
            return;
          }

          const retried = await revealLiveQuizFinalTop3(joinCode, {
            showErrorToast: false,
            timeout: 20000,
            actionId: crypto.randomUUID(),
            expectedStateVersion: reconciled.stateVersion,
          });
          const refreshed = await getLiveQuizState(joinCode, { showErrorToast: false, timeout: 10000 });
          applyLiveStateForCode(joinCode, refreshed);
          rememberHostReceipt(qId, "reveal-top-3", { actionId: retried.actionId, ackAt: retried.ackAt });
          toast.success("Final Top 3 reveal is now live");
          return;
        } catch {
          // Fall through to timeout/general handling.
        }
      }

      if (timeoutLike) {
        for (let attempt = 0; attempt < 3; attempt += 1) {
          if (attempt > 0) {
            await new Promise((resolve) => window.setTimeout(resolve, 1000));
          }
          const liveSnapshot = liveStateByCode[joinCode];
          if (liveSnapshot?.finalPodiumRevealed) {
            rememberHostReceipt(qId, "reveal-top-3", { ackAt: new Date().toISOString() });
            toast.success("Final Top 3 reveal applied");
            return;
          }
          try {
            const recovered = await getLiveQuizState(joinCode, { showErrorToast: false, timeout: 6000 });
            applyLiveStateForCode(joinCode, recovered);
            if (recovered.finalPodiumRevealed) {
              toast.success("Final Top 3 reveal applied (confirmed after timeout)");
              return;
            }
          } catch {
            // Keep trying a few times before showing the original timeout message.
          }
        }
      }
      toast.error(errMsg);
    } finally {
      setLiveActionByQuizId((prev) => ({ ...prev, [qId]: null }));
    }
  }

  async function handleSkipQuestionEarly(quiz: IepodQuiz) {
    const qId = quiz._id || quiz.id;
    if (!qId) return;
    if (liveActionByQuizId[qId]) return;
    const joinCode = liveJoinByQuizId[qId];
    if (!joinCode) {
      toast.error("No active live code found for this quiz");
      return;
    }

    setLiveActionByQuizId((prev) => ({ ...prev, [qId]: "skip" }));
    try {
      const expectedStateVersion = liveStateByCode[joinCode]?.stateVersion;
      const skipped = await skipLiveQuizQuestion(joinCode, {
        showErrorToast: false,
        timeout: 20000,
        actionId: crypto.randomUUID(),
        expectedStateVersion,
      });
      const recovered = await getLiveQuizState(joinCode, { showErrorToast: false, timeout: 10000 });
      applyLiveStateForCode(joinCode, recovered);
      rememberHostReceipt(qId, "skip-question", { actionId: skipped.actionId, ackAt: skipped.ackAt });
      toast.success("Question ended early. Reveal phase started.");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to end question early"));
    } finally {
      setLiveActionByQuizId((prev) => ({ ...prev, [qId]: null }));
    }
  }

  async function handleEndLive(quiz: IepodQuiz) {
    const qId = quiz._id || quiz.id;
    if (!qId) return;
    if (liveActionByQuizId[qId]) return;
    const joinCode = liveJoinByQuizId[qId];
    if (!joinCode) {
      toast.error("No active live code found for this quiz");
      return;
    }
    setLiveActionByQuizId((prev) => ({ ...prev, [qId]: "end" }));
    try {
      const expectedStateVersion = liveStateByCode[joinCode]?.stateVersion;
      const ended = await runWithSilentTimeoutRetry(() => endLiveQuizSession(joinCode, {
        showErrorToast: false,
        timeout: 45000,
        actionId: crypto.randomUUID(),
        expectedStateVersion,
      }));
      rememberHostReceipt(qId, "end-session", { actionId: ended.actionId, ackAt: ended.ackAt });
      clearLocalLiveSession(qId, joinCode);
      void fetchQuizzes();
      toast.success("Live session ended");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to end live session"));
    } finally {
      setLiveActionByQuizId((prev) => ({ ...prev, [qId]: null }));
    }
  }

  async function handleForceResyncLive(quiz: IepodQuiz) {
    const qId = quiz._id || quiz.id;
    if (!qId) return;
    if (liveActionByQuizId[qId]) return;
    const joinCode = liveJoinByQuizId[qId];
    if (!joinCode) {
      toast.error("No active live code found for this quiz");
      return;
    }
    setLiveActionByQuizId((prev) => ({ ...prev, [qId]: "resync" }));
    try {
      const expectedStateVersion = liveStateByCode[joinCode]?.stateVersion;
      const res = await runWithSilentTimeoutRetry(() => forceResyncLiveQuiz(joinCode, {
        showErrorToast: false,
        timeout: 30000,
        actionId: crypto.randomUUID(),
        expectedStateVersion,
      }));
      const recovered = await getLiveQuizState(joinCode, { showErrorToast: false, timeout: 15000 });
      applyLiveStateForCode(joinCode, recovered);
      rememberHostReceipt(qId, "force-resync", { actionId: res.actionId, ackAt: res.ackAt });
      toast.success("Forced resync broadcast sent");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to force resync"));
    } finally {
      setLiveActionByQuizId((prev) => ({ ...prev, [qId]: null }));
    }
  }

  async function handleFetchReplay(quiz: IepodQuiz): Promise<LiveReplayResponse> {
    const qId = quiz._id || quiz.id;
    if (!qId) throw new Error("Missing quiz id");
    const joinCode = liveJoinByQuizId[qId] || quiz.activeLiveJoinCode;
    if (!joinCode) throw new Error("No live code found for this quiz");
    return getLiveQuizReplay(joinCode, { showErrorToast: false, timeout: 30000 });
  }

  async function handleTogglePauseLive(quiz: IepodQuiz) {
    const qId = quiz._id || quiz.id;
    if (!qId) return;
    if (liveActionByQuizId[qId]) return;
    const joinCode = liveJoinByQuizId[qId];
    if (!joinCode) {
      toast.error("No active live code found for this quiz");
      return;
    }

    const snapshot = liveStateByCode[joinCode];
    const wantPause = !snapshot?.isPaused;
    setLiveActionByQuizId((prev) => ({ ...prev, [qId]: wantPause ? "pause" : "resume" }));
    try {
      const expectedStateVersion = snapshot?.stateVersion;
      const fn = wantPause ? pauseLiveQuizSession : resumeLiveQuizSession;
      const res = await runWithSilentTimeoutRetry(() => fn(joinCode, {
        showErrorToast: false,
        timeout: 30000,
        actionId: crypto.randomUUID(),
        expectedStateVersion,
      }));
      if (snapshot) {
        applyLiveStateForCode(joinCode, {
          ...snapshot,
          isPaused: wantPause,
          pausedRemainingSeconds: wantPause
            ? Math.max(0, snapshot.phaseRemainingSeconds ?? snapshot.remainingSeconds ?? 0)
            : 0,
          phaseEndsAt: wantPause ? null : snapshot.phaseEndsAt,
        });
      }
      rememberHostReceipt(qId, wantPause ? "pause-session" : "resume-session", { actionId: res.actionId, ackAt: res.ackAt });
      toast.success(wantPause ? "Live timer paused" : "Live timer resumed");

      void (async () => {
        try {
          const recovered = await getLiveQuizState(joinCode, { showErrorToast: false, timeout: 12000 });
          applyLiveStateForCode(joinCode, recovered);
        } catch {
          // State hydration will retry via polling/ws.
        }
      })();
    } catch (err) {
      const errMsg = getErrorMessage(err, wantPause ? "Failed to pause live session" : "Failed to resume live session");
      const status = (typeof err === "object" && err !== null && "status" in err)
        ? Number((err as { status?: unknown }).status)
        : undefined;
      const staleOrConflict = status === 409 || /stale state|duplicate host action|conflict/i.test(errMsg);
      const timeoutLike = /timed out|timeout|aborted/i.test(errMsg);

      if (staleOrConflict) {
        try {
          const reconciled = await getLiveQuizState(joinCode, { showErrorToast: false, timeout: 10000 });
          applyLiveStateForCode(joinCode, reconciled);

          // If desired state already applied by a racing request, treat as success.
          if (Boolean(reconciled.isPaused) === wantPause) {
            toast.success(wantPause ? "Live timer paused" : "Live timer resumed");
            return;
          }

          const fnRetry = wantPause ? pauseLiveQuizSession : resumeLiveQuizSession;
          const retried = await runWithSilentTimeoutRetry(() => fnRetry(joinCode, {
            showErrorToast: false,
            timeout: 30000,
            actionId: crypto.randomUUID(),
            expectedStateVersion: reconciled.stateVersion,
          }));

          const recovered = await getLiveQuizState(joinCode, { showErrorToast: false, timeout: 12000 });
          applyLiveStateForCode(joinCode, recovered);
          rememberHostReceipt(qId, wantPause ? "pause-session" : "resume-session", { actionId: retried.actionId, ackAt: retried.ackAt });
          toast.success(wantPause ? "Live timer paused" : "Live timer resumed");
          return;
        } catch {
          // Fall through to original error toast.
        }
      }

      if (timeoutLike) {
        try {
          const reconciled = await getLiveQuizState(joinCode, { showErrorToast: false, timeout: 12000 });
          applyLiveStateForCode(joinCode, reconciled);
          if (Boolean(reconciled.isPaused) === wantPause) {
            toast.success(wantPause ? "Live timer paused" : "Live timer resumed");
            return;
          }
        } catch {
          // Fall through to original timeout message.
        }
      }

      toast.error(errMsg);
    } finally {
      setLiveActionByQuizId((prev) => ({ ...prev, [qId]: null }));
    }
  }

  async function handleAssignMentor(teamId: string) {
    const userId = mentorInput[teamId];
    if (!userId) { toast.error("Enter a mentor user ID"); return; }
    try { await assignMentor(teamId, userId); toast.success("Mentor assigned"); setMentorInput({ ...mentorInput, [teamId]: "" }); fetchTeams(); } catch (err) { toast.error(getErrorMessage(err, "Failed to assign mentor")); }
  }

  async function handleReviewSubmission() {
    if (!reviewingSub) return;
    setReviewSubmitting(true);
    try {
      await reviewSubmission(reviewingSub._id, { status: reviewForm.status, feedback: reviewForm.feedback || undefined, score: reviewForm.score ? Number(reviewForm.score) : undefined });
      toast.success("Submission reviewed"); setReviewingSub(null); setReviewForm({ status: "reviewed", feedback: "", score: "" }); fetchSubmissions();
    } catch (err) { toast.error(getErrorMessage(err, "Failed to review submission")); } finally { setReviewSubmitting(false); }
  }

  async function handleAwardBonus(e: React.FormEvent) {
    e.preventDefault();
    if (!bonusUserId || !bonusPoints || !bonusDesc) { toast.error("All fields required"); return; }
    const numericPoints = Number(bonusPoints);
    if (!Number.isFinite(numericPoints) || numericPoints <= 0) {
      toast.error("Points must be a number greater than 0");
      return;
    }
    const selectedMember = resetTargetMember && resetTargetMember.userId === bonusUserId ? resetTargetMember : null;
    const selectedBoardBalance = bonusTargetBoard === "quiz"
      ? Number(selectedMember?.quizPoints || 0)
      : Number(selectedMember?.points || 0);
    if (bonusOperation === "deduct" && selectedMember && numericPoints > selectedBoardBalance) {
      toast.error(`Cannot deduct more than current ${bonusTargetBoard} balance (${selectedBoardBalance})`);
      return;
    }

    if (bonusOperation === "deduct" && numericPoints >= HIGH_VALUE_DEDUCTION_CONFIRM_POINTS) {
      setPendingDeductionConfirm({
        userId: bonusUserId,
        userLabel: selectedMember?.userName || bonusUserSearch || "Selected member",
        targetBoard: bonusTargetBoard,
        points: numericPoints,
        description: bonusDesc,
        currentBalance: selectedMember ? selectedBoardBalance : null,
      });
      return;
    }

    await submitBonusAdjustment({
      userId: bonusUserId,
      points: numericPoints,
      operation: bonusOperation,
      targetBoard: bonusTargetBoard,
      description: bonusDesc,
    });
  }

  async function submitBonusAdjustment(payload: { userId: string; points: number; operation: "add" | "deduct"; targetBoard: "general" | "quiz"; description: string }) {
    setBonusSubmitting(true);
    try {
      await awardBonusPoints(payload);
      toast.success(payload.operation === "add" ? `${payload.targetBoard} points awarded` : `${payload.targetBoard} points deducted`);
      setBonusUserId("");
      setBonusUserSearch("");
      setBonusMemberOptions([]);
      setBonusOperation("add");
      setBonusTargetBoard("general");
      setBonusPoints("");
      setBonusDesc("");
      setResetTargetMember(null);
      setPendingDeductionConfirm(null);
      fetchPointsPanel();
    } catch (err) {
      toast.error(
        getErrorMessage(
          err,
          payload.operation === "add"
            ? `Failed to award ${payload.targetBoard} points`
            : `Failed to deduct ${payload.targetBoard} points`,
        ),
      );
    } finally { setBonusSubmitting(false); }
  }

  async function handleConfirmHighValueDeduction() {
    if (!pendingDeductionConfirm || bonusSubmitting) return;
    if (pendingDeductionConfirm.userId !== bonusUserId) {
      toast.error("Selected member changed. Please retry deduction.");
      setPendingDeductionConfirm(null);
      return;
    }
    await submitBonusAdjustment({
      userId: pendingDeductionConfirm.userId,
      points: pendingDeductionConfirm.points,
      operation: "deduct",
      targetBoard: pendingDeductionConfirm.targetBoard,
      description: pendingDeductionConfirm.description,
    });
  }

  async function handleReverseBonus(pointId: string, board: "general" | "quiz") {
    const reason = window.prompt("Reason for reversing this points adjustment:");
    if (!reason || reason.trim().length < 3) return;
    setReversingPointId(pointId);
    try {
      await reverseBonusPointsByBoard(pointId, reason.trim(), board);
      toast.success(`${board} points adjustment reversed`);
      fetchPointsPanel();
    } catch (err) {
      toast.error(getErrorMessage(err, `Failed to reverse ${board} points adjustment`));
    } finally {
      setReversingPointId(null);
    }
  }

  function openResetMemberModal() {
    if (!bonusUserId) {
      toast.error("Select a member first from search before resetting IEPOD data");
      return;
    }
    setShowResetUserModal(true);
  }

  async function handleResetMember() {
    if (!bonusUserId) {
      toast.error("No member selected");
      return;
    }
    if (resetReason.trim().length < 8) {
      toast.error("Please provide a clear reset reason (min 8 characters)");
      return;
    }

    setResetSubmitting(true);
    try {
      const res = await resetIepodUserData(bonusUserId, {
        reason: resetReason.trim(),
        blockRejoin: resetBlockRejoin,
      });
      toast.success(res.message || "Member IEPOD data reset successfully");
      setShowResetUserModal(false);
      setResetReason("");
      setResetBlockRejoin(true);
      setBonusUserId("");
      setBonusUserSearch("");
      setBonusMemberOptions([]);
      setResetTargetMember(null);
      await Promise.allSettled([fetchRegistrations(), fetchPointsPanel(), fetchStats()]);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to reset member IEPOD data"));
    } finally {
      setResetSubmitting(false);
    }
  }

  function addQuizQuestion() {
    const byTypeDefault = quizForm.quizType === "unfractured_focus"
      ? 15
      : quizForm.quizType === "process_breakdown"
        ? 35
        : 20;
    const timer = Math.max(5, Number(quizDefaultQuestionTimer || byTypeDefault));
    setQuizQuestions([...quizQuestions, { question: "", options: ["", "", "", ""], correctIndex: 0, points: 10, timeLimitSeconds: timer }]);
  }
  function updateQuizQuestion(idx: number, field: string, value: string | number | string[]) {
    const updated = [...quizQuestions];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (updated[idx] as any)[field] = value;
    setQuizQuestions(updated);
  }
  function removeQuizQuestion(idx: number) { setQuizQuestions(quizQuestions.filter((_, i) => i !== idx)); }

  /* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
     RENDER
     â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */
  return (
    <div className="min-h-screen bg-[#F2F2F2] text-[#070707]">
      {/* ═══ FULL-VIEWPORT HERO + 4-TILE SIGNAL STRIP ═══ */}
      <div className="flex flex-col min-h-[calc(100svh-44px)]">
        <section className="relative flex-1 flex flex-col justify-center bg-[#070707] text-white border-b border-white/[0.12] overflow-x-clip">
          <HeroToroidalVortexCanvas variant="hero" />
          <FilmGrainOverlay opacity={0.48} />
          <LinedGrid dark withTicks />

          <div className="relative z-10 mx-auto w-full min-w-0 max-w-[1440px] px-4 sm:px-8 lg:px-10 py-14 sm:py-20 overflow-hidden">
            <div className="w-full min-w-0 max-w-4xl mx-auto flex flex-col items-center text-center space-y-4">
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/45">
                Process Drivers · Admin Console
              </span>

              <TextReveal
                as="h1"
                trigger="onAppear"
                duration={140}
                pause={0}
                delay={0}
                text="IEPOD Console."
                revealColor="#84CC3D"
                revealColor2="#FFFFFF"
                beforeColor="rgba(255,255,255,0.14)"
                afterColor="#FFFFFF"
                className="font-display font-normal tracking-[-0.035em] text-3xl sm:text-5xl lg:text-6xl leading-[1.05] text-white max-w-full break-words"
              />

              <p className="text-sm sm:text-base text-white/65 max-w-xl leading-relaxed">
                Manage registrations, societies, live quizzes, teams, submissions, niche audits, and points.
              </p>

              <StickyPortalTabs
                tabs={TABS}
                activeTab={tab}
                onChange={setTab}
                accentColor="#84CC3D"
              />
            </div>
          </div>
        </section>

        {/* Full-width 4-tile signal strip */}
        <div className="w-full grid grid-cols-2 lg:grid-cols-4 border-b-2 border-[#070707]">
          <button
            onClick={() => setTab("registrations")}
            style={{ backgroundColor: "#84CC3D", color: "#070707" }}
            className="text-left px-5 sm:px-7 py-5 sm:py-6 border-r border-b lg:border-b-0 border-[#070707]/25 hover:brightness-95 transition-all"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-75">
              Registrations
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {stats?.totalRegistrations ?? "—"}
            </p>
          </button>

          <button
            onClick={() => {
              setRegSubTab("pending");
              setTab("registrations");
            }}
            style={{ backgroundColor: "#E0B434", color: "#070707" }}
            className="text-left px-5 sm:px-7 py-5 sm:py-6 lg:border-r border-b lg:border-b-0 border-[#070707]/25 hover:brightness-95 transition-all"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-75">
              Pending Review
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {stats?.pending ?? "—"}
            </p>
          </button>

          <button
            onClick={() => setTab("teams")}
            style={{ backgroundColor: "#3EA898", color: "#070707" }}
            className="text-left px-5 sm:px-7 py-5 sm:py-6 border-r border-[#070707]/25 hover:brightness-95 transition-all"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-75">
              Teams
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {stats?.totalTeams ?? "—"}
            </p>
          </button>

          <button
            onClick={() => setTab("quizzes")}
            style={{ backgroundColor: "#8E74D1", color: "#FFFFFF" }}
            className="text-left px-5 sm:px-7 py-5 sm:py-6 hover:brightness-95 transition-all"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-85">
              Quizzes
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {stats?.totalQuizzes ?? "—"}
            </p>
          </button>
        </div>
      </div>

      {/* ═══ MAIN WORKSPACE ═══ */}
      <main className="mx-auto w-full max-w-7xl min-h-[75vh] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">

      {/* â•â•â•â•â•â•â• OVERVIEW â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      {tab === "overview" && <OverviewTab stats={stats} loading={statsLoading} />}

      {/* â•â•â•â•â•â•â• REGISTRATIONS â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      {tab === "registrations" && (
        <RegistrationsTab
          registrations={registrations} total={regTotal} loading={regLoading}
          subTab={regSubTab} setSubTab={setRegSubTab}
          phase={regPhase} setPhase={setRegPhase}
          department={regDept} setDepartment={setRegDept}
          search={regSearch} setSearch={setRegSearch}
          page={regPage} setPage={setRegPage}
          onUpdateStatus={handleUpdateRegistration}
        />
      )}

      {/* â•â•â•â•â•â•â• SOCIETIES â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      {tab === "societies" && (
        <SocietiesTab
          societies={societies} loading={socLoading}
          onAdd={() => { setEditingSociety(null); setSocForm({ name: "", shortName: "", description: "", focusArea: "", color: "#C8F31D" }); setShowSocModal(true); }}
          onEdit={(s) => { setEditingSociety(s); setSocForm({ name: s.name, shortName: s.shortName, description: s.description, focusArea: s.focusArea, color: s.color }); setShowSocModal(true); }}
          onDelete={(s) => setDeleteTarget({ type: "society", id: s._id, name: s.name })}
        />
      )}

      {/* â•â•â•â•â•â•â• QUIZZES â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      {tab === "quizzes" && (
        <QuizzesTab
          quizzes={quizzes} loading={quizLoading}
          onAdd={() => {
            setEditingQuiz(null);
            setQuizForm({
              title: "",
              quizType: "general" as IepodQuizType,
              questions: [],
              isLive: false,
              intermissionSeconds: 8,
              revealResultsSeconds: 6,
              autoAdvance: true,
            });
            setQuizQuestions([]);
            setQuizDefaultQuestionTimer(20);
            setShowQuizModal(true);
          }}
          onEdit={openQuizModalForEdit}
          onToggleLive={handleToggleQuizLive}
          onDelete={(q) => setDeleteTarget({ type: "quiz", id: q._id || q.id || "", name: q.title })}
          onStartLive={handleStartLive}
          onStartQuestionOne={handleStartQuestionOne}
          onSkipQuestion={handleSkipQuestionEarly}
          onTogglePauseLive={handleTogglePauseLive}
          onForceResyncLive={handleForceResyncLive}
          onFetchReplay={handleFetchReplay}
          onRevealLive={handleRevealLiveFinalTop3}
          onEndLive={handleEndLive}
          liveJoinByQuizId={liveJoinByQuizId}
          endedLiveByQuizId={endedLiveByQuizId}
          liveActionByQuizId={liveActionByQuizId}
          liveStateByCode={liveStateByCode}
          liveParticipantsByCode={liveParticipantsByCode}
          liveWsStatusByCode={liveWsStatusByCode}
          hostReceiptByQuizId={hostReceiptByQuizId}
          treasureAdminState={treasureAdminState}
          treasureWinnersFeed={treasureWinnersFeed}
          treasureLoading={treasureLoading}
          treasureWinnersLoading={treasureWinnersLoading}
          treasureSaving={treasureSaving}
          treasureRotating={treasureRotating}
          onSaveTreasure={handleSaveTreasure}
          onRotateTreasureNow={handleRotateTreasureNow}
        />
      )}

      {/* â•â•â•â•â•â•â• TEAMS â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      {tab === "teams" && (
        <TeamsTab
          teams={filteredTeams} loading={teamLoading}
          search={teamSearch} setSearch={setTeamSearch}
          mentorInput={mentorInput} setMentorInput={setMentorInput}
          onAssignMentor={handleAssignMentor}
        />
      )}

      {/* â•â•â•â•â•â•â• SUBMISSIONS â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      {tab === "submissions" && (
        <SubmissionsTab
          submissions={submissions} loading={subLoading}
          statusFilter={subStatusFilter} setStatusFilter={setSubStatusFilter}
          onReview={(sub) => { setReviewingSub(sub); setReviewForm({ status: sub.status === "submitted" ? "reviewed" : sub.status, feedback: sub.feedback || "", score: sub.score?.toString() || "" }); }}
        />
      )}

      {/* â•â•â•â•â•â•â• NICHE AUDITS â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      {tab === "niche-audits" && (
        <NicheAuditsTab
          audits={nicheAudits} total={nicheTotal} loading={nicheLoading}
          search={nicheSearch} setSearch={setNicheSearch}
          page={nichePage} setPage={setNichePage}
          onView={setViewingAudit}
        />
      )}

      {/* â•â•â•â•â•â•â• POINTS â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      {tab === "points" && (
        <PointsTab
          pointsView={pointsView}
          setPointsView={setPointsView}
          pointsPage={pointsPage}
          setPointsPage={setPointsPage}
          pointsTotal={pointsTotal}
          pointsLoading={pointsLoading}
          leaderboard={leaderboard}
          quizLeaderboard={quizLeaderboard}
          bonusHistory={bonusHistory}
          reversingPointId={reversingPointId}
          onReverseBonus={handleReverseBonus}
          bonusUserId={bonusUserId} setBonusUserId={setBonusUserId}
          bonusUserSearch={bonusUserSearch} setBonusUserSearch={setBonusUserSearch}
          bonusMemberOptions={bonusMemberOptions}
          bonusMemberSearchLoading={bonusMemberSearchLoading}
          bonusOperation={bonusOperation} setBonusOperation={setBonusOperation}
          bonusTargetBoard={bonusTargetBoard} setBonusTargetBoard={setBonusTargetBoard}
          selectedBonusMember={resetTargetMember}
          bonusPoints={bonusPoints} setBonusPoints={setBonusPoints}
          bonusDesc={bonusDesc} setBonusDesc={setBonusDesc}
          bonusSubmitting={bonusSubmitting}
          onAwardBonus={handleAwardBonus}
          onOpenResetMemberModal={openResetMemberModal}
          onSelectBonusMember={setResetTargetMember}
        />
      )}

      {/* â•â•â•â•â•â•â• MODALS â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}

      {/* Society Modal */}
      <Modal
        isOpen={showSocModal}
        onClose={closeSocModal}
        title={editingSociety ? "Edit Society" : "New Society"}
        size="lg"
        footer={
          <div className="flex items-stretch">
            <button
              type="button"
              onClick={closeSocModal}
              className={`${TACTILE_LIGHT} nd-tactile-join-left px-5 py-2.5 text-[11px]`}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={(e) => handleSaveSociety(e as unknown as React.FormEvent)}
              disabled={
                socSubmitting ||
                !socForm.name.trim() ||
                !socForm.shortName.trim() ||
                !socForm.description.trim() ||
                !socForm.focusArea.trim()
              }
              className={`${TACTILE_LIME} nd-tactile-join-right px-5 py-2.5 text-[11px] disabled:opacity-45`}
            >
              {socSubmitting ? "Saving..." : editingSociety ? "Update Society" : "Create Society"}
            </button>
          </div>
        }
      >
        <form onSubmit={handleSaveSociety} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="font-mono text-[10px] font-bold text-[#070707]/60 uppercase tracking-[0.14em] block mb-1.5">
                Name *
              </label>
              <input
                value={socForm.name}
                onChange={(e) => setSocForm({ ...socForm, name: e.target.value })}
                title="Society name"
                placeholder="e.g. Operations Research Society"
                className="w-full border-2 border-[#070707] px-3.5 py-2 text-sm text-[#070707] bg-white focus:outline-none focus:border-[#F02B42]"
              />
            </div>
            <div>
              <label className="font-mono text-[10px] font-bold text-[#070707]/60 uppercase tracking-[0.14em] block mb-1.5">
                Short Name *
              </label>
              <input
                value={socForm.shortName}
                onChange={(e) => setSocForm({ ...socForm, shortName: e.target.value })}
                maxLength={10}
                title="Short name"
                placeholder="e.g. ORS"
                className="w-full border-2 border-[#070707] px-3.5 py-2 text-sm font-mono uppercase text-[#070707] bg-white focus:outline-none focus:border-[#F02B42]"
              />
            </div>
          </div>
          <div>
            <label className="font-mono text-[10px] font-bold text-[#070707]/60 uppercase tracking-[0.14em] block mb-1.5">
              Description *
            </label>
            <textarea
              value={socForm.description}
              onChange={(e) => setSocForm({ ...socForm, description: e.target.value })}
              title="Society description"
              rows={3}
              placeholder="What does this society focus on?"
              className="w-full border-2 border-[#070707] px-3.5 py-2.5 text-sm text-[#070707] bg-white focus:outline-none focus:border-[#F02B42] resize-none"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <div>
              <label className="font-mono text-[10px] font-bold text-[#070707]/60 uppercase tracking-[0.14em] block mb-1.5">
                Focus Area *
              </label>
              <input
                value={socForm.focusArea}
                onChange={(e) => setSocForm({ ...socForm, focusArea: e.target.value })}
                title="Focus area"
                placeholder="e.g. Optimization & Systems"
                className="w-full border-2 border-[#070707] px-3.5 py-2 text-sm text-[#070707] bg-white focus:outline-none focus:border-[#F02B42]"
              />
            </div>
            <div>
              <label className="font-mono text-[10px] font-bold text-[#070707]/60 uppercase tracking-[0.14em] block mb-1.5">
                Accent Color
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={socForm.color}
                  onChange={(e) => setSocForm({ ...socForm, color: e.target.value })}
                  title="Society color"
                  className="w-14 h-9 border-2 border-[#070707] cursor-pointer bg-white p-0.5"
                />
                <span className="font-mono text-xs font-bold text-[#070707]/70 uppercase">{socForm.color}</span>
              </div>
            </div>
          </div>
        </form>
      </Modal>

      {/* Quiz Modal */}
      <Modal
        isOpen={showQuizModal}
        onClose={closeQuizModal}
        title={editingQuiz ? "Edit Quiz" : "New Quiz"}
        size="xl"
        footer={
          <div className="flex items-stretch">
            <button
              type="button"
              onClick={closeQuizModal}
              className={`${TACTILE_LIGHT} nd-tactile-join-left px-5 py-2.5 text-[11px]`}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={(e) => handleSaveQuiz(e as unknown as React.FormEvent)}
              disabled={quizSubmitting || !quizForm.title.trim()}
              className={`${TACTILE_LIME} nd-tactile-join-right px-5 py-2.5 text-[11px] disabled:opacity-45`}
            >
              {quizSubmitting ? "Saving..." : editingQuiz ? "Update Quiz" : "Create Quiz"}
            </button>
          </div>
        }
      >
        <form onSubmit={handleSaveQuiz} className="space-y-5 max-h-[65vh] overflow-y-auto pr-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="font-mono text-[10px] font-bold text-[#070707]/60 uppercase tracking-[0.14em] block mb-1.5">
                Title *
              </label>
              <input
                value={quizForm.title}
                onChange={(e) => setQuizForm({ ...quizForm, title: e.target.value })}
                title="Quiz title"
                placeholder="Enter quiz title"
                className="w-full border-2 border-[#070707] px-3.5 py-2 text-sm text-[#070707] bg-white focus:outline-none focus:border-[#F02B42]"
              />
            </div>
            <div>
              <label className="font-mono text-[10px] font-bold text-[#070707]/60 uppercase tracking-[0.14em] block mb-1.5">
                Track Type
              </label>
              <select
                value={quizForm.quizType}
                onChange={(e) => setQuizForm({ ...quizForm, quizType: e.target.value as IepodQuizType })}
                title="Quiz type"
                className="w-full border-2 border-[#070707] px-3.5 py-2 text-sm text-[#070707] bg-white focus:outline-none"
              >
                {(Object.keys(QUIZ_TYPE_LABELS) as IepodQuizType[]).map((t) => (
                  <option key={t} value={t}>
                    {QUIZ_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="bg-[#fafaf8] border-2 border-[#070707]/15 p-3.5">
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#070707]/60">
              Track Setup
            </p>
            <p className="text-xs text-[#070707]/75 mt-1">
              {quizForm.quizType === "live"
                ? "Live Arena mode: host-controlled rounds with intro, answer, reveal, and leaderboard beats."
                : quizForm.quizType === "unfractured_focus"
                ? "Focus Sprint: short, concentration-first practice rounds for speed and accuracy."
                : quizForm.quizType === "process_breakdown"
                ? "Process Drill: step-by-step reasoning checks for applied IEPOD scenarios."
                : "Quick Check: balanced practice deck for broad revision."}
            </p>
          </div>

          <div>
            <label className="font-mono text-[10px] font-bold text-[#070707]/60 uppercase tracking-[0.14em] block mb-1.5">
              Description
            </label>
            <textarea
              value={quizForm.description || ""}
              onChange={(e) => setQuizForm({ ...quizForm, description: e.target.value })}
              title="Quiz description"
              rows={2}
              placeholder="Tell students what this round covers."
              className="w-full border-2 border-[#070707] px-3.5 py-2.5 text-sm text-[#070707] bg-white focus:outline-none focus:border-[#F02B42] resize-none"
            />
          </div>

          <div className="bg-[#fafaf8] border border-[#070707]/20 px-4 py-3">
            <SwitchToggle
              checked={Boolean(quizForm.isLive)}
              onChange={(next) => setQuizForm({ ...quizForm, isLive: next })}
              label="Publish and make available to students immediately"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="font-mono text-[10px] font-bold text-[#070707]/60 uppercase tracking-[0.14em] block mb-1.5">
                Default Timer (s)
              </label>
              <input
                type="number"
                value={quizDefaultQuestionTimer}
                min={5}
                max={120}
                onChange={(e) => setQuizDefaultQuestionTimer(Number(e.target.value))}
                title="Default per-question timer in seconds"
                className="w-full border-2 border-[#070707] px-3.5 py-2 text-sm font-mono text-[#070707] bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="font-mono text-[10px] font-bold text-[#070707]/60 uppercase tracking-[0.14em] block mb-1.5">
                Intermission (s)
              </label>
              <input
                type="number"
                value={quizForm.intermissionSeconds ?? 8}
                min={3}
                max={30}
                onChange={(e) => setQuizForm({ ...quizForm, intermissionSeconds: Number(e.target.value) })}
                title="Leaderboard intermission seconds"
                disabled={quizForm.quizType !== "live"}
                className="w-full border-2 border-[#070707] px-3.5 py-2 text-sm font-mono text-[#070707] bg-white focus:outline-none disabled:opacity-45"
              />
            </div>
            <div>
              <label className="font-mono text-[10px] font-bold text-[#070707]/60 uppercase tracking-[0.14em] block mb-1.5">
                Reveal Beat (s)
              </label>
              <input
                type="number"
                value={quizForm.revealResultsSeconds ?? 6}
                min={3}
                max={20}
                onChange={(e) => setQuizForm({ ...quizForm, revealResultsSeconds: Number(e.target.value) })}
                title="Reveal results duration seconds"
                disabled={quizForm.quizType !== "live"}
                className="w-full border-2 border-[#070707] px-3.5 py-2 text-sm font-mono text-[#070707] bg-white focus:outline-none disabled:opacity-45"
              />
            </div>
          </div>

          <p className="text-xs text-[#070707]/60 border-l-2 border-[#3EA898] pl-3">
            {quizForm.quizType === "live"
              ? "Live scoring is automatic and speed-aware. Intermission and reveal beats control host pacing."
              : "Practice scoring is automatic and respects per-question timers for speed bonuses."}
          </p>

          {/* Questions Builder */}
          <div className="space-y-3 pt-2 border-t-2 border-[#070707]/12">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h5 className="font-display font-semibold text-sm text-[#070707]">
                Questions ({quizQuestions.length})
              </h5>
              <div className="flex items-stretch">
                <button
                  type="button"
                  onClick={() =>
                    setQuizQuestions((prev) =>
                      prev.map((q) => ({
                        ...q,
                        timeLimitSeconds: Math.max(5, Number(quizDefaultQuestionTimer || 20)),
                      }))
                    )
                  }
                  disabled={quizQuestions.length === 0}
                  className={`${TACTILE_LIGHT} nd-tactile-join-left px-3 py-1.5 text-[10px] disabled:opacity-45`}
                >
                  Apply Timer
                </button>
                <button
                  type="button"
                  onClick={addQuizQuestion}
                  className={`${TACTILE_DARK} nd-tactile-join-right px-3.5 py-1.5 text-[10px]`}
                >
                  + Add Question
                </button>
              </div>
            </div>

            {quizQuestions.map((q, qi) => (
              <div key={qi} className="bg-[#fafaf8] border-2 border-[#070707]/20 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-[11px] uppercase tracking-[0.14em] px-2 py-0.5 bg-[#070707] text-white">
                    Q{qi + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeQuizQuestion(qi)}
                    className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] hover:underline"
                    style={{ color: SIGNAL.crimson }}
                  >
                    Remove
                  </button>
                </div>
                <input
                  value={q.question}
                  onChange={(e) => updateQuizQuestion(qi, "question", e.target.value)}
                  placeholder={
                    quizForm.quizType === "live"
                      ? "Live prompt (short, punchy, stage-friendly)..."
                      : quizForm.quizType === "unfractured_focus"
                      ? "Focus prompt (quick recall style)..."
                      : quizForm.quizType === "process_breakdown"
                      ? "Process prompt (step-based reasoning)..."
                      : "Enter question text..."
                  }
                  className="w-full border-2 border-[#070707]/30 bg-white px-3 py-2 text-sm text-[#070707] focus:border-[#070707] focus:outline-none"
                />
                <div className="grid sm:grid-cols-2 gap-2.5">
                  {q.options.map((opt, oi) => (
                    <div key={oi} className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => updateQuizQuestion(qi, "correctIndex", oi)}
                        title={`Mark option ${String.fromCharCode(65 + oi)} correct`}
                        className="w-7 h-7 shrink-0 border-2 border-[#070707] font-mono text-[11px] font-bold flex items-center justify-center transition-colors"
                        style={{
                          backgroundColor: q.correctIndex === oi ? SIGNAL.teal : "#FFFFFF",
                          color: q.correctIndex === oi ? "#FFFFFF" : SIGNAL.obsidian,
                        }}
                      >
                        {String.fromCharCode(65 + oi)}
                      </button>
                      <input
                        value={opt}
                        onChange={(e) => {
                          const opts = [...q.options];
                          opts[oi] = e.target.value;
                          updateQuizQuestion(qi, "options", opts);
                        }}
                        placeholder={`Option ${String.fromCharCode(65 + oi)}`}
                        className="flex-1 border-2 border-[#070707]/25 bg-white px-3 py-1.5 text-xs text-[#070707] focus:border-[#070707] focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
                <div className="flex items-center gap-3">
                  <label className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#070707]/55">
                    Timer (s)
                  </label>
                  <input
                    type="number"
                    value={q.timeLimitSeconds}
                    min={5}
                    max={120}
                    onChange={(e) => updateQuizQuestion(qi, "timeLimitSeconds", Number(e.target.value))}
                    title="Question timer"
                    className="w-24 border-2 border-[#070707]/30 bg-white px-2.5 py-1 font-mono text-xs text-[#070707] focus:border-[#070707] focus:outline-none"
                  />
                  <span className="font-mono text-[10px] text-[#070707]/45">
                    Click letter badge to mark correct answer
                  </span>
                </div>
              </div>
            ))}
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={showResetUserModal}
        onClose={() => {
          if (resetSubmitting) return;
          setShowResetUserModal(false);
        }}
        title="Reset Member IEPOD Data"
        size="md"
        footer={
          <div className="flex items-stretch">
            <button
              type="button"
              onClick={() => {
                if (resetSubmitting) return;
                setShowResetUserModal(false);
              }}
              className={`${TACTILE_LIGHT} nd-tactile-join-left px-5 py-2.5 text-[11px]`}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleResetMember}
              disabled={resetSubmitting || !resetReason.trim()}
              className={`${TACTILE_CRIMSON} nd-tactile-join-right px-5 py-2.5 text-[11px] disabled:opacity-45`}
            >
              {resetSubmitting ? "Resetting..." : "Confirm Reset"}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="border-2 border-[#070707] p-3.5" style={{ backgroundColor: "rgba(240,43,66,0.08)" }}>
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em]" style={{ color: SIGNAL.crimson }}>
              Target Member
            </p>
            <p className="text-sm font-display font-semibold text-[#070707] mt-1">
              {resetTargetMember?.userName || bonusUserSearch || "Selected member"}
            </p>
            <p className="font-mono text-[11px] text-[#070707]/60 mt-0.5">
              {resetTargetMember?.matricNumber || resetTargetMember?.email || bonusUserId}
            </p>
          </div>

          <div>
            <label className="font-mono text-[10px] font-bold text-[#070707]/60 uppercase tracking-[0.14em] block mb-1.5">
              Reason for reset *
            </label>
            <textarea
              value={resetReason}
              onChange={(e) => setResetReason(e.target.value)}
              rows={3}
              placeholder="Example: Duplicate test data cleanup before next onboarding cohort"
              className="w-full border-2 border-[#070707] px-3.5 py-2.5 text-sm text-[#070707] bg-white focus:outline-none focus:border-[#F02B42] resize-none"
            />
          </div>

          <div className="bg-[#fafaf8] border border-[#070707]/20 px-4 py-3">
            <SwitchToggle
              checked={resetBlockRejoin}
              onChange={setResetBlockRejoin}
              label="Block rejoin after reset until manually unblocked."
            />
          </div>
        </div>
      </Modal>

      <ConfirmModal
        isOpen={!!pendingDeductionConfirm}
        title="Confirm High-Value Deduction"
        message={
          pendingDeductionConfirm
            ? `You are about to deduct ${pendingDeductionConfirm.points} points from ${pendingDeductionConfirm.userLabel} on the ${pendingDeductionConfirm.targetBoard} board.${pendingDeductionConfirm.currentBalance !== null ? ` Current balance: ${pendingDeductionConfirm.currentBalance}.` : ""} This action will be logged and can be reversed from the audit trail.`
            : ""
        }
        confirmLabel={bonusSubmitting ? "Deducting..." : "Confirm Deduction"}
        onClose={() => {
          if (bonusSubmitting) return;
          setPendingDeductionConfirm(null);
        }}
        onConfirm={handleConfirmHighValueDeduction}
        variant="danger"
        isLoading={bonusSubmitting}
      />

      {/* Submission Review Modal */}
      <Modal
        isOpen={!!reviewingSub}
        onClose={() => setReviewingSub(null)}
        title={`Review — ${reviewingSub?.title ?? ""}`}
        size="lg"
        footer={
          <div className="flex items-stretch">
            <button
              type="button"
              onClick={() => setReviewingSub(null)}
              className={`${TACTILE_LIGHT} nd-tactile-join-left px-5 py-2.5 text-[11px]`}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleReviewSubmission}
              disabled={reviewSubmitting}
              className={`${TACTILE_TEAL} nd-tactile-join-right px-5 py-2.5 text-[11px] disabled:opacity-45`}
            >
              {reviewSubmitting ? "Saving..." : "Save Review"}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          {reviewingSub && (
            <div className="bg-[#fafaf8] border-2 border-[#070707]/15 p-4 space-y-2">
              <p className="font-mono text-[11px] text-[#070707]/60">
                Team: <span className="font-bold text-[#070707]">{reviewingSub.teamName}</span> &middot; Iteration #{reviewingSub.iterationNumber}
              </p>
              <p className="text-sm text-[#070707]/85">{reviewingSub.description}</p>
              <details className="pt-1">
                <summary className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] cursor-pointer" style={{ color: SIGNAL.lavender }}>
                  Process Log
                </summary>
                <p className="text-xs text-[#070707]/75 mt-1.5 whitespace-pre-wrap">{reviewingSub.processLog}</p>
              </details>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="font-mono text-[10px] font-bold text-[#070707]/60 uppercase tracking-[0.14em] block mb-1.5">
                Status
              </label>
              <select
                value={reviewForm.status}
                onChange={(e) => setReviewForm({ ...reviewForm, status: e.target.value as IepodSubmissionStatus })}
                title="Review status"
                className="w-full border-2 border-[#070707] px-3 py-2 text-sm text-[#070707] bg-white"
              >
                {(["reviewed", "finalist"] as IepodSubmissionStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {SUBMISSION_STATUS_STYLES[s].label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-mono text-[10px] font-bold text-[#070707]/60 uppercase tracking-[0.14em] block mb-1.5">
                Score (0–100)
              </label>
              <input
                type="number"
                value={reviewForm.score}
                onChange={(e) => setReviewForm({ ...reviewForm, score: e.target.value })}
                min={0}
                max={100}
                title="Score"
                className="w-full border-2 border-[#070707] px-3 py-2 text-sm font-mono text-[#070707] bg-white focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="font-mono text-[10px] font-bold text-[#070707]/60 uppercase tracking-[0.14em] block mb-1.5">
              Feedback
            </label>
            <textarea
              value={reviewForm.feedback}
              onChange={(e) => setReviewForm({ ...reviewForm, feedback: e.target.value })}
              placeholder="Write constructive feedback..."
              rows={3}
              className="w-full border-2 border-[#070707] px-3.5 py-2.5 text-sm text-[#070707] bg-white focus:outline-none focus:border-[#F02B42] resize-none"
            />
          </div>
        </div>
      </Modal>

      {/* Niche Audit Detail Modal */}
      <Modal
        isOpen={!!viewingAudit}
        onClose={() => setViewingAudit(null)}
        title={viewingAudit ? `${viewingAudit.userName}'s Niche Audit` : ""}
        size="lg"
      >
        {viewingAudit && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-[#fafaf8] border-2 border-[#070707]/15 p-3.5">
                <p className="font-mono text-[10px] font-bold text-[#070707]/55 uppercase tracking-[0.14em] mb-1">
                  Focus Problem
                </p>
                <p className="text-sm text-[#070707]">{viewingAudit.focusProblem}</p>
              </div>
              <div className="bg-[#fafaf8] border-2 border-[#070707]/15 p-3.5">
                <p className="font-mono text-[10px] font-bold text-[#070707]/55 uppercase tracking-[0.14em] mb-1">
                  Target Audience
                </p>
                <p className="text-sm text-[#070707]">{viewingAudit.targetAudience}</p>
              </div>
              <div className="bg-[#fafaf8] border-2 border-[#070707]/15 p-3.5">
                <p className="font-mono text-[10px] font-bold text-[#070707]/55 uppercase tracking-[0.14em] mb-1">
                  Constraints
                </p>
                <p className="text-sm text-[#070707]">{viewingAudit.constraints}</p>
              </div>
              <div className="bg-[#fafaf8] border-2 border-[#070707]/15 p-3.5">
                <p className="font-mono text-[10px] font-bold text-[#070707]/55 uppercase tracking-[0.14em] mb-1">
                  Proposed Approach
                </p>
                <p className="text-sm text-[#070707]">{viewingAudit.proposedApproach}</p>
              </div>
            </div>
            {viewingAudit.relevantSkills.length > 0 && (
              <div className="bg-[#fafaf8] border-2 border-[#070707]/15 p-3.5">
                <p className="font-mono text-[10px] font-bold text-[#070707]/55 uppercase tracking-[0.14em] mb-2">
                  Skills
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {viewingAudit.relevantSkills.map((s, i) => (
                    <span
                      key={i}
                      className="px-2 py-0.5 font-mono text-[10px] font-bold border border-[#070707]"
                      style={{ backgroundColor: SIGNAL.lime, color: SIGNAL.obsidian }}
                    >
                      {s}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {viewingAudit.inspirations && (
              <div className="bg-[#fafaf8] border-2 border-[#070707]/15 p-3.5">
                <p className="font-mono text-[10px] font-bold text-[#070707]/55 uppercase tracking-[0.14em] mb-1">
                  Inspirations
                </p>
                <p className="text-sm text-[#070707]/80">{viewingAudit.inspirations}</p>
              </div>
            )}
            <p className="font-mono text-[11px] text-[#070707]/50">
              Submitted {formatDate(viewingAudit.submittedAt)}
            </p>
          </div>
        )}
      </Modal>

      {/* Delete Confirmation */}
      {deleteTarget && (
        <ConfirmModal isOpen={!!deleteTarget} title={`Delete ${deleteTarget.type === "society" ? "Society" : "Quiz"}`}
          message={`Are you sure you want to delete "${deleteTarget.name}"? This cannot be undone.`}
          confirmLabel="Delete" variant="danger" onConfirm={handleDeleteConfirm} onClose={() => setDeleteTarget(null)} />
      )}
      </main>
    </div>
  );
}

/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
   OVERVIEW TAB
   â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */

function OverviewTab({ stats, loading }: { stats: IepodStats | null; loading: boolean }) {
  if (loading) {
    return (
      <div className="bg-white border-2 border-[#070707] py-16 flex flex-col items-center justify-center gap-3.5">
        <GearSpinner size={56} className="text-[#070707]" accentColor="#84CC3D" label="Loading overview" />
        <span className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-black/55">
          Loading overview…
        </span>
      </div>
    );
  }
  if (!stats) return null;

  const regData = [
    { name: "Approved", value: stats.approved, color: "#84CC3D" },
    { name: "Pending", value: stats.pending, color: "#E0B434" },
    { name: "Rejected", value: stats.rejected, color: "#F02B42" },
  ];
  const phaseData = (["stimulate", "carve", "pitch"] as IepodPhase[]).map((p, idx) => ({
    name: PHASE_LABELS[p],
    count: stats.phases[p] ?? 0,
    color: idx === 0 ? "#3EA898" : idx === 1 ? "#8E74D1" : "#F02B42",
  }));
  const tooltipStyle = {
    backgroundColor: "#070707",
    border: "2px solid #070707",
    borderRadius: "0px",
    color: "#FFFFFF",
    fontSize: "12px",
  };

  return (
    <div className="space-y-6">
      {/* Recharts grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white border-2 border-[#070707] border-t-4 border-t-[#84CC3D] p-5 sm:p-6 space-y-4">
          <h3 className="font-display font-bold text-lg">Registrations Status</h3>
          {stats.totalRegistrations > 0 ? (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={regData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={82}
                    paddingAngle={2}
                    stroke="#070707"
                    strokeWidth={2}
                  >
                    {regData.map((d) => (
                      <Cell key={d.name} fill={d.color} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} itemStyle={{ color: "#FFFFFF" }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-56 flex items-center justify-center bg-[#F2F2F2] font-mono text-xs uppercase text-black/45">
              No registrations yet
            </div>
          )}
          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-black/10">
            {regData.map((d) => (
              <div key={d.name} className="space-y-0.5">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 inline-block" style={{ backgroundColor: d.color }} />
                  <span className="font-mono text-[10px] uppercase text-black/60">{d.name}</span>
                </div>
                <p className="font-display font-bold text-lg pl-4 leading-none">{d.value}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white border-2 border-[#070707] border-t-4 border-t-[#3EA898] p-5 sm:p-6 space-y-4">
          <h3 className="font-display font-bold text-lg">Phase Breakdown</h3>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={phaseData} margin={{ top: 10, right: 12, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E5E5" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: "#070707", fontSize: 10, fontWeight: 700 }} axisLine={{ stroke: "#070707", strokeWidth: 2 }} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: "#525252", fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} itemStyle={{ color: "#FFFFFF" }} />
                <Bar dataKey="count" stroke="#070707" strokeWidth={2}>
                  {phaseData.map((d) => (
                    <Cell key={d.name} fill={d.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Resources + Societies */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <section className="bg-white border-2 border-[#070707] border-t-4 border-t-[#8E74D1] p-6 space-y-3">
          <h3 className="font-display font-bold text-lg">Resources</h3>
          <div className="divide-y divide-black/10">
            {[
              { label: "Societies", value: stats.totalSocieties },
              { label: "Teams", value: stats.totalTeams },
              { label: "Quizzes", value: stats.totalQuizzes },
              { label: "Submissions", value: stats.totalSubmissions },
              { label: "Niche Audits", value: stats.totalNicheAudits },
            ].map((r) => (
              <div key={r.label} className="py-2.5 flex items-center justify-between text-sm">
                <span className="font-semibold text-black/75">{r.label}</span>
                <span className="font-mono font-bold text-[#070707]">{r.value}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-[#070707] text-white border-2 border-[#070707] border-t-4 border-t-[#84CC3D] p-6 space-y-3">
          <h3 className="font-display font-bold text-lg" style={{ color: "#84CC3D" }}>
            Society Members
          </h3>
          {stats.societyBreakdown.length === 0 ? (
            <p className="text-sm text-white/50">No societies yet.</p>
          ) : (
            <div className="divide-y divide-white/10">
              {stats.societyBreakdown.map((s) => (
                <div key={s.societyId} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold text-sm truncate">{s.societyName}</p>
                    {s.hubLeadName && (
                      <p className="font-mono text-[10px] uppercase text-white/45">
                        Lead: {s.hubLeadName}
                      </p>
                    )}
                  </div>
                  <span className="font-mono font-bold text-lg shrink-0" style={{ color: "#84CC3D" }}>
                    {s.memberCount}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
   REGISTRATIONS TAB
   â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */

function RegistrationsTab({ registrations, total, loading, subTab, setSubTab, phase, setPhase, department, setDepartment, search, setSearch, page, setPage, onUpdateStatus }: {
  registrations: IepodRegistration[]; total: number; loading: boolean;
  subTab: string; setSubTab: (s: string) => void;
  phase: string; setPhase: (s: string) => void;
  department: string; setDepartment: (s: string) => void;
  search: string; setSearch: (s: string) => void;
  page: number; setPage: (p: number) => void;
  onUpdateStatus: (id: string, status: IepodRegistrationStatus) => void;
}) {
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");
  const [exportOpen, setExportOpen] = useState(false);
  const [exportScope, setExportScope] = useState<"page" | "all">("page");
  const [exportLoading, setExportLoading] = useState(false);
  const isApprovedTab = subTab === "approved";

  const exportRows = registrations.filter((r) => r.status === "approved");

  async function getRowsForExport(): Promise<IepodRegistration[]> {
    if (exportScope === "page") {
      return exportRows;
    }

    const collected = new Map<string, IepodRegistration>();
    let skip = 0;
    let total = Number.MAX_SAFE_INTEGER;

    while (skip < total) {
      const res = await listRegistrations({
        status: "approved",
        phase: phase || undefined,
        department: department || undefined,
        search: search || undefined,
        limit: 200,
        skip,
      });
      total = res.total;
      for (const row of res.registrations) {
        if (row.status === "approved") {
          collected.set(row._id, row);
        }
      }
      if (res.registrations.length === 0) break;
      skip += res.registrations.length;
    }

    return Array.from(collected.values());
  }

  async function exportCsv() {
    setExportLoading(true);
    try {
      const rows = await getRowsForExport();
      if (rows.length === 0) {
        toast.info("No approved registrations to export");
        return;
      }
    const headers = [
      "Name",
      "Email",
      "Level",
      "Phone",
      "Department",
      "Phase",
      "Points",
      "Resubmissions",
      "Last Resubmitted",
      "Registered",
    ];
    const lines = rows.map((r) => [
      r.userName,
      r.userEmail,
      r.level || "",
      r.phone || "",
      r.department || "Industrial Engineering",
      PHASE_LABELS[r.phase],
      r.points,
      r.resubmissionCount || 0,
      r.resubmittedAt ? formatDate(r.resubmittedAt) : "",
      formatDate(r.createdAt),
    ]);

    const csv = [headers, ...lines].map((line) => line.map(csvEscape).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "iepod-approved-registrations.csv";
    link.click();
    URL.revokeObjectURL(url);
    } finally {
      setExportLoading(false);
    }
  }

  async function exportPdf() {
    setExportLoading(true);
    try {
      const rows = await getRowsForExport();
      if (rows.length === 0) {
        toast.info("No approved registrations to export");
        return;
      }
    const popup = window.open("", "_blank", "width=1200,height=750");
    if (!popup) {
      toast.error("Please allow pop-ups to export PDF");
      return;
    }

    const htmlRows = rows
      .map((r) => `
        <tr>
          <td>${escapeHtml(r.userName)}</td>
          <td>${escapeHtml(r.userEmail)}</td>
          <td>${escapeHtml(r.phone || "-")}</td>
          <td>${escapeHtml(r.level || "-")}</td>
          <td>${escapeHtml(r.department || "Industrial Engineering")}</td>
          <td>${escapeHtml(PHASE_LABELS[r.phase])}</td>
          <td>${escapeHtml(r.points)}</td>
          <td>${escapeHtml(r.resubmissionCount || 0)}</td>
          <td>${escapeHtml(r.resubmittedAt ? formatDate(r.resubmittedAt) : "-")}</td>
          <td>${escapeHtml(formatDate(r.createdAt))}</td>
        </tr>
      `)
      .join("");

    popup.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <meta name="author" content="IESAUI — Dept. of Industrial &amp; Production Engineering, University of Ibadan" />
          <meta name="application-name" content="iesaui®" />
          <meta name="generator" content="iesaui® Portal Export" />
          <meta name="description" content="IEPOD Approved Registrations Roster" />
          <meta name="keywords" content="IESAUI, University of Ibadan, IEPOD, Registrations" />
          <title>IEPOD Approved Registrations — iesaui®</title>
          <style>
            * { box-sizing: border-box; border-radius: 0; }
            body { position: relative; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin: 0; padding: 24px; color: #070707; background: #fff; }
            .wm { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; z-index: 0; }
            .wm img { width: 320px; height: 320px; opacity: 0.075; transform: rotate(-8deg); }
            .head, table, .foot { position: relative; z-index: 1; }
            .head { background: #070707; color: #fff; padding: 16px 20px; border-top: 5px solid #F02B42; display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
            .brand { font-size: 18px; font-weight: 800; letter-spacing: -0.04em; }
            .kicker { font-family: 'Courier New', monospace; font-size: 9px; letter-spacing: 0.14em; text-transform: uppercase; color: #84CC3D; }
            h1 { margin: 2px 0 0; font-size: 19px; font-weight: 800; letter-spacing: -0.02em; }
            .meta { font-family: 'Courier New', monospace; font-size: 10px; color: #A1A1AA; text-align: right; }
            table { width: 100%; border-collapse: collapse; font-size: 11px; border: 2px solid #070707; }
            th { background: #141417; color: #fff; font-family: 'Courier New', monospace; font-size: 9px; text-transform: uppercase; letter-spacing: 0.08em; padding: 8px 6px; text-align: left; border-bottom: 2px solid #F02B42; }
            td { border: 1px solid #D4D4D8; padding: 6px; text-align: left; }
            tr:nth-child(even) td { background: rgba(245,245,245,0.85); }
            .foot { margin-top: 12px; font-family: 'Courier New', monospace; font-size: 9px; color: #6B7280; text-transform: uppercase; letter-spacing: 0.08em; }
          </style>
        </head>
        <body>
          <div class="wm"><img src="${escapeHtml(window.location.origin)}/assets/images/logo.png" alt="" /></div>
          <div class="head">
            <div>
              <div class="kicker">iesaui® // IEPOD Registry</div>
              <h1>IEPOD Approved Registrations</h1>
            </div>
            <div class="meta"><div class="brand">iesaui®</div>Exported ${new Date().toLocaleString("en-NG")}</div>
          </div>
          <table>
            <thead>
              <tr>
                <th>Name</th><th>Email</th><th>Phone</th><th>Level</th><th>Department</th><th>Phase</th><th>Points</th><th>Resubmissions</th><th>Last Resubmitted</th><th>Registered</th>
              </tr>
            </thead>
            <tbody>${htmlRows}</tbody>
          </table>
          <div class="foot">iesaui® · Department of Industrial &amp; Production Engineering · University of Ibadan</div>
        </body>
      </html>
    `);
    popup.document.close();
    popup.focus();
    popup.print();
    } finally {
      setExportLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Sub-tabs */}
      <div className="flex flex-wrap items-stretch">
        {REG_SUB_TABS.map((st, idx) => {
          const isActive = subTab === st;
          const joinCls =
            idx === 0
              ? "nd-tactile-join-left"
              : idx === REG_SUB_TABS.length - 1
              ? "nd-tactile-join-right"
              : "nd-tactile-join-mid";
          return (
            <button
              key={st}
              type="button"
              onClick={() => setSubTab(st)}
              className={`${isActive ? TACTILE_DARK : TACTILE_LIGHT} ${joinCls} px-4 py-2 text-[11px] capitalize`}
            >
              {st}
            </button>
          );
        })}
      </div>

      {/* Filters & Unified Toolbar Rail */}
      <div className="flex flex-col lg:flex-row lg:items-stretch gap-3">
        <div className="flex-1 min-w-0">
          <SearchInput value={search} onChange={setSearch} placeholder="Search by name or email..." />
        </div>
        <div className="flex flex-wrap items-stretch gap-2">
          <select
            value={phase}
            onChange={(e) => setPhase(e.target.value)}
            title="Phase filter"
            className="border-2 border-[#070707] px-3 py-2 text-xs font-mono uppercase tracking-[0.08em] text-[#070707] bg-white focus:outline-none"
          >
            <option value="">All Phases</option>
            {(["stimulate", "carve", "pitch"] as IepodPhase[]).map((p) => (
              <option key={p} value={p}>
                {PHASE_LABELS[p]}
              </option>
            ))}
          </select>
          <select
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            title="Department filter"
            className="border-2 border-[#070707] px-3 py-2 text-xs font-mono uppercase tracking-[0.08em] text-[#070707] bg-white focus:outline-none"
          >
            <option value="">All Depts</option>
            <option value="ipe">IPE Only</option>
            <option value="external">External Only</option>
          </select>
          {isApprovedTab && (
            <div className="flex items-stretch">
              <button
                type="button"
                onClick={() => setViewMode("cards")}
                className={`${viewMode === "cards" ? TACTILE_LIME : TACTILE_LIGHT} nd-tactile-join-left px-3.5 py-2 text-[11px]`}
              >
                Cards
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`${viewMode === "table" ? TACTILE_LIME : TACTILE_LIGHT} nd-tactile-join-mid px-3.5 py-2 text-[11px]`}
              >
                Table
              </button>
              <div className="relative flex">
                <button
                  type="button"
                  onClick={() => setExportOpen((p) => !p)}
                  disabled={exportLoading}
                  className={`${TACTILE_DARK} nd-tactile-join-right px-4 py-2 text-[11px]`}
                >
                  {exportLoading ? "Preparing..." : "Export"}
                </button>
                {exportOpen && (
                  <div className="absolute right-0 top-full mt-2 w-56 bg-white border-2 border-[#070707] shadow-[4px_4px_0_0_#070707] z-20 p-2.5 space-y-2">
                    <div>
                      <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#070707]/55 mb-1.5">
                        Export Scope
                      </p>
                      <div className="grid grid-cols-2">
                        <button
                          type="button"
                          onClick={() => setExportScope("page")}
                          className={`px-2 py-1.5 font-mono text-[10px] font-bold uppercase border-2 border-[#070707] ${
                            exportScope === "page" ? "bg-[#84CC3D] text-[#070707]" : "bg-white text-[#070707]/65"
                          }`}
                        >
                          This Page
                        </button>
                        <button
                          type="button"
                          onClick={() => setExportScope("all")}
                          className={`px-2 py-1.5 font-mono text-[10px] font-bold uppercase border-2 border-l-0 border-[#070707] ${
                            exportScope === "all" ? "bg-[#84CC3D] text-[#070707]" : "bg-white text-[#070707]/65"
                          }`}
                        >
                          All Pages
                        </button>
                      </div>
                    </div>
                    <div className="border-t border-[#070707]/15 pt-1 space-y-1">
                      <button
                        type="button"
                        onClick={async () => {
                          await exportCsv();
                          setExportOpen(false);
                        }}
                        className="w-full text-left px-2.5 py-1.5 font-mono text-[11px] font-bold text-[#070707] hover:bg-[#070707] hover:text-white transition-colors disabled:opacity-50"
                        disabled={exportLoading}
                      >
                        Export CSV ({exportScope === "page" ? "Page" : "All"})
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await exportPdf();
                          setExportOpen(false);
                        }}
                        className="w-full text-left px-2.5 py-1.5 font-mono text-[11px] font-bold text-[#070707] hover:bg-[#070707] hover:text-white transition-colors disabled:opacity-50"
                        disabled={exportLoading}
                      >
                        Export PDF ({exportScope === "page" ? "Page" : "All"})
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#070707]/55">
        {total} registration{total !== 1 ? "s" : ""}
      </p>

      {loading ? (
        <Spinner />
      ) : registrations.length === 0 ? (
        <EmptyState message={`No ${subTab} registrations`} />
      ) : isApprovedTab && viewMode === "table" ? (
        <div className="bg-white border-2 border-[#070707] overflow-x-auto">
          <table className="min-w-full text-xs">
            <thead className="bg-[#070707] text-white font-mono text-[10px] uppercase tracking-[0.12em]">
              <tr>
                <th className="px-3.5 py-3 text-left">Name</th>
                <th className="px-3.5 py-3 text-left">Email</th>
                <th className="px-3.5 py-3 text-left">Level</th>
                <th className="px-3.5 py-3 text-left">Department</th>
                <th className="px-3.5 py-3 text-left">Phase</th>
                <th className="px-3.5 py-3 text-left">Points</th>
                <th className="px-3.5 py-3 text-left">Re-sub</th>
                <th className="px-3.5 py-3 text-left">Last Re-sub</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#070707]/12">
              {registrations.map((r) => (
                <tr key={r._id} className="hover:bg-[#fafaf8]">
                  <td className="px-3.5 py-2.5 text-[#070707] font-semibold">{r.userName}</td>
                  <td className="px-3.5 py-2.5 text-[#070707]/65 font-mono">{r.userEmail}</td>
                  <td className="px-3.5 py-2.5 text-[#070707]/70 font-mono">{r.level || "-"}</td>
                  <td className="px-3.5 py-2.5 text-[#070707]/70">{r.department || "Industrial Engineering"}</td>
                  <td className="px-3.5 py-2.5 text-[#070707]/70">{PHASE_LABELS[r.phase]}</td>
                  <td className="px-3.5 py-2.5 font-mono font-bold text-[#070707]">{r.points}</td>
                  <td className="px-3.5 py-2.5 font-mono text-[#070707]/70">{r.resubmissionCount || 0}</td>
                  <td className="px-3.5 py-2.5 font-mono text-[#070707]/60">{r.resubmittedAt ? formatDate(r.resubmittedAt) : "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-3">
          {registrations.map((r) => {
            const statusStyle = REG_STATUS_STYLES[r.status];
            return (
              <div key={r._id} className="bg-white border-2 border-[#070707] p-5 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h4 className="font-display font-semibold text-base text-[#070707]">{r.userName}</h4>
                    <p className="font-mono text-xs text-[#070707]/55">{r.userEmail}</p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className="px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] border border-[#070707]"
                      style={regStatusBadgeStyle(r.status)}
                    >
                      {statusStyle.label}
                    </span>
                    {r.level && (
                      <span className="px-2 py-0.5 bg-[#fafaf8] border border-[#070707]/30 font-mono text-[10px] font-bold text-[#070707]/70">
                        {r.level}
                      </span>
                    )}
                    <span
                      className="px-2 py-0.5 font-mono text-[10px] font-bold uppercase border border-[#070707]"
                      style={{
                        backgroundColor: r.isExternalStudent ? SIGNAL.sunny : SIGNAL.teal,
                        color: r.isExternalStudent ? SIGNAL.obsidian : "#FFFFFF",
                      }}
                    >
                      {r.isExternalStudent ? "External" : "IPE"}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-[#070707]/55">
                  <span>{PHASE_LABELS[r.phase]}</span>
                  <span>&middot;</span>
                  <span className="font-bold text-[#070707]">{r.points} pts</span>
                  <span>&middot;</span>
                  <span>{formatDate(r.createdAt)}</span>
                  {r.isExternalStudent && r.department && (
                    <>
                      <span>&middot;</span>
                      <span className="font-bold text-[#070707]">{r.department}</span>
                    </>
                  )}
                </div>
                {!!(r.resubmissionCount && r.resubmissionCount > 0) && (
                  <div
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 font-mono text-[10px] font-bold border border-[#070707]"
                    style={{ backgroundColor: "rgba(240,43,66,0.1)", color: SIGNAL.crimson }}
                  >
                    <span>Re-sub &times;{r.resubmissionCount}</span>
                    {r.resubmittedAt && <span>&middot; {formatDate(r.resubmittedAt)}</span>}
                  </div>
                )}
                <p className="text-xs text-[#070707]/75">
                  <strong className="text-[#070707]">Interests:</strong> {r.interests.join(", ")}
                </p>
                <details>
                  <summary className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] cursor-pointer" style={{ color: SIGNAL.lavender }}>
                    Why Join
                  </summary>
                  <p className="text-[#070707]/75 text-xs mt-1.5 leading-relaxed">{r.whyJoin}</p>
                </details>
                {r.status === "pending" && (
                  <PermissionGate permission="iepod:manage">
                    <div className="flex items-stretch pt-2">
                      <button
                        type="button"
                        onClick={() => onUpdateStatus(r._id, "approved")}
                        className={`${TACTILE_TEAL} nd-tactile-join-left px-4 py-2 text-[11px]`}
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateStatus(r._id, "rejected")}
                        className={`${TACTILE_CRIMSON} nd-tactile-join-right px-4 py-2 text-[11px]`}
                      >
                        Reject
                      </button>
                    </div>
                  </PermissionGate>
                )}
              </div>
            );
          })}
        </div>
      )}
      <Pagination page={page} totalPages={Math.ceil(total / PAGE_SIZE)} onPage={setPage} className="mt-4" />
    </div>
  );
}

/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
   SOCIETIES TAB
   â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */

function SocietiesTab({ societies, loading, onAdd, onEdit, onDelete }: {
  societies: Society[]; loading: boolean;
  onAdd: () => void; onEdit: (s: Society) => void; onDelete: (s: Society) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h3 className="font-display font-semibold text-xl text-[#070707]">
          Societies <span className="font-mono text-sm text-[#070707]/50">({societies.length})</span>
        </h3>
        <PermissionGate permission="iepod:manage">
          <button
            type="button"
            onClick={onAdd}
            className={`${TACTILE_LIME} px-5 py-2.5 text-[11px]`}
          >
            + Add Society
          </button>
        </PermissionGate>
      </div>
      {loading ? (
        <Spinner />
      ) : societies.length === 0 ? (
        <EmptyState message="No societies yet" />
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {societies.map((s) => (
            <div key={s._id} className="bg-white border-2 border-[#070707] p-5 flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-4 h-4 shrink-0 border-2 border-[#070707]"
                      style={{ backgroundColor: s.color || SIGNAL.lime }}
                      aria-hidden="true"
                    />
                    <h4 className="font-display font-semibold text-base text-[#070707] truncate">
                      {s.name}
                    </h4>
                    <span className="font-mono text-[10px] font-bold uppercase text-[#070707]/50 shrink-0">
                      {s.shortName}
                    </span>
                  </div>
                  <span
                    className="font-mono font-bold text-[10px] uppercase tracking-[0.1em] px-2 py-0.5 border border-[#070707] shrink-0"
                    style={{
                      backgroundColor: s.isActive ? SIGNAL.teal : SIGNAL.crimson,
                      color: "#FFFFFF",
                    }}
                  >
                    {s.isActive ? "Active" : "Inactive"}
                  </span>
                </div>
                <p className="text-[#070707]/75 text-xs leading-relaxed">{s.focusArea}</p>
                <p className="font-mono text-[11px] text-[#070707]/55">
                  {s.memberCount} member{s.memberCount !== 1 ? "s" : ""}
                </p>
                <div className="bg-[#fafaf8] border border-[#070707]/15 px-3.5 py-2.5">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#070707]/50 mb-1">
                    Hub Lead (Role)
                  </p>
                  {s.hubLeadName ? (
                    <>
                      <p className="text-xs font-semibold text-[#070707]">{s.hubLeadName}</p>
                      {s.hubLeadEmail && (
                        <p className="font-mono text-[11px] text-[#070707]/55">{s.hubLeadEmail}</p>
                      )}
                    </>
                  ) : (
                    <p className="text-xs text-[#070707]/55">
                      Assign in Admin Roles as IEPOD Hub Lead ({s.name})
                    </p>
                  )}
                </div>
              </div>
              <PermissionGate permission="iepod:manage">
                <div className="flex items-stretch pt-1">
                  <button
                    type="button"
                    onClick={() => onEdit(s)}
                    className={`${TACTILE_LIGHT} nd-tactile-join-left px-4 py-1.5 text-[11px]`}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(s)}
                    className={`${TACTILE_CRIMSON} nd-tactile-join-right px-4 py-1.5 text-[11px]`}
                  >
                    Delete
                  </button>
                </div>
              </PermissionGate>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
   QUIZZES TAB
   â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */

function QuizzesTab({ quizzes, loading, onAdd, onEdit, onToggleLive, onDelete, onStartLive, onStartQuestionOne, onSkipQuestion, onTogglePauseLive, onForceResyncLive, onFetchReplay, onRevealLive, onEndLive, liveJoinByQuizId, endedLiveByQuizId, liveActionByQuizId, liveStateByCode, liveParticipantsByCode, liveWsStatusByCode, hostReceiptByQuizId, treasureAdminState, treasureWinnersFeed, treasureLoading, treasureWinnersLoading, treasureSaving, treasureRotating, onSaveTreasure, onRotateTreasureNow }: {
  quizzes: IepodQuiz[]; loading: boolean;
  onAdd: () => void;
  onEdit: (q: IepodQuiz) => void;
  onToggleLive: (q: IepodQuiz) => void;
  onDelete: (q: IepodQuiz) => void;
  onStartLive: (q: IepodQuiz) => void;
  onStartQuestionOne: (q: IepodQuiz) => void;
  onSkipQuestion: (q: IepodQuiz) => void;
  onTogglePauseLive: (q: IepodQuiz) => void;
  onForceResyncLive: (q: IepodQuiz) => void;
  onFetchReplay: (q: IepodQuiz) => Promise<LiveReplayResponse>;
  onRevealLive: (q: IepodQuiz) => void;
  onEndLive: (q: IepodQuiz) => void;
  liveJoinByQuizId: Record<string, string>;
  endedLiveByQuizId: Record<string, boolean>;
  liveActionByQuizId: Record<string, "start" | "startQuestion" | "skip" | "pause" | "resume" | "reveal" | "end" | "resync" | null>;
  liveStateByCode: Record<string, LiveQuizState & { leaderboard?: LiveLeaderboardItem[]; finalPodiumRevealed?: boolean }>;
  liveParticipantsByCode: Record<string, LiveParticipant[]>;
  liveWsStatusByCode: Record<string, "connecting" | "open" | "closed">;
  hostReceiptByQuizId: Record<string, { action: string; actionId?: string; ackAt?: string }>;
  treasureAdminState: HiddenTreasureAdminState | null;
  treasureWinnersFeed: HiddenTreasureWinnersFeed;
  treasureLoading: boolean;
  treasureWinnersLoading: boolean;
  treasureSaving: boolean;
  treasureRotating: boolean;
  onSaveTreasure: (config: {
    isEnabled: boolean;
    title: string;
    clue: string;
    points: number;
    locationPool: string[];
    autoRotateDaily: boolean;
    placementDifficulty: "easy" | "balanced" | "hard";
    dailyWindowEnabled: boolean;
    dailyStartHourUtc: number;
    dailyEndHourUtc: number;
    campaignStartAt?: string | null;
    campaignEndAt?: string | null;
    finderMode: "unlimited" | "first_bonus" | "top_n";
    firstFinderBonusPoints: number;
    topNFinders: number;
    antiAbuseEnabled: boolean;
    claimCooldownSeconds: number;
    maxAttemptsPerMinutePerIp: number;
    maxAttemptsPerMinutePerUser: number;
  }) => Promise<void>;
  onRotateTreasureNow: () => Promise<void>;
}) {
  const activeQuizIds = useMemo(
    () => quizzes
      .map((q) => q._id || q.id || "")
      .filter((id) => Boolean(id) && Boolean(liveJoinByQuizId[id])),
    [quizzes, liveJoinByQuizId],
  );
  const [focusedLiveQuizId, setFocusedLiveQuizId] = useState<string>(activeQuizIds[0] || "");
  const [isControlRoomOpen, setIsControlRoomOpen] = useState(false);
  const [pendingEndQuiz, setPendingEndQuiz] = useState<IepodQuiz | null>(null);
  const [pendingFinalRevealQuiz, setPendingFinalRevealQuiz] = useState<IepodQuiz | null>(null);
  const [replayLoading, setReplayLoading] = useState(false);
  const [replayData, setReplayData] = useState<LiveReplayResponse | null>(null);
  const [replayOpen, setReplayOpen] = useState(false);
  const [replayStepIdx, setReplayStepIdx] = useState(0);
  const [treasureEnabled, setTreasureEnabled] = useState(false);
  const [treasureTitle, setTreasureTitle] = useState("Hidden Treasure");
  const [treasureClue, setTreasureClue] = useState("There is a hidden spark in IEPOD today.");
  const [treasurePoints, setTreasurePoints] = useState(30);
  const [treasurePool, setTreasurePool] = useState<string[]>([]);
  const [treasureAutoRotateDaily, setTreasureAutoRotateDaily] = useState(true);
  const [treasurePlacementDifficulty, setTreasurePlacementDifficulty] = useState<"easy" | "balanced" | "hard">("balanced");
  const [treasureDailyWindowEnabled, setTreasureDailyWindowEnabled] = useState(false);
  const [treasureDailyStartHourUtc, setTreasureDailyStartHourUtc] = useState(8);
  const [treasureDailyEndHourUtc, setTreasureDailyEndHourUtc] = useState(22);
  const [treasureCampaignStartAt, setTreasureCampaignStartAt] = useState("");
  const [treasureCampaignEndAt, setTreasureCampaignEndAt] = useState("");
  const [treasureFinderMode, setTreasureFinderMode] = useState<"unlimited" | "first_bonus" | "top_n">("unlimited");
  const [treasureFirstFinderBonusPoints, setTreasureFirstFinderBonusPoints] = useState(0);
  const [treasureTopNFinders, setTreasureTopNFinders] = useState(3);
  const [treasureAntiAbuseEnabled, setTreasureAntiAbuseEnabled] = useState(true);
  const [treasureClaimCooldownSeconds, setTreasureClaimCooldownSeconds] = useState(8);
  const [treasureMaxAttemptsPerMinutePerIp, setTreasureMaxAttemptsPerMinutePerIp] = useState(30);
  const [treasureMaxAttemptsPerMinutePerUser, setTreasureMaxAttemptsPerMinutePerUser] = useState(12);

  useEffect(() => {
    if (!treasureAdminState) return;
    setTreasureEnabled(Boolean(treasureAdminState.isEnabled));
    setTreasureTitle(treasureAdminState.title || "Hidden Treasure");
    setTreasureClue(treasureAdminState.clue || "There is a hidden spark in IEPOD today.");
    setTreasurePoints(Number(treasureAdminState.points || 30));
    setTreasurePool(treasureAdminState.locationPool || Object.keys(treasureAdminState.presetLocations || {}));
    setTreasureAutoRotateDaily(Boolean(treasureAdminState.autoRotateDaily ?? true));
    setTreasurePlacementDifficulty((treasureAdminState.placementDifficulty || "balanced") as "easy" | "balanced" | "hard");
    setTreasureDailyWindowEnabled(Boolean(treasureAdminState.dailyWindowEnabled ?? false));
    setTreasureDailyStartHourUtc(Number(treasureAdminState.dailyStartHourUtc ?? 8));
    setTreasureDailyEndHourUtc(Number(treasureAdminState.dailyEndHourUtc ?? 22));
    setTreasureCampaignStartAt(treasureAdminState.campaignStartAt ? treasureAdminState.campaignStartAt.slice(0, 16) : "");
    setTreasureCampaignEndAt(treasureAdminState.campaignEndAt ? treasureAdminState.campaignEndAt.slice(0, 16) : "");
    setTreasureFinderMode((treasureAdminState.finderMode || "unlimited") as "unlimited" | "first_bonus" | "top_n");
    setTreasureFirstFinderBonusPoints(Number(treasureAdminState.firstFinderBonusPoints || 0));
    setTreasureTopNFinders(Number(treasureAdminState.topNFinders || 3));
    setTreasureAntiAbuseEnabled(Boolean(treasureAdminState.antiAbuseEnabled ?? true));
    setTreasureClaimCooldownSeconds(Number(treasureAdminState.claimCooldownSeconds ?? 8));
    setTreasureMaxAttemptsPerMinutePerIp(Number(treasureAdminState.maxAttemptsPerMinutePerIp ?? 30));
    setTreasureMaxAttemptsPerMinutePerUser(Number(treasureAdminState.maxAttemptsPerMinutePerUser ?? 12));
  }, [treasureAdminState]);

  const saveTreasureConfig = async () => {
    if (!treasureTitle.trim()) {
      toast.error("Treasure title is required");
      return;
    }
    await onSaveTreasure({
      isEnabled: treasureEnabled,
      title: treasureTitle.trim(),
      clue: treasureClue.trim(),
      points: Math.max(5, Math.min(250, Number(treasurePoints || 30))),
      locationPool: treasurePool,
      autoRotateDaily: treasureAutoRotateDaily,
      placementDifficulty: treasurePlacementDifficulty,
      dailyWindowEnabled: treasureDailyWindowEnabled,
      dailyStartHourUtc: Math.max(0, Math.min(23, Number(treasureDailyStartHourUtc || 0))),
      dailyEndHourUtc: Math.max(0, Math.min(23, Number(treasureDailyEndHourUtc || 0))),
      campaignStartAt: treasureCampaignStartAt ? new Date(treasureCampaignStartAt).toISOString() : null,
      campaignEndAt: treasureCampaignEndAt ? new Date(treasureCampaignEndAt).toISOString() : null,
      finderMode: treasureFinderMode,
      firstFinderBonusPoints: Math.max(0, Math.min(250, Number(treasureFirstFinderBonusPoints || 0))),
      topNFinders: Math.max(1, Math.min(100, Number(treasureTopNFinders || 1))),
      antiAbuseEnabled: treasureAntiAbuseEnabled,
      claimCooldownSeconds: Math.max(0, Math.min(300, Number(treasureClaimCooldownSeconds || 0))),
      maxAttemptsPerMinutePerIp: Math.max(5, Math.min(300, Number(treasureMaxAttemptsPerMinutePerIp || 5))),
      maxAttemptsPerMinutePerUser: Math.max(3, Math.min(120, Number(treasureMaxAttemptsPerMinutePerUser || 3))),
    });
  };

  useEffect(() => {
    if (activeQuizIds.length === 0) {
      setFocusedLiveQuizId("");
      setIsControlRoomOpen(false);
      return;
    }
    if (!activeQuizIds.includes(focusedLiveQuizId)) {
      setFocusedLiveQuizId(activeQuizIds[0]);
    }
  }, [activeQuizIds, focusedLiveQuizId]);

  useEffect(() => {
    if (!isControlRoomOpen) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsControlRoomOpen(false);
        setAudienceMode(false);
      }
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [isControlRoomOpen]);

  const focusedQuiz = quizzes.find((q) => (q._id || q.id || "") === focusedLiveQuizId) || null;
  const publishedLiveLaunches = useMemo(
    () => quizzes.filter((q) => q.isLive),
    [quizzes],
  );
  const focusedJoinCode = focusedLiveQuizId ? liveJoinByQuizId[focusedLiveQuizId] : undefined;
  const focusedState = focusedJoinCode ? liveStateByCode[focusedJoinCode] : undefined;
  const focusedParticipants = focusedJoinCode ? (liveParticipantsByCode[focusedJoinCode] || []) : [];
  const focusedWsStatus = focusedJoinCode ? (liveWsStatusByCode[focusedJoinCode] || "connecting") : "closed";
  const focusedLiveAction = focusedLiveQuizId ? liveActionByQuizId[focusedLiveQuizId] : null;
  const focusedLiveBusy = Boolean(focusedLiveAction);
  const focusedCompletion = focusedState?.questionCompletionPercent ?? 0;
  const focusedPhase = useMemo(() => {
    if (!focusedState) return "waiting";
    if (focusedState.phase === "question_intro" || focusedState.phase === "question_answering") return "question";
    if (focusedState.phase === "answer_reveal") return "reveal";
    if (focusedState.phase === "leaderboard_reveal") return "leaderboard";
    if (focusedState.phase === "ended") return "ended";
    if (focusedState.phase === "waiting") return "waiting";
    return focusedState.questionPhase || focusedState.status || "waiting";
  }, [focusedState]);
  const focusedInQuestionPhase = focusedPhase === "question";
  const focusedInLeaderboardPhase = focusedPhase === "leaderboard";
  const focusedInRevealPhase = focusedPhase === "reveal";
  const focusedSessionEnded = focusedState?.status === "ended";
  const focusedPaused = Boolean(focusedState?.isPaused);
  const disableNonResumeControls = focusedPaused && !focusedSessionEnded;
  const [audienceMode, setAudienceMode] = useState(false);
  const audienceContainerRef = useRef<HTMLDivElement | null>(null);
  const openFinalRevealConfirm = (quiz: IepodQuiz) => {
    setIsControlRoomOpen(false);
    setAudienceMode(false);
    setPendingFinalRevealQuiz(quiz);
  };
  const openEndSessionConfirm = (quiz: IepodQuiz) => {
    setIsControlRoomOpen(false);
    setAudienceMode(false);
    setPendingEndQuiz(quiz);
  };

  useEffect(() => {
    if (!audienceMode) {
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {
          // Ignore browser permission errors when leaving fullscreen programmatically.
        });
      }
      return;
    }
    const target = audienceContainerRef.current || document.documentElement;
    if (!document.fullscreenElement && target.requestFullscreen) {
      void target.requestFullscreen().catch(() => {
        // Fullscreen may be blocked without a direct user gesture in some browsers.
      });
    }
  }, [audienceMode]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (!audienceMode) return;
      if (!focusedQuiz || !focusedState) return;
      if (event.repeat) return;
      const key = event.key.toLowerCase();
      if (key === "e") {
        event.preventDefault();
        if (focusedSessionEnded) return;
        onEndLive(focusedQuiz);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [audienceMode, focusedQuiz, focusedState, onEndLive, focusedSessionEnded]);

  const phaseRemainingSeconds = useMemo(() => {
    if (!focusedState) return 0;
    if (focusedState.phaseEndsAt) {
      const endsAtMs = new Date(focusedState.phaseEndsAt).getTime();
      if (Number.isFinite(endsAtMs)) {
        return Math.max(0, Math.floor((endsAtMs - Date.now()) / 1000));
      }
    }
    return Math.max(0, focusedState.phaseRemainingSeconds ?? focusedState.remainingSeconds ?? 0);
  }, [focusedState]);
  const focusedReceipt = focusedLiveQuizId ? hostReceiptByQuizId[focusedLiveQuizId] : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h3 className="font-display font-semibold text-xl text-[#070707]">
          Quizzes <span className="font-mono text-sm text-[#070707]/50">({quizzes.length})</span>
        </h3>
        <PermissionGate permission="iepod:manage">
          <button type="button" onClick={onAdd} className={`${TACTILE_LIME} px-5 py-2.5 text-[11px]`}>
            + Create Quiz
          </button>
        </PermissionGate>
      </div>

      {/* Hidden Treasure Hunt */}
      <div className="bg-white border-2 border-[#070707] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#070707]/12">
          <div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5" style={{ backgroundColor: SIGNAL.sunny }} />
              <p className="font-display font-semibold text-base text-[#070707]">Hidden Treasure Hunt</p>
              <span
                className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] px-2 py-0.5 border border-[#070707]"
                style={{
                  backgroundColor: treasureAdminState?.isEnabled ? SIGNAL.teal : "#e4e4e0",
                  color: treasureAdminState?.isEnabled ? "#FFFFFF" : SIGNAL.obsidian,
                }}
              >
                {treasureAdminState?.isEnabled ? "Active" : "Inactive"}
              </span>
            </div>
            <p className="text-xs text-[#070707]/60 mt-1">
              Configure a hidden click target. Placement is randomized across your selected spots.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onRotateTreasureNow()}
            disabled={treasureRotating || !treasureAdminState?.configured}
            className={`${TACTILE_TEAL} px-4 py-2 text-[11px] disabled:opacity-45`}
          >
            {treasureRotating ? "Rotating..." : "Rotate Location"}
          </button>
        </div>

        {treasureLoading ? (
          <div className="py-6 flex justify-center">
            <GearSpinner size={40} accentColor={SIGNAL.sunny} />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="bg-[#fafaf8] border border-[#070707]/20 px-4 py-3">
              <SwitchToggle
                checked={treasureEnabled}
                onChange={setTreasureEnabled}
                label="Enable hidden treasure for approved students"
              />
            </div>

            <div className="grid md:grid-cols-3 gap-3">
              <div>
                <label className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#070707]/55">
                  Title
                </label>
                <input
                  value={treasureTitle}
                  onChange={(e) => setTreasureTitle(e.target.value)}
                  title="Treasure title"
                  placeholder="Treasure title"
                  className="mt-1 w-full border-2 border-[#070707] px-3 py-2 text-xs text-[#070707] bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#070707]/55">
                  Reward Points
                </label>
                <input
                  type="number"
                  min={5}
                  max={250}
                  value={treasurePoints}
                  onChange={(e) => setTreasurePoints(Number(e.target.value))}
                  title="Treasure reward points"
                  placeholder="Reward points"
                  className="mt-1 w-full border-2 border-[#070707] px-3 py-2 font-mono text-xs text-[#070707] bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#070707]/55">
                  Claims
                </label>
                <div className="mt-1 w-full border-2 border-[#070707]/25 px-3 py-2 font-mono text-xs font-bold text-[#070707] bg-[#fafaf8]">
                  {treasureAdminState?.claimsCount ?? 0}
                </div>
              </div>
            </div>

            <div>
              <label className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#070707]/55">
                Clue
              </label>
              <textarea
                value={treasureClue}
                onChange={(e) => setTreasureClue(e.target.value)}
                rows={2}
                title="Treasure clue"
                placeholder="Add a clue students can use while searching"
                className="mt-1 w-full border-2 border-[#070707] px-3 py-2 text-xs text-[#070707] bg-white resize-none focus:outline-none"
              />
            </div>

            <div className="grid md:grid-cols-3 gap-3">
              <div>
                <label className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#070707]/55">
                  Placement Difficulty
                </label>
                <select
                  value={treasurePlacementDifficulty}
                  onChange={(e) => setTreasurePlacementDifficulty(e.target.value as "easy" | "balanced" | "hard")}
                  title="Treasure placement difficulty"
                  className="mt-1 w-full border-2 border-[#070707] px-3 py-2 text-xs text-[#070707] bg-white"
                >
                  <option value="easy">Easy (more visible)</option>
                  <option value="balanced">Balanced</option>
                  <option value="hard">Hard (more hidden)</option>
                </select>
              </div>
              <div>
                <label className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#070707]/55">
                  Finder Mode
                </label>
                <select
                  value={treasureFinderMode}
                  onChange={(e) => setTreasureFinderMode(e.target.value as "unlimited" | "first_bonus" | "top_n")}
                  title="Treasure finder mode"
                  className="mt-1 w-full border-2 border-[#070707] px-3 py-2 text-xs text-[#070707] bg-white"
                >
                  <option value="unlimited">Unlimited claimers</option>
                  <option value="first_bonus">First finder bonus</option>
                  <option value="top_n">Top N finders only</option>
                </select>
              </div>
              <div>
                <label className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#070707]/55">
                  Round Key
                </label>
                <div className="mt-1 w-full border-2 border-[#070707]/25 px-3 py-2 font-mono text-xs font-bold text-[#070707] bg-[#fafaf8]">
                  {treasureAdminState?.roundKey || "-"}
                </div>
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-3">
              <div className="bg-[#fafaf8] border border-[#070707]/20 px-3.5 py-2.5">
                <SwitchToggle
                  checked={treasureAutoRotateDaily}
                  onChange={setTreasureAutoRotateDaily}
                  label="Daily auto-rotate location"
                />
              </div>
              <div className="bg-[#fafaf8] border border-[#070707]/20 px-3.5 py-2.5">
                <SwitchToggle
                  checked={treasureDailyWindowEnabled}
                  onChange={setTreasureDailyWindowEnabled}
                  label="Daily schedule window (UTC)"
                />
              </div>
            </div>

            {treasureDailyWindowEnabled && (
              <div className="grid md:grid-cols-2 gap-3">
                <div>
                  <label className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#070707]/55">
                    Window Start Hour (UTC)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={23}
                    value={treasureDailyStartHourUtc}
                    onChange={(e) => setTreasureDailyStartHourUtc(Number(e.target.value))}
                    title="Daily window start hour UTC"
                    placeholder="Start hour"
                    className="mt-1 w-full border-2 border-[#070707] px-3 py-2 font-mono text-xs text-[#070707] bg-white"
                  />
                </div>
                <div>
                  <label className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#070707]/55">
                    Window End Hour (UTC)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={23}
                    value={treasureDailyEndHourUtc}
                    onChange={(e) => setTreasureDailyEndHourUtc(Number(e.target.value))}
                    title="Daily window end hour UTC"
                    placeholder="End hour"
                    className="mt-1 w-full border-2 border-[#070707] px-3 py-2 font-mono text-xs text-[#070707] bg-white"
                  />
                </div>
              </div>
            )}

            <div className="grid md:grid-cols-2 gap-3">
              <div>
                <label className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#070707]/55">
                  Campaign Start (optional, UTC)
                </label>
                <input
                  type="datetime-local"
                  value={treasureCampaignStartAt}
                  onChange={(e) => setTreasureCampaignStartAt(e.target.value)}
                  title="Campaign start datetime"
                  className="mt-1 w-full border-2 border-[#070707] px-3 py-2 font-mono text-xs text-[#070707] bg-white"
                />
              </div>
              <div>
                <label className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#070707]/55">
                  Campaign End (optional, UTC)
                </label>
                <input
                  type="datetime-local"
                  value={treasureCampaignEndAt}
                  onChange={(e) => setTreasureCampaignEndAt(e.target.value)}
                  title="Campaign end datetime"
                  className="mt-1 w-full border-2 border-[#070707] px-3 py-2 font-mono text-xs text-[#070707] bg-white"
                />
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-3">
              <div>
                <label className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#070707]/55">
                  First Finder Bonus
                </label>
                <input
                  type="number"
                  min={0}
                  max={250}
                  value={treasureFirstFinderBonusPoints}
                  onChange={(e) => setTreasureFirstFinderBonusPoints(Number(e.target.value))}
                  title="First finder bonus points"
                  disabled={treasureFinderMode !== "first_bonus"}
                  className="mt-1 w-full border-2 border-[#070707] px-3 py-2 font-mono text-xs text-[#070707] bg-white disabled:opacity-45"
                />
              </div>
              <div>
                <label className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#070707]/55">
                  Top N Finders
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={treasureTopNFinders}
                  onChange={(e) => setTreasureTopNFinders(Number(e.target.value))}
                  title="Top N finder slots"
                  disabled={treasureFinderMode !== "top_n"}
                  className="mt-1 w-full border-2 border-[#070707] px-3 py-2 font-mono text-xs text-[#070707] bg-white disabled:opacity-45"
                />
              </div>
            </div>

            <div className="bg-[#fafaf8] border border-[#070707]/20 p-4 space-y-3">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#070707]/60">
                Anti-Abuse Guard
              </p>
              <SwitchToggle
                checked={treasureAntiAbuseEnabled}
                onChange={setTreasureAntiAbuseEnabled}
                label="Enable cooldown and spam throttling"
              />
              <div className="grid md:grid-cols-3 gap-3">
                <div>
                  <label className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#070707]/55">
                    Cooldown (seconds)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={300}
                    value={treasureClaimCooldownSeconds}
                    onChange={(e) => setTreasureClaimCooldownSeconds(Number(e.target.value))}
                    title="Claim cooldown seconds"
                    disabled={!treasureAntiAbuseEnabled}
                    className="mt-1 w-full border-2 border-[#070707] px-3 py-2 font-mono text-xs text-[#070707] bg-white disabled:opacity-45"
                  />
                </div>
                <div>
                  <label className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#070707]/55">
                    Max Attempts/Min (IP)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={300}
                    value={treasureMaxAttemptsPerMinutePerIp}
                    onChange={(e) => setTreasureMaxAttemptsPerMinutePerIp(Number(e.target.value))}
                    title="Max attempts per minute per IP"
                    disabled={!treasureAntiAbuseEnabled}
                    className="mt-1 w-full border-2 border-[#070707] px-3 py-2 font-mono text-xs text-[#070707] bg-white disabled:opacity-45"
                  />
                </div>
                <div>
                  <label className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#070707]/55">
                    Max Attempts/Min (User)
                  </label>
                  <input
                    type="number"
                    min={3}
                    max={120}
                    value={treasureMaxAttemptsPerMinutePerUser}
                    onChange={(e) => setTreasureMaxAttemptsPerMinutePerUser(Number(e.target.value))}
                    title="Max attempts per minute per user"
                    disabled={!treasureAntiAbuseEnabled}
                    className="mt-1 w-full border-2 border-[#070707] px-3 py-2 font-mono text-xs text-[#070707] bg-white disabled:opacity-45"
                  />
                </div>
              </div>
            </div>

            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#070707]/55 mb-2">
                Preset Location Pool ({treasurePool.length} selected)
              </p>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {Object.entries(treasureAdminState?.presetLocations || {}).map(([key, label]) => {
                  const checked = treasurePool.includes(key);
                  return (
                    <button
                      type="button"
                      key={key}
                      onClick={() =>
                        setTreasurePool((prev) =>
                          checked ? prev.filter((item) => item !== key) : [...prev, key]
                        )
                      }
                      className="flex items-center gap-2 border-2 px-3 py-2 text-left text-[11px] font-medium transition-colors"
                      style={
                        checked
                          ? { backgroundColor: SIGNAL.obsidian, borderColor: SIGNAL.obsidian, color: "#FFFFFF" }
                          : { backgroundColor: "#FFFFFF", borderColor: "rgba(7,7,7,0.22)", color: SIGNAL.obsidian }
                      }
                    >
                      <span
                        className="w-2.5 h-2.5 shrink-0 border"
                        style={{
                          backgroundColor: checked ? SIGNAL.lime : "transparent",
                          borderColor: checked ? SIGNAL.lime : "rgba(7,7,7,0.4)",
                        }}
                      />
                      <span className="truncate">{label}</span>
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-4 mt-2.5 font-mono text-[11px] text-[#070707]/65">
                {treasureAdminState?.locationLabel && (
                  <span>
                    Current: <strong className="text-[#070707]">{treasureAdminState.locationLabel}</strong>
                  </span>
                )}
                {typeof treasureAdminState?.windowOpen === "boolean" && (
                  <span>
                    Window:{" "}
                    <strong style={{ color: treasureAdminState.windowOpen ? SIGNAL.teal : SIGNAL.crimson }}>
                      {treasureAdminState.windowOpen ? "Open" : "Closed"}
                    </strong>
                  </span>
                )}
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={saveTreasureConfig}
                disabled={treasureSaving || !treasureTitle.trim()}
                className={`${TACTILE_LIME} px-5 py-2.5 text-[11px] disabled:opacity-45`}
              >
                {treasureSaving ? "Saving..." : "Save Treasure Setup"}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Winner Feed */}
      <div className="bg-white border-2 border-[#070707] p-5 space-y-3">
        <div>
          <p className="font-display font-semibold text-base text-[#070707]">Winner Feed</p>
          <p className="text-xs text-[#070707]/60">Top claimers grouped by treasure round.</p>
        </div>
        {treasureWinnersLoading ? (
          <div className="py-4 flex justify-center">
            <GearSpinner size={36} accentColor={SIGNAL.teal} />
          </div>
        ) : (treasureWinnersFeed.rounds || []).length === 0 ? (
          <p className="text-xs text-[#070707]/50 py-2">
            No claims yet. Winners will appear as students discover the treasure.
          </p>
        ) : (
          <div className="space-y-2.5">
            {(treasureWinnersFeed.rounds || []).map((round) => (
              <div key={round.roundKey} className="bg-[#fafaf8] border border-[#070707]/20 p-3.5">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <p className="font-mono text-[11px] font-bold text-[#070707]">Round {round.roundKey}</p>
                  <span className="font-mono text-[10px] font-bold text-[#070707]/55">
                    {round.claimsCount} claim{round.claimsCount === 1 ? "" : "s"}
                  </span>
                </div>
                {round.winners.length === 0 ? (
                  <p className="text-[11px] text-[#070707]/50">No winners recorded yet.</p>
                ) : (
                  <div className="divide-y divide-[#070707]/10 border border-[#070707]/15 bg-white">
                    {round.winners.slice(0, 8).map((winner) => (
                      <div
                        key={`${round.roundKey}-${winner.userId}-${winner.rank}`}
                        className="flex items-center justify-between px-3 py-2"
                      >
                        <p className="text-xs font-medium text-[#070707]">
                          <span className="font-mono font-bold mr-2">#{winner.rank}</span>
                          {winner.userName}
                        </p>
                        <p className="font-mono text-[10px] text-[#070707]/50">
                          {winner.claimedAt
                            ? new Date(winner.claimedAt).toLocaleTimeString("en-NG", {
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : "-"}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Live Launchpad */}
      <div className="bg-[#070707] text-white border-2 border-[#070707] p-5 sm:p-6 space-y-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/55">Host Console</p>
          <p className="font-display font-semibold text-lg text-white mt-0.5">Quick Start</p>
          <p className="text-xs text-white/60">
            Start, monitor, and focus a live session directly from here.
          </p>
        </div>
        {publishedLiveLaunches.length === 0 ? (
          <p className="text-xs text-white/50">
            No published quizzes yet. Publish a quiz first to launch live.
          </p>
        ) : (
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
            {publishedLiveLaunches.map((quiz) => {
              const qId = quiz._id || quiz.id || "";
              const activeCode = liveJoinByQuizId[qId];
              const activeState = activeCode ? liveStateByCode[activeCode] : null;
              const busy = Boolean(liveActionByQuizId[qId]);
              return (
                <div
                  key={`launch-${qId}`}
                  className="bg-white/[0.05] border border-white/20 p-4 space-y-3"
                >
                  <div>
                    <p className="font-display font-semibold text-sm text-white truncate">{quiz.title}</p>
                    <p className="font-mono text-[11px] text-white/55 mt-0.5">
                      {activeCode ? `CODE: ${activeCode}` : "Not running"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {!activeCode ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onStartLive(quiz)}
                        className={`${TACTILE_TEAL} px-4 py-1.5 text-[10px] disabled:opacity-50`}
                      >
                        {liveActionByQuizId[qId] === "start" ? "Starting..." : "Start Live"}
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setFocusedLiveQuizId(qId);
                            setIsControlRoomOpen(true);
                          }}
                          className={`${TACTILE_LIME} px-4 py-1.5 text-[10px]`}
                        >
                          Focus Room
                        </button>
                        <span
                          className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] px-2 py-1"
                          style={{
                            backgroundColor: activeState?.status === "ended" ? SIGNAL.crimson : SIGNAL.teal,
                            color: "#FFFFFF",
                          }}
                        >
                          {activeState?.status === "ended" ? "Ended" : "Live"}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      {isControlRoomOpen && focusedQuiz && focusedJoinCode && focusedState && (
        <div className="fixed inset-0 z-[160]">
          <button
            type="button"
            aria-label="Close live control room"
            onClick={() => {
              setIsControlRoomOpen(false);
              setAudienceMode(false);
            }}
            className="absolute inset-0 bg-[#070707]/80 backdrop-blur-xs"
          />
          <div className="relative h-full w-full overflow-auto p-3 sm:p-5 lg:p-8">
            <div
              ref={audienceContainerRef}
              className="max-w-7xl mx-auto relative overflow-hidden bg-[#070707] text-white border-2 border-[#070707] p-5 sm:p-6 space-y-5 shadow-[0_0_0_2px_rgba(255,255,255,0.18)]"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-white/15">
                <div className="min-w-0">
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/55">
                    Live Quiz Control Room
                  </p>
                  <h4 className="font-display font-semibold text-2xl sm:text-3xl text-white truncate mt-0.5">
                    {focusedQuiz.title}
                  </h4>
                  <p className="font-mono text-xs text-white/60 mt-1">CODE: {focusedJoinCode}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {activeQuizIds.length > 1 && (
                    <select
                      value={focusedLiveQuizId}
                      onChange={(e) => setFocusedLiveQuizId(e.target.value)}
                      title="Focused live session"
                      className="bg-white border-2 border-[#070707] px-3 py-2 font-mono text-xs font-bold text-[#070707]"
                    >
                      {activeQuizIds.map((qid) => {
                        const optionQuiz = quizzes.find((q) => (q._id || q.id || "") === qid);
                        const optionCode = liveJoinByQuizId[qid];
                        return (
                          <option key={qid} value={qid}>
                            {(optionQuiz?.title || "Live Quiz")} ({optionCode})
                          </option>
                        );
                      })}
                    </select>
                  )}
                  <div className="flex items-stretch">
                    <button
                      type="button"
                      onClick={() => setAudienceMode((prev) => !prev)}
                      className={`${audienceMode ? TACTILE_LIME : TACTILE_SNOW} nd-tactile-join-left px-3.5 py-2 text-[11px]`}
                    >
                      {audienceMode ? "Audience Mode On" : "Audience Mode"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsControlRoomOpen(false);
                        setAudienceMode(false);
                      }}
                      className={`${TACTILE_CRIMSON} nd-tactile-join-right px-3.5 py-2 text-[11px]`}
                    >
                      Close Room
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 border-2 border-white/20 divide-x divide-y md:divide-y-0 divide-white/15">
                <div className="bg-white/[0.04] p-4">
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/50">Connection</p>
                  <p className="font-display font-semibold text-base mt-1" style={{ color: focusedWsStatus === "open" ? SIGNAL.lime : focusedWsStatus === "connecting" ? SIGNAL.sunny : SIGNAL.crimson }}>
                    {focusedWsStatus === "open" ? "Live" : focusedWsStatus === "connecting" ? "Connecting" : "Reconnecting"}
                  </p>
                </div>
                <div className="bg-white/[0.04] p-4">
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/50">Question</p>
                  <p className="font-mono font-bold text-base text-white mt-1">
                    {Math.max(0, focusedState.currentQuestionIndex + 1)} / {focusedState.totalQuestions}
                  </p>
                </div>
                <div className="bg-white/[0.04] p-4">
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/50">Answer Pace</p>
                  <p className="font-mono font-bold text-base text-white mt-1">
                    {focusedState.recentAnswerVelocityPer10s || 0} / 10s
                  </p>
                </div>
                <div className="bg-white/[0.04] p-4">
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/50">Completion</p>
                  <p className="font-mono font-bold text-base text-white mt-1">{focusedCompletion}%</p>
                </div>
              </div>

              {audienceMode && (
                <div className="bg-white text-[#070707] border-2 border-[#070707] p-8 sm:p-10">
                  <div className="text-center space-y-5">
                    <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#070707]/55">
                      Audience Display
                    </p>
                    <h5 className="font-display font-semibold text-3xl sm:text-5xl text-[#070707] leading-tight max-w-4xl mx-auto">
                      {focusedState?.question?.question || "Get Ready"}
                    </h5>
                    <p className="font-mono font-bold text-4xl sm:text-5xl" style={{ color: SIGNAL.lavender }}>
                      {phaseRemainingSeconds}s
                    </p>
                    <div className="grid sm:grid-cols-2 gap-3 max-w-4xl mx-auto text-left">
                      {(focusedState?.question?.options || []).map((opt, idx) => (
                        <div key={`aud-opt-${idx}`} className="bg-[#fafaf8] border-2 border-[#070707] px-5 py-4">
                          <p className="font-display font-semibold text-base text-[#070707]">
                            <span className="font-mono mr-2">{String.fromCharCode(65 + idx)}.</span>
                            {opt}
                          </p>
                        </div>
                      ))}
                    </div>
                    <p className="font-mono text-[11px] font-bold text-[#070707]/45 uppercase tracking-[0.16em]">
                      Hotkey: E to end session
                    </p>
                  </div>
                </div>
              )}

              {!audienceMode && (
                <div className="bg-white/[0.04] border border-white/20 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white/60">
                      Game Flow
                    </p>
                    <p className="font-mono text-[11px] text-white/75">
                      Phase timer:{" "}
                      <span className="font-bold" style={{ color: SIGNAL.lime }}>
                        {focusedState?.phaseRemainingSeconds ?? 0}s
                      </span>
                    </p>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.14em]">
                    {[
                      { label: "Ready", active: focusedPhase === "waiting", bg: SIGNAL.sunny, color: SIGNAL.obsidian },
                      { label: "Question", active: focusedInQuestionPhase, bg: SIGNAL.teal, color: "#FFFFFF" },
                      { label: "Reveal", active: focusedInRevealPhase, bg: SIGNAL.lavender, color: "#FFFFFF" },
                      { label: "Leaderboard", active: focusedInLeaderboardPhase, bg: SIGNAL.lime, color: SIGNAL.obsidian },
                    ].map((stage) => (
                      <div
                        key={stage.label}
                        className="px-3 py-2.5 text-center border"
                        style={
                          stage.active
                            ? { backgroundColor: stage.bg, color: stage.color, borderColor: stage.bg }
                            : { backgroundColor: "rgba(255,255,255,0.03)", color: "rgba(255,255,255,0.45)", borderColor: "rgba(255,255,255,0.15)" }
                        }
                      >
                        {stage.label}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {!audienceMode && (
                <div className="bg-white text-[#070707] border-2 border-[#070707] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#070707]/12">
                    <div>
                      <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#070707]/55">
                        Host Controls
                      </p>
                      <p className="text-xs font-semibold text-[#070707] mt-0.5">Auto Flow active</p>
                    </div>
                    <span
                      className="font-mono px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] border border-[#070707]"
                      style={{ backgroundColor: SIGNAL.teal, color: "#FFFFFF" }}
                    >
                      Auto
                    </span>
                  </div>

                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    <button
                      type="button"
                      disabled={focusedLiveBusy || focusedSessionEnded || disableNonResumeControls || (focusedState?.currentQuestionIndex ?? -1) >= 0}
                      onClick={() => {
                        if (!focusedQuiz) return;
                        onStartQuestionOne(focusedQuiz);
                      }}
                      className={`${TACTILE_LIME} px-3 py-2.5 text-[11px] disabled:opacity-40`}
                    >
                      {focusedLiveAction === "startQuestion" ? "Starting..." : "Start Question 1"}
                    </button>
                    <button
                      type="button"
                      disabled={focusedLiveBusy || focusedSessionEnded || disableNonResumeControls || focusedState?.phase !== "question_answering"}
                      onClick={() => {
                        if (!focusedQuiz) return;
                        onSkipQuestion(focusedQuiz);
                      }}
                      className={`${TACTILE_CRIMSON} px-3 py-2.5 text-[11px] disabled:opacity-40`}
                    >
                      {focusedLiveAction === "skip" ? "Ending..." : "End Question Now"}
                    </button>
                    <button
                      type="button"
                      disabled={focusedLiveBusy || disableNonResumeControls}
                      onClick={() => {
                        if (!focusedQuiz) return;
                        onForceResyncLive(focusedQuiz);
                      }}
                      className={`${TACTILE_SUNNY} px-3 py-2.5 text-[11px] disabled:opacity-40`}
                    >
                      {focusedLiveAction === "resync" ? "Resyncing..." : "Force Resync"}
                    </button>
                    <button
                      type="button"
                      disabled={focusedLiveBusy || focusedSessionEnded}
                      onClick={() => {
                        if (!focusedQuiz) return;
                        onTogglePauseLive(focusedQuiz);
                      }}
                      className={`${TACTILE_LAVENDER} px-3 py-2.5 text-[11px] disabled:opacity-40`}
                    >
                      {focusedLiveAction === "pause" ? "Pausing..." : focusedLiveAction === "resume" ? "Resuming..." : focusedState?.isPaused ? "Resume Timer" : "Pause Timer"}
                    </button>
                    <button
                      type="button"
                      disabled={focusedLiveBusy || disableNonResumeControls || !focusedSessionEnded || Boolean(focusedState?.finalPodiumRevealed)}
                      onClick={() => {
                        if (!focusedQuiz) return;
                        openFinalRevealConfirm(focusedQuiz);
                      }}
                      className={`${TACTILE_TEAL} px-3 py-2.5 text-[11px] disabled:opacity-40`}
                    >
                      {focusedState?.finalPodiumRevealed ? "Podium Revealed" : focusedLiveAction === "reveal" ? "Launching..." : "Reveal Final Top 3"}
                    </button>
                    <button
                      type="button"
                      disabled={focusedLiveBusy || disableNonResumeControls}
                      onClick={() => {
                        if (!focusedQuiz) return;
                        openEndSessionConfirm(focusedQuiz);
                      }}
                      className={`${TACTILE_CRIMSON} px-3 py-2.5 text-[11px] disabled:opacity-40`}
                    >
                      {focusedLiveAction === "end" ? "Ending..." : focusedSessionEnded ? "Close Session" : "End Session"}
                    </button>
                  </div>

                  {focusedReceipt && (
                    <p className="font-mono text-[10px] text-[#070707]/50">
                      Last Ack: {focusedReceipt.actionId || "n/a"} &middot;{" "}
                      {focusedReceipt.ackAt ? new Date(focusedReceipt.ackAt).toLocaleTimeString("en-NG") : "n/a"}
                    </p>
                  )}

                  <div className="grid grid-cols-2 md:grid-cols-4 border border-[#070707]/25 divide-x divide-[#070707]/15 font-mono text-[10px] font-bold uppercase tracking-[0.12em]">
                    <div className="bg-[#fafaf8] px-3 py-2">Question {focusedState?.questionWindowSeconds ?? 0}s</div>
                    <div className="bg-[#fafaf8] px-3 py-2">Reveal {focusedState?.revealResultsSeconds ?? 0}s</div>
                    <div className="bg-[#fafaf8] px-3 py-2">Players {focusedState?.participantsCount ?? 0}</div>
                    <div className="bg-[#fafaf8] px-3 py-2">{focusedState?.isPaused ? "Paused" : `Phase ${focusedPhase}`}</div>
                  </div>

                  <div className="bg-[#fafaf8] border border-[#070707]/20 p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#070707]/60">
                        Player States
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] font-bold uppercase">
                        <span className="px-2 py-0.5 bg-white border border-[#070707]/25 text-[#070707]/65">
                          Waiting {focusedParticipants.filter((p) => !p.readyForStart).length}
                        </span>
                        <span className="px-2 py-0.5 border border-[#070707]" style={{ backgroundColor: SIGNAL.lime, color: SIGNAL.obsidian }}>
                          Ready {focusedParticipants.filter((p) => p.readyForStart && focusedState?.status !== "live").length}
                        </span>
                        <span className="px-2 py-0.5 border border-[#070707]" style={{ backgroundColor: SIGNAL.teal, color: "#FFFFFF" }}>
                          Playing {focusedParticipants.filter((p) => p.readyForStart && focusedState?.status === "live").length}
                        </span>
                      </div>
                    </div>
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {focusedParticipants.map((p) => {
                        const stateLabel =
                          focusedState?.status === "live"
                            ? p.readyForStart
                              ? "playing"
                              : "waiting"
                            : p.readyForStart
                            ? "ready"
                            : "waiting";
                        return (
                          <div
                            key={`participant-${p.userId}`}
                            className="flex items-center justify-between bg-white px-3 py-2 border border-[#070707]/15"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#070707] truncate">{p.userName}</p>
                              <p className="font-mono text-[10px] text-[#070707]/55">
                                score {p.totalScore} &bull; answers {p.answersCount}
                              </p>
                            </div>
                            <span
                              className="px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] border border-[#070707]"
                              style={
                                stateLabel === "playing"
                                  ? { backgroundColor: SIGNAL.teal, color: "#FFFFFF" }
                                  : stateLabel === "ready"
                                  ? { backgroundColor: SIGNAL.lime, color: SIGNAL.obsidian }
                                  : { backgroundColor: "#e4e4e0", color: SIGNAL.obsidian }
                              }
                            >
                              {stateLabel}
                            </span>
                          </div>
                        );
                      })}
                      {focusedParticipants.length === 0 && (
                        <p className="text-xs text-[#070707]/50">No participant roster yet.</p>
                      )}
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={!focusedSessionEnded || replayLoading}
                      onClick={async () => {
                        if (!focusedQuiz) return;
                        setIsControlRoomOpen(false);
                        setAudienceMode(false);
                        setReplayLoading(true);
                        try {
                          const replay = await onFetchReplay(focusedQuiz);
                          setReplayData(replay);
                          setReplayStepIdx(0);
                          setReplayOpen(true);
                        } catch (err) {
                          toast.error(getErrorMessage(err, "Failed to load replay timeline"));
                        } finally {
                          setReplayLoading(false);
                        }
                      }}
                      className={`${TACTILE_DARK} px-4 py-2 text-[11px] disabled:opacity-45`}
                    >
                      {replayLoading ? "Loading Replay..." : "Open Replay Timeline"}
                    </button>
                  </div>
                </div>
              )}

              {!audienceMode && (
                <div className="grid lg:grid-cols-2 gap-4">
                  <div className="bg-white text-[#070707] border-2 border-[#070707] p-5 space-y-3">
                    <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#070707]/55">
                      Active Question
                    </p>
                    {focusedSessionEnded ? (
                      <div className="border-2 border-[#070707] p-3.5" style={{ backgroundColor: "rgba(240,43,66,0.1)" }}>
                        <p className="font-mono text-xs font-bold uppercase" style={{ color: SIGNAL.crimson }}>
                          Session ended
                        </p>
                        <p className="text-xs text-[#070707]/75 mt-1">
                          Question actions are locked until a new live session starts.
                        </p>
                      </div>
                    ) : focusedState.question ? (
                      <>
                        <p className="font-display font-semibold text-base text-[#070707]">
                          {focusedState.question.question}
                        </p>
                        <div className="grid sm:grid-cols-2 gap-2">
                          {focusedState.question.options.map((opt, idx) => (
                            <div
                              key={`active-opt-${idx}`}
                              className="bg-[#fafaf8] border border-[#070707]/25 px-3 py-2 text-xs text-[#070707]"
                            >
                              <span className="font-mono font-bold mr-1.5">{String.fromCharCode(65 + idx)}.</span>
                              {opt}
                            </div>
                          ))}
                        </div>
                        <div className="flex items-center justify-between font-mono text-[11px] text-[#070707]/60 pt-1">
                          <span>
                            Answered: {focusedState.currentQuestionAnswersCount || 0}/{focusedState.participantsCount}
                          </span>
                          {focusedState.question.correctOption && (
                            <span style={{ color: SIGNAL.teal }} className="font-bold">
                              Correct: {focusedState.question.correctOption}
                            </span>
                          )}
                        </div>
                      </>
                    ) : (
                      <p className="text-xs text-[#070707]/55">Waiting for first question to start.</p>
                    )}
                  </div>

                  <div className="bg-white text-[#070707] border-2 border-[#070707] p-5 space-y-3">
                    <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#070707]/55">
                      Realtime Leaderboard (Top 10)
                    </p>
                    <div className="divide-y divide-[#070707]/12 border border-[#070707]/20">
                      {(focusedState.leaderboard || []).slice(0, 10).map((row) => (
                        <div key={row.userId} className="flex items-center justify-between text-xs bg-[#fafaf8] px-3 py-2">
                          <span className="font-medium text-[#070707]">
                            <span className="font-mono font-bold mr-2">#{row.rank}</span>
                            {row.userName}
                          </span>
                          <span className="font-mono font-bold text-[#070707]">{row.totalScore}</span>
                        </div>
                      ))}
                      {(focusedState.leaderboard || []).length === 0 && (
                        <p className="text-[#070707]/50 text-xs text-center py-6">No scores yet.</p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <Spinner />
      ) : quizzes.length === 0 ? (
        <EmptyState message="No quizzes created yet" />
      ) : (
        <div className="space-y-3">
          {quizzes.map((q) => {
            const qId = q._id || q.id || "";
            const liveCode = liveJoinByQuizId[qId];
            const liveAction = liveActionByQuizId[qId];
            const liveBusy = Boolean(liveAction);
            const liveSnapshot = liveCode ? liveStateByCode[liveCode] : null;
            const liveWsStatus = liveCode ? liveWsStatusByCode[liveCode] || "connecting" : "closed";
            const isEnded = Boolean(endedLiveByQuizId[qId]) || liveSnapshot?.status === "ended";
            const hasLiveSession = Boolean(liveCode);
            const hasActiveLiveSession = Boolean(liveCode && liveSnapshot?.status !== "ended");
            const inLeaderboardPhase = liveSnapshot?.questionPhase === "leaderboard";
            const inRevealPhase = liveSnapshot?.questionPhase === "reveal";
            const disableCardNonResume = Boolean(liveSnapshot?.isPaused && liveSnapshot?.status !== "ended");
            return (
              <div key={qId} className="bg-white border-2 border-[#070707] p-5 space-y-3.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h4 className="font-display font-semibold text-base text-[#070707]">{q.title}</h4>
                    <p className="font-mono text-[11px] text-[#070707]/55 mt-1">
                      {QUIZ_TYPE_LABELS[q.quizType]} &bull; {q.questionCount ?? q.questions?.length ?? 0} questions &bull; {q.participantCount ?? 0} participants
                    </p>
                  </div>
                  <span
                    className="font-mono font-bold text-[10px] uppercase tracking-[0.12em] px-2.5 py-1 border border-[#070707] shrink-0"
                    style={
                      isEnded
                        ? { backgroundColor: SIGNAL.crimson, color: "#FFFFFF" }
                        : hasActiveLiveSession
                        ? { backgroundColor: SIGNAL.teal, color: "#FFFFFF" }
                        : q.isLive
                        ? { backgroundColor: SIGNAL.lime, color: SIGNAL.obsidian }
                        : { backgroundColor: "#e4e4e0", color: SIGNAL.obsidian }
                    }
                  >
                    {isEnded ? "Ended" : hasActiveLiveSession ? "Live Session" : q.isLive ? "Published" : "Draft"}
                  </span>
                </div>

                <div className="flex flex-wrap items-stretch gap-2">
                  <PermissionGate permission="iepod:manage">
                    <div className="flex items-stretch">
                      <button
                        type="button"
                        onClick={() => onEdit(q)}
                        className={`${TACTILE_LIGHT} nd-tactile-join-left px-3.5 py-1.5 text-[11px]`}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleLive(q)}
                        className={`${TACTILE_LAVENDER} nd-tactile-join-right px-3.5 py-1.5 text-[11px]`}
                      >
                        {q.isLive ? "Unpublish" : "Publish"}
                      </button>
                    </div>

                    {!liveCode ? (
                      <div className="flex items-stretch">
                        <button
                          type="button"
                          disabled={liveBusy}
                          onClick={() => onStartLive(q)}
                          className={`${TACTILE_TEAL} ${!hasLiveSession ? "nd-tactile-join-left" : ""} px-3.5 py-1.5 text-[11px] disabled:opacity-50`}
                        >
                          {liveAction === "start" ? "Starting..." : "Start Live"}
                        </button>
                        {!hasLiveSession && (
                          <button
                            type="button"
                            onClick={() => onDelete(q)}
                            className={`${TACTILE_CRIMSON} nd-tactile-join-right px-3.5 py-1.5 text-[11px]`}
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-stretch">
                        {liveSnapshot?.status !== "ended" && (
                          <>
                            <button
                              type="button"
                              disabled={liveBusy}
                              onClick={() => onTogglePauseLive(q)}
                              className={`${TACTILE_SUNNY} nd-tactile-join-left px-3.5 py-1.5 text-[11px] disabled:opacity-50`}
                            >
                              {liveAction === "pause" ? "Pausing..." : liveAction === "resume" ? "Resuming..." : liveSnapshot?.isPaused ? "Resume" : "Pause"}
                            </button>
                            <button
                              type="button"
                              disabled={liveBusy || liveSnapshot?.phase !== "question_answering"}
                              onClick={() => onSkipQuestion(q)}
                              className={`${TACTILE_LIGHT} nd-tactile-join-mid px-3.5 py-1.5 text-[11px] disabled:opacity-45`}
                            >
                              {liveAction === "skip" ? "Ending..." : "End Q"}
                            </button>
                          </>
                        )}
                        {liveSnapshot?.status === "ended" && (
                          <button
                            type="button"
                            disabled={liveBusy || Boolean(liveSnapshot?.finalPodiumRevealed)}
                            onClick={() => openFinalRevealConfirm(q)}
                            className={`${TACTILE_TEAL} nd-tactile-join-left px-3.5 py-1.5 text-[11px] disabled:opacity-45`}
                          >
                            {liveSnapshot?.finalPodiumRevealed ? "Podium Revealed" : liveAction === "reveal" ? "Launching..." : "Reveal Top 3"}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={liveBusy || disableCardNonResume}
                          onClick={() => openEndSessionConfirm(q)}
                          className={`${TACTILE_CRIMSON} nd-tactile-join-right px-3.5 py-1.5 text-[11px] disabled:opacity-45`}
                        >
                          {liveAction === "end" ? "Ending..." : liveSnapshot?.status === "ended" ? "Close Session" : "End Session"}
                        </button>
                      </div>
                    )}
                  </PermissionGate>
                </div>

                {liveCode && (
                  <div
                    className="border-2 border-[#070707] p-3.5 flex flex-wrap items-center justify-between gap-3"
                    style={{ backgroundColor: "rgba(224,180,52,0.16)" }}
                  >
                    <div>
                      <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#070707]/60">
                        Live Join Code
                      </p>
                      <p className="font-mono font-bold text-lg text-[#070707] tracking-[0.2em]">{liveCode}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[10px] text-[#070707]/70 font-bold">
                        <span
                          className="px-1.5 py-0.5 uppercase"
                          style={{
                            backgroundColor: liveWsStatus === "open" ? SIGNAL.teal : liveWsStatus === "connecting" ? SIGNAL.sunny : SIGNAL.crimson,
                            color: liveWsStatus === "connecting" ? SIGNAL.obsidian : "#FFFFFF",
                          }}
                        >
                          {liveWsStatus === "open" ? "Realtime" : liveWsStatus === "connecting" ? "Connecting" : "Reconnecting"}
                        </span>
                        {liveSnapshot && (
                          <>
                            <span>Q {Math.max(0, liveSnapshot.currentQuestionIndex + 1)}/{liveSnapshot.totalQuestions}</span>
                            <span className="uppercase">{liveSnapshot.questionPhase || "waiting"}</span>
                            {typeof liveSnapshot.phaseRemainingSeconds === "number" && (
                              <span>
                                {inRevealPhase ? "Reveal" : inLeaderboardPhase ? "Standings" : "Timer"} {liveSnapshot.phaseRemainingSeconds}s
                              </span>
                            )}
                            <span>Players {liveSnapshot.participantsCount}</span>
                            <span>Answers {liveSnapshot.answersCount || 0}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(liveCode);
                        toast.success("Join code copied");
                      }}
                      className={`${TACTILE_LIGHT} px-3.5 py-2 text-[11px]`}
                    >
                      Copy Code
                    </button>
                  </div>
                )}

                {(hostReceiptByQuizId[qId]?.actionId || hostReceiptByQuizId[qId]?.ackAt) && (
                  <p className="font-mono text-[10px] text-[#070707]/45">
                    Last Ack: {hostReceiptByQuizId[qId]?.actionId || "n/a"} &middot;{" "}
                    {hostReceiptByQuizId[qId]?.ackAt
                      ? new Date(hostReceiptByQuizId[qId]!.ackAt as string).toLocaleTimeString("en-NG")
                      : "n/a"}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {replayOpen && replayData && (
        <Modal isOpen={replayOpen} onClose={() => setReplayOpen(false)} title="Live Quiz Replay Timeline" size="full">
          {(() => {
            const steps = replayData.timeline || [];
            const step = steps[Math.max(0, Math.min(replayStepIdx, steps.length - 1))];
            if (!step) {
              return <p className="text-sm text-[#070707]/55">No replay steps available.</p>;
            }
            const progressPct = steps.length > 1 ? Math.round((replayStepIdx / (steps.length - 1)) * 100) : 100;
            return (
              <div className="space-y-4">
                <div className="bg-[#070707] text-white border-2 border-[#070707] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-mono text-[10px] uppercase tracking-[0.16em]" style={{ color: SIGNAL.lime }}>
                        Question Replay
                      </p>
                      <p className="font-display font-semibold text-xl mt-0.5">
                        Q{step.questionIndex + 1}: {step.question}
                      </p>
                    </div>
                    <p className="font-mono text-xs font-bold" style={{ color: SIGNAL.lime }}>
                      Step {replayStepIdx + 1} / {steps.length}
                    </p>
                  </div>
                  <div className="mt-3 h-1.5 bg-white/15 overflow-hidden">
                    <div className="h-full transition-all" style={{ width: `${progressPct}%`, backgroundColor: SIGNAL.lime }} />
                  </div>
                </div>

                <div className="grid lg:grid-cols-[1.4fr_1fr] gap-4">
                  <div className="bg-white border-2 border-[#070707] p-5 space-y-3">
                    <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#070707]/55">
                      Vote Distribution
                    </p>
                    <div className="space-y-3">
                      {step.distribution.map((d) => {
                        const isCorrect = step.correctIndex === d.optionIndex;
                        return (
                          <div key={`replay-d-${d.optionIndex}`} className="space-y-1">
                            <div className="flex items-center justify-between text-xs font-medium text-[#070707]">
                              <span className="truncate">{d.option}</span>
                              <span className="font-mono font-bold">
                                {d.count} ({d.percent}%)
                              </span>
                            </div>
                            <div className="h-3 bg-[#e4e4e0] overflow-hidden border border-[#070707]/20">
                              <div
                                className="h-full transition-all"
                                style={{
                                  width: `${Math.max(4, d.percent)}%`,
                                  backgroundColor: isCorrect ? SIGNAL.teal : SIGNAL.lavender,
                                }}
                              />
                            </div>
                            {isCorrect && (
                              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.12em]" style={{ color: SIGNAL.teal }}>
                                Correct Option
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="bg-white border-2 border-[#070707] p-5">
                      <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#070707]/55 mb-2.5">
                        Top Gainers
                      </p>
                      <div className="divide-y divide-[#070707]/10 border border-[#070707]/15">
                        {step.topGainers.map((g) => (
                          <div
                            key={`replay-g-${g.userId}`}
                            className="text-xs text-[#070707] flex justify-between px-3 py-2"
                            style={{ backgroundColor: "rgba(132,204,61,0.14)" }}
                          >
                            <span className="font-medium">{g.userName}</span>
                            <span className="font-mono font-bold">+{g.points}</span>
                          </div>
                        ))}
                        {step.topGainers.length === 0 && (
                          <p className="text-xs text-[#070707]/50 px-3 py-3">No score movement on this step.</p>
                        )}
                      </div>
                    </div>

                    <div className="bg-white border-2 border-[#070707] p-5">
                      <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#070707]/55 mb-2.5">
                        Leaderboard Snapshot
                      </p>
                      <div className="divide-y divide-[#070707]/10 border border-[#070707]/15">
                        {step.leaderboardTop.slice(0, 5).map((l) => (
                          <div key={`replay-l-${l.userId}`} className="text-xs text-[#070707] flex justify-between bg-[#fafaf8] px-3 py-2">
                            <span>
                              <span className="font-mono font-bold mr-1.5">#{l.rank}</span>
                              {l.userName}
                            </span>
                            <span className="font-mono font-bold">{l.totalScore}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <div className="flex items-center gap-1 overflow-x-auto max-w-full">
                    {steps.map((s, idx) => (
                      <button
                        type="button"
                        key={`replay-step-chip-${s.questionIndex}-${idx}`}
                        onClick={() => setReplayStepIdx(idx)}
                        className="px-2.5 py-1 font-mono text-[10px] font-bold whitespace-nowrap border-2 border-[#070707]"
                        style={
                          idx === replayStepIdx
                            ? { backgroundColor: SIGNAL.lime, color: SIGNAL.obsidian }
                            : { backgroundColor: "#FFFFFF", color: SIGNAL.obsidian }
                        }
                      >
                        Q{s.questionIndex + 1}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-stretch shrink-0">
                    <button
                      type="button"
                      onClick={() => setReplayStepIdx((idx) => Math.max(0, idx - 1))}
                      disabled={replayStepIdx <= 0}
                      className={`${TACTILE_LIGHT} nd-tactile-join-left px-4 py-2 text-[11px] disabled:opacity-40`}
                    >
                      Prev
                    </button>
                    <button
                      type="button"
                      onClick={() => setReplayStepIdx((idx) => Math.min(steps.length - 1, idx + 1))}
                      disabled={replayStepIdx >= steps.length - 1}
                      className={`${TACTILE_LIME} nd-tactile-join-right px-4 py-2 text-[11px] disabled:opacity-40`}
                    >
                      Next
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}
        </Modal>
      )}
      {pendingFinalRevealQuiz && (
        <ConfirmModal
          isOpen={!!pendingFinalRevealQuiz}
          title="Reveal Final Top 3"
          message={`Trigger final podium reveal for \"${pendingFinalRevealQuiz.title}\" now?`}
          confirmLabel={(() => {
            const pendingId = pendingFinalRevealQuiz._id || pendingFinalRevealQuiz.id || "";
            return liveActionByQuizId[pendingId] === "reveal" ? "Revealing..." : "Reveal Podium";
          })()}
          variant="default"
          isLoading={(() => {
            const pendingId = pendingFinalRevealQuiz._id || pendingFinalRevealQuiz.id || "";
            return liveActionByQuizId[pendingId] === "reveal";
          })()}
          onConfirm={async () => {
            await onRevealLive(pendingFinalRevealQuiz);
            setPendingFinalRevealQuiz(null);
          }}
          onClose={() => setPendingFinalRevealQuiz(null)}
        />
      )}
      {pendingEndQuiz && (
        <ConfirmModal
          isOpen={!!pendingEndQuiz}
          title="Close Live Session"
          message={`End and close live controls for \"${pendingEndQuiz.title}\"? Active players will be disconnected.`}
          confirmLabel="Close Session"
          variant="danger"
          onConfirm={() => {
            onEndLive(pendingEndQuiz);
            setPendingEndQuiz(null);
          }}
          onClose={() => setPendingEndQuiz(null)}
        />
      )}
    </div>
  );
}

/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
   TEAMS TAB
   â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */

function TeamsTab({ teams, loading, search, setSearch, mentorInput, setMentorInput, onAssignMentor }: {
  teams: IepodTeam[]; loading: boolean;
  search: string; setSearch: (s: string) => void;
  mentorInput: Record<string, string>; setMentorInput: (v: Record<string, string>) => void;
  onAssignMentor: (teamId: string) => void;
}) {
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");
  const [exportOpen, setExportOpen] = useState(false);

  const memberRows = teams.flatMap((team) =>
    team.members.map((member) => ({
      teamName: team.name,
      maxMembers: team.maxMembers,
      ...member,
    })),
  );

  function exportCsv() {
    const headers = ["Team", "Member", "Role", "Email", "Matric", "Level", "Department", "Phone", "Joined"];
    const lines = memberRows.map((row) => [
      row.teamName,
      row.userName,
      row.role,
      row.email || "",
      row.matricNumber || "",
      row.level || "",
      row.department || "",
      row.phone || "",
      row.joinedAt ? formatDate(row.joinedAt) : "",
    ]);
    const csv = [headers, ...lines].map((line) => line.map(csvEscape).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "iepod-team-members.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  function exportPdf() {
    const popup = window.open("", "_blank", "width=1100,height=750");
    if (!popup) {
      toast.error("Please allow pop-ups to export PDF");
      return;
    }
    const htmlRows = memberRows
      .map(
        (row) => `
        <tr>
          <td>${escapeHtml(row.teamName)}</td>
          <td>${escapeHtml(row.userName)}</td>
          <td>${escapeHtml(row.role)}</td>
          <td>${escapeHtml(row.email || "-")}</td>
          <td>${escapeHtml(row.matricNumber || "-")}</td>
          <td>${escapeHtml(row.level || "-")}</td>
          <td>${escapeHtml(row.department || "-")}</td>
          <td>${escapeHtml(row.phone || "-")}</td>
          <td>${escapeHtml(row.joinedAt ? formatDate(row.joinedAt) : "-")}</td>
        </tr>
      `,
      )
      .join("");
    popup.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <meta name="author" content="IESAUI — Dept. of Industrial &amp; Production Engineering, University of Ibadan" />
          <meta name="application-name" content="iesaui®" />
          <meta name="generator" content="iesaui® Portal Export" />
          <meta name="description" content="IEPOD Team Members Roster" />
          <meta name="keywords" content="IESAUI, University of Ibadan, IEPOD, Teams, Roster" />
          <title>IEPOD Team Members — iesaui®</title>
          <style>
            * { box-sizing: border-box; border-radius: 0; }
            body { position: relative; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin: 0; padding: 24px; color: #070707; background: #fff; }
            .wm { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; z-index: 0; }
            .wm img { width: 320px; height: 320px; opacity: 0.075; transform: rotate(-8deg); }
            .head, table, .foot { position: relative; z-index: 1; }
            .head { background: #070707; color: #fff; padding: 16px 20px; border-top: 5px solid #3EA898; display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
            .brand { font-size: 18px; font-weight: 800; letter-spacing: -0.04em; }
            .kicker { font-family: 'Courier New', monospace; font-size: 9px; letter-spacing: 0.14em; text-transform: uppercase; color: #3EA898; }
            h1 { margin: 2px 0 0; font-size: 19px; font-weight: 800; letter-spacing: -0.02em; }
            .meta { font-family: 'Courier New', monospace; font-size: 10px; color: #A1A1AA; text-align: right; }
            table { width: 100%; border-collapse: collapse; font-size: 11px; border: 2px solid #070707; }
            th { background: #141417; color: #fff; font-family: 'Courier New', monospace; font-size: 9px; text-transform: uppercase; letter-spacing: 0.08em; padding: 8px 6px; text-align: left; border-bottom: 2px solid #3EA898; }
            td { border: 1px solid #D4D4D8; padding: 6px; text-align: left; }
            tr:nth-child(even) td { background: rgba(245,245,245,0.85); }
            .foot { margin-top: 12px; font-family: 'Courier New', monospace; font-size: 9px; color: #6B7280; text-transform: uppercase; letter-spacing: 0.08em; }
          </style>
        </head>
        <body>
          <div class="wm"><img src="${escapeHtml(window.location.origin)}/assets/images/logo.png" alt="" /></div>
          <div class="head">
            <div>
              <div class="kicker">iesaui® // IEPOD Teams</div>
              <h1>IEPOD Team Members</h1>
            </div>
            <div class="meta"><div class="brand">iesaui®</div>Exported ${new Date().toLocaleString("en-NG")}</div>
          </div>
          <table>
            <thead>
              <tr><th>Team</th><th>Member</th><th>Role</th><th>Email</th><th>Matric</th><th>Level</th><th>Department</th><th>Phone</th><th>Joined</th></tr>
            </thead>
            <tbody>${htmlRows}</tbody>
          </table>
          <div class="foot">iesaui® · Department of Industrial &amp; Production Engineering · University of Ibadan</div>
        </body>
      </html>
    `);
    popup.document.close();
    popup.focus();
    popup.print();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <h3 className="font-display font-semibold text-xl text-[#070707]">
          Teams <span className="font-mono text-sm text-[#070707]/50">({teams.length})</span>
        </h3>
        <div className="flex flex-col sm:flex-row sm:items-stretch gap-2">
          <SearchInput value={search} onChange={setSearch} placeholder="Search teams..." className="w-full sm:w-64" />
          <div className="flex items-stretch">
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={`${viewMode === "cards" ? TACTILE_LIME : TACTILE_LIGHT} nd-tactile-join-left px-3.5 py-2 text-[11px]`}
            >
              Cards
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`${viewMode === "table" ? TACTILE_LIME : TACTILE_LIGHT} nd-tactile-join-mid px-3.5 py-2 text-[11px]`}
            >
              Table
            </button>
            <div className="relative flex">
              <button
                type="button"
                onClick={() => setExportOpen((p) => !p)}
                className={`${TACTILE_DARK} nd-tactile-join-right px-4 py-2 text-[11px]`}
              >
                Export
              </button>
              {exportOpen && (
                <div className="absolute right-0 top-full mt-2 w-40 bg-white border-2 border-[#070707] shadow-[4px_4px_0_0_#070707] z-20 p-1 space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      exportCsv();
                      setExportOpen(false);
                    }}
                    className="w-full text-left px-3 py-1.5 font-mono text-[11px] font-bold text-[#070707] hover:bg-[#070707] hover:text-white transition-colors"
                  >
                    Export CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportPdf();
                      setExportOpen(false);
                    }}
                    className="w-full text-left px-3 py-1.5 font-mono text-[11px] font-bold text-[#070707] hover:bg-[#070707] hover:text-white transition-colors"
                  >
                    Export PDF
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {loading ? (
        <Spinner />
      ) : teams.length === 0 ? (
        <EmptyState message="No teams yet" />
      ) : viewMode === "cards" ? (
        <div className="space-y-3">
          {teams.map((t) => (
            <div key={t._id} className="bg-white border-2 border-[#070707] p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h4 className="font-display font-semibold text-base text-[#070707]">{t.name}</h4>
                  <p className="font-mono text-[11px] text-[#070707]/55">
                    {t.members.length}/{t.maxMembers} members &middot; {t.submissionCount} submissions
                  </p>
                </div>
                <span
                  className="font-mono font-bold text-[10px] uppercase tracking-[0.1em] px-2 py-0.5 border border-[#070707]"
                  style={teamStatusBadgeStyle(t.status)}
                >
                  {TEAM_STATUS_STYLES[t.status].label}
                </span>
              </div>
              <p className="text-[#070707]/75 text-xs leading-relaxed line-clamp-2">{t.problemStatement}</p>
              <div className="flex flex-wrap gap-1.5">
                {t.members.map((m) => (
                  <span
                    key={m.userId}
                    className="bg-[#fafaf8] text-[#070707] font-mono text-[10px] font-bold px-2.5 py-1 border border-[#070707]/25"
                  >
                    {m.userName} <span className="text-[#070707]/50 font-normal">({m.role})</span>
                  </span>
                ))}
              </div>
              {t.mentorName ? (
                <span
                  className="inline-block font-mono font-bold text-[10px] uppercase tracking-[0.1em] px-2.5 py-1 border border-[#070707]"
                  style={{ backgroundColor: SIGNAL.lavender, color: "#FFFFFF" }}
                >
                  Mentor: {t.mentorName}
                </span>
              ) : (
                <PermissionGate permission="iepod:manage">
                  <div className="flex items-stretch max-w-xs">
                    <input
                      value={mentorInput[t._id] || ""}
                      onChange={(e) => setMentorInput({ ...mentorInput, [t._id]: e.target.value })}
                      placeholder="Mentor user ID..."
                      className="nd-tactile nd-tactile-light nd-tactile-static nd-tactile-join-left flex-1 min-w-0 px-3 py-1.5 font-mono text-xs text-[#070707] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => onAssignMentor(t._id)}
                      disabled={!(mentorInput[t._id] || "").trim()}
                      className={`${TACTILE_TEAL} nd-tactile-join-right px-4 py-1.5 text-[10px] disabled:opacity-45`}
                    >
                      Assign
                    </button>
                  </div>
                </PermissionGate>
              )}
            </div>
          ))}
        </div>
      ) : memberRows.length === 0 ? (
        <EmptyState message="No members in these teams yet" />
      ) : (
        <div className="bg-white border-2 border-[#070707] overflow-x-auto">
          <table className="min-w-full text-xs">
            <thead className="bg-[#070707] text-white font-mono text-[10px] uppercase tracking-[0.12em]">
              <tr>
                <th className="px-3.5 py-3 text-left">Team</th>
                <th className="px-3.5 py-3 text-left">Member</th>
                <th className="px-3.5 py-3 text-left">Role</th>
                <th className="px-3.5 py-3 text-left">Email</th>
                <th className="px-3.5 py-3 text-left">Matric</th>
                <th className="px-3.5 py-3 text-left">Level</th>
                <th className="px-3.5 py-3 text-left">Department</th>
                <th className="px-3.5 py-3 text-left">Phone</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#070707]/12">
              {memberRows.map((row, idx) => (
                <tr key={`${row.teamName}-${row.userId}-${idx}`} className="hover:bg-[#fafaf8]">
                  <td className="px-3.5 py-2.5 text-[#070707] font-semibold">{row.teamName}</td>
                  <td className="px-3.5 py-2.5 text-[#070707]">{row.userName}</td>
                  <td className="px-3.5 py-2.5 text-[#070707]/65 font-mono">{row.role}</td>
                  <td className="px-3.5 py-2.5 text-[#070707]/65 font-mono">{row.email || "-"}</td>
                  <td className="px-3.5 py-2.5 text-[#070707]/65 font-mono">{row.matricNumber || "-"}</td>
                  <td className="px-3.5 py-2.5 text-[#070707]/65 font-mono">{row.level || "-"}</td>
                  <td className="px-3.5 py-2.5 text-[#070707]/65">{row.department || "-"}</td>
                  <td className="px-3.5 py-2.5 text-[#070707]/65 font-mono">{row.phone || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
   SUBMISSIONS TAB
   â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */

function SubmissionsTab({ submissions, loading, statusFilter, setStatusFilter, onReview }: {
  submissions: IepodSubmission[]; loading: boolean;
  statusFilter: string; setStatusFilter: (s: string) => void;
  onReview: (sub: IepodSubmission) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-display font-semibold text-xl text-[#070707]">
          Submissions <span className="font-mono text-sm text-[#070707]/50">({submissions.length})</span>
        </h3>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          title="Status filter"
          className="border-2 border-[#070707] px-3 py-2 font-mono text-xs uppercase tracking-[0.08em] text-[#070707] bg-white focus:outline-none"
        >
          <option value="">All Status</option>
          {(Object.keys(SUBMISSION_STATUS_STYLES) as IepodSubmissionStatus[]).map((s) => (
            <option key={s} value={s}>
              {SUBMISSION_STATUS_STYLES[s].label}
            </option>
          ))}
        </select>
      </div>
      {loading ? (
        <Spinner />
      ) : submissions.length === 0 ? (
        <EmptyState message="No submissions yet" />
      ) : (
        <div className="space-y-3">
          {submissions.map((sub) => {
            const style = SUBMISSION_STATUS_STYLES[sub.status];
            return (
              <div key={sub._id} className="bg-white border-2 border-[#070707] p-5 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h4 className="font-display font-semibold text-base text-[#070707]">{sub.title}</h4>
                    <p className="font-mono text-[11px] text-[#070707]/55">
                      Team: {sub.teamName} &middot; Iter #{sub.iterationNumber} &middot; {formatDate(sub.submittedAt)}
                    </p>
                  </div>
                  <span
                    className="font-mono font-bold text-[10px] uppercase tracking-[0.1em] px-2 py-0.5 border border-[#070707]"
                    style={subStatusBadgeStyle(sub.status)}
                  >
                    {style.label}
                  </span>
                </div>
                <p className="text-[#070707]/75 text-xs leading-relaxed line-clamp-2">{sub.description}</p>
                {sub.feedback && (
                  <p className="text-xs text-[#070707]/75 bg-[#fafaf8] px-3 py-2 border border-[#070707]/20 italic">
                    {sub.feedback}{" "}
                    {sub.score != null && (
                      <span className="not-italic font-mono font-bold text-[#070707]">
                        &mdash; Score: {sub.score}/100
                      </span>
                    )}
                  </p>
                )}
                <PermissionGate permission="iepod:manage">
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => onReview(sub)}
                      className={`${TACTILE_LAVENDER} px-4 py-1.5 text-[11px]`}
                    >
                      Review Submission
                    </button>
                  </div>
                </PermissionGate>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
   NICHE AUDITS TAB
   â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */

function NicheAuditsTab({ audits, total, loading, search, setSearch, page, setPage, onView }: {
  audits: NicheAudit[]; total: number; loading: boolean;
  search: string; setSearch: (s: string) => void;
  page: number; setPage: (p: number) => void;
  onView: (a: NicheAudit) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h3 className="font-display font-semibold text-xl text-[#070707]">
          Niche Audits <span className="font-mono text-sm text-[#070707]/50">({total})</span>
        </h3>
        <SearchInput value={search} onChange={setSearch} placeholder="Search audits..." className="w-full sm:w-64" />
      </div>
      {loading ? (
        <Spinner />
      ) : audits.length === 0 ? (
        <EmptyState message="No niche audits submitted yet" />
      ) : (
        <div className="space-y-3">
          {audits.map((a) => (
            <div key={a._id} className="bg-white border-2 border-[#070707] p-5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="font-display font-semibold text-base text-[#070707]">{a.userName}</h4>
                  <p className="font-mono text-[11px] text-[#070707]/50">{formatDate(a.submittedAt)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onView(a)}
                  className={`${TACTILE_LAVENDER} px-4 py-1.5 text-[11px]`}
                >
                  View Details
                </button>
              </div>
              <p className="text-[#070707]/75 text-xs leading-relaxed line-clamp-2">{a.focusProblem}</p>
              {a.relevantSkills.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {a.relevantSkills.slice(0, 5).map((s, i) => (
                    <span
                      key={i}
                      className="px-2 py-0.5 font-mono text-[10px] font-bold border border-[#070707]"
                      style={{ backgroundColor: SIGNAL.lime, color: SIGNAL.obsidian }}
                    >
                      {s}
                    </span>
                  ))}
                  {a.relevantSkills.length > 5 && (
                    <span className="font-mono text-[10px] text-[#070707]/50">
                      +{a.relevantSkills.length - 5} more
                    </span>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <Pagination page={page} totalPages={Math.ceil(total / PAGE_SIZE)} onPage={setPage} className="mt-4" />
    </div>
  );
}

/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
   POINTS TAB
   â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */

function PointsTab({
  pointsView,
  setPointsView,
  pointsPage,
  setPointsPage,
  pointsTotal,
  pointsLoading,
  leaderboard,
  quizLeaderboard,
  bonusHistory,
  reversingPointId,
  onReverseBonus,
  bonusUserId,
  setBonusUserId,
  bonusUserSearch,
  setBonusUserSearch,
  bonusMemberOptions,
  bonusMemberSearchLoading,
  bonusOperation,
  setBonusOperation,
  bonusTargetBoard,
  setBonusTargetBoard,
  selectedBonusMember,
  bonusPoints,
  setBonusPoints,
  bonusDesc,
  setBonusDesc,
  bonusSubmitting,
  onAwardBonus,
  onOpenResetMemberModal,
  onSelectBonusMember,
}: {
  pointsView: "general" | "quiz" | "bonus-history";
  setPointsView: (v: "general" | "quiz" | "bonus-history") => void;
  pointsPage: number;
  setPointsPage: (p: number) => void;
  pointsTotal: number;
  pointsLoading: boolean;
  leaderboard: LeaderboardEntry[];
  quizLeaderboard: QuizSystemLeaderboardEntry[];
  bonusHistory: BonusHistoryItem[];
  reversingPointId: string | null;
  onReverseBonus: (pointId: string, board: "general" | "quiz") => void;
  bonusUserId: string;
  setBonusUserId: (s: string) => void;
  bonusUserSearch: string;
  setBonusUserSearch: (s: string) => void;
  bonusMemberOptions: IepodMemberLookupEntry[];
  bonusMemberSearchLoading: boolean;
  bonusOperation: "add" | "deduct";
  setBonusOperation: (op: "add" | "deduct") => void;
  bonusTargetBoard: "general" | "quiz";
  setBonusTargetBoard: (board: "general" | "quiz") => void;
  selectedBonusMember: IepodMemberLookupEntry | null;
  bonusPoints: string;
  setBonusPoints: (s: string) => void;
  bonusDesc: string;
  setBonusDesc: (s: string) => void;
  bonusSubmitting: boolean;
  onAwardBonus: (e: React.FormEvent) => void;
  onOpenResetMemberModal: () => void;
  onSelectBonusMember: (m: IepodMemberLookupEntry | null) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(pointsTotal / POINTS_PAGE_SIZE));
  const selectedMemberGeneralPoints = Number(selectedBonusMember?.points || 0);
  const selectedMemberQuizPoints = Number(selectedBonusMember?.quizPoints || 0);
  const selectedMemberPoints = bonusTargetBoard === "quiz" ? selectedMemberQuizPoints : selectedMemberGeneralPoints;

  return (
    <div className="space-y-6">
      {/* Adjust Points Card */}
      <PermissionGate permission="iepod:manage">
        <div className="bg-white border-2 border-[#070707] p-6 space-y-4">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5" style={{ backgroundColor: SIGNAL.lime }} />
            <h3 className="font-display font-semibold text-lg text-[#070707]">Adjust Points</h3>
          </div>
          <form onSubmit={onAwardBonus} className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-stretch">
                <button
                  type="button"
                  onClick={() => setBonusOperation("add")}
                  className={`${bonusOperation === "add" ? TACTILE_TEAL : TACTILE_LIGHT} nd-tactile-join-left px-3.5 py-2 text-[11px]`}
                >
                  Add Points
                </button>
                <button
                  type="button"
                  onClick={() => setBonusOperation("deduct")}
                  className={`${bonusOperation === "deduct" ? TACTILE_CRIMSON : TACTILE_LIGHT} nd-tactile-join-right px-3.5 py-2 text-[11px]`}
                >
                  Deduct Points
                </button>
              </div>
              <div className="flex items-stretch">
                <button
                  type="button"
                  onClick={() => setBonusTargetBoard("general")}
                  className={`${bonusTargetBoard === "general" ? TACTILE_LIME : TACTILE_LIGHT} nd-tactile-join-left px-3.5 py-2 text-[11px]`}
                >
                  General Board
                </button>
                <button
                  type="button"
                  onClick={() => setBonusTargetBoard("quiz")}
                  className={`${bonusTargetBoard === "quiz" ? TACTILE_LAVENDER : TACTILE_LIGHT} nd-tactile-join-right px-3.5 py-2 text-[11px]`}
                >
                  Quiz Board
                </button>
              </div>
            </div>

            <div className="relative">
              <input
                value={bonusUserSearch}
                onChange={(e) => {
                  setBonusUserSearch(e.target.value);
                  setBonusUserId("");
                  onSelectBonusMember(null);
                }}
                placeholder="Search by name, matric number, or email..."
                className="w-full border-2 border-[#070707] px-3.5 py-2.5 text-sm text-[#070707] bg-white focus:outline-none focus:border-[#F02B42]"
              />
              {bonusMemberSearchLoading && (
                <p className="font-mono text-[10px] text-[#070707]/50 mt-1">Searching members...</p>
              )}
              {bonusMemberOptions.length > 0 && (
                <div className="mt-2 bg-white border-2 border-[#070707] divide-y divide-[#070707]/12 max-h-48 overflow-y-auto">
                  {bonusMemberOptions.map((m) => (
                    <button
                      type="button"
                      key={m.userId}
                      onClick={() => {
                        setBonusUserId(m.userId);
                        setBonusUserSearch(`${m.userName} (${m.matricNumber || m.email || m.userId})`);
                        onSelectBonusMember(m);
                      }}
                      className="w-full text-left px-3.5 py-2.5 transition-colors hover:bg-[#fafaf8]"
                      style={bonusUserId === m.userId ? { backgroundColor: "rgba(132,204,61,0.18)" } : undefined}
                    >
                      <p className="text-xs font-semibold text-[#070707]">{m.userName}</p>
                      <p className="font-mono text-[10px] text-[#070707]/55">
                        {m.matricNumber || m.email || m.userId} &middot; {m.status || "unknown"} &middot; G:{m.points} &middot; Q:{m.quizPoints}
                      </p>
                    </button>
                  ))}
                </div>
              )}
              {!bonusUserId && bonusUserSearch.trim().length >= 2 && bonusMemberOptions.length === 0 && !bonusMemberSearchLoading && (
                <p className="font-mono text-[10px] text-[#070707]/50 mt-1">No matching registered member found.</p>
              )}
              {bonusUserId && selectedBonusMember && (
                <p className="font-mono text-[11px] text-[#070707]/70 mt-1.5">
                  Balances: <strong className="text-[#070707]">General {selectedMemberGeneralPoints} pts</strong> &middot;{" "}
                  <strong className="text-[#070707]">Quiz {selectedMemberQuizPoints} pts</strong>
                </p>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-stretch gap-3">
              <input
                type="number"
                value={bonusPoints}
                onChange={(e) => setBonusPoints(e.target.value)}
                placeholder="Points"
                min={1}
                className="w-full sm:w-28 border-2 border-[#070707] px-3.5 py-2 font-mono text-sm text-[#070707] bg-white focus:outline-none"
              />
              <input
                value={bonusDesc}
                onChange={(e) => setBonusDesc(e.target.value)}
                placeholder={bonusOperation === "add" ? "Reason for award..." : "Reason for deduction..."}
                className="flex-1 border-2 border-[#070707] px-3.5 py-2 text-sm text-[#070707] bg-white focus:outline-none"
              />
              <div className="flex items-stretch shrink-0">
                <button
                  type="submit"
                  disabled={bonusSubmitting || !bonusUserId || !bonusPoints || Number(bonusPoints) < 1 || !bonusDesc.trim()}
                  className={`${bonusOperation === "add" ? TACTILE_LIME : TACTILE_CRIMSON} nd-tactile-join-left px-5 py-2 text-[11px] disabled:opacity-45 whitespace-nowrap`}
                >
                  {bonusSubmitting ? "Saving..." : bonusOperation === "add" ? "Award" : "Deduct"}
                </button>
                <button
                  type="button"
                  onClick={onOpenResetMemberModal}
                  disabled={!bonusUserId}
                  className={`${TACTILE_DARK} nd-tactile-join-right px-4 py-2 text-[11px] disabled:opacity-45 whitespace-nowrap`}
                >
                  Reset Member
                </button>
              </div>
            </div>

            {bonusOperation === "deduct" && bonusUserId && selectedBonusMember && (
              <p className="font-mono text-[10px] font-bold" style={{ color: SIGNAL.crimson }}>
                Maximum deduction on {bonusTargetBoard} board is {selectedMemberPoints} points.
              </p>
            )}
            {bonusOperation === "deduct" && (
              <p className="font-mono text-[10px] text-[#070707]/55">
                Deductions of {HIGH_VALUE_DEDUCTION_CONFIRM_POINTS}+ points require confirmation.
              </p>
            )}
          </form>
        </div>
      </PermissionGate>

      {/* Points Center */}
      <div className="bg-[#070707] text-white border-2 border-[#070707] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display font-semibold text-xl text-white">Points Center</h3>
          <div className="flex flex-wrap items-stretch">
            <button
              type="button"
              onClick={() => setPointsView("general")}
              className={`${pointsView === "general" ? TACTILE_LIME : TACTILE_GHOST} nd-tactile-join-left px-3.5 py-2 text-[10px]`}
            >
              General Board
            </button>
            <button
              type="button"
              onClick={() => setPointsView("quiz")}
              className={`${pointsView === "quiz" ? TACTILE_LIME : TACTILE_GHOST} nd-tactile-join-mid px-3.5 py-2 text-[10px]`}
            >
              Quiz Board
            </button>
            <button
              type="button"
              onClick={() => setPointsView("bonus-history")}
              className={`${pointsView === "bonus-history" ? TACTILE_LIME : TACTILE_GHOST} nd-tactile-join-right px-3.5 py-2 text-[10px]`}
            >
              Audit Trail
            </button>
          </div>
        </div>

        {pointsLoading ? (
          <div className="py-12 flex justify-center">
            <GearSpinner size={52} accentColor={SIGNAL.lime} />
          </div>
        ) : (
          <>
            {pointsView === "general" && (
              <div className="divide-y divide-white/12 border border-white/15">
                {leaderboard.map((entry) => (
                  <div key={entry.userId} className="flex items-center gap-3 px-4 py-3 bg-white/[0.03] hover:bg-white/[0.06] transition-colors">
                    <span
                      className="font-mono font-bold text-xs w-9 text-center py-0.5"
                      style={
                        entry.rank === 1
                          ? { backgroundColor: SIGNAL.sunny, color: SIGNAL.obsidian }
                          : entry.rank === 2
                          ? { backgroundColor: "#D4D4D8", color: SIGNAL.obsidian }
                          : entry.rank === 3
                          ? { backgroundColor: "#D98A6C", color: SIGNAL.obsidian }
                          : { color: "rgba(255,255,255,0.45)" }
                      }
                    >
                      #{entry.rank}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm text-white truncate">{entry.userName}</p>
                      <div className="flex items-center gap-2 font-mono text-[10px] text-white/45">
                        {entry.phase && <span>{PHASE_LABELS[entry.phase]}</span>}
                        {entry.societyName && <span>{entry.societyName}</span>}
                      </div>
                    </div>
                    <span className="font-mono font-bold text-base" style={{ color: SIGNAL.lime }}>
                      {entry.totalPoints}
                    </span>
                  </div>
                ))}
                {leaderboard.length === 0 && (
                  <p className="text-white/45 text-sm text-center py-8">No rankings yet</p>
                )}
              </div>
            )}

            {pointsView === "quiz" && (
              <div className="divide-y divide-white/12 border border-white/15">
                {quizLeaderboard.map((entry) => (
                  <div key={entry.userId} className="flex items-center gap-3 px-4 py-3 bg-white/[0.03] hover:bg-white/[0.06] transition-colors">
                    <span
                      className="font-mono font-bold text-xs w-9 text-center py-0.5"
                      style={
                        entry.rank === 1
                          ? { backgroundColor: SIGNAL.sunny, color: SIGNAL.obsidian }
                          : entry.rank === 2
                          ? { backgroundColor: "#D4D4D8", color: SIGNAL.obsidian }
                          : entry.rank === 3
                          ? { backgroundColor: "#D98A6C", color: SIGNAL.obsidian }
                          : { color: "rgba(255,255,255,0.45)" }
                      }
                    >
                      #{entry.rank}
                    </span>
                    <p className="font-medium text-sm text-white flex-1 truncate">{entry.userName}</p>
                    <span className="font-mono font-bold text-base" style={{ color: SIGNAL.lime }}>
                      {entry.totalPoints}
                    </span>
                  </div>
                ))}
                {quizLeaderboard.length === 0 && (
                  <p className="text-white/45 text-sm text-center py-8">No quiz points yet</p>
                )}
              </div>
            )}

            {pointsView === "bonus-history" && (
              <div className="divide-y divide-white/12 border border-white/15">
                {bonusHistory.map((item) => (
                  <div key={item.id} className="px-4 py-3.5 bg-white/[0.03] space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-sm text-white truncate">{item.userName}</p>
                        <p className="font-mono text-[10px] text-white/45">
                          {new Date(item.awardedAt).toLocaleString("en-NG")}
                        </p>
                        <p className="text-xs text-white/75 mt-1">{item.description}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <p
                          className="font-mono font-bold text-base"
                          style={{ color: item.points >= 0 ? SIGNAL.lime : SIGNAL.crimson }}
                        >
                          {item.points > 0 ? `+${item.points}` : item.points}
                        </p>
                        <p className="font-mono text-[10px] text-white/45">
                          {(item.board || "general").toUpperCase()} &middot; {item.action}
                        </p>
                      </div>
                    </div>
                    {item.isReversible && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => onReverseBonus(item.id, item.board === "quiz" ? "quiz" : "general")}
                          disabled={reversingPointId === item.id}
                          className={`${TACTILE_CRIMSON} px-3.5 py-1.5 text-[10px] disabled:opacity-50`}
                        >
                          {reversingPointId === item.id ? "Reversing..." : "Reverse Award"}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
                {bonusHistory.length === 0 && (
                  <p className="text-white/45 text-sm text-center py-8">No adjustment history yet</p>
                )}
              </div>
            )}

            <Pagination page={pointsPage} totalPages={totalPages} onPage={setPointsPage} className="mt-4" />
          </>
        )}
      </div>
    </div>
  );
}

