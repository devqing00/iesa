"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useAuth } from "@/context/AuthContext";
import { usePermissions } from "@/context/PermissionsContext";
import { useSession } from "@/context/SessionContext";
import { getApiUrl } from "@/lib/api";
import { Modal } from "@/components/ui/Modal";
import { GearSpinner } from "@/components/ui/GearSpinner";
import {
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
} from "@/components/landing/MotionPrimitives";
import { TextReveal } from "@/components/landing/TextReveal";
import { TACTILE_DARK, TACTILE_LIGHT } from "@/components/student/StudentPrimitives";
import { StickyPortalTabs } from "@/components/student/StickyPortalTabs";
import { toast } from "sonner";

/* ──────────────────────────────────────────────────────────────────
   Types
   ────────────────────────────────────────────────────────────────── */

interface Student {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  gender?: "male" | "female";
  institutionalEmail?: string;
  secondaryEmail?: string;
  matricNumber?: string;
  phone?: string;
  profilePictureUrl?: string;
  level: string;
  currentLevel?: string;
  department?: string;
  admissionYear?: number;
  isExternalStudent?: boolean;
  role?: string;
  bio?: string;
  skills?: string[];
  dateOfBirth?: string;
  notificationEmailPreference?: string;
  notificationChannelPreference?: string;
  createdAt?: string;
  updatedAt?: string;
  lastLogin?: string;
}

interface CohortStats {
  level: string;
  enrolledCount: number;
  payments: { id: string; title: string; total: number; paid: number; percentage: number }[];
}

interface PaymentCompliance {
  level: string;
  payment: {
    id: string;
    title: string;
    amount?: number;
    deadline?: string | null;
    total: number;
    paid: number;
    unpaid: number;
    percentage: number;
  };
  paidStudents: Student[];
  unpaidStudents: Student[];
}

interface Deadline {
  id: string;
  title: string;
  course: string;
  description: string;
  dueDate: string | null;
  createdByName: string;
  createdAt: string;
}

interface PollOption {
  text: string;
  voteCount: number;
}

interface Poll {
  id: string;
  question: string;
  options: PollOption[];
  totalVotes: number;
  eligibleMembers: number;
  memberVotes: number;
  turnoutPercentage: number;
  userVote: number | null;
  isActive: boolean;
  createdByName: string;
  createdAt: string;
}

interface RelayPost {
  id: string;
  title: string;
  content: string;
  course: string;
  lecturerName: string;
  attachmentUrl?: string;
  isPinned: boolean;
  createdByName: string;
  createdAt: string;
}

interface TimetableEntry {
  id: string;
  courseCode: string;
  courseTitle: string;
  lecturer: string;
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  venue: string;
  type: string;
  recurring?: boolean;
  semester?: number;
}

type Tab = "overview" | "cohort" | "deadlines" | "polls" | "relay" | "announcements" | "timetable";
type ClassRepPortalVariant = "class-rep" | "freshers";

interface ClassRepPortalProps {
  variant?: ClassRepPortalVariant;
}

/* ──────────────────────────────────────────────────────────────────
   Constants & Helpers
   ────────────────────────────────────────────────────────────────── */

const SIGNAL = {
  crimson: "#F02B42",
  teal: "#3EA898",
  lavender: "#8E74D1",
  sunny: "#E0B434",
  lime: "#84CC3D",
  obsidian: "#070707",
} as const;

const TABS: { key: Tab; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "cohort", label: "Cohort" },
  { key: "deadlines", label: "Deadlines" },
  { key: "polls", label: "Polls" },
  { key: "relay", label: "Updates" },
  { key: "announcements", label: "Announce" },
  { key: "timetable", label: "Timetable" },
];

const INPUT_CLS =
  "w-full bg-white border-2 border-[#070707] px-3.5 py-2.5 text-sm font-medium text-[#070707] placeholder:text-black/40 focus:outline-none focus:border-[#F02B42] transition-colors";

const BTN_PRIMARY_CLS =
  `${TACTILE_DARK} px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-wider disabled:opacity-40 disabled:cursor-not-allowed disabled:pointer-events-none`;

const BTN_SECONDARY_CLS =
  `${TACTILE_LIGHT} px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-wider disabled:opacity-40 disabled:cursor-not-allowed disabled:pointer-events-none`;

function complianceBarColor(percentage: number): string {
  if (percentage >= 75) return SIGNAL.lime;
  if (percentage >= 40) return SIGNAL.sunny;
  return SIGNAL.crimson;
}

function formatDate(d: string | Date | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" });
}

