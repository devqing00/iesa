"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Image from "next/image";
import { useAuth } from "@/context/AuthContext";
import { usePermissions } from "@/context/PermissionsContext";
import { getApiUrl } from "@/lib/api";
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
import { StickyPortalTabs } from "@/components/student/StickyPortalTabs";
import {
  TACTILE_DARK,
  TACTILE_LIGHT,
  TACTILE_LIME,
  TACTILE_TEAL,
  TACTILE_LAVENDER,
  TACTILE_CRIMSON,
} from "@/components/student/StudentPrimitives";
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
} from "recharts";

/* ─── Types ──────────────────────────────────────────────── */

interface HeadedUnit {
  unitSlug: string;
  unitLabel: string;
  isCustom: boolean;
}

interface Member {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  gender?: "male" | "female" | null;
  matricNumber?: string;
  level?: string;
  subTeam?: string | null;
  phone?: string;
  profilePhotoURL?: string;
  profilePictureUrl?: string;
  joinedAt?: string;
}

interface Notice {
  id: string;
  title: string;
  content: string;
  isPinned: boolean;
  createdByName: string;
  createdAt: string;
}

interface Task {
  id: string;
  title: string;
  description: string;
  assignedTo?: string;
  assignedToName: string;
  dueDate?: string;
  priority: string;
  status: string;
  createdByName: string;
  createdAt: string;
}

interface TeamApplicationItem {
  id: string;
  userName: string;
  userEmail: string;
  userLevel?: string | null;
  userGender?: "male" | "female" | null;
  team: string;
  teamLabel: string;
  motivation: string;
  skills?: string | null;
  subTeam?: string | null;
  status: "pending" | "accepted" | "rejected" | "revoked";
  feedback?: string | null;
  rejectionTag?: "warning" | "take_note" | "other" | null;
  createdAt: string;
}

interface MemberStat {
  userId: string;
  name: string;
  profilePhotoURL?: string;
  profilePictureUrl?: string;
  totalTasks: number;
  doneTasks: number;
  completionRate: number;
}

interface UnitAnalytics {
  unitSlug: string;
  unitLabel: string;
  memberCount: number;
  taskStats: {
    total: number;
    pending: number;
    in_progress: number;
    done: number;
    completionRate: number;
  };
  priorityBreakdown: Record<string, number>;
  overdueCount: number;
  noticeStats: { total: number; pinned: number };
  memberStats: MemberStat[];
}

type Tab = "overview" | "members" | "applications" | "noticeboard" | "tasks" | "analytics" | "announce";

/* ─── Signal Palette & Constants ─────────────────────────── */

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
  { key: "members", label: "Members" },
  { key: "applications", label: "Applications" },
  { key: "noticeboard", label: "Notices" },
  { key: "tasks", label: "Tasks" },
  { key: "analytics", label: "Analytics" },
  { key: "announce", label: "Announce" },
];

const INPUT_CLS =
  "w-full bg-white border-2 border-[#070707] px-3.5 py-2.5 text-sm font-medium text-[#070707] placeholder:text-black/40 focus:outline-none focus:border-[#F02B42] transition-colors";

const BTN_PRIMARY_CLS = `${TACTILE_DARK} px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-wider disabled:opacity-40 disabled:cursor-not-allowed disabled:pointer-events-none`;
const BTN_SECONDARY_CLS = `${TACTILE_LIGHT} px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-wider disabled:opacity-40 disabled:cursor-not-allowed disabled:pointer-events-none`;

const PRIORITY_BADGE: Record<string, { bg: string; color: string }> = {
  low: { bg: "#E5E5E5", color: SIGNAL.obsidian },
  normal: { bg: SIGNAL.teal, color: SIGNAL.obsidian },
  high: { bg: SIGNAL.sunny, color: SIGNAL.obsidian },
  urgent: { bg: SIGNAL.crimson, color: "#FFFFFF" },
};

const STATUS_META: Record<string, { dot: string; label: string }> = {
  pending: { dot: "#737373", label: "Pending" },
  in_progress: { dot: SIGNAL.sunny, label: "In Progress" },
  done: { dot: SIGNAL.lime, label: "Done" },
};

const APP_BADGE: Record<string, { bg: string; color: string }> = {
  pending: { bg: SIGNAL.sunny, color: SIGNAL.obsidian },
  accepted: { bg: SIGNAL.lime, color: SIGNAL.obsidian },
  rejected: { bg: SIGNAL.crimson, color: "#FFFFFF" },
  revoked: { bg: "#E5E5E5", color: SIGNAL.obsidian },
};

/* ─── Helpers ────────────────────────────────────────────── */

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