function timeAgo(d: string | Date | null | undefined): string {
  if (!d) return "";
  const now = Date.now();
  const then = typeof d === "string" ? new Date(d).getTime() : d.getTime();
  if (Number.isNaN(then)) return "";
  const diff = now - then;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function entryTypeBadge(type: string): { bg: string; color: string } {
  const t = (type || "").toLowerCase();
  if (t === "practical") return { bg: SIGNAL.lavender, color: "#FFFFFF" };
  if (t === "tutorial") return { bg: SIGNAL.sunny, color: SIGNAL.obsidian };
  return { bg: SIGNAL.teal, color: SIGNAL.obsidian };
}

/* ──────────────────────────────────────────────────────────────────
   Component
   ────────────────────────────────────────────────────────────────── */

export function ClassRepPortal({ variant = "class-rep" }: ClassRepPortalProps = {}) {
  const { getAccessToken } = useAuth();
  const { hasPermission } = usePermissions();
  const { currentSession } = useSession();

  const isFreshers = variant === "freshers";
  const portalEyebrow = isFreshers ? "Freshers Coordinator · 100L" : "Class Rep Portal";

  const [tab, setTab] = useState<Tab>("overview");
  const [level, setLevel] = useState(isFreshers ? "100L" : "");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  /* ── data state ─────────────────────────────────────────── */
  const [students, setStudents] = useState<Student[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [stats, setStats] = useState<CohortStats | null>(null);
  const [deadlines, setDeadlines] = useState<Deadline[]>([]);
  const [polls, setPolls] = useState<Poll[]>([]);
  const [relayPosts, setRelayPosts] = useState<RelayPost[]>([]);
  const [timetable, setTimetable] = useState<TimetableEntry[]>([]);
  const [ttViewSemester, setTtViewSemester] = useState(currentSession?.currentSemester || 1);

  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [studentLoading, setStudentLoading] = useState(false);

  const [paymentCompliance, setPaymentCompliance] = useState<PaymentCompliance | null>(null);
  const [complianceModalOpen, setComplianceModalOpen] = useState(false);
  const [complianceLoading, setComplianceLoading] = useState(false);
  const [complianceTab, setComplianceTab] = useState<"unpaid" | "paid">("unpaid");
  const [complianceSearch, setComplianceSearch] = useState("");

  const [remindingUnpaid, setRemindingUnpaid] = useState(false);
  const [exportingCohortPdf, setExportingCohortPdf] = useState(false);
  const [exportingUnpaid, setExportingUnpaid] = useState(false);
  const [exportingUnpaidPdf, setExportingUnpaidPdf] = useState(false);

  /* ── form states ────────────────────────────────────────── */
  const [showDeadlineForm, setShowDeadlineForm] = useState(false);
  const [showPollForm, setShowPollForm] = useState(false);
  const [showRelayForm, setShowRelayForm] = useState(false);
  const [showAnnounceForm, setShowAnnounceForm] = useState(false);
  const [showTimetableForm, setShowTimetableForm] = useState(false);
  const [formLoading, setFormLoading] = useState(false);
  const [savingTimetable, setSavingTimetable] = useState(false);
  const [editingTimetableId, setEditingTimetableId] = useState<string | null>(null);

  // Deadline form
  const [dlTitle, setDlTitle] = useState("");
  const [dlCourse, setDlCourse] = useState("");
  const [dlDesc, setDlDesc] = useState("");
  const [dlDue, setDlDue] = useState("");

  // Poll form
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState(["", ""]);

  // Relay form
  const [relayTitle, setRelayTitle] = useState("");
  const [relayContent, setRelayContent] = useState("");
  const [relayCourse, setRelayCourse] = useState("");
  const [relayLecturer, setRelayLecturer] = useState("");

  // Announcement form
  const [annTitle, setAnnTitle] = useState("");
  const [annContent, setAnnContent] = useState("");
  const [annPriority, setAnnPriority] = useState("normal");

  // Timetable form
  const [ttCourseCode, setTtCourseCode] = useState("");
  const [ttCourseTitle, setTtCourseTitle] = useState("");
  const [ttSemester, setTtSemester] = useState(currentSession?.currentSemester || 1);
  const [ttDay, setTtDay] = useState("Monday");
  const [ttStartTime, setTtStartTime] = useState("08:00");
  const [ttEndTime, setTtEndTime] = useState("10:00");
  const [ttVenue, setTtVenue] = useState("");
  const [ttLecturer, setTtLecturer] = useState("");
  const [ttType, setTtType] = useState("lecture");

  useEffect(() => {
    if (currentSession?.currentSemester) {
      setTtSemester(currentSession.currentSemester);
      setTtViewSemester(currentSession.currentSemester);
    }
  }, [currentSession?.currentSemester]);

  const displayLevel = isFreshers ? "100L" : level || "—";

  const avgCompliance = useMemo(() => {
    if (!stats?.payments?.length) return null;
    const total = stats.payments.reduce((acc, p) => acc + (Number(p.percentage) || 0), 0);
    return Math.round(total / stats.payments.length);
  }, [stats]);

  const activePollCount = useMemo(() => polls.filter((p) => p.isActive).length, [polls]);

  /* ── API helper ─────────────────────────────────────────── */
  const buildHeaders = useCallback(
    async (extra?: HeadersInit) => {
      const token = await getAccessToken();
      const scopeHeader: Record<string, string> = isFreshers
        ? { "X-Portal-Scope": "freshers" }
        : {};
      return {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...scopeHeader,
        ...(extra as Record<string, string>),
      };
    },
    [getAccessToken, isFreshers],
  );

  const apiFetch = useCallback(
    async (path: string, options?: RequestInit) => {
      const headers = await buildHeaders(options?.headers);
      const res = await fetch(getApiUrl(`/api/v1/class-rep${path}`), {
        ...options,
        headers,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        if (res.status === 403) {
          throw new Error(
            isFreshers
              ? "Freshers portal access requires an active Freshers Coordinator or Admin role."
              : "You are not assigned as Class Rep or Asst. Class Rep for your level.",
          );
        }
        throw new Error(body.detail || `API error ${res.status}`);
      }
      return res.json();
    },
    [buildHeaders, isFreshers],
  );

  /* ── loaders ────────────────────────────────────────────── */
  const loadCohort = useCallback(async () => {
    const search = searchQuery ? `?search=${encodeURIComponent(searchQuery)}` : "";
    const data = await apiFetch(`/cohort${search}`);
    setLevel(isFreshers ? "100L" : data.level);
    setStudents(Array.isArray(data.students) ? data.students : []);
  }, [apiFetch, isFreshers, searchQuery]);

  const loadStats = useCallback(async () => {
    const data = await apiFetch("/stats");
    setStats(data);
    setLevel(isFreshers ? "100L" : data.level);
  }, [apiFetch, isFreshers]);

  const loadDeadlines = useCallback(async () => {
    const data = await apiFetch("/deadlines");
    setDeadlines(Array.isArray(data.deadlines) ? data.deadlines : []);
    setLevel(isFreshers ? "100L" : data.level);
  }, [apiFetch, isFreshers]);

  const loadPolls = useCallback(async () => {
    const data = await apiFetch("/polls");
    setPolls(Array.isArray(data.polls) ? data.polls : []);
    setLevel(isFreshers ? "100L" : data.level);
  }, [apiFetch, isFreshers]);

  const loadRelay = useCallback(async () => {
    const data = await apiFetch("/relay");
    setRelayPosts(Array.isArray(data.posts) ? data.posts : []);
    setLevel(isFreshers ? "100L" : data.level);
  }, [apiFetch, isFreshers]);

  const loadTimetable = useCallback(async () => {
    const data = await apiFetch("/timetable");
    setTimetable(Array.isArray(data.timetable) ? data.timetable : []);
    setLevel(isFreshers ? "100L" : data.level);
  }, [apiFetch, isFreshers]);

  async function openStudentModal(studentId: string) {
    setStudentLoading(true);
    setStudentModalOpen(true);
    try {
      const data = await apiFetch(`/cohort/${studentId}`);
      setSelectedStudent(data);
    } catch {
      toast.error("Failed to load student details");
      setStudentModalOpen(false);
    } finally {
      setStudentLoading(false);
    }
  }

  async function openPaymentCompliance(paymentId: string) {
    setComplianceLoading(true);
    setComplianceModalOpen(true);
    setComplianceTab("unpaid");
    setComplianceSearch("");
    setRemindingUnpaid(false);
    setExportingUnpaid(false);
    setExportingUnpaidPdf(false);
    try {
      const data = await apiFetch(`/payments/${paymentId}/compliance`);
      setPaymentCompliance(data);
    } catch {
      toast.error("Failed to load payment compliance details");
      setComplianceModalOpen(false);
    } finally {
      setComplianceLoading(false);
    }
  }

  function resetTimetableForm() {
    setTtCourseCode("");
    setTtCourseTitle("");
    setTtSemester(currentSession?.currentSemester || 1);
    setTtDay("Monday");
    setTtStartTime("08:00");
    setTtEndTime("10:00");
    setTtVenue("");
    setTtLecturer("");
    setTtType("lecture");
    setEditingTimetableId(null);
  }

  /* ── initial load ───────────────────────────────────────── */
  useEffect(() => {
    let active = true;
    async function init() {
      setLoading(true);
      setError(null);
      try {
        await Promise.all([loadStats(), loadDeadlines(), loadPolls()]);
      } catch (e: unknown) {
        if (active) setError(e instanceof Error ? e.message : "Failed to load portal");
      } finally {
        if (active) setLoading(false);
      }
    }
    init();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ── tab-switched loads ─────────────────────────────────── */
  useEffect(() => {
    if (loading) return;
    if (tab === "cohort") loadCohort().catch(() => {});
    if (tab === "relay") loadRelay().catch(() => {});
    if (tab === "timetable") loadTimetable().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  useEffect(() => {
    if (loading || tab !== "polls") return;
    const interval = window.setInterval(() => {
      loadPolls().catch(() => {});
    }, 20000);
    return () => window.clearInterval(interval);
  }, [loading, tab, loadPolls]);

  /* ── actions ────────────────────────────────────────────── */
  async function createDeadline() {
    setFormLoading(true);
    try {
      await apiFetch("/deadlines", {
        method: "POST",
        body: JSON.stringify({
          title: dlTitle.trim(),
          course: dlCourse.trim(),
          description: dlDesc.trim(),
          dueDate: dlDue || null,
        }),
      });
      setDlTitle("");
      setDlCourse("");
      setDlDesc("");
      setDlDue("");
      setShowDeadlineForm(false);
      await loadDeadlines();
      toast.success("Deadline created");
    } catch {
      toast.error("Failed to create deadline");
    } finally {
      setFormLoading(false);
    }
  }

  async function deleteDeadline(id: string) {
    try {
      await apiFetch(`/deadlines/${id}`, { method: "DELETE" });
      await loadDeadlines();
      toast.success("Deadline removed");
    } catch {
      toast.error("Failed to delete deadline");
    }
  }

  async function createPoll() {
    setFormLoading(true);
    try {
      await apiFetch("/polls", {
        method: "POST",
        body: JSON.stringify({
          question: pollQuestion.trim(),
          options: pollOptions.map((o) => o.trim()).filter(Boolean),
        }),
      });
      setPollQuestion("");
      setPollOptions(["", ""]);
      setShowPollForm(false);
      await loadPolls();
      toast.success("Poll created");
    } catch {
      toast.error("Failed to create poll");
    } finally {
      setFormLoading(false);
    }
  }

  async function votePoll(pollId: string, optionIndex: number) {
    try {
      await apiFetch(`/polls/${pollId}/vote`, {
        method: "POST",
        body: JSON.stringify({ optionIndex }),
      });
      await loadPolls();
    } catch {
      toast.error("Could not record vote");
    }
  }

  async function closePoll(pollId: string) {
    try {
      await apiFetch(`/polls/${pollId}/close`, { method: "PATCH" });
      await loadPolls();
      toast.success("Poll closed");
    } catch {
      toast.error("Failed to close poll");
    }
  }

  async function deletePoll(id: string) {
    try {
      await apiFetch(`/polls/${id}`, { method: "DELETE" });
      await loadPolls();
      toast.success("Poll deleted");
    } catch {
      toast.error("Failed to delete poll");
    }
  }

  async function createRelayPost() {
    setFormLoading(true);
    try {
      await apiFetch("/relay", {
        method: "POST",
        body: JSON.stringify({
          title: relayTitle.trim(),
          content: relayContent.trim(),
          course: relayCourse.trim(),
          lecturerName: relayLecturer.trim(),
        }),
      });
      setRelayTitle("");
      setRelayContent("");
      setRelayCourse("");
      setRelayLecturer("");
      setShowRelayForm(false);
      await loadRelay();
      toast.success("Update posted");
    } catch {
      toast.error("Failed to post update");
    } finally {
      setFormLoading(false);
    }
  }

  async function togglePinRelay(postId: string, isPinned: boolean) {
    try {
      await apiFetch(`/relay/${postId}/pin`, {
        method: "PATCH",
        body: JSON.stringify({ isPinned: !isPinned }),
      });
      await loadRelay();
    } catch {
      toast.error("Failed to update pin state");
    }
  }

  async function deleteRelay(id: string) {
    try {
      await apiFetch(`/relay/${id}`, { method: "DELETE" });
      await loadRelay();
      toast.success("Update deleted");
    } catch {
      toast.error("Failed to delete update");
    }
  }

  async function createAnnouncement() {
    setFormLoading(true);
    try {
      await apiFetch("/announcements", {
        method: "POST",
        body: JSON.stringify({
          title: annTitle.trim(),
          content: annContent.trim(),
          priority: annPriority,
        }),
      });
      setAnnTitle("");
      setAnnContent("");
      setAnnPriority("normal");
      setShowAnnounceForm(false);
      toast.success(`Announcement sent to ${displayLevel}`);
    } catch {
      toast.error("Failed to send announcement");
    } finally {
      setFormLoading(false);
    }
  }

  async function saveTimetableEntry() {
    if (!ttCourseCode.trim() || !ttCourseTitle.trim() || !ttVenue.trim()) {
      toast.error("Course code, title, and venue are required");
      return;
    }
    setSavingTimetable(true);
    try {
      const payload = {
        courseCode: ttCourseCode.trim(),
        courseTitle: ttCourseTitle.trim(),
        semester: ttSemester,
        day: ttDay,
        startTime: ttStartTime,
        endTime: ttEndTime,
        venue: ttVenue.trim(),
        lecturer: ttLecturer.trim(),
        type: ttType,
        recurring: true,
      };
      if (editingTimetableId) {
        await apiFetch(`/timetable/${editingTimetableId}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        toast.success("Timetable entry updated");
      } else {
        await apiFetch("/timetable", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        toast.success("Timetable entry created");
      }
      resetTimetableForm();
      setShowTimetableForm(false);
      await loadTimetable();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to save timetable entry");
    } finally {
      setSavingTimetable(false);
    }
  }

  function startEditTimetable(entry: TimetableEntry) {
    setEditingTimetableId(entry.id);
    setTtCourseCode(entry.courseCode);
    setTtCourseTitle(entry.courseTitle);
    setTtSemester(entry.semester === 2 ? 2 : 1);
    setTtDay(entry.dayOfWeek);
    setTtStartTime(entry.startTime);
    setTtEndTime(entry.endTime);
    setTtVenue(entry.venue);
    setTtLecturer(entry.lecturer || "");
    setTtType(entry.type || "lecture");
    setShowTimetableForm(true);
  }

  async function deleteTimetableEntry(entryId: string) {
    try {
      await apiFetch(`/timetable/${entryId}`, { method: "DELETE" });
      toast.success("Timetable entry deleted");
      await loadTimetable();
    } catch {
      toast.error("Failed to delete timetable entry");
    }
  }

  async function sendUnpaidReminders() {
    if (!paymentCompliance?.payment?.id) return;
    setRemindingUnpaid(true);
    try {
      const data = await apiFetch(`/payments/${paymentCompliance.payment.id}/remind-unpaid`, {
        method: "POST",
        body: JSON.stringify({ channel: "both" }),
      });
      toast.success(
        `Reminder queued (${data?.inAppQueued ?? 0} in-app, ${data?.emailQueued ?? 0} email)`,
      );
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to send reminders");
    } finally {
      setRemindingUnpaid(false);
    }
  }

  async function downloadFile(path: string, filename: string, onDone?: () => void) {
    try {
      const token = await getAccessToken();
      const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
      if (isFreshers) headers["X-Portal-Scope"] = "freshers";
      const res = await fetch(getApiUrl(`/api/v1/class-rep${path}`), { headers });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || "Export failed");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      onDone?.();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Export failed");
    }
  }

  async function exportCSV() {
    await downloadFile("/cohort/export", `${displayLevel}_cohort.csv`, () =>
      toast.success("Cohort CSV exported"),
    );
  }

  async function exportPDF() {
    setExportingCohortPdf(true);
    try {
      await downloadFile("/cohort/export/pdf", `${displayLevel}_cohort.pdf`, () =>
        toast.success("Cohort PDF exported"),
      );
    } finally {
      setExportingCohortPdf(false);
    }
  }

  async function exportUnpaidComplianceCSV() {
    if (!paymentCompliance?.payment?.id) return;
    setExportingUnpaid(true);
    try {
      const slug = paymentCompliance.payment.title.replace(/[^a-z0-9]/gi, "_").toLowerCase();
      await downloadFile(
        `/payments/${paymentCompliance.payment.id}/unpaid/export`,
        `${displayLevel}_${slug}_unpaid.csv`,
        () => toast.success("Unpaid CSV exported"),
      );
    } finally {
      setExportingUnpaid(false);
    }
  }

  async function exportUnpaidCompliancePDF() {
    if (!paymentCompliance?.payment?.id) return;
    setExportingUnpaidPdf(true);
    try {
      const slug = paymentCompliance.payment.title.replace(/[^a-z0-9]/gi, "_").toLowerCase();
      await downloadFile(
        `/payments/${paymentCompliance.payment.id}/unpaid/export/pdf`,
        `${displayLevel}_${slug}_unpaid.pdf`,
        () => toast.success("Unpaid PDF exported"),
      );
    } finally {
      setExportingUnpaidPdf(false);
    }
  }

  /* ── permissions ────────────────────────────────────────── */
  const hasAccess =
    hasPermission("class_rep:view_cohort") || (isFreshers && hasPermission("freshers:manage"));
  const canManageDeadlines = hasPermission("class_rep:manage_deadlines");
  const canManagePolls = hasPermission("class_rep:manage_polls");
  const canManageRelay = hasPermission("class_rep:manage_relay");
  const canPinRelay = hasPermission("class_rep:pin_relay");
  const canExport = hasPermission("class_rep:export_cohort");
  const canAnnounce = hasPermission("announcement:create");
  const canManageTimetable =
    hasPermission("class_rep:manage_timetable") ||
    hasPermission("timetable:create") ||
    hasPermission("timetable:edit");

  /* ── filtered compliance list ───────────────────────────── */
  const filteredComplianceStudents = useMemo(() => {
    if (!paymentCompliance) return [];
    const list =
      complianceTab === "paid" ? paymentCompliance.paidStudents : paymentCompliance.unpaidStudents;
    const q = complianceSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (s) =>
        `${s.firstName} ${s.lastName}`.toLowerCase().includes(q) ||
        (s.email || "").toLowerCase().includes(q) ||
        (s.matricNumber || "").toLowerCase().includes(q),
    );
  }, [paymentCompliance, complianceTab, complianceSearch]);

  const semesterTimetable = useMemo(
    () => timetable.filter((e) => (e.semester || 1) === ttViewSemester),
    [timetable, ttViewSemester],
  );

  /* ── guard states ───────────────────────────────────────── */
  if (!hasAccess && !loading) {
    return (
      <div className="min-h-[70vh] bg-[#F2F2F2] flex items-center justify-center p-4 sm:p-6">
        <div className="max-w-md w-full bg-white border-2 border-[#070707] border-t-4 border-t-[#F02B42] p-6 sm:p-8 space-y-3">
          <span className="inline-block px-2 py-0.5 bg-[#F02B42] text-white font-mono text-[10px] font-bold uppercase">
            Restricted
          </span>
          <h2 className="font-display font-bold text-2xl text-[#070707]">Access Denied</h2>
          <p className="text-sm text-black/65 leading-relaxed">
            {isFreshers
              ? "This portal is reserved for the active Freshers Coordinator (100L) or Admin role."
              : "You need an active Class Rep or Asst. Class Rep role to access this page."}
          </p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-[70vh] bg-[#F2F2F2] flex flex-col items-center justify-center gap-4 p-6">
        <GearSpinner size={68} className="text-[#070707]" accentColor={isFreshers ? "#3EA898" : "#F02B42"} label="Loading portal" />
        <span className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-black/60">
          Loading {isFreshers ? "100L Freshers Hub" : "Class Rep Portal"}…
        </span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-[70vh] bg-[#F2F2F2] flex items-center justify-center p-4 sm:p-6">
        <div className="max-w-md w-full bg-white border-2 border-[#070707] border-t-4 border-t-[#F02B42] p-6 sm:p-8 space-y-4">
          <span className="inline-block px-2 py-0.5 bg-[#F02B42] text-white font-mono text-[10px] font-bold uppercase">
            Error
          </span>
          <h2 className="font-display font-bold text-2xl text-[#070707]">Could not load portal</h2>
          <p className="text-sm text-black/70 leading-relaxed">{error}</p>
          <button onClick={() => window.location.reload()} className={BTN_PRIMARY_CLS}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F2F2F2] text-[#070707]">
      {/* ─── SLIM CENTERED OBSIDIAN HERO + 4-TILE SIGNAL STRIP ─── */}
      <div className="flex flex-col min-h-[calc(100svh-44px)]">
        <section className="relative flex-1 flex flex-col justify-center bg-[#070707] text-white border-b border-white/[0.12] overflow-x-clip">
          <HeroToroidalVortexCanvas variant="hero" />
          <FilmGrainOverlay opacity={0.48} />
          <LinedGrid dark withTicks />

          <div className="relative z-10 mx-auto w-full min-w-0 max-w-[1440px] px-4 sm:px-8 lg:px-10 py-14 sm:py-20 overflow-hidden">
            <div className="w-full min-w-0 max-w-3xl mx-auto flex flex-col items-center text-center space-y-4">
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/45">
                {portalEyebrow}
              </span>
              <TextReveal
                as="h1"
                trigger="onAppear"
                duration={140}
                pause={0}
                delay={0}
                text={isFreshers ? "Freshers Hub." : `${displayLevel} Portal.`}
                revealColor={isFreshers ? "#3EA898" : "#F02B42"}
                revealColor2="#FFFFFF"
                beforeColor="rgba(255,255,255,0.14)"
                afterColor="#FFFFFF"
                className="font-display font-normal tracking-[-0.035em] text-3xl sm:text-5xl lg:text-6xl leading-[1.05] text-white max-w-full break-words"
              />
              <p className="text-sm sm:text-base text-white/65 max-w-xl leading-relaxed">
                {isFreshers
                  ? "Manage 100L students, dues compliance, deadlines, polls, class updates, and timetable."
                  : `Coordinate your ${displayLevel} cohort — dues tracking, deadlines, polls, updates, and timetable.`}
              </p>

              <StickyPortalTabs tabs={TABS} activeTab={tab} onChange={setTab} />
            </div>
          </div>
        </section>

        {/* Full-width 4-tile signal strip */}
        <div className="w-full grid grid-cols-2 lg:grid-cols-4 border-b-2 border-[#070707]">
          <button
            onClick={() => setTab("cohort")}
            style={{ backgroundColor: SIGNAL.teal, color: SIGNAL.obsidian }}
            className="text-left px-5 sm:px-7 py-5 sm:py-6 border-r border-b lg:border-b-0 border-[#070707]/25 hover:brightness-95 transition-all"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-75">
              Enrolled · {displayLevel}
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {stats?.enrolledCount ?? 0}
            </p>
          </button>

          <button
            onClick={() => setTab("deadlines")}
            style={{ backgroundColor: SIGNAL.lavender, color: "#FFFFFF" }}
            className="text-left px-5 sm:px-7 py-5 sm:py-6 lg:border-r border-b lg:border-b-0 border-[#070707]/25 hover:brightness-95 transition-all"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-85">
              Upcoming Deadlines
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {deadlines.length}
            </p>
          </button>

          <button
            onClick={() => setTab("polls")}
            style={{ backgroundColor: SIGNAL.sunny, color: SIGNAL.obsidian }}
            className="text-left px-5 sm:px-7 py-5 sm:py-6 border-r border-[#070707]/25 hover:brightness-95 transition-all"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-75">
              Active Polls
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {activePollCount}
            </p>
          </button>

          <button
            onClick={() => setTab("overview")}
            style={{ backgroundColor: SIGNAL.crimson, color: "#FFFFFF" }}
            className="text-left px-5 sm:px-7 py-5 sm:py-6 hover:brightness-95 transition-all"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-85">
              Avg. Compliance
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {avgCompliance !== null ? `${avgCompliance}%` : "—"}
            </p>
          </button>
        </div>
      </div>

      {/* ─── MAIN WORKSPACE ────────────────────────────────────── */}
      <main className="mx-auto w-full max-w-7xl min-h-[75vh] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
        {/* ── OVERVIEW ───────────────────────────────────────── */}
        {tab === "overview" && stats && (
          <div className="space-y-6">
            {/* Payment compliance */}
            <section className="bg-white border-2 border-[#070707] border-t-4 border-t-[#84CC3D] p-5 sm:p-7">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-black/10">
                <div>
                  <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-black/50">
                    {displayLevel} Dues Tracker
                  </p>
                  <h2 className="font-display font-bold text-xl sm:text-2xl text-[#070707]">
                    Payment Compliance
                  </h2>
                </div>
                <span className="font-mono text-[11px] font-bold uppercase px-2.5 py-1 bg-[#F2F2F2] border border-[#070707] w-fit">
                  {stats.payments.length} item{stats.payments.length !== 1 ? "s" : ""}
                </span>
              </div>

              {stats.payments.length === 0 ? (
                <p className="py-8 text-center text-sm text-black/55">
                  No active payment items for {displayLevel} yet.
                </p>
              ) : (
                <div className="divide-y divide-black/10">
                  {stats.payments.map((p) => {
                    const pct = Math.max(0, Math.min(100, Number(p.percentage) || 0));
                    const barColor = complianceBarColor(pct);
                    return (
                      <div key={p.id || p.title} className="py-4 first:pt-5 last:pb-1 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-display font-bold text-sm sm:text-base text-[#070707]">
                            {p.title}
                          </span>
                          <span className="font-mono text-xs font-bold text-black/70">
                            {p.paid}/{p.total} ({pct}%)
                          </span>
                        </div>

                        <div className="w-full h-3.5 bg-[#F2F2F2] border-2 border-[#070707] overflow-hidden">
                          <div
                            className="h-full transition-all duration-500"
                            style={{ width: `${pct}%`, backgroundColor: barColor }}
                          />
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] uppercase tracking-wider text-black/50">
                            {Math.max(0, p.total - p.paid)} unpaid
                          </span>
                          <button
                            onClick={() => openPaymentCompliance(p.id)}
                            className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#070707] underline underline-offset-4 hover:text-[#F02B42] transition-colors"
                          >
                            View paid / unpaid list →
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Quick grid: Deadlines + Active Polls */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="bg-white border-2 border-[#070707] border-t-4 border-t-[#8E74D1] p-5 sm:p-6">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-black/10">
                  <h3 className="font-display font-bold text-lg text-[#070707]">
                    Upcoming Deadlines
                  </h3>
                  <button
                    onClick={() => setTab("deadlines")}
                    className="font-mono text-[11px] font-bold uppercase tracking-wider hover:text-[#F02B42] transition-colors"
                  >
                    View all →
                  </button>
                </div>
                {deadlines.length === 0 ? (
                  <p className="py-6 text-sm text-black/55">No deadlines posted yet.</p>
                ) : (
                  <div className="divide-y divide-black/10">
                    {deadlines.slice(0, 4).map((d) => (
                      <div key={d.id} className="py-3 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-display font-bold text-sm text-[#070707] truncate">
                            {d.title}
                          </p>
                          {d.course && (
                            <p className="font-mono text-[11px] text-black/55 uppercase mt-0.5">
                              {d.course}
                            </p>
                          )}
                        </div>
                        <span
                          className="shrink-0 font-mono text-[10px] font-bold uppercase px-2 py-1 text-white"
                          style={{ backgroundColor: SIGNAL.crimson }}
                        >
                          {formatDate(d.dueDate)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="bg-white border-2 border-[#070707] border-t-4 border-t-[#E0B434] p-5 sm:p-6">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-black/10">
                  <h3 className="font-display font-bold text-lg text-[#070707]">
                    Active Polls
                  </h3>
                  <button
                    onClick={() => setTab("polls")}
                    className="font-mono text-[11px] font-bold uppercase tracking-wider hover:text-[#F02B42] transition-colors"
                  >
                    Open polls →
                  </button>
                </div>
                {polls.filter((p) => p.isActive).length === 0 ? (
                  <p className="py-6 text-sm text-black/55">No active polls right now.</p>
                ) : (
                  <div className="divide-y divide-black/10">
                    {polls
                      .filter((p) => p.isActive)
                      .slice(0, 4)
                      .map((p) => (
                        <div key={p.id} className="py-3 flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-display font-bold text-sm text-[#070707] truncate">
                              {p.question}
                            </p>
                            <p className="font-mono text-[11px] text-black/55 mt-0.5">
                              {p.memberVotes}/{p.eligibleMembers} voted ({p.turnoutPercentage}%)
                            </p>
                          </div>
                          <span
                            className="shrink-0 font-mono text-[10px] font-bold uppercase px-2 py-1"
                            style={{ backgroundColor: SIGNAL.sunny, color: SIGNAL.obsidian }}
                          >
                            {p.totalVotes} vote{p.totalVotes !== 1 ? "s" : ""}
                          </span>
                        </div>
                      ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {/* ── COHORT ─────────────────────────────────────────── */}
        {tab === "cohort" && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-stretch gap-1">
              <div className="nd-tactile nd-tactile-light nd-tactile-static nd-tactile-join-left flex-1 flex items-center px-3.5 py-2 focus-within:border-[#F02B42]">
                <input
                  type="text"
                  placeholder={`Search ${displayLevel} by name, email, or matric…`}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && loadCohort()}
                  className="w-full bg-transparent text-sm font-medium text-[#070707] placeholder:text-black/40 focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap sm:flex-nowrap gap-1">
                <button
                  onClick={loadCohort}
                  className={`${BTN_PRIMARY_CLS} ${canExport ? "nd-tactile-join-mid" : "nd-tactile-join-right"}`}
                >
                  Search
                </button>
                {canExport && (
                  <>
                    <button onClick={exportCSV} className={`${BTN_SECONDARY_CLS} nd-tactile-join-mid`}>
                      Export CSV
                    </button>
                    <button
                      onClick={exportPDF}
                      disabled={exportingCohortPdf}
                      className={`${BTN_SECONDARY_CLS} nd-tactile-join-right`}
                    >
                      {exportingCohortPdf ? "Exporting…" : "Export PDF"}
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="bg-white border-2 border-[#070707] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-[#070707] text-white font-mono text-[11px] uppercase tracking-wider">
                      <th className="text-left px-4 py-3 font-bold">Name</th>
                      <th className="text-left px-4 py-3 font-bold">Email</th>
                      <th className="text-left px-4 py-3 font-bold">Matric</th>
                      <th className="text-left px-4 py-3 font-bold">Phone</th>
                      <th className="text-right px-4 py-3 font-bold">Profile</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/10">
                    {students.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="text-center py-10 text-black/55">
                          No students found in {displayLevel}.
                        </td>
                      </tr>
                    ) : (
                      students.map((s) => (
                        <tr key={s.id} className="hover:bg-[#F2F2F2]/70 transition-colors">
                          <td className="px-4 py-3 font-display font-bold text-[#070707] whitespace-nowrap">
                            <button
                              onClick={() => openStudentModal(s.id)}
                              className="hover:text-[#F02B42] transition-colors text-left"
                            >
                              {s.firstName} {s.lastName}
                            </button>
                          </td>
                          <td className="px-4 py-3 text-black/70 break-all">{s.email}</td>
                          <td className="px-4 py-3 font-mono text-xs text-black/70 whitespace-nowrap">
                            {s.matricNumber || "—"}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-black/70 whitespace-nowrap">
                            {s.phone || "—"}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <button
                              onClick={() => openStudentModal(s.id)}
                              className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#070707] hover:text-[#F02B42] transition-colors"
                            >
                              View →
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-black/55 text-right">
              {students.length} student{students.length !== 1 ? "s" : ""} · {displayLevel}
            </p>
          </div>
        )}

        {/* ── DEADLINES ──────────────────────────────────────── */}
        {tab === "deadlines" && (
          <div className="space-y-4">
            {canManageDeadlines && (
              <div className="flex justify-end">
                <button
                  onClick={() => setShowDeadlineForm((v) => !v)}
                  className={showDeadlineForm ? BTN_SECONDARY_CLS : BTN_PRIMARY_CLS}
                >
                  {showDeadlineForm ? "Cancel" : "+ New Deadline"}
                </button>
              </div>
            )}

            {showDeadlineForm && (
              <div className="bg-white border-2 border-[#070707] border-t-4 border-t-[#8E74D1] p-5 sm:p-6 space-y-4">
                <h3 className="font-display font-bold text-lg">Create Deadline</h3>
                <input
                  value={dlTitle}
                  onChange={(e) => setDlTitle(e.target.value)}
                  placeholder="Title *"
                  className={INPUT_CLS}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    value={dlCourse}
                    onChange={(e) => setDlCourse(e.target.value)}
                    placeholder={`Course (e.g. IPE ${isFreshers ? "101" : "401"})`}
                    className={INPUT_CLS}
                  />
                  <input
                    type="datetime-local"
                    value={dlDue}
                    onChange={(e) => setDlDue(e.target.value)}
                    title="Due date"
                    className={INPUT_CLS}
                  />
                </div>
                <textarea
                  value={dlDesc}
                  onChange={(e) => setDlDesc(e.target.value)}
                  placeholder="Description (optional)"
                  rows={3}
                  className={`${INPUT_CLS} resize-none`}
                />
                <button
                  onClick={createDeadline}
                  disabled={!dlTitle.trim() || formLoading}
                  className={BTN_PRIMARY_CLS}
                >
                  {formLoading ? "Creating…" : "Create Deadline"}
                </button>
              </div>
            )}

            {deadlines.length === 0 ? (
              <div className="bg-white border-2 border-[#070707] p-10 text-center text-sm text-black/55">
                No deadlines posted for {displayLevel} yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {deadlines.map((d) => (
                  <article
                    key={d.id}
                    className="bg-white border-2 border-[#070707] border-t-4 border-t-[#8E74D1] p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-3">
                        <h4 className="font-display font-bold text-base text-[#070707]">
                          {d.title}
                        </h4>
                        {d.dueDate && (
                          <span
                            className="shrink-0 font-mono text-[10px] font-bold uppercase px-2 py-1 text-white"
                            style={{ backgroundColor: SIGNAL.crimson }}
                          >
                            {formatDate(d.dueDate)}
                          </span>
                        )}
                      </div>
                      {d.course && (
                        <p
                          className="font-mono text-[11px] font-bold uppercase"
                          style={{ color: SIGNAL.teal }}
                        >
                          {d.course}
                        </p>
                      )}
                      {d.description && (
                        <p className="text-sm text-black/70 leading-relaxed">{d.description}</p>
                      )}
                    </div>
                    <div className="flex items-center justify-between pt-3 border-t border-black/10">
                      <span className="font-mono text-[10px] uppercase text-black/50">
                        By {d.createdByName} · {timeAgo(d.createdAt)}
                      </span>
                      {canManageDeadlines && (
                        <button
                          onClick={() => deleteDeadline(d.id)}
                          className="font-mono text-[10px] font-bold uppercase text-[#F02B42] hover:underline"
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── POLLS ──────────────────────────────────────────── */}
        {tab === "polls" && (
          <div className="space-y-4">
            {canManagePolls && (
              <div className="flex justify-end">
                <button
                  onClick={() => setShowPollForm((v) => !v)}
                  className={showPollForm ? BTN_SECONDARY_CLS : BTN_PRIMARY_CLS}
                >
                  {showPollForm ? "Cancel" : "+ New Poll"}
                </button>
              </div>
            )}

            {showPollForm && (
              <div className="bg-white border-2 border-[#070707] border-t-4 border-t-[#E0B434] p-5 sm:p-6 space-y-4">
                <h3 className="font-display font-bold text-lg">Create Poll</h3>
                <input
                  value={pollQuestion}
                  onChange={(e) => setPollQuestion(e.target.value)}
                  placeholder="Poll question *"
                  className={INPUT_CLS}
                />
                <div className="space-y-2">
                  {pollOptions.map((opt, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <input
                        value={opt}
                        onChange={(e) => {
                          const next = [...pollOptions];
                          next[i] = e.target.value;
                          setPollOptions(next);
                        }}
                        placeholder={`Option ${i + 1}`}
                        className={`${INPUT_CLS} flex-1`}
                      />
                      {pollOptions.length > 2 && (
                        <button
                          onClick={() => setPollOptions(pollOptions.filter((_, j) => j !== i))}
                          className="px-3 py-2.5 border-2 border-[#070707] text-[#F02B42] font-mono text-xs font-bold hover:bg-[#F02B42] hover:text-white transition-colors"
                          aria-label="Remove option"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  ))}
                  {pollOptions.length < 6 && (
                    <button
                      onClick={() => setPollOptions([...pollOptions, ""])}
                      className="font-mono text-xs font-bold uppercase tracking-wider hover:text-[#F02B42]"
                    >
                      + Add option
                    </button>
                  )}
                </div>
                <button
                  onClick={createPoll}
                  disabled={
                    !pollQuestion.trim() ||
                    pollOptions.filter((o) => o.trim()).length < 2 ||
                    formLoading
                  }
                  className={BTN_PRIMARY_CLS}
                >
                  {formLoading ? "Creating…" : "Create Poll"}
                </button>
              </div>
            )}

            {polls.length === 0 ? (
              <div className="bg-white border-2 border-[#070707] p-10 text-center text-sm text-black/55">
                No polls yet for {displayLevel}.
              </div>
            ) : (
              <div className="space-y-4">
                {polls.map((p) => (
                  <article
                    key={p.id}
                    className={`border-2 border-[#070707] p-5 sm:p-6 ${
                      p.isActive
                        ? "bg-white border-t-4 border-t-[#E0B434]"
                        : "bg-[#F2F2F2] border-t-4 border-t-black/40"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                      <h4 className="font-display font-bold text-base sm:text-lg text-[#070707]">
                        {p.question}
                      </h4>
                      <div className="flex items-center gap-2 shrink-0">
                        {!p.isActive && (
                          <span className="font-mono text-[10px] font-bold uppercase px-2 py-0.5 bg-[#070707] text-white">
                            Closed
                          </span>
                        )}
                        {p.isActive && canManagePolls && (
                          <button
                            onClick={() => closePoll(p.id)}
                            className="font-mono text-[10px] font-bold uppercase px-2.5 py-1 border border-[#070707] hover:bg-[#070707] hover:text-white transition-colors"
                          >
                            Close
                          </button>
                        )}
                        {canManagePolls && (
                          <button
                            onClick={() => deletePoll(p.id)}
                            className="font-mono text-[10px] font-bold uppercase text-[#F02B42] hover:underline"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2">
                      {p.options.map((opt, i) => {
                        const pct = p.totalVotes > 0 ? Math.round((opt.voteCount / p.totalVotes) * 100) : 0;
                        const isUserVote = p.userVote === i;
                        return (
                          <button
                            key={i}
                            onClick={() => p.isActive && votePoll(p.id, i)}
                            disabled={!p.isActive}
                            className={`w-full text-left relative overflow-hidden border-2 px-4 py-2.5 text-sm font-bold transition-colors ${
                              isUserVote
                                ? "border-[#070707] bg-white"
                                : "border-black/20 bg-white hover:border-[#070707]"
                            } ${!p.isActive ? "cursor-default" : "cursor-pointer"}`}
                          >
                            <div
                              className="absolute inset-y-0 left-0 transition-all duration-500"
                              style={{
                                width: `${pct}%`,
                                backgroundColor: isUserVote ? `${SIGNAL.lime}55` : "#07070712",
                              }}
                            />
                            <span className="relative flex items-center justify-between gap-2">
                              <span className="text-[#070707]">
                                {isUserVote ? "✓ " : ""}
                                {opt.text}
                              </span>
                              <span className="font-mono text-xs text-black/70 shrink-0">
                                {pct}% ({opt.voteCount})
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <p className="font-mono text-[10px] uppercase tracking-wider text-black/50 mt-3">
                      {p.totalVotes} vote{p.totalVotes !== 1 ? "s" : ""} · Turnout {p.memberVotes}/
                      {p.eligibleMembers} ({p.turnoutPercentage}%) · By {p.createdByName} ·{" "}
                      {timeAgo(p.createdAt)}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── CLASS UPDATES (RELAY) ──────────────────────────── */}
        {tab === "relay" && (
          <div className="space-y-4">
            {canManageRelay && (
              <div className="flex justify-end">
                <button
                  onClick={() => setShowRelayForm((v) => !v)}
                  className={showRelayForm ? BTN_SECONDARY_CLS : BTN_PRIMARY_CLS}
                >
                  {showRelayForm ? "Cancel" : "+ New Update"}
                </button>
              </div>
            )}

            {showRelayForm && (
              <div className="bg-white border-2 border-[#070707] border-t-4 border-t-[#3EA898] p-5 sm:p-6 space-y-4">
                <h3 className="font-display font-bold text-lg">Post Class Update</h3>
                <input
                  value={relayTitle}
                  onChange={(e) => setRelayTitle(e.target.value)}
                  placeholder="Title *"
                  className={INPUT_CLS}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    value={relayCourse}
                    onChange={(e) => setRelayCourse(e.target.value)}
                    placeholder={`Course (e.g. IPE ${isFreshers ? "101" : "401"})`}
                    className={INPUT_CLS}
                  />
                  <input
                    value={relayLecturer}
                    onChange={(e) => setRelayLecturer(e.target.value)}
                    placeholder="Lecturer name"
                    className={INPUT_CLS}
                  />
                </div>
                <textarea
                  value={relayContent}
                  onChange={(e) => setRelayContent(e.target.value)}
                  placeholder="Content / Instructions *"
                  rows={4}
                  className={`${INPUT_CLS} resize-none`}
                />
                <button
                  onClick={createRelayPost}
                  disabled={!relayTitle.trim() || !relayContent.trim() || formLoading}
                  className={BTN_PRIMARY_CLS}
                >
                  {formLoading ? "Posting…" : "Post Update"}
                </button>
              </div>
            )}

            {relayPosts.length === 0 ? (
              <div className="bg-white border-2 border-[#070707] p-10 text-center text-sm text-black/55">
                No class updates posted yet.
              </div>
            ) : (
              <div className="space-y-3">
                {relayPosts.map((post) => (
                  <article
                    key={post.id}
                    className="bg-white border-2 border-[#070707] p-5"
                    style={{
                      borderTopWidth: 4,
                      borderTopColor: post.isPinned ? SIGNAL.sunny : SIGNAL.teal,
                    }}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          {post.isPinned && (
                            <span
                              className="font-mono text-[10px] font-bold uppercase px-2 py-0.5"
                              style={{ backgroundColor: SIGNAL.sunny, color: SIGNAL.obsidian }}
                            >
                              Pinned
                            </span>
                          )}
                          <h4 className="font-display font-bold text-base text-[#070707]">
                            {post.title}
                          </h4>
                        </div>
                        {(post.course || post.lecturerName) && (
                          <p
                            className="font-mono text-[11px] font-bold uppercase"
                            style={{ color: SIGNAL.teal }}
                          >
                            {[post.course, post.lecturerName].filter(Boolean).join(" · ")}
                          </p>
                        )}
                        <p className="text-sm text-black/80 whitespace-pre-wrap leading-relaxed">
                          {post.content}
                        </p>
                        <p className="font-mono text-[10px] uppercase text-black/50 pt-1">
                          By {post.createdByName} · {timeAgo(post.createdAt)}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        {canPinRelay && (
                          <button
                            onClick={() => togglePinRelay(post.id, post.isPinned)}
                            className="font-mono text-[10px] font-bold uppercase px-2 py-1 border border-[#070707] hover:bg-[#E0B434] transition-colors"
                          >
                            {post.isPinned ? "Unpin" : "Pin"}
                          </button>
                        )}
                        {canManageRelay && (
                          <button
                            onClick={() => deleteRelay(post.id)}
                            className="font-mono text-[10px] font-bold uppercase text-[#F02B42] hover:underline"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── ANNOUNCEMENTS ──────────────────────────────────── */}
        {tab === "announcements" && (
          <div className="space-y-4">
            {canAnnounce ? (
              <>
                <div className="flex justify-end">
                  <button
                    onClick={() => setShowAnnounceForm((v) => !v)}
                    className={showAnnounceForm ? BTN_SECONDARY_CLS : BTN_PRIMARY_CLS}
                  >
                    {showAnnounceForm ? "Cancel" : "+ New Announcement"}
                  </button>
                </div>

                {showAnnounceForm ? (
                  <div className="bg-white border-2 border-[#070707] border-t-4 border-t-[#F02B42] p-5 sm:p-6 space-y-4">
                    <div
                      className="border-2 border-[#070707] px-4 py-2.5 text-xs font-mono font-bold uppercase"
                      style={{ backgroundColor: `${SIGNAL.teal}22`, color: SIGNAL.obsidian }}
                    >
                      Targets {displayLevel} students only · Sends instant notification
                    </div>
                    <input
                      value={annTitle}
                      onChange={(e) => setAnnTitle(e.target.value)}
                      placeholder="Announcement title *"
                      className={INPUT_CLS}
                    />
                    <textarea
                      value={annContent}
                      onChange={(e) => setAnnContent(e.target.value)}
                      placeholder="Announcement message *"
                      rows={5}
                      className={`${INPUT_CLS} resize-none`}
                    />
                    <div className="flex flex-wrap items-center gap-3">
                      <select
                        value={annPriority}
                        onChange={(e) => setAnnPriority(e.target.value)}
                        title="Priority level"
                        className="bg-white border-2 border-[#070707] px-3.5 py-2.5 font-mono text-xs font-bold uppercase text-[#070707] focus:outline-none focus:border-[#F02B42]"
                      >
                        <option value="normal">Normal priority</option>
                        <option value="urgent">Urgent</option>
                        <option value="low">Low</option>
                      </select>
                      <button
                        onClick={createAnnouncement}
                        disabled={!annTitle.trim() || !annContent.trim() || formLoading}
                        className={BTN_PRIMARY_CLS}
                      >
                        {formLoading ? "Sending…" : `Send to ${displayLevel}`}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="bg-white border-2 border-[#070707] border-t-4 border-t-[#F02B42] p-10 text-center space-y-2">
                    <p className="font-display font-bold text-lg text-[#070707]">
                      Broadcast to {displayLevel}
                    </p>
                    <p className="text-sm text-black/60 max-w-md mx-auto">
                      Send level-scoped announcements straight to every student enrolled in{" "}
                      {displayLevel}.
                    </p>
                  </div>
                )}
              </>
            ) : (
              <div className="bg-white border-2 border-[#070707] p-10 text-center text-sm text-black/55">
                You don&apos;t have permission to send announcements.
              </div>
            )}
          </div>
        )}

        {/* ── TIMETABLE ──────────────────────────────────────── */}
        {tab === "timetable" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex border-2 border-[#070707] bg-white p-1 gap-1">
                {([1, 2] as const).map((sem) => (
                  <button
                    key={sem}
                    onClick={() => setTtViewSemester(sem)}
                    className={`px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider transition-colors ${
                      ttViewSemester === sem
                        ? "bg-[#070707] text-white"
                        : "text-black/65 hover:text-[#070707] hover:bg-[#F2F2F2]"
                    }`}
                  >
                    {sem === 1 ? "1st Sem" : "2nd Sem"}
                  </button>
                ))}
              </div>

              {canManageTimetable && (
                <button
                  onClick={() => {
                    if (showTimetableForm) {
                      setShowTimetableForm(false);
                      resetTimetableForm();
                      return;
                    }
                    resetTimetableForm();
                    setShowTimetableForm(true);
                  }}
                  className={showTimetableForm ? BTN_SECONDARY_CLS : BTN_PRIMARY_CLS}
                >
                  {showTimetableForm ? "Cancel" : "+ Add Entry"}
                </button>
              )}
            </div>

            {showTimetableForm && canManageTimetable && (
              <div className="bg-white border-2 border-[#070707] border-t-4 border-t-[#3EA898] p-5 sm:p-6 space-y-4">
                <h3 className="font-display font-bold text-lg">
                  {editingTimetableId ? "Edit Timetable Entry" : "Add Timetable Entry"}
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <input
                    value={ttCourseCode}
                    onChange={(e) => setTtCourseCode(e.target.value)}
                    placeholder={`Course code (e.g. IPE ${isFreshers ? "101" : "401"})`}
                    className={INPUT_CLS}
                  />
                  <input
                    value={ttCourseTitle}
                    onChange={(e) => setTtCourseTitle(e.target.value)}
                    placeholder="Course title"
                    className={INPUT_CLS}
                  />
                  <select
                    value={ttSemester}
                    onChange={(e) => setTtSemester(Number(e.target.value) === 2 ? 2 : 1)}
                    title="Semester"
                    className={INPUT_CLS}
                  >
                    <option value={1}>1st Semester</option>
                    <option value={2}>2nd Semester</option>
                  </select>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                  <select
                    value={ttDay}
                    onChange={(e) => setTtDay(e.target.value)}
                    title="Class day"
                    className={INPUT_CLS}
                  >
                    {[
                      "Monday",
                      "Tuesday",
                      "Wednesday",
                      "Thursday",
                      "Friday",
                      "Saturday",
                      "Sunday",
                    ].map((day) => (
                      <option key={day} value={day}>
                        {day}
                      </option>
                    ))}
                  </select>
                  <input
                    type="time"
                    title="Start time"
                    value={ttStartTime}
                    onChange={(e) => setTtStartTime(e.target.value)}
                    className={INPUT_CLS}
                  />
                  <input
                    type="time"
                    title="End time"
                    value={ttEndTime}
                    onChange={(e) => setTtEndTime(e.target.value)}
                    className={INPUT_CLS}
                  />
                  <select
                    value={ttType}
                    onChange={(e) => setTtType(e.target.value)}
                    title="Class type"
                    className={INPUT_CLS}
                  >
                    <option value="lecture">Lecture</option>
                    <option value="practical">Practical</option>
                    <option value="tutorial">Tutorial</option>
                  </select>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <input
                    value={ttVenue}
                    onChange={(e) => setTtVenue(e.target.value)}
                    placeholder="Venue"
                    className={INPUT_CLS}
                  />
                  <input
                    value={ttLecturer}
                    onChange={(e) => setTtLecturer(e.target.value)}
                    placeholder="Lecturer"
                    className={INPUT_CLS}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    onClick={saveTimetableEntry}
                    disabled={
                      savingTimetable ||
                      !ttCourseCode.trim() ||
                      !ttCourseTitle.trim() ||
                      !ttVenue.trim()
                    }
                    className={`${BTN_PRIMARY_CLS} ${editingTimetableId ? "nd-tactile-join-left" : ""}`}
                  >
                    {savingTimetable
                      ? "Saving…"
                      : editingTimetableId
                        ? "Update Entry"
                        : "Create Entry"}
                  </button>
                  {editingTimetableId && (
                    <button
                      onClick={() => {
                        resetTimetableForm();
                        setShowTimetableForm(false);
                      }}
                      className={`${BTN_SECONDARY_CLS} nd-tactile-join-right`}
                    >
                      Cancel edit
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="bg-white border-2 border-[#070707] overflow-hidden">
              {semesterTimetable.length === 0 ? (
                <div className="p-10 text-center text-sm text-black/55">
                  No timetable entries for {ttViewSemester === 1 ? "1st" : "2nd"} Semester (
                  {displayLevel}).
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-[#070707] text-white font-mono text-[11px] uppercase tracking-wider">
                        <th className="text-left px-4 py-3 font-bold">Day</th>
                        <th className="text-left px-4 py-3 font-bold">Time</th>
                        <th className="text-left px-4 py-3 font-bold">Course</th>
                        <th className="text-left px-4 py-3 font-bold">Lecturer</th>
                        <th className="text-left px-4 py-3 font-bold">Venue</th>
                        <th className="text-left px-4 py-3 font-bold">Type</th>
                        {canManageTimetable && (
                          <th className="text-right px-4 py-3 font-bold">Actions</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/10">
                      {semesterTimetable.map((entry) => {
                        const badge = entryTypeBadge(entry.type);
                        return (
                          <tr key={entry.id} className="hover:bg-[#F2F2F2]/70 transition-colors">
                            <td className="px-4 py-3 font-display font-bold text-[#070707] whitespace-nowrap">
                              {entry.dayOfWeek}
                            </td>
                            <td className="px-4 py-3 font-mono text-xs text-black/70 whitespace-nowrap">
                              {entry.startTime} – {entry.endTime}
                            </td>
                            <td className="px-4 py-3">
                              <span className="font-display font-bold text-[#070707]">
                                {entry.courseCode}
                              </span>
                              {entry.courseTitle && (
                                <span className="text-black/60 ml-1.5 text-xs">
                                  ({entry.courseTitle})
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-black/70">{entry.lecturer || "—"}</td>
                            <td className="px-4 py-3 text-black/70">{entry.venue || "—"}</td>
                            <td className="px-4 py-3">
                              <span
                                className="inline-block font-mono text-[10px] font-bold uppercase px-2 py-0.5"
                                style={{ backgroundColor: badge.bg, color: badge.color }}
                              >
                                {entry.type}
                              </span>
                            </td>
                            {canManageTimetable && (
                              <td className="px-4 py-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-3 font-mono text-[10px] font-bold uppercase">
                                  <button
                                    onClick={() => startEditTimetable(entry)}
                                    className="hover:text-[#3EA898]"
                                  >
                                    Edit
                                  </button>
                                  <button
                                    onClick={() => deleteTimetableEntry(entry.id)}
                                    className="text-[#F02B42] hover:underline"
                                  >
                                    Delete
                                  </button>
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* ─── PAYMENT COMPLIANCE MODAL ──────────────────────────── */}
      <Modal
        isOpen={complianceModalOpen}
        onClose={() => {
          setComplianceModalOpen(false);
          setPaymentCompliance(null);
        }}
        title={paymentCompliance?.payment?.title || "Payment Compliance"}
        size="xl"
      >
        {complianceLoading || !paymentCompliance ? (
          <div className="py-10 flex items-center justify-center gap-3">
            <GearSpinner size={18} className="text-[#070707]" label="Loading compliance" />
            <span className="font-mono text-xs uppercase">Loading compliance details…</span>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap gap-2">
              <span
                className="font-mono text-[11px] font-bold uppercase px-2.5 py-1"
                style={{ backgroundColor: SIGNAL.teal, color: SIGNAL.obsidian }}
              >
                Paid {paymentCompliance.payment.paid}
              </span>
              <span
                className="font-mono text-[11px] font-bold uppercase px-2.5 py-1 text-white"
                style={{ backgroundColor: SIGNAL.crimson }}
              >
                Unpaid {paymentCompliance.payment.unpaid}
              </span>
              <span
                className="font-mono text-[11px] font-bold uppercase px-2.5 py-1"
                style={{
                  backgroundColor: complianceBarColor(paymentCompliance.payment.percentage),
                  color: paymentCompliance.payment.percentage < 40 ? "#FFFFFF" : SIGNAL.obsidian,
                }}
              >
                {paymentCompliance.payment.percentage}% Compliance
              </span>
            </div>

            <div className="flex flex-wrap gap-1">
              <button
                onClick={exportUnpaidComplianceCSV}
                disabled={exportingUnpaid}
                className={`${BTN_SECONDARY_CLS} nd-tactile-join-left`}
              >
                {exportingUnpaid ? "Exporting…" : "Export Unpaid CSV"}
              </button>
              <button
                onClick={exportUnpaidCompliancePDF}
                disabled={exportingUnpaidPdf}
                className={`${BTN_SECONDARY_CLS} nd-tactile-join-mid`}
              >
                {exportingUnpaidPdf ? "Exporting…" : "Export Unpaid PDF"}
              </button>
              <button
                onClick={sendUnpaidReminders}
                disabled={remindingUnpaid || paymentCompliance.unpaidStudents.length === 0}
                className={`${BTN_PRIMARY_CLS} nd-tactile-join-right`}
              >
                {remindingUnpaid ? "Sending…" : "Remind Unpaid"}
              </button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <div className="inline-flex border-2 border-[#070707] p-1 gap-1 w-fit">
                <button
                  onClick={() => setComplianceTab("unpaid")}
                  className={`px-3 py-1.5 font-mono text-[11px] font-bold uppercase ${
                    complianceTab === "unpaid" ? "bg-[#F02B42] text-white" : "text-black/65"
                  }`}
                >
                  Unpaid ({paymentCompliance.unpaidStudents.length})
                </button>
                <button
                  onClick={() => setComplianceTab("paid")}
                  className={`px-3 py-1.5 font-mono text-[11px] font-bold uppercase ${
                    complianceTab === "paid" ? "bg-[#3EA898] text-[#070707]" : "text-black/65"
                  }`}
                >
                  Paid ({paymentCompliance.paidStudents.length})
                </button>
              </div>
              <input
                value={complianceSearch}
                onChange={(e) => setComplianceSearch(e.target.value)}
                placeholder="Filter students…"
                className={`${INPUT_CLS} flex-1`}
              />
            </div>

            <div className="max-h-72 overflow-y-auto border-2 border-[#070707] divide-y divide-black/10">
              {filteredComplianceStudents.length === 0 ? (
                <p className="p-6 text-center text-sm text-black/55">
                  {complianceTab === "paid" ? "No matching paid students." : "All students have paid."}
                </p>
              ) : (
                filteredComplianceStudents.map((student) => (
                  <button
                    key={student.id}
                    onClick={() => openStudentModal(student.id)}
                    className="w-full text-left px-4 py-3 hover:bg-[#F2F2F2] transition-colors flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-display font-bold text-sm text-[#070707] truncate">
                        {student.firstName} {student.lastName}
                      </p>
                      <p className="font-mono text-[11px] text-black/55 truncate">
                        {student.matricNumber || "No matric"} · {student.email}
                      </p>
                    </div>
                    <span className="font-mono text-[10px] font-bold uppercase text-black/50 shrink-0">
                      Profile →
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* ─── STUDENT DETAIL MODAL ──────────────────────────────── */}
      <Modal
        isOpen={studentModalOpen}
        onClose={() => {
          setStudentModalOpen(false);
          setSelectedStudent(null);
        }}
        title={
          selectedStudent
            ? `${selectedStudent.firstName} ${selectedStudent.lastName}`
            : "Student Details"
        }
        size="lg"
      >
        {studentLoading || !selectedStudent ? (
          <div className="py-10 flex items-center justify-center gap-3">
            <GearSpinner size={18} className="text-[#070707]" label="Loading student" />
            <span className="font-mono text-xs uppercase">Loading student details…</span>
          </div>
        ) : (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { label: "Email", value: selectedStudent.email },
                { label: "Institutional Email", value: selectedStudent.institutionalEmail },
                { label: "Matric Number", value: selectedStudent.matricNumber },
                { label: "Phone", value: selectedStudent.phone },
                {
                  label: "Gender",
                  value: selectedStudent.gender
                    ? selectedStudent.gender === "male"
                      ? "Male"
                      : "Female"
                    : undefined,
                },
                { label: "Level", value: selectedStudent.currentLevel || selectedStudent.level },
                { label: "Department", value: selectedStudent.department },
                {
                  label: "Admission Year",
                  value: selectedStudent.admissionYear ? String(selectedStudent.admissionYear) : undefined,
                },
                { label: "Role", value: selectedStudent.role || "student" },
                { label: "Joined", value: formatDate(selectedStudent.createdAt) },
                { label: "Last Login", value: formatDate(selectedStudent.lastLogin) },
              ].map((item) => (
                <div key={item.label} className="bg-[#F2F2F2] border border-[#070707]/25 p-3">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-black/50">
                    {item.label}
                  </p>
                  <p className="font-bold text-[#070707] break-all mt-0.5">
                    {item.value || "—"}
                  </p>
                </div>
              ))}
            </div>
            <div className="bg-[#F2F2F2] border border-[#070707]/25 p-3">
              <p className="font-mono text-[10px] uppercase tracking-wider text-black/50">Bio</p>
              <p className="text-[#070707] whitespace-pre-wrap mt-0.5">
                {selectedStudent.bio || "No bio provided."}
              </p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