function csvEscape(value: string | number | null | undefined): string {
  const raw = String(value ?? "");
  return /[",\n]/.test(raw) ? `"${raw.replace(/"/g, '""')}"` : raw;
}

function escapeHtml(value: string | number | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function completionColor(rate: number): string {
  if (rate >= 75) return SIGNAL.lime;
  if (rate >= 45) return SIGNAL.sunny;
  return SIGNAL.crimson;
}

/* ═══════════════════════════════════════════════════════════
   Component
   ═══════════════════════════════════════════════════════════ */

export function TeamHeadPortal() {
  const { getAccessToken } = useAuth();
  const { hasPermission } = usePermissions();

  const [tab, setTab] = useState<Tab>("overview");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [headedUnits, setHeadedUnits] = useState<HeadedUnit[]>([]);
  const [activeUnit, setActiveUnit] = useState<HeadedUnit | null>(null);

  const [members, setMembers] = useState<Member[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [applications, setApplications] = useState<TeamApplicationItem[]>([]);
  const [appLoading, setAppLoading] = useState(false);
  const [appStatusFilter, setAppStatusFilter] = useState<string>("pending");
  const [memberSearch, setMemberSearch] = useState("");
  const [memberView, setMemberView] = useState<"cards" | "table">("cards");
  const [taskFilter, setTaskFilter] = useState<string>("");

  const [reviewTarget, setReviewTarget] = useState<TeamApplicationItem | null>(null);
  const [rejectFeedback, setRejectFeedback] = useState("");
  const [rejectTag, setRejectTag] = useState<"warning" | "take_note" | "other">("warning");
  const [submittingReject, setSubmittingReject] = useState(false);

  const [analytics, setAnalytics] = useState<UnitAnalytics | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);

  const [showNoticeForm, setShowNoticeForm] = useState(false);
  const [showTaskForm, setShowTaskForm] = useState(false);
  const [formLoading, setFormLoading] = useState(false);

  // Notice form
  const [nTitle, setNTitle] = useState("");
  const [nContent, setNContent] = useState("");
  const [nPinned, setNPinned] = useState(false);

  // Task form
  const [tTitle, setTTitle] = useState("");
  const [tDesc, setTDesc] = useState("");
  const [tAssignee, setTAssignee] = useState("");
  const [tDue, setTDue] = useState("");
  const [tPriority, setTPriority] = useState("normal");

  // Announce form
  const [annTitle, setAnnTitle] = useState("");
  const [annContent, setAnnContent] = useState("");
  const [annPriority, setAnnPriority] = useState("normal");

  const activeUnitRef = useRef<string | null>(null);
  useEffect(() => {
    activeUnitRef.current = activeUnit?.unitSlug ?? null;
  }, [activeUnit?.unitSlug]);

  const apiFetch = useCallback(
    async (path: string, options?: RequestInit) => {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/team-head${path}`), {
        ...options,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...(options?.headers || {}),
        },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || `API error ${res.status}`);
      }
      return res.json();
    },
    [getAccessToken],
  );

  const loadMembers = useCallback(
    async (slug: string) => {
      const data = await apiFetch(`/${slug}/members`);
      if (activeUnitRef.current === slug) setMembers(Array.isArray(data?.members) ? data.members : []);
    },
    [apiFetch],
  );

  const loadNotices = useCallback(
    async (slug: string) => {
      const data = await apiFetch(`/${slug}/noticeboard`);
      if (activeUnitRef.current === slug) setNotices(Array.isArray(data?.posts) ? data.posts : []);
    },
    [apiFetch],
  );

  const loadTasks = useCallback(
    async (slug: string) => {
      const qp = taskFilter ? `?status=${encodeURIComponent(taskFilter)}` : "";
      const data = await apiFetch(`/${slug}/tasks${qp}`);
      if (activeUnitRef.current === slug) setTasks(Array.isArray(data?.tasks) ? data.tasks : []);
    },
    [apiFetch, taskFilter],
  );

  const loadAnalytics = useCallback(
    async (slug: string) => {
      setAnalyticsLoading(true);
      try {
        const data = await apiFetch(`/${slug}/analytics`);
        if (activeUnitRef.current === slug) setAnalytics(data);
      } catch {
        // non-critical
      } finally {
        if (activeUnitRef.current === slug) setAnalyticsLoading(false);
      }
    },
    [apiFetch],
  );

  const loadApplications = useCallback(
    async (slug: string) => {
      setAppLoading(true);
      try {
        const token = await getAccessToken();
        const query = new URLSearchParams({ unit: slug, limit: "100" });
        if (appStatusFilter && appStatusFilter !== "all") {
          query.set("status", appStatusFilter);
        }
        const res = await fetch(getApiUrl(`/api/v1/team-applications/?${query.toString()}`), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) throw new Error("Failed to load applications");
        const data = await res.json();
        if (activeUnitRef.current === slug) {
          setApplications(Array.isArray(data?.items) ? data.items : []);
        }
      } catch {
        toast.error("Failed to load applications");
      } finally {
        if (activeUnitRef.current === slug) setAppLoading(false);
      }
    },
    [appStatusFilter, getAccessToken],
  );

  useEffect(() => {
    let active = true;
    async function init() {
      setLoading(true);
      setError(null);
      try {
        const units: HeadedUnit[] = await apiFetch("/my-teams");
        if (!active) return;
        setHeadedUnits(Array.isArray(units) ? units : []);
        if (Array.isArray(units) && units.length > 0) setActiveUnit(units[0]);
      } catch (e: unknown) {
        if (active) setError(e instanceof Error ? e.message : "Failed to load");
      } finally {
        if (active) setLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [apiFetch]);

  useEffect(() => {
    if (!activeUnit || loading) return;
    const slug = activeUnit.unitSlug;
    if (tab === "overview" || tab === "members") void loadMembers(slug).catch(() => {});
    if (tab === "applications") void loadApplications(slug).catch(() => {});
    if (tab === "overview" || tab === "noticeboard") void loadNotices(slug).catch(() => {});
    if (tab === "overview" || tab === "tasks") void loadTasks(slug).catch(() => {});
    if (tab === "analytics") void loadAnalytics(slug).catch(() => {});
  }, [activeUnit, loading, tab, loadMembers, loadApplications, loadNotices, loadTasks, loadAnalytics]);

  useEffect(() => {
    if (!activeUnit || tab !== "tasks") return;
    void loadTasks(activeUnit.unitSlug).catch(() => {});
  }, [activeUnit, tab, taskFilter, loadTasks]);

  useEffect(() => {
    if (!activeUnit || tab !== "applications") return;
    void loadApplications(activeUnit.unitSlug).catch(() => {});
  }, [activeUnit, tab, appStatusFilter, loadApplications]);

  /* Actions */
  async function createNotice() {
    if (!activeUnit || !nTitle.trim() || !nContent.trim()) return;
    setFormLoading(true);
    try {
      await apiFetch(`/${activeUnit.unitSlug}/noticeboard`, {
        method: "POST",
        body: JSON.stringify({ title: nTitle.trim(), content: nContent.trim(), isPinned: nPinned }),
      });
      setNTitle("");
      setNContent("");
      setNPinned(false);
      setShowNoticeForm(false);
      await loadNotices(activeUnit.unitSlug);
      toast.success("Notice posted");
    } catch {
      toast.error("Failed to create notice");
    } finally {
      setFormLoading(false);
    }
  }

  async function deleteNotice(id: string) {
    if (!activeUnit) return;
    try {
      await apiFetch(`/${activeUnit.unitSlug}/noticeboard/${id}`, { method: "DELETE" });
      await loadNotices(activeUnit.unitSlug);
      toast.success("Notice removed");
    } catch {
      toast.error("Failed to remove notice");
    }
  }

  async function togglePinNotice(id: string, currentPinned: boolean) {
    if (!activeUnit) return;
    try {
      await apiFetch(`/${activeUnit.unitSlug}/noticeboard/${id}`, {
        method: "PUT",
        body: JSON.stringify({ isPinned: !currentPinned }),
      });
      await loadNotices(activeUnit.unitSlug);
    } catch {
      toast.error("Failed to update pin");
    }
  }

  async function createTask() {
    if (!activeUnit || !tTitle.trim()) return;
    setFormLoading(true);
    try {
      await apiFetch(`/${activeUnit.unitSlug}/tasks`, {
        method: "POST",
        body: JSON.stringify({
          title: tTitle.trim(),
          description: tDesc.trim(),
          assignedTo: tAssignee || null,
          dueDate: tDue || null,
          priority: tPriority,
        }),
      });
      setTTitle("");
      setTDesc("");
      setTAssignee("");
      setTDue("");
      setTPriority("normal");
      setShowTaskForm(false);
      await loadTasks(activeUnit.unitSlug);
      toast.success("Task created");
    } catch {
      toast.error("Failed to create task");
    } finally {
      setFormLoading(false);
    }
  }

  async function updateTaskStatus(taskId: string, status: string) {
    if (!activeUnit) return;
    try {
      await apiFetch(`/${activeUnit.unitSlug}/tasks/${taskId}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      await loadTasks(activeUnit.unitSlug);
      toast.success("Status updated");
    } catch {
      toast.error("Failed to update task");
    }
  }

  async function deleteTask(id: string) {
    if (!activeUnit) return;
    try {
      await apiFetch(`/${activeUnit.unitSlug}/tasks/${id}`, { method: "DELETE" });
      await loadTasks(activeUnit.unitSlug);
      toast.success("Task deleted");
    } catch {
      toast.error("Failed to delete task");
    }
  }

  async function sendAnnouncement() {
    if (!activeUnit || !annTitle.trim() || !annContent.trim()) return;
    setFormLoading(true);
    try {
      const data = await apiFetch(`/${activeUnit.unitSlug}/announce`, {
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
      toast.success(data.message || "Announcement sent");
    } catch {
      toast.error("Failed to send announcement");
    } finally {
      setFormLoading(false);
    }
  }

  async function reviewApplication(
    applicationId: string,
    status: "accepted" | "rejected",
    options?: { feedback?: string; rejectionTag?: "warning" | "take_note" | "other" },
  ) {
    if (!activeUnit) return;
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/team-applications/${applicationId}/review`), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status, ...(options || {}) }),
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        throw new Error(payload?.detail || "Review failed");
      }
      toast.success(`Application ${status}`);
      await loadApplications(activeUnit.unitSlug);
      if (status === "accepted") await loadMembers(activeUnit.unitSlug);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not review application");
    }
  }

  function exportMembersCsv(rows: Member[]) {
    if (!activeUnit) return;
    const headers = ["Name", "Email", "Gender", "Matric Number", "Level", "Sub-team", "Phone", "Joined At"];
    const lines = rows.map((m) => [
      `${m.firstName} ${m.lastName}`,
      m.email,
      m.gender || "",
      m.matricNumber || "",
      m.level || "",
      m.subTeam || "",
      m.phone || "",
      m.joinedAt ? formatDate(m.joinedAt) : "",
    ]);
    const csv = [headers, ...lines].map((line) => line.map(csvEscape).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${activeUnit.unitSlug}-members.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Members CSV exported");
  }

  function exportMembersPdf(rows: Member[]) {
    if (!activeUnit) return;
    const popup = window.open("", "_blank", "width=1000,height=700");
    if (!popup) {
      toast.error("Allow pop-ups to print PDF");
      return;
    }
    const htmlRows = rows
      .map(
        (m) => `
        <tr>
          <td>${escapeHtml(`${m.firstName} ${m.lastName}`)}</td>
          <td>${escapeHtml(m.email)}</td>
          <td>${escapeHtml(m.gender || "-")}</td>
          <td>${escapeHtml(m.matricNumber || "-")}</td>
          <td>${escapeHtml(m.level || "-")}</td>
          <td>${escapeHtml(m.subTeam || "-")}</td>
          <td>${escapeHtml(m.phone || "-")}</td>
          <td>${escapeHtml(m.joinedAt ? formatDate(m.joinedAt) : "-")}</td>
        </tr>`,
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
          <meta name="description" content="${escapeHtml(activeUnit.unitLabel)} Members Roster" />
          <meta name="keywords" content="IESAUI, University of Ibadan, Unit Roster, ${escapeHtml(activeUnit.unitLabel)}" />
          <title>${escapeHtml(activeUnit.unitLabel)} Members — iesaui®</title>
          <style>
            * { box-sizing: border-box; border-radius: 0; }
            body { position: relative; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin: 0; padding: 24px; color: #070707; background: #fff; }
            .wm { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; z-index: 0; }
            .wm img { width: 320px; height: 320px; opacity: 0.075; transform: rotate(-8deg); }
            .head, table, .foot { position: relative; z-index: 1; }
            .head { background: #070707; color: #fff; padding: 16px 20px; border-top: 5px solid #F02B42; display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
            .brand { font-size: 18px; font-weight: 800; letter-spacing: -0.04em; }
            .kicker { font-family: 'Courier New', monospace; font-size: 9px; letter-spacing: 0.14em; text-transform: uppercase; color: #E0B434; }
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
              <div class="kicker">iesaui® // Unit Roster</div>
              <h1>${escapeHtml(activeUnit.unitLabel)} Members</h1>
            </div>
            <div class="meta"><div class="brand">iesaui®</div>Exported ${escapeHtml(new Date().toLocaleString("en-NG"))}</div>
          </div>
          <table>
            <thead>
              <tr><th>Name</th><th>Email</th><th>Gender</th><th>Matric</th><th>Level</th><th>Sub-team</th><th>Phone</th><th>Joined</th></tr>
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

  const canViewMembers = hasPermission("team_head:view_members");
  const canManageNoticeboard = hasPermission("team_head:manage_noticeboard");
  const canManageTasks = hasPermission("team_head:manage_tasks");
  const canAnnounce = hasPermission("team_head:announce");

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        `${m.firstName} ${m.lastName}`.toLowerCase().includes(q) ||
        (m.matricNumber || "").toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q),
    );
  }, [members, memberSearch]);

  const activeTaskCount = useMemo(
    () => tasks.filter((t) => t.status !== "done").length,
    [tasks],
  );

  const pendingAppCount = useMemo(
    () => applications.filter((a) => a.status === "pending").length,
    [applications],
  );

  /* Guard states */
  if (!canViewMembers && !loading) {
    return (
      <div className="min-h-[70vh] bg-[#F2F2F2] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border-2 border-[#070707] border-t-4 border-t-[#F02B42] p-8 space-y-2">
          <span className="inline-block px-2 py-0.5 bg-[#F02B42] text-white font-mono text-[10px] font-bold uppercase">
            Restricted
          </span>
          <h2 className="font-display font-bold text-2xl">Access Denied</h2>
          <p className="text-sm text-black/65">You need a Team Head role to access this page.</p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-[70vh] bg-[#F2F2F2] flex flex-col items-center justify-center gap-4 p-6">
        <GearSpinner size={68} className="text-[#070707]" accentColor="#3EA898" label="Loading team portal" />
        <span className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-black/60">
          Loading Team Head Portal…
        </span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-[70vh] bg-[#F2F2F2] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border-2 border-[#070707] border-t-4 border-t-[#F02B42] p-8 space-y-2">
          <span className="inline-block px-2 py-0.5 bg-[#F02B42] text-white font-mono text-[10px] font-bold uppercase">
            Error
          </span>
          <h2 className="font-display font-bold text-2xl">Could not load portal</h2>
          <p className="text-sm text-black/65">{error}</p>
        </div>
      </div>
    );
  }

  if (headedUnits.length === 0) {
    return (
      <div className="min-h-[70vh] bg-[#F2F2F2] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border-2 border-[#070707] border-t-4 border-t-[#E0B434] p-8 space-y-2">
          <h2 className="font-display font-bold text-2xl">No Teams Assigned</h2>
          <p className="text-sm text-black/65">You don&apos;t head any teams in this session.</p>
        </div>
      </div>
    );
  }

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
                Team Head Console
              </span>

              <TextReveal
                as="h1"
                trigger="onAppear"
                duration={140}
                pause={0}
                delay={0}
                text={`${activeUnit?.unitLabel || "Team"}.`}
                revealColor="#3EA898"
                revealColor2="#FFFFFF"
                beforeColor="rgba(255,255,255,0.14)"
                afterColor="#FFFFFF"
                className="font-display font-normal tracking-[-0.035em] text-3xl sm:text-5xl lg:text-6xl leading-[1.05] text-white max-w-full break-words"
              />

              <p className="text-sm sm:text-base text-white/65 max-w-lg leading-relaxed">
                Manage members, review applicants, assign tasks, post notices, and broadcast team updates.
              </p>

              <StickyPortalTabs tabs={TABS} activeTab={tab} onChange={setTab} />
            </div>
          </div>

          {/* Grounded unit switcher bar (only if heading > 1 unit) */}
          {headedUnits.length > 1 && (
            <div className="relative z-10 w-full border-t border-white/15 bg-black/60 backdrop-blur-sm">
              <div className="mx-auto w-full max-w-[1440px] px-4 sm:px-8 lg:px-10 py-2.5 flex items-center justify-center sm:justify-between gap-3">
                <span className="hidden sm:inline font-mono text-[10px] uppercase tracking-[0.16em] text-white/45">
                  Active Unit
                </span>
                <select
                  value={activeUnit?.unitSlug || ""}
                  onChange={(e) => {
                    const u = headedUnits.find((h) => h.unitSlug === e.target.value) || null;
                    setActiveUnit(u);
                  }}
                  aria-label="Select team"
                  className="bg-[#070707] border border-white/30 px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase text-white focus:outline-none focus:border-[#F02B42]"
                >
                  {headedUnits.map((u) => (
                    <option key={u.unitSlug} value={u.unitSlug}>
                      {u.unitLabel}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </section>

        {/* Full-width 4-tile signal strip */}
        <div className="w-full grid grid-cols-2 lg:grid-cols-4 border-b-2 border-[#070707]">
          <button
            onClick={() => setTab("members")}
            style={{ backgroundColor: SIGNAL.teal, color: SIGNAL.obsidian }}
            className="text-left px-5 sm:px-7 py-5 sm:py-6 border-r border-b lg:border-b-0 border-[#070707]/25 hover:brightness-95 transition-all"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-75">
              Members
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {members.length}
            </p>
          </button>

          <button
            onClick={() => setTab("noticeboard")}
            style={{ backgroundColor: SIGNAL.lavender, color: "#FFFFFF" }}
            className="text-left px-5 sm:px-7 py-5 sm:py-6 lg:border-r border-b lg:border-b-0 border-[#070707]/25 hover:brightness-95 transition-all"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-85">
              Notices
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {notices.length}
            </p>
          </button>

          <button
            onClick={() => setTab("tasks")}
            style={{ backgroundColor: SIGNAL.sunny, color: SIGNAL.obsidian }}
            className="text-left px-5 sm:px-7 py-5 sm:py-6 border-r border-[#070707]/25 hover:brightness-95 transition-all"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-75">
              Active Tasks
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {activeTaskCount}
            </p>
          </button>

          <button
            onClick={() => setTab("applications")}
            style={{ backgroundColor: SIGNAL.crimson, color: "#FFFFFF" }}
            className="text-left px-5 sm:px-7 py-5 sm:py-6 hover:brightness-95 transition-all"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-85">
              Pending Apps
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {pendingAppCount}
            </p>
          </button>
        </div>
      </div>

      {/* ═══ MAIN WORKSPACE ═══ */}
      <main className="mx-auto w-full max-w-7xl min-h-[75vh] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
        {/* ── OVERVIEW ── */}
        {tab === "overview" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border-2 border-[#070707] border-t-4 border-t-[#8E74D1] p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-black/10">
                <h2 className="font-display font-bold text-lg">Latest Notices</h2>
                <button
                  onClick={() => setTab("noticeboard")}
                  className="font-mono text-[11px] font-bold uppercase hover:text-[#F02B42]"
                >
                  View all →
                </button>
              </div>
              {notices.length === 0 ? (
                <p className="py-6 text-sm text-black/55">No notices posted yet.</p>
              ) : (
                <div className="divide-y divide-black/10">
                  {notices.slice(0, 4).map((n) => (
                    <div key={n.id} className="py-3 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          {n.isPinned && (
                            <span
                              className="font-mono text-[9px] font-bold uppercase px-1.5 py-0.5"
                              style={{ backgroundColor: SIGNAL.sunny, color: SIGNAL.obsidian }}
                            >
                              Pinned
                            </span>
                          )}
                          <p className="font-display font-bold text-sm truncate">{n.title}</p>
                        </div>
                        <p className="text-xs text-black/60 truncate mt-0.5">{n.content}</p>
                      </div>
                      <span className="font-mono text-[10px] uppercase text-black/45 shrink-0">
                        {timeAgo(n.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="bg-white border-2 border-[#070707] border-t-4 border-t-[#E0B434] p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-black/10">
                <h2 className="font-display font-bold text-lg">Active Tasks</h2>
                <button
                  onClick={() => setTab("tasks")}
                  className="font-mono text-[11px] font-bold uppercase hover:text-[#F02B42]"
                >
                  View all →
                </button>
              </div>
              {tasks.filter((t) => t.status !== "done").length === 0 ? (
                <p className="py-6 text-sm text-black/55">No active tasks right now.</p>
              ) : (
                <div className="divide-y divide-black/10">
                  {tasks
                    .filter((t) => t.status !== "done")
                    .slice(0, 5)
                    .map((t) => {
                      const prio = PRIORITY_BADGE[t.priority] || PRIORITY_BADGE.normal;
                      return (
                        <div key={t.id} className="py-3 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-display font-bold text-sm truncate">{t.title}</p>
                            <p className="font-mono text-[10px] uppercase text-black/50 mt-0.5">
                              {t.assignedToName} · {t.dueDate ? formatDate(t.dueDate) : "No due date"}
                            </p>
                          </div>
                          <span
                            className="shrink-0 font-mono text-[9px] font-bold uppercase px-2 py-0.5"
                            style={{ backgroundColor: prio.bg, color: prio.color }}
                          >
                            {t.priority}
                          </span>
                        </div>
                      );
                    })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* ── MEMBERS ── */}
        {tab === "members" && (
          <div className="space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-stretch gap-1">
              <div className="nd-tactile nd-tactile-light nd-tactile-static nd-tactile-join-left flex-1 flex items-center px-3.5 py-2 focus-within:border-[#F02B42]">
                <input
                  type="text"
                  placeholder="Search by name, email, or matric…"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  className="w-full bg-transparent text-sm font-medium text-[#070707] placeholder:text-black/40 focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap sm:flex-nowrap items-stretch gap-1">
                <div className="nd-tactile nd-tactile-light nd-tactile-static nd-tactile-join-mid inline-flex items-center p-1 gap-1">
                  {(["cards", "table"] as const).map((v) => (
                    <button
                      key={v}
                      onClick={() => setMemberView(v)}
                      className={`px-3 py-1.5 font-mono text-[10px] font-bold uppercase transition-colors ${
                        memberView === v ? "bg-[#070707] text-white" : "text-black/60 hover:text-[#070707]"
                      }`}
                    >
                      {v}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => exportMembersCsv(filteredMembers)}
                  className={`${BTN_SECONDARY_CLS} nd-tactile-join-mid`}
                >
                  Export CSV
                </button>
                <button
                  onClick={() => exportMembersPdf(filteredMembers)}
                  className={`${BTN_PRIMARY_CLS} nd-tactile-join-right`}
                >
                  Export PDF
                </button>
              </div>
            </div>

            {filteredMembers.length === 0 ? (
              <div className="bg-white border-2 border-[#070707] p-10 text-center text-sm text-black/55">
                {members.length === 0 ? "No members yet." : "No members match your search."}
              </div>
            ) : memberView === "cards" ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredMembers.map((m) => {
                  const avatarUrl = resolveProfileImageUrl(m);
                  const fullName = `${m.firstName} ${m.lastName}`.trim();
                  return (
                    <article
                      key={m.id}
                      className="bg-white border-2 border-[#070707] border-t-4 border-t-[#3EA898] p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="flex items-start gap-3.5">
                        <div
                          className="w-12 h-12 border-2 border-[#070707] flex items-center justify-center font-mono text-xs font-bold shrink-0 overflow-hidden"
                          style={{ backgroundColor: SIGNAL.lime, color: SIGNAL.obsidian }}
                        >
                          {avatarUrl ? (
                            <Image src={avatarUrl} alt={fullName} width={48} height={48} className="w-full h-full object-cover" />
                          ) : (
                            `${m.firstName?.[0] || ""}${m.lastName?.[0] || ""}`.toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="font-display font-bold text-base truncate">{fullName}</p>
                          <p className="text-xs text-black/60 truncate">{m.email}</p>
                          <p className="font-mono text-[10px] uppercase text-black/50">
                            {[m.level, m.gender, m.matricNumber].filter(Boolean).join(" · ")}
                          </p>
                          {m.subTeam && (
                            <span
                              className="inline-block font-mono text-[9px] font-bold uppercase px-1.5 py-0.5 mt-1"
                              style={{ backgroundColor: SIGNAL.sunny, color: SIGNAL.obsidian }}
                            >
                              {m.subTeam}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="pt-3 border-t border-black/10 flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] uppercase text-black/45">
                          {m.joinedAt ? `Joined ${formatDate(m.joinedAt)}` : ""}
                        </span>
                        <button
                          type="button"
                          onClick={() => openChatDock({ userId: m.id, userName: fullName })}
                          className={`${TACTILE_LAVENDER} px-3 py-1.5 font-mono text-[10px] font-bold uppercase`}
                        >
                          Message
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="bg-white border-2 border-[#070707] overflow-x-auto">
                <table className="min-w-full text-xs">
                  <thead className="bg-[#070707] text-white font-mono uppercase">
                    <tr>
                      <th className="px-4 py-3 text-left">Name</th>
                      <th className="px-4 py-3 text-left">Email</th>
                      <th className="px-4 py-3 text-left">Gender</th>
                      <th className="px-4 py-3 text-left">Matric</th>
                      <th className="px-4 py-3 text-left">Level</th>
                      <th className="px-4 py-3 text-left">Sub-team</th>
                      <th className="px-4 py-3 text-left">Phone</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/10">
                    {filteredMembers.map((m) => (
                      <tr key={m.id} className="hover:bg-[#F2F2F2]/70">
                        <td className="px-4 py-3 font-bold whitespace-nowrap">{m.firstName} {m.lastName}</td>
                        <td className="px-4 py-3 text-black/70 break-all">{m.email}</td>
                        <td className="px-4 py-3 text-black/70 capitalize">{m.gender || "—"}</td>
                        <td className="px-4 py-3 font-mono text-black/70 whitespace-nowrap">{m.matricNumber || "—"}</td>
                        <td className="px-4 py-3 text-black/70">{m.level || "—"}</td>
                        <td className="px-4 py-3 text-black/70">{m.subTeam || "—"}</td>
                        <td className="px-4 py-3 font-mono text-black/70 whitespace-nowrap">{m.phone || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ── APPLICATIONS ── */}
        {tab === "applications" && (
          <div className="space-y-4">
            <div className="inline-flex border-2 border-[#070707] bg-white p-1 gap-1 flex-wrap">
              {(["pending", "accepted", "rejected", "all"] as const).map((key) => (
                <button
                  key={key}
                  onClick={() => setAppStatusFilter(key)}
                  className={`px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase ${
                    appStatusFilter === key ? "bg-[#070707] text-white" : "text-black/65"
                  }`}
                >
                  {key}
                </button>
              ))}
            </div>

            {appLoading ? (
              <div className="bg-white border-2 border-[#070707] py-12 flex items-center justify-center gap-3">
                <GearSpinner size={18} className="text-[#070707]" label="Loading applications" />
                <span className="font-mono text-xs uppercase">Loading applications…</span>
              </div>
            ) : applications.length === 0 ? (
              <div className="bg-white border-2 border-[#070707] p-10 text-center text-sm text-black/55">
                No applications found for this filter.
              </div>
            ) : (
              <div className="space-y-3">
                {applications.map((app) => {
                  const badge = APP_BADGE[app.status] || APP_BADGE.revoked;
                  return (
                    <article
                      key={app.id}
                      className="bg-white border-2 border-[#070707] p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                      style={{ borderTopWidth: 4, borderTopColor: badge.bg }}
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-display font-bold text-lg">{app.userName}</h4>
                          <span
                            className="font-mono text-[10px] font-bold uppercase px-2 py-0.5"
                            style={{ backgroundColor: badge.bg, color: badge.color }}
                          >
                            {app.status}
                          </span>
                          {app.userLevel && (
                            <span className="font-mono text-[10px] font-bold uppercase px-2 py-0.5 bg-[#F2F2F2] border border-[#070707]/20">
                              {app.userLevel}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-black/60">{app.userEmail}</p>
                        {app.subTeam && (
                          <p className="font-mono text-[10px] uppercase text-black/70">
                            Sub-team: <strong>{app.subTeam}</strong>
                          </p>
                        )}
                        <p className="text-sm text-black/80 whitespace-pre-line leading-relaxed pt-1">
                          {app.motivation}
                        </p>
                        {app.skills && (
                          <p className="text-xs text-black/65">
                            <strong>Skills:</strong> {app.skills}
                          </p>
                        )}
                        {app.feedback && app.status !== "pending" && (
                          <p className="text-xs bg-[#F2F2F2] border-l-4 border-[#070707] p-2.5 italic mt-2">
                            {app.feedback}
                          </p>
                        )}
                        <p className="font-mono text-[10px] uppercase text-black/45 pt-1">
                          Applied {timeAgo(app.createdAt)}
                        </p>
                      </div>

                      {app.status === "pending" && (
                        <div className="flex gap-1 shrink-0">
                          <button
                            onClick={() => void reviewApplication(app.id, "accepted")}
                            className={`${TACTILE_LIME} nd-tactile-join-left px-4 py-2 font-mono text-[11px] font-bold uppercase`}
                          >
                            Accept
                          </button>
                          <button
                            onClick={() => {
                              setReviewTarget(app);
                              setRejectFeedback("");
                              setRejectTag("warning");
                            }}
                            className={`${TACTILE_CRIMSON} nd-tactile-join-right px-4 py-2 font-mono text-[11px] font-bold uppercase`}
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── NOTICEBOARD ── */}
        {tab === "noticeboard" && (
          <div className="space-y-4">
            {canManageNoticeboard && (
              <div className="flex justify-end">
                <button
                  onClick={() => setShowNoticeForm((p) => !p)}
                  className={showNoticeForm ? BTN_SECONDARY_CLS : BTN_PRIMARY_CLS}
                >
                  {showNoticeForm ? "Cancel" : "+ New Notice"}
                </button>
              </div>
            )}

            {showNoticeForm && (
              <div className="bg-white border-2 border-[#070707] border-t-4 border-t-[#8E74D1] p-5 sm:p-6 space-y-4">
                <h3 className="font-display font-bold text-lg">Post Notice</h3>
                <input
                  type="text"
                  placeholder="Title *"
                  value={nTitle}
                  onChange={(e) => setNTitle(e.target.value)}
                  className={INPUT_CLS}
                />
                <textarea
                  placeholder="Notice content *"
                  value={nContent}
                  onChange={(e) => setNContent(e.target.value)}
                  rows={4}
                  className={`${INPUT_CLS} resize-none`}
                />
                <button
                  type="button"
                  role="switch"
                  aria-checked={nPinned}
                  onClick={() => setNPinned((v) => !v)}
                  className="inline-flex items-center gap-3 font-mono text-[11px] font-bold uppercase"
                >
                  <span
                    className="relative w-10 h-5 border-2 border-[#070707] transition-colors flex items-center"
                    style={{ backgroundColor: nPinned ? SIGNAL.sunny : "#E5E5E5" }}
                  >
                    <span
                      className="block w-3 h-3 bg-[#070707] transition-transform"
                      style={{ transform: nPinned ? "translateX(20px)" : "translateX(2px)" }}
                    />
                  </span>
                  Pin to top
                </button>
                <div>
                  <button
                    onClick={() => void createNotice()}
                    disabled={formLoading || !nTitle.trim() || !nContent.trim()}
                    className={BTN_PRIMARY_CLS}
                  >
                    {formLoading ? "Posting…" : "Post Notice"}
                  </button>
                </div>
              </div>
            )}

            {notices.length === 0 ? (
              <div className="bg-white border-2 border-[#070707] p-10 text-center text-sm text-black/55">
                No notices yet.
              </div>
            ) : (
              <div className="space-y-3">
                {notices.map((n) => (
                  <article
                    key={n.id}
                    className="bg-white border-2 border-[#070707] p-5 flex items-start justify-between gap-4"
                    style={{
                      borderTopWidth: 4,
                      borderTopColor: n.isPinned ? SIGNAL.sunny : SIGNAL.lavender,
                    }}
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {n.isPinned && (
                          <span
                            className="font-mono text-[9px] font-bold uppercase px-2 py-0.5"
                            style={{ backgroundColor: SIGNAL.sunny, color: SIGNAL.obsidian }}
                          >
                            Pinned
                          </span>
                        )}
                        <h4 className="font-display font-bold text-base">{n.title}</h4>
                      </div>
                      <p className="text-sm text-black/75 whitespace-pre-line leading-relaxed">{n.content}</p>
                      <p className="font-mono text-[10px] uppercase text-black/45">
                        {n.createdByName} · {timeAgo(n.createdAt)}
                      </p>
                    </div>
                    {canManageNoticeboard && (
                      <div className="flex flex-col items-end gap-1.5 shrink-0 font-mono text-[10px] font-bold uppercase">
                        <button
                          onClick={() => void togglePinNotice(n.id, n.isPinned)}
                          className="px-2 py-1 border border-[#070707] hover:bg-[#E0B434]"
                        >
                          {n.isPinned ? "Unpin" : "Pin"}
                        </button>
                        <button
                          onClick={() => void deleteNotice(n.id)}
                          className="text-[#F02B42] hover:underline"
                        >
                          Delete
                        </button>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── TASKS ── */}
        {tab === "tasks" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex border-2 border-[#070707] bg-white p-1 gap-1 flex-wrap">
                {[
                  { key: "", label: "All" },
                  { key: "pending", label: "Pending" },
                  { key: "in_progress", label: "In Progress" },
                  { key: "done", label: "Done" },
                ].map((f) => (
                  <button
                    key={f.key}
                    onClick={() => setTaskFilter(f.key)}
                    className={`px-3 py-1.5 font-mono text-[11px] font-bold uppercase ${
                      taskFilter === f.key ? "bg-[#070707] text-white" : "text-black/65"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              {canManageTasks && (
                <button
                  onClick={() => setShowTaskForm((p) => !p)}
                  className={showTaskForm ? BTN_SECONDARY_CLS : BTN_PRIMARY_CLS}
                >
                  {showTaskForm ? "Cancel" : "+ New Task"}
                </button>
              )}
            </div>

            {showTaskForm && (
              <div className="bg-white border-2 border-[#070707] border-t-4 border-t-[#E0B434] p-5 sm:p-6 space-y-4">
                <h3 className="font-display font-bold text-lg">Create Task</h3>
                <input
                  type="text"
                  placeholder="Task title *"
                  value={tTitle}
                  onChange={(e) => setTTitle(e.target.value)}
                  className={INPUT_CLS}
                />
                <textarea
                  placeholder="Description (optional)"
                  value={tDesc}
                  onChange={(e) => setTDesc(e.target.value)}
                  rows={3}
                  className={`${INPUT_CLS} resize-none`}
                />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="font-mono text-[10px] font-bold uppercase text-black/55 block mb-1">
                      Assign To
                    </label>
                    <select
                      value={tAssignee}
                      onChange={(e) => setTAssignee(e.target.value)}
                      aria-label="Assign to member"
                      className={INPUT_CLS}
                    >
                      <option value="">Everyone</option>
                      {members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.firstName} {m.lastName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="font-mono text-[10px] font-bold uppercase text-black/55 block mb-1">
                      Due Date
                    </label>
                    <input
                      type="date"
                      value={tDue}
                      onChange={(e) => setTDue(e.target.value)}
                      aria-label="Due date"
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className="font-mono text-[10px] font-bold uppercase text-black/55 block mb-1">
                      Priority
                    </label>
                    <select
                      value={tPriority}
                      onChange={(e) => setTPriority(e.target.value)}
                      aria-label="Task priority"
                      className={INPUT_CLS}
                    >
                      <option value="low">Low</option>
                      <option value="normal">Normal</option>
                      <option value="high">High</option>
                      <option value="urgent">Urgent</option>
                    </select>
                  </div>
                </div>
                <button
                  onClick={() => void createTask()}
                  disabled={formLoading || !tTitle.trim()}
                  className={BTN_PRIMARY_CLS}
                >
                  {formLoading ? "Creating…" : "Create Task"}
                </button>
              </div>
            )}

            {tasks.length === 0 ? (
              <div className="bg-white border-2 border-[#070707] p-10 text-center text-sm text-black/55">
                No tasks found.
              </div>
            ) : (
              <div className="space-y-3">
                {tasks.map((t) => {
                  const s = STATUS_META[t.status] || STATUS_META.pending;
                  const prio = PRIORITY_BADGE[t.priority] || PRIORITY_BADGE.normal;
                  return (
                    <article
                      key={t.id}
                      className="bg-white border-2 border-[#070707] border-t-4 border-t-[#E0B434] p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase px-2 py-0.5 bg-[#F2F2F2]">
                            <span className="w-2 h-2 inline-block" style={{ backgroundColor: s.dot }} />
                            {s.label}
                          </span>
                          <span
                            className="font-mono text-[10px] font-bold uppercase px-2 py-0.5"
                            style={{ backgroundColor: prio.bg, color: prio.color }}
                          >
                            {t.priority}
                          </span>
                        </div>
                        <h4 className="font-display font-bold text-base">{t.title}</h4>
                        {t.description && <p className="text-sm text-black/70">{t.description}</p>}
                        <p className="font-mono text-[10px] uppercase text-black/50">
                          {t.assignedToName} · {t.dueDate ? `Due ${formatDate(t.dueDate)}` : "No due date"} · {timeAgo(t.createdAt)}
                        </p>
                        {t.assignedTo && (
                          <button
                            type="button"
                            onClick={() => openChatDock({ userId: t.assignedTo!, userName: t.assignedToName })}
                            className={`${TACTILE_TEAL} mt-2 px-3 py-1.5 font-mono text-[10px] font-bold uppercase`}
                          >
                            Message Assignee
                          </button>
                        )}
                      </div>

                      {canManageTasks && (
                        <div className="flex sm:flex-col items-center sm:items-end gap-2 shrink-0">
                          <select
                            value={t.status}
                            onChange={(e) => void updateTaskStatus(t.id, e.target.value)}
                            aria-label="Change task status"
                            className="bg-white border-2 border-[#070707] px-3 py-1.5 font-mono text-[10px] font-bold uppercase"
                          >
                            <option value="pending">Pending</option>
                            <option value="in_progress">In Progress</option>
                            <option value="done">Done</option>
                          </select>
                          <button
                            onClick={() => void deleteTask(t.id)}
                            className="font-mono text-[10px] font-bold uppercase text-[#F02B42] hover:underline"
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── ANALYTICS (RECHARTS) ── */}
        {tab === "analytics" && (
          analyticsLoading && !analytics ? (
            <div className="bg-white border-2 border-[#070707] py-14 flex items-center justify-center gap-3">
              <GearSpinner size={18} className="text-[#070707]" label="Loading analytics" />
              <span className="font-mono text-xs uppercase">Loading analytics…</span>
            </div>
          ) : !analytics ? (
            <div className="bg-white border-2 border-[#070707] p-10 text-center text-sm text-black/55">
              No analytics available yet.
            </div>
          ) : (
            (() => {
              const statusData = [
                { name: "Done", value: analytics.taskStats.done, color: SIGNAL.lime },
                { name: "In Progress", value: analytics.taskStats.in_progress, color: SIGNAL.sunny },
                { name: "Pending", value: analytics.taskStats.pending, color: SIGNAL.lavender },
              ];
              const priorityData = Object.entries(analytics.priorityBreakdown).map(([k, v]) => ({
                name: k.toUpperCase(),
                count: Number(v) || 0,
                color: PRIORITY_BADGE[k]?.bg || SIGNAL.teal,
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
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    {[
                      { label: "Members", val: analytics.memberCount, accent: SIGNAL.teal },
                      { label: "Total Tasks", val: analytics.taskStats.total, accent: SIGNAL.lime },
                      { label: "Completion", val: `${analytics.taskStats.completionRate.toFixed(0)}%`, accent: SIGNAL.sunny },
                      { label: "Overdue", val: analytics.overdueCount, accent: SIGNAL.crimson },
                    ].map((s) => (
                      <div
                        key={s.label}
                        className="bg-white border-2 border-[#070707] p-5"
                        style={{ borderTopWidth: 4, borderTopColor: s.accent }}
                      >
                        <p className="font-mono text-[10px] font-bold uppercase text-black/50">{s.label}</p>
                        <p className="font-display font-bold text-3xl mt-1">{s.val}</p>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    <section className="bg-white border-2 border-[#070707] border-t-4 border-t-[#84CC3D] p-5 sm:p-6 space-y-4">
                      <h3 className="font-display font-bold text-lg">Task Status Breakdown</h3>
                      {analytics.taskStats.total > 0 ? (
                        <div className="h-56 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                              <Pie
                                data={statusData}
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
                                {statusData.map((d) => (
                                  <Cell key={d.name} fill={d.color} />
                                ))}
                              </Pie>
                              <Tooltip contentStyle={tooltipStyle} itemStyle={{ color: "#FFFFFF" }} />
                            </PieChart>
                          </ResponsiveContainer>
                        </div>
                      ) : (
                        <div className="h-56 flex items-center justify-center bg-[#F2F2F2] font-mono text-xs uppercase text-black/45">
                          No tasks yet
                        </div>
                      )}
                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-black/10">
                        {statusData.map((d) => (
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
                      <h3 className="font-display font-bold text-lg">Priority Distribution</h3>
                      {priorityData.length > 0 ? (
                        <div className="h-56 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={priorityData} margin={{ top: 10, right: 12, left: -20, bottom: 0 }}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#E5E5E5" vertical={false} />
                              <XAxis dataKey="name" tick={{ fill: "#070707", fontSize: 11, fontWeight: 700 }} axisLine={{ stroke: "#070707", strokeWidth: 2 }} tickLine={false} />
                              <YAxis allowDecimals={false} tick={{ fill: "#525252", fontSize: 11 }} axisLine={false} tickLine={false} />
                              <Tooltip contentStyle={tooltipStyle} itemStyle={{ color: "#FFFFFF" }} />
                              <Bar dataKey="count" stroke="#070707" strokeWidth={2}>
                                {priorityData.map((d) => (
                                  <Cell key={d.name} fill={d.color} />
                                ))}
                              </Bar>
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      ) : (
                        <div className="h-56 flex items-center justify-center bg-[#F2F2F2] font-mono text-xs uppercase text-black/45">
                          No priority data yet
                        </div>
                      )}
                      <div className="flex items-center justify-between pt-2 border-t border-black/10 font-mono text-[11px] uppercase">
                        <span className="text-black/55">Notices</span>
                        <span className="font-bold">
                          {analytics.noticeStats.total} ({analytics.noticeStats.pinned} pinned)
                        </span>
                      </div>
                    </section>
                  </div>

                  {analytics.memberStats.length > 0 && (
                    <section className="bg-white border-2 border-[#070707] border-t-4 border-t-[#8E74D1] p-5 sm:p-6 space-y-4">
                      <h3 className="font-display font-bold text-lg">Member Activity</h3>
                      <div className="space-y-3">
                        {analytics.memberStats.map((ms, idx) => (
                          <div key={ms.userId} className="flex items-center gap-3">
                            <span className="font-mono text-xs font-bold text-black/45 w-6 text-center">{idx + 1}</span>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2 text-sm mb-1">
                                <span className="font-bold truncate">{ms.name}</span>
                                <span className="font-mono text-[11px] text-black/60 shrink-0">
                                  {ms.doneTasks}/{ms.totalTasks} ({ms.completionRate.toFixed(0)}%)
                                </span>
                              </div>
                              <div className="h-2.5 bg-[#F2F2F2] border border-[#070707] overflow-hidden">
                                <div
                                  className="h-full transition-all"
                                  style={{
                                    width: `${Math.max(0, Math.min(100, ms.completionRate))}%`,
                                    backgroundColor: completionColor(ms.completionRate),
                                  }}
                                />
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              );
            })()
          )
        )}

        {/* ── ANNOUNCE ── */}
        {tab === "announce" && canAnnounce && (
          <section className="max-w-2xl bg-white border-2 border-[#070707] border-t-4 border-t-[#F02B42] p-5 sm:p-6 space-y-4">
            <h3 className="font-display font-bold text-xl">
              Announce to {activeUnit?.unitLabel}
            </h3>
            <p className="text-sm text-black/60">
              Notifies all {members.length} team member{members.length !== 1 ? "s" : ""} immediately.
            </p>
            <input
              type="text"
              placeholder="Announcement title *"
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              className={INPUT_CLS}
            />
            <textarea
              placeholder="Announcement message *"
              value={annContent}
              onChange={(e) => setAnnContent(e.target.value)}
              rows={5}
              className={`${INPUT_CLS} resize-none`}
            />
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={annPriority}
                onChange={(e) => setAnnPriority(e.target.value)}
                aria-label="Announcement priority"
                className="bg-white border-2 border-[#070707] px-3.5 py-2.5 font-mono text-xs font-bold uppercase"
              >
                <option value="normal">Normal priority</option>
                <option value="urgent">Urgent</option>
                <option value="low">Low</option>
              </select>
              <button
                onClick={() => void sendAnnouncement()}
                disabled={formLoading || !annTitle.trim() || !annContent.trim()}
                className={BTN_PRIMARY_CLS}
              >
                {formLoading ? "Sending…" : "Send Announcement"}
              </button>
            </div>
          </section>
        )}
      </main>

      {/* ─── REJECT APPLICATION MODAL ─── */}
      <Modal
        isOpen={!!reviewTarget}
        onClose={() => setReviewTarget(null)}
        title="Reject Application"
        size="md"
      >
        <div className="space-y-4">
          <p className="text-sm text-black/65">
            Share feedback for <strong>{reviewTarget?.userName}</strong> so they know what to improve before re-applying.
          </p>
          <div>
            <label className="font-mono text-[10px] font-bold uppercase text-black/55 block mb-1">
              Tag
            </label>
            <select
              value={rejectTag}
              onChange={(e) => setRejectTag(e.target.value as "warning" | "take_note" | "other")}
              title="Rejection tag"
              className={INPUT_CLS}
            >
              <option value="warning">Warning</option>
              <option value="take_note">Take Note</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div>
            <label className="font-mono text-[10px] font-bold uppercase text-black/55 block mb-1">
              Feedback *
            </label>
            <textarea
              value={rejectFeedback}
              onChange={(e) => setRejectFeedback(e.target.value)}
              rows={4}
              className={`${INPUT_CLS} resize-none`}
              placeholder="Explain what to improve…"
            />
          </div>
          <div className="flex gap-1 pt-2">
            <button
              onClick={() => setReviewTarget(null)}
              className={`${BTN_SECONDARY_CLS} nd-tactile-join-left flex-1`}
            >
              Cancel
            </button>
            <button
              disabled={!rejectFeedback.trim() || submittingReject}
              onClick={async () => {
                if (!reviewTarget || !rejectFeedback.trim()) return;
                setSubmittingReject(true);
                try {
                  await reviewApplication(reviewTarget.id, "rejected", {
                    feedback: rejectFeedback.trim(),
                    rejectionTag: rejectTag,
                  });
                  setReviewTarget(null);
                } finally {
                  setSubmittingReject(false);
                }
              }}
              className={`${TACTILE_CRIMSON} nd-tactile-join-right flex-1 px-4 py-2 font-mono text-[11px] font-bold uppercase disabled:opacity-40`}
            >
              {submittingReject ? "Rejecting…" : "Reject Application"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
