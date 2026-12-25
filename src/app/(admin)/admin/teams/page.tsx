"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Image from "next/image";
import {
  ChevronDown,
  HelpCircle,
  Pencil,
  Plus,
  Search,
  Settings,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { getApiUrl } from "@/lib/api";
import { withAuth, PermissionGate } from "@/lib/withAuth";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { throwApiError, getErrorMessage } from "@/lib/adminApiError";
import { ToolHelpModal, useToolHelp } from "@/components/ui/ToolHelpModal";
import { resolveProfileImageUrl } from "@/lib/profileImage";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import {
  ADMIN_INPUT,
  ADMIN_LABEL,
  ADMIN_PANEL,
  ADMIN_SELECT,
  AdminConfirmModal,
  AdminModal,
} from "@/components/admin/AdminModal";
import {
  TACTILE_CRIMSON,
  TACTILE_GHOST,
  TACTILE_SNOW,
} from "@/components/student/StudentPrimitives";

/* ── Types ────────────────────────────────────── */

interface UnitMember {
  id: string;
  roleId: string;
  firstName: string;
  lastName: string;
  email: string;
  gender?: "male" | "female" | null;
  matricNumber?: string;
  level?: string;
  profilePhotoURL?: string;
  profilePictureUrl?: string;
  joinedAt?: string;
}

interface UnitHead {
  id?: string;
  userId?: string;
  firstName: string;
  lastName: string;
  email: string;
  gender?: "male" | "female" | null;
  matricNumber?: string;
  profilePhotoURL?: string;
  profilePictureUrl?: string;
}

interface UnitOverview {
  team: string;
  teamLabel: string;
  head: UnitHead | null;
  members: UnitMember[];
  memberCount: number;
  maxMembers: number;
  isOpen: boolean;
  pendingApplications: number;
}

interface UnitConfig {
  id: string;
  slug: string;
  label: string;
  description: string;
  colorKey: string;
  memberPermissions?: string[];
  head: UnitHead | null;
  isStatic: boolean;
}

interface Application {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  userLevel?: string;
  userGender?: "male" | "female" | null;
  team: string;
  teamLabel: string;
  motivation: string;
  skills?: string;
  status: string;
  feedback?: string;
  reviewerName?: string;
  createdAt: string;
  reviewedAt?: string;
}

interface UserSearchResult {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  gender?: "male" | "female" | null;
  profilePhotoURL?: string;
  profilePictureUrl?: string;
  matricNumber?: string;
  level?: string;
  role: string;
}

interface UnitNotice {
  id: string;
  title: string;
  content: string;
  isPinned: boolean;
  authorName?: string;
  createdAt: string;
}

interface UnitTask {
  id: string;
  title: string;
  description?: string;
  status: "pending" | "in_progress" | "done";
  priority: "low" | "normal" | "high" | "urgent";
  assignedTo?: string;
  dueDate?: string;
  createdByName?: string;
  createdAt: string;
}

interface UnitTaskSummary {
  total: number;
  pending: number;
  in_progress: number;
  done: number;
  completionRate: number;
}

interface UnitContent {
  unitSlug: string;
  teamLabel: string;
  noticeboard: UnitNotice[];
  tasks: UnitTask[];
  taskSummary: UnitTaskSummary;
}

/* ─── Helpers ──────────────────────────────────── */

const COLOR_OPTIONS = [
  { key: "lime", label: "Lime", hex: "#84CC3D" },
  { key: "lavender", label: "Lavender", hex: "#8E74D1" },
  { key: "coral", label: "Crimson", hex: "#F02B42" },
  { key: "teal", label: "Teal", hex: "#3EA898" },
  { key: "sunny", label: "Sunny", hex: "#E0B434" },
  { key: "slate", label: "Slate", hex: "#A1A1AA" },
];

const MEMBER_PERMISSION_OPTIONS = [
  { key: "announcement:view", label: "View Announcements" },
  { key: "event:view", label: "View Events" },
  { key: "resource:view", label: "View Resources" },
  { key: "timetable:view", label: "View Timetable" },
  { key: "press:access", label: "Access Press" },
];

const DEFAULT_MEMBER_PERMISSIONS = ["announcement:view", "event:view"];

const TEAM_ACCENT_HEX: Record<string, string> = {
  press: "#F02B42",
  ics: "#8E74D1",
  academic: "#E0B434",
  industrial_visit: "#3EA898",
  conference: "#E0B434",
  logistics: "#84CC3D",
  welfare: "#3EA898",
  alumni_relations: "#8E74D1",
  dinner_award: "#F02B42",
  lime: "#84CC3D",
  lavender: "#8E74D1",
  coral: "#F02B42",
  teal: "#3EA898",
  sunny: "#E0B434",
  slate: "#A1A1AA",
};

function getTeamHex(slug: string, colorKey?: string): string {
  return TEAM_ACCENT_HEX[slug] || (colorKey ? TEAM_ACCENT_HEX[colorKey] : "") || "#A1A1AA";
}

function formatDate(d: string) {
  return new Date(d).toLocaleDateString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

type Tab = "overview" | "applications" | "content";

/* ─── Component ────────────────────────────────── */

function TeamsPage() {
  const { getAccessToken } = useAuth();
  const { showHelp, openHelp, closeHelp } = useToolHelp("admin-teams");

  const [tab, setTab] = useState<Tab>("overview");
  const [units, setUnits] = useState<UnitOverview[]>([]);
  const [unitConfigs, setUnitConfigs] = useState<UnitConfig[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [appTotal, setAppTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [appLoading, setAppLoading] = useState(false);

  const [filterUnit, setFilterUnit] = useState("");
  const [filterStatus, setFilterStatus] = useState("pending");

  // Settings modal
  const [settingsUnit, setSettingsUnit] = useState<UnitOverview | null>(null);
  const [settingsMaxMembers, setSettingsMaxMembers] = useState(0);
  const [settingsIsOpen, setSettingsIsOpen] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);

  // Review modal
  const [reviewApp, setReviewApp] = useState<Application | null>(null);
  const [reviewStatus, setReviewStatus] = useState<"accepted" | "rejected">("accepted");
  const [reviewFeedback, setReviewFeedback] = useState("");
  const [reviewRejectionTag, setReviewRejectionTag] = useState<"warning" | "take_note" | "other">("other");
  const [reviewing, setReviewing] = useState(false);

  // Revoke confirm
  const [revokeConfirm, setRevokeConfirm] = useState<{
    isOpen: boolean;
    member: UnitMember | null;
    unit: UnitOverview | null;
  }>({ isOpen: false, member: null, unit: null });
  const [revoking, setRevoking] = useState(false);

  // Expanded unit cards
  const [expandedUnits, setExpandedUnits] = useState<Set<string>>(new Set());

  // Content tab state
  const [unitContents, setUnitContents] = useState<Record<string, UnitContent>>({});
  const [contentLoading, setContentLoading] = useState<Record<string, boolean>>({});
  const [expandedContent, setExpandedContent] = useState<Set<string>>(new Set());

  // Create unit modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({
    label: "",
    description: "",
    colorKey: "teal",
    memberPermissions: [...DEFAULT_MEMBER_PERMISSIONS],
  });
  const [creating, setCreating] = useState(false);

  // Edit unit modal
  const [editingUnit, setEditingUnit] = useState<UnitConfig | null>(null);
  const [editForm, setEditForm] = useState({
    label: "",
    description: "",
    colorKey: "teal",
    memberPermissions: [...DEFAULT_MEMBER_PERMISSIONS],
  });
  const [editSaving, setEditSaving] = useState(false);

  // Delete confirm
  const [deleteConfirmUnit, setDeleteConfirmUnit] = useState<UnitConfig | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Set Head modal
  const [setHeadUnit, setSetHeadUnit] = useState<UnitConfig | null>(null);
  const [headSearch, setHeadSearch] = useState("");
  const [headSearchResults, setHeadSearchResults] = useState<UserSearchResult[]>([]);
  const [headSearching, setHeadSearching] = useState(false);
  const [assigningHead, setAssigningHead] = useState(false);
  const [removingHead, setRemovingHead] = useState(false);
  const headSearchTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* ── Data fetching ───────────────── */

  const fetchOverview = useCallback(async () => {
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl("/api/v1/team-applications/overview"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "load teams overview");
      setUnits((await res.json()) as UnitOverview[]);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to load teams overview"));
    } finally {
      setLoading(false);
    }
  }, [getAccessToken]);

  const fetchUnitConfigs = useCallback(async () => {
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl("/api/v1/teams/"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "load team configs");
      setUnitConfigs((await res.json()) as UnitConfig[]);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to load team configurations"));
    }
  }, [getAccessToken]);

  const fetchApplications = useCallback(async () => {
    setAppLoading(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const params = new URLSearchParams();
      if (filterUnit) params.set("unit", filterUnit);
      if (filterStatus) params.set("status", filterStatus);
      params.set("limit", "50");
      const res = await fetch(getApiUrl(`/api/v1/team-applications/?${params.toString()}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "load applications");
      const data = (await res.json()) as { items?: Application[]; total?: number };
      setApplications(data.items || []);
      setAppTotal(data.total || 0);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to load applications"));
    } finally {
      setAppLoading(false);
    }
  }, [getAccessToken, filterUnit, filterStatus]);

  const fetchUnitContent = useCallback(
    async (unitSlug: string) => {
      if (unitContents[unitSlug] || contentLoading[unitSlug]) return;
      setContentLoading((prev) => ({ ...prev, [unitSlug]: true }));
      try {
        const token = await getAccessToken();
        if (!token) return;
        const res = await fetch(getApiUrl(`/api/v1/team-head/${unitSlug}/admin-content`), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          setUnitContents((prev) => ({
            ...prev,
            [unitSlug]: {
              unitSlug,
              teamLabel: unitSlug,
              noticeboard: [],
              tasks: [],
              taskSummary: {
                total: 0,
                pending: 0,
                in_progress: 0,
                done: 0,
                completionRate: 0,
              },
            },
          }));
          return;
        }
        const data = (await res.json()) as UnitContent;
        setUnitContents((prev) => ({ ...prev, [unitSlug]: data }));
      } catch {
        // silent
      } finally {
        setContentLoading((prev) => ({ ...prev, [unitSlug]: false }));
      }
    },
    [getAccessToken, unitContents, contentLoading],
  );

  useEffect(() => {
    void fetchOverview();
    void fetchUnitConfigs();
  }, [fetchOverview, fetchUnitConfigs]);

  useEffect(() => {
    if (tab === "applications") void fetchApplications();
  }, [tab, fetchApplications]);

  /* ── Mutations ──────────────────── */

  const openSettings = (unit: UnitOverview) => {
    setSettingsUnit(unit);
    setSettingsMaxMembers(unit.maxMembers);
    setSettingsIsOpen(unit.isOpen);
  };

  const saveSettings = async () => {
    if (!settingsUnit) return;
    setSavingSettings(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl(`/api/v1/team-applications/settings/${settingsUnit.team}`), {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ maxMembers: settingsMaxMembers, isOpen: settingsIsOpen }),
      });
      if (!res.ok) await throwApiError(res, "update settings");
      toast.success("Settings updated");
      setSettingsUnit(null);
      await fetchOverview();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to update settings"));
    } finally {
      setSavingSettings(false);
    }
  };

  const handleReview = async () => {
    if (!reviewApp) return;
    if (reviewStatus === "rejected" && !reviewFeedback.trim()) {
      toast.error("Provide feedback before rejecting this application");
      return;
    }
    setReviewing(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl(`/api/v1/team-applications/${reviewApp.id}/review`), {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          status: reviewStatus,
          feedback: reviewFeedback || null,
          ...(reviewStatus === "rejected" ? { rejectionTag: reviewRejectionTag } : {}),
        }),
      });
      if (!res.ok) await throwApiError(res, "review application");
      toast.success(`Application ${reviewStatus}`);
      setReviewApp(null);
      setReviewFeedback("");
      setReviewRejectionTag("other");
      await fetchApplications();
      await fetchOverview();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to review application"));
    } finally {
      setReviewing(false);
    }
  };

  const handleRevoke = async () => {
    const { member, unit } = revokeConfirm;
    if (!member || !unit) return;
    setRevoking(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const params = new URLSearchParams({
        unit: unit.team,
        status: "accepted",
        search: member.email,
        limit: "1",
      });
      const searchRes = await fetch(getApiUrl(`/api/v1/team-applications/?${params}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      const searchData = (await searchRes.json()) as { items?: { id: string }[] };
      const app = searchData.items?.[0];
      if (!app) {
        toast.error("Could not find the member's application");
        return;
      }
      const res = await fetch(getApiUrl(`/api/v1/team-applications/${app.id}/revoke`), {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "revoke membership");
      toast.success(`Removed ${member.firstName} from ${unit.teamLabel}`);
      setRevokeConfirm({ isOpen: false, member: null, unit: null });
      await fetchOverview();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to revoke membership"));
    } finally {
      setRevoking(false);
    }
  };

  const handleCreateUnit = async () => {
    if (!createForm.label.trim()) return;
    setCreating(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl("/api/v1/teams/"), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(createForm),
      });
      if (!res.ok) await throwApiError(res, "create team");
      toast.success(`Team "${createForm.label}" created`);
      setShowCreateModal(false);
      setCreateForm({
        label: "",
        description: "",
        colorKey: "teal",
        memberPermissions: [...DEFAULT_MEMBER_PERMISSIONS],
      });
      await fetchUnitConfigs();
      await fetchOverview();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to create team"));
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (config: UnitConfig) => {
    setEditingUnit(config);
    setEditForm({
      label: config.label,
      description: config.description,
      colorKey: config.colorKey,
      memberPermissions: config.memberPermissions?.length
        ? config.memberPermissions
        : [...DEFAULT_MEMBER_PERMISSIONS],
    });
  };

  const handleEditUnit = async () => {
    if (!editingUnit) return;
    setEditSaving(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl(`/api/v1/teams/${editingUnit.id}`), {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(editForm),
      });
      if (!res.ok) await throwApiError(res, "update team");
      toast.success("Team updated");
      setEditingUnit(null);
      await fetchUnitConfigs();
      await fetchOverview();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to update team"));
    } finally {
      setEditSaving(false);
    }
  };

  const handleDeleteUnit = async () => {
    if (!deleteConfirmUnit) return;
    setDeleting(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl(`/api/v1/teams/${deleteConfirmUnit.id}`), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "delete team");
      toast.success(`Team "${deleteConfirmUnit.label}" deleted`);
      setDeleteConfirmUnit(null);
      await fetchUnitConfigs();
      await fetchOverview();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to delete team"));
    } finally {
      setDeleting(false);
    }
  };

  const searchHeads = useCallback(
    async (q: string) => {
      if (q.length < 2) {
        setHeadSearchResults([]);
        return;
      }
      setHeadSearching(true);
      try {
        const token = await getAccessToken();
        if (!token) return;
        const res = await fetch(getApiUrl(`/api/v1/teams/user-search?q=${encodeURIComponent(q)}`), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) await throwApiError(res, "search users");
        setHeadSearchResults((await res.json()) as UserSearchResult[]);
      } catch (err) {
        toast.error(getErrorMessage(err, "Failed to search users"));
      } finally {
        setHeadSearching(false);
      }
    },
    [getAccessToken],
  );

  const handleHeadSearchChange = (q: string) => {
    setHeadSearch(q);
    if (headSearchTimeout.current) clearTimeout(headSearchTimeout.current);
    headSearchTimeout.current = setTimeout(() => void searchHeads(q), 350);
  };

  const handleSetHead = async (u: UserSearchResult) => {
    if (!setHeadUnit) return;
    setAssigningHead(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl(`/api/v1/teams/${setHeadUnit.id}/set-head`), {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ userId: u.id }),
      });
      if (!res.ok) await throwApiError(res, "assign head");
      toast.success(`${u.firstName} ${u.lastName} assigned as head`);
      setSetHeadUnit(null);
      setHeadSearch("");
      setHeadSearchResults([]);
      await fetchUnitConfigs();
      await fetchOverview();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to assign head"));
    } finally {
      setAssigningHead(false);
    }
  };

  const handleRemoveHead = async (config: UnitConfig) => {
    setRemovingHead(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl(`/api/v1/teams/${config.id}/head`), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "remove head");
      toast.success("Head removed");
      await fetchUnitConfigs();
      await fetchOverview();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to remove head"));
    } finally {
      setRemovingHead(false);
    }
  };

  const toggleExpanded = (unit: string) => {
    setExpandedUnits((prev) => {
      const next = new Set(prev);
      if (next.has(unit)) next.delete(unit);
      else next.add(unit);
      return next;
    });
  };

  const configMap = new Map(unitConfigs.map((c) => [c.slug, c]));
  const overviewSlugs = new Set(units.map((u) => u.team));
  const mergedUnits = [
    ...units.map((u) => ({
      slug: u.team,
      teamLabel: u.teamLabel,
      head: u.head,
      members: u.members,
      memberCount: u.memberCount,
      maxMembers: u.maxMembers,
      isOpen: u.isOpen,
      pendingApplications: u.pendingApplications,
      config: configMap.get(u.team) || null,
      isStatic: true,
    })),
    ...unitConfigs
      .filter((c) => !c.isStatic && !overviewSlugs.has(c.slug))
      .map((c) => ({
        slug: c.slug,
        teamLabel: c.label,
        head: c.head,
        members: [] as UnitMember[],
        memberCount: 0,
        maxMembers: 0,
        isOpen: true,
        pendingApplications: 0,
        config: c,
        isStatic: false,
      })),
  ];

  const totalMembers = units.reduce((s, u) => s + u.memberCount, 0);
  const totalPending = units.reduce((s, u) => s + u.pendingApplications, 0);
  const openTeams = mergedUnits.filter((u) => u.isOpen).length;

  return (
    <div className="space-y-6">
      <ToolHelpModal toolId="admin-teams" isOpen={showHelp} onClose={closeHelp} />

      <AdminPageHeader
        kicker="IESAUI® · DEPARTMENTS & UNITS"
        title="Teams & Units."
        subtitle="Manage team leads, member rosters, recruitment capacity, and incoming applications."
        action={
          <div className="flex items-center gap-[6px]">
            <PermissionGate permission="team:manage">
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className={`${TACTILE_CRIMSON} nd-tactile-join-left inline-flex items-center gap-2 px-5 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New Team</span>
              </button>
            </PermissionGate>
            <button
              type="button"
              onClick={openHelp}
              className={`${TACTILE_GHOST} nd-tactile-join-right inline-flex items-center gap-1.5 px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              <HelpCircle className="h-3.5 w-3.5" />
              <span>Guide</span>
            </button>
          </div>
        }
        metrics={[
          {
            label: "Total Teams",
            value: String(mergedUnits.length),
            sublabel: "Active committees & units",
            accentColor: "#3EA898",
          },
          {
            label: "Total Members",
            value: String(totalMembers),
            sublabel: "Assigned across teams",
            accentColor: "#84CC3D",
          },
          {
            label: "Pending Applications",
            value: String(totalPending),
            sublabel: "Awaiting review",
            accentColor: "#F02B42",
          },
          {
            label: "Open Recruitment",
            value: String(openTeams),
            sublabel: "Currently accepting applicants",
            accentColor: "#8E74D1",
          },
        ]}
      />

      {/* Sharp Tab Bar */}
      <div className="inline-flex flex-wrap border border-white/15 bg-[#121215] p-1 gap-1">
        {(
          [
            { id: "overview", label: "Overview" },
            { id: "applications", label: "Applications", count: totalPending },
            { id: "content", label: "Content" },
          ] as const
        ).map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                active ? "bg-white text-[#070707]" : "text-white/60 hover:text-white"
              }`}
            >
              <span>{item.label}</span>
              {"count" in item && item.count > 0 && (
                <span className="px-1.5 py-0.5 bg-[#F02B42] text-white text-[9.5px] tabular-nums">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className={`${ADMIN_PANEL} py-20 flex flex-col items-center justify-center gap-3`}>
          <GearSpinner size={32} tone="light" label="Loading teams" />
          <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/50">
            Loading teams &amp; units...
          </p>
        </div>
      ) : tab === "overview" ? (
        mergedUnits.length === 0 ? (
          <div className={`${ADMIN_PANEL} py-16 text-center space-y-2`}>
            <Users className="h-8 w-8 text-white/25 mx-auto" />
            <p className="font-display font-medium text-lg text-white">No teams available</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {mergedUnits.map((unit) => {
              const accent = getTeamHex(unit.slug, unit.config?.colorKey);
              const isExpanded = expandedUnits.has(unit.slug);
              const config = unit.config;

              return (
                <article
                  key={unit.slug}
                  className="bg-[#121215] border border-white/[0.1] overflow-hidden flex flex-col"
                  style={{ borderTopWidth: 2, borderTopColor: accent }}
                >
                  <div className="p-5 space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-display font-medium text-lg text-white truncate">
                          {unit.teamLabel}
                        </h3>
                        {config?.description && (
                          <p className="text-xs text-white/50 line-clamp-1 mt-0.5">
                            {config.description}
                          </p>
                        )}
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {!unit.isStatic && (
                            <span className="px-2 py-0.5 border border-white/15 bg-white/[0.05] font-mono text-[9px] uppercase text-white/70">
                              Custom
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 border font-mono text-[9px] font-bold uppercase ${
                              unit.isOpen
                                ? "border-[#3EA898]/45 bg-[#3EA898]/12 text-[#7DE2D1]"
                                : "border-[#F02B42]/45 bg-[#F02B42]/12 text-[#FF8A96]"
                            }`}
                          >
                            {unit.isOpen ? "Open" : "Closed"}
                          </span>
                          {unit.pendingApplications > 0 && (
                            <span className="px-2 py-0.5 border border-[#E0B434]/45 bg-[#E0B434]/12 font-mono text-[9px] font-bold uppercase text-[#F6D570]">
                              {unit.pendingApplications} pending
                            </span>
                          )}
                        </div>
                      </div>

                      <PermissionGate permission="team:manage">
                        <div className="flex items-center gap-1 shrink-0">
                          {config && (
                            <button
                              type="button"
                              onClick={() => openEditModal(config)}
                              title="Edit team"
                              className="h-7 w-7 border border-white/15 bg-[#0B0B0E] inline-flex items-center justify-center text-white/65 hover:border-white hover:text-white cursor-pointer"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              const ov = units.find((u) => u.team === unit.slug);
                              if (ov) openSettings(ov);
                            }}
                            title="Team settings"
                            className="h-7 w-7 border border-white/15 bg-[#0B0B0E] inline-flex items-center justify-center text-white/65 hover:border-white hover:text-white cursor-pointer"
                          >
                            <Settings className="h-3 w-3" />
                          </button>
                          {!unit.isStatic && config && (
                            <button
                              type="button"
                              onClick={() => setDeleteConfirmUnit(config)}
                              title="Delete team"
                              className="h-7 w-7 border border-white/15 bg-[#0B0B0E] inline-flex items-center justify-center text-[#F02B42]/80 hover:border-[#F02B42] hover:bg-[#F02B42]/15 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </PermissionGate>
                    </div>

                    {/* Head */}
                    <div className="p-3 bg-[#0B0B0E] border border-white/10 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.14em] text-white/45">
                          Team Lead
                        </span>
                        <PermissionGate permission="team:manage">
                          <div className="flex items-center gap-2 font-mono text-[9.5px] uppercase tracking-[0.1em]">
                            {unit.head && config && (
                              <button
                                type="button"
                                onClick={() => void handleRemoveHead(config)}
                                disabled={removingHead}
                                className="text-[#FF8A96] hover:underline cursor-pointer"
                              >
                                Remove
                              </button>
                            )}
                            {config && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSetHeadUnit(config);
                                  setHeadSearch("");
                                  setHeadSearchResults([]);
                                }}
                                className="text-[#84CC3D] hover:underline cursor-pointer inline-flex items-center gap-1"
                              >
                                <UserPlus className="h-3 w-3" />
                                <span>{unit.head ? "Change" : "Assign"}</span>
                              </button>
                            )}
                          </div>
                        </PermissionGate>
                      </div>

                      {unit.head ? (
                        <div className="flex items-center gap-2.5">
                          {resolveProfileImageUrl(unit.head) ? (
                            <Image
                              src={resolveProfileImageUrl(unit.head)!}
                              alt=""
                              width={28}
                              height={28}
                              className="h-7 w-7 object-cover border border-white/20 shrink-0"
                            />
                          ) : (
                            <div className="h-7 w-7 bg-[#16161B] border border-white/15 flex items-center justify-center font-mono text-[10px] font-bold text-white/75 shrink-0">
                              {unit.head.firstName?.[0]}
                              {unit.head.lastName?.[0]}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-white truncate">
                              {unit.head.firstName} {unit.head.lastName}
                            </p>
                            <p className="font-mono text-[9.5px] text-white/45 truncate">
                              {unit.head.email}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-white/40 italic">No head assigned</p>
                      )}
                    </div>

                    {/* Member Count */}
                    <div className="flex items-center justify-between pt-1">
                      <span className="font-mono text-[10.5px] text-white/75 tabular-nums">
                        {unit.memberCount} member{unit.memberCount === 1 ? "" : "s"}
                        {unit.maxMembers > 0 && (
                          <span className="text-white/40"> / {unit.maxMembers} max</span>
                        )}
                      </span>
                      {unit.memberCount > 0 && (
                        <button
                          type="button"
                          onClick={() => toggleExpanded(unit.slug)}
                          className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#3EA898] hover:underline cursor-pointer"
                        >
                          {isExpanded ? "Hide Roster" : "Show Roster"}
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && unit.members.length > 0 && (
                    <div
                      data-lenis-prevent
                      className="border-t border-dashed border-white/12 bg-[#0B0B0E] px-5 py-3 space-y-2 max-h-60 overflow-y-auto minimal-scroll"
                    >
                      {unit.members.map((m) => {
                        const ov = units.find((u) => u.team === unit.slug);
                        return (
                          <div key={m.id} className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              {resolveProfileImageUrl(m) ? (
                                <Image
                                  src={resolveProfileImageUrl(m)!}
                                  alt=""
                                  width={24}
                                  height={24}
                                  className="h-6 w-6 object-cover border border-white/15 shrink-0"
                                />
                              ) : (
                                <div className="h-6 w-6 bg-[#16161B] border border-white/15 flex items-center justify-center font-mono text-[9px] font-bold text-white/70 shrink-0">
                                  {m.firstName?.[0]}
                                  {m.lastName?.[0]}
                                </div>
                              )}
                              <p className="text-xs text-white/85 truncate">
                                {m.firstName} {m.lastName}
                                {m.level && (
                                  <span className="font-mono text-[10px] text-white/40 ml-1">
                                    ({m.level})
                                  </span>
                                )}
                              </p>
                            </div>
                            <PermissionGate permission="team:manage">
                              <button
                                type="button"
                                onClick={() =>
                                  ov && setRevokeConfirm({ isOpen: true, member: m, unit: ov })
                                }
                                title="Remove member"
                                className="p-1 text-white/45 hover:text-[#F02B42] transition-colors cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </PermissionGate>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )
      ) : tab === "applications" ? (
        <div className="space-y-4">
          <div className={`${ADMIN_PANEL} flex flex-wrap gap-3`}>
            <select
              value={filterUnit}
              onChange={(e) => setFilterUnit(e.target.value)}
              aria-label="Filter by team"
              className={`${ADMIN_SELECT} sm:w-56`}
            >
              <option value="">All Teams</option>
              {units.map((u) => (
                <option key={u.team} value={u.team}>
                  {u.teamLabel}
                </option>
              ))}
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              aria-label="Filter by status"
              className={`${ADMIN_SELECT} sm:w-48`}
            >
              <option value="pending">Pending</option>
              <option value="accepted">Accepted</option>
              <option value="rejected">Rejected</option>
              <option value="revoked">Revoked</option>
              <option value="">All Statuses</option>
            </select>
            <span className="ml-auto self-center font-mono text-[10px] uppercase tracking-[0.12em] text-white/45 tabular-nums">
              {appTotal} application{appTotal === 1 ? "" : "s"}
            </span>
          </div>

          {appLoading ? (
            <div className={`${ADMIN_PANEL} py-16 flex flex-col items-center justify-center gap-3`}>
              <GearSpinner size={28} tone="light" label="Loading applications" />
            </div>
          ) : applications.length === 0 ? (
            <div className={`${ADMIN_PANEL} py-14 text-center font-mono text-[11px] uppercase tracking-[0.12em] text-white/45`}>
              No applications found.
            </div>
          ) : (
            <div className="space-y-3">
              {applications.map((app) => {
                const statusClass =
                  app.status === "pending"
                    ? "border-[#E0B434]/45 bg-[#E0B434]/12 text-[#F6D570]"
                    : app.status === "accepted"
                      ? "border-[#3EA898]/45 bg-[#3EA898]/12 text-[#7DE2D1]"
                      : app.status === "rejected"
                        ? "border-[#F02B42]/45 bg-[#F02B42]/12 text-[#FF8A96]"
                        : "border-white/15 bg-white/[0.05] text-white/55";
                return (
                  <article
                    key={app.id}
                    className="bg-[#121215] border border-white/[0.1] p-5 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display font-medium text-base text-white">
                            {app.userName}
                          </h3>
                          <span
                            className={`px-2 py-0.5 border font-mono text-[9.5px] font-bold uppercase ${statusClass}`}
                          >
                            {app.status}
                          </span>
                          <span className="px-2 py-0.5 border border-white/15 bg-[#0B0B0E] font-mono text-[9.5px] text-white/75">
                            {app.teamLabel}
                          </span>
                        </div>
                        <p className="font-mono text-[10px] text-white/45">
                          {app.userEmail}
                          {app.userLevel ? ` · ${app.userLevel}` : ""}
                          {app.userGender ? ` · ${app.userGender.toUpperCase()}` : ""}
                          {` · ${formatDate(app.createdAt)}`}
                        </p>
                      </div>

                      {app.status === "pending" && (
                        <PermissionGate permission="team:review">
                          <button
                            type="button"
                            onClick={() => {
                              setReviewApp(app);
                              setReviewStatus("accepted");
                              setReviewFeedback("");
                              setReviewRejectionTag("other");
                            }}
                            className={`${TACTILE_SNOW} px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] shrink-0 cursor-pointer`}
                          >
                            Review
                          </button>
                        </PermissionGate>
                      )}
                    </div>

                    <p className="text-sm text-white/70 line-clamp-2">{app.motivation}</p>
                    {app.feedback && (
                      <p className="text-xs text-white/50 italic">
                        Feedback: {app.feedback}
                        {app.reviewerName ? ` — ${app.reviewerName}` : ""}
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/50">
            Noticeboard posts and task progress across all teams.
          </p>
          {mergedUnits.map((unit) => {
            const accent = getTeamHex(unit.slug, unit.config?.colorKey);
            const isOpen = expandedContent.has(unit.slug);
            const content = unitContents[unit.slug];
            const isLoading = contentLoading[unit.slug];

            const toggleContent = () => {
              setExpandedContent((prev) => {
                const next = new Set(prev);
                if (next.has(unit.slug)) {
                  next.delete(unit.slug);
                } else {
                  next.add(unit.slug);
                  void fetchUnitContent(unit.slug);
                }
                return next;
              });
            };

            return (
              <div
                key={unit.slug}
                className="bg-[#121215] border border-white/[0.1] overflow-hidden"
                style={{ borderLeftWidth: 3, borderLeftColor: accent }}
              >
                <button
                  type="button"
                  onClick={toggleContent}
                  aria-expanded={isOpen}
                  className="w-full flex items-center justify-between px-5 py-4 text-left hover:bg-[#1A1A20] transition-colors cursor-pointer"
                >
                  <div>
                    <p className="font-display font-medium text-base text-white">
                      {unit.teamLabel}
                    </p>
                    <p className="font-mono text-[10px] text-white/45 mt-0.5">
                      {unit.memberCount} member{unit.memberCount === 1 ? "" : "s"}
                      {content &&
                        ` · ${content.taskSummary.total} tasks · ${content.noticeboard.length} notices`}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {content && content.taskSummary.total > 0 && (
                      <span className="hidden sm:inline-block px-2 py-0.5 border border-[#3EA898]/45 bg-[#3EA898]/12 font-mono text-[9.5px] font-bold text-[#7DE2D1]">
                        {content.taskSummary.completionRate}% done
                      </span>
                    )}
                    <ChevronDown
                      className={`h-4 w-4 text-white/55 transition-transform ${
                        isOpen ? "rotate-180" : ""
                      }`}
                    />
                  </div>
                </button>

                {isOpen && (
                  <div className="border-t border-dashed border-white/12 bg-[#0B0B0E]">
                    {isLoading ? (
                      <div className="py-10 flex items-center justify-center">
                        <GearSpinner size={24} tone="light" label="Loading team content" />
                      </div>
                    ) : !content ? (
                      <div className="px-5 py-8 text-center text-xs text-white/45">
                        Could not load team content.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-white/10">
                        <div className="p-5 space-y-3">
                          <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">
                            Noticeboard ({content.noticeboard.length})
                          </p>
                          {content.noticeboard.length === 0 ? (
                            <p className="text-xs text-white/40 italic">No posts yet.</p>
                          ) : (
                            <div className="space-y-2">
                              {content.noticeboard.slice(0, 5).map((n) => (
                                <div key={n.id} className="bg-[#121215] border border-white/10 p-3">
                                  <div className="flex items-start justify-between gap-2">
                                    <p className="text-xs font-medium text-white line-clamp-1">
                                      {n.title}
                                    </p>
                                    {n.isPinned && (
                                      <span className="px-1.5 py-0.5 bg-[#E0B434]/15 border border-[#E0B434]/40 font-mono text-[8.5px] uppercase text-[#F6D570]">
                                        Pinned
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs text-white/50 line-clamp-2 mt-1">
                                    {n.content}
                                  </p>
                                  <p className="font-mono text-[9.5px] text-white/35 mt-1.5">
                                    {formatDate(n.createdAt)}
                                    {n.authorName ? ` · ${n.authorName}` : ""}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="p-5 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">
                              Tasks ({content.taskSummary.total})
                            </p>
                            {content.taskSummary.total > 0 && (
                              <span className="font-mono text-[10px] text-[#7DE2D1]">
                                {content.taskSummary.done}/{content.taskSummary.total} done
                              </span>
                            )}
                          </div>
                          {content.tasks.length === 0 ? (
                            <p className="text-xs text-white/40 italic">No tasks yet.</p>
                          ) : (
                            <div className="space-y-2">
                              {content.tasks.slice(0, 6).map((t) => (
                                <div key={t.id} className="bg-[#121215] border border-white/10 p-3">
                                  <div className="flex items-start justify-between gap-2">
                                    <p className="text-xs font-medium text-white line-clamp-1">
                                      {t.title}
                                    </p>
                                    <span className="font-mono text-[9px] uppercase text-white/60 shrink-0">
                                      {t.status.replace("_", " ")}
                                    </span>
                                  </div>
                                  {t.description && (
                                    <p className="text-xs text-white/50 line-clamp-1 mt-0.5">
                                      {t.description}
                                    </p>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ── Modals ── */}
      <AdminModal
        isOpen={Boolean(settingsUnit)}
        onClose={() => !savingSettings && setSettingsUnit(null)}
        title={`${settingsUnit?.teamLabel || ""} Settings`}
        kicker="CAPACITY & INTAKE"
        accentColor="#3EA898"
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setSettingsUnit(null)}
              className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void saveSettings()}
              disabled={savingSettings}
              className={`${TACTILE_SNOW} nd-tactile-join-right px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-2 disabled:opacity-45 cursor-pointer`}
            >
              {savingSettings && <GearSpinner size={12} tone="dark" label="Saving" />}
              <span>{savingSettings ? "Saving..." : "Save"}</span>
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className={ADMIN_LABEL}>Max Members (0 for unlimited)</label>
            <input
              type="number"
              min={0}
              max={500}
              value={settingsMaxMembers}
              onChange={(e) => setSettingsMaxMembers(Number(e.target.value))}
              className={ADMIN_INPUT}
            />
          </div>
          <label className="flex items-center gap-3 p-3.5 border border-white/12 bg-[#0B0B0E] cursor-pointer">
            <input
              type="checkbox"
              checked={settingsIsOpen}
              onChange={(e) => setSettingsIsOpen(e.target.checked)}
              className="h-4 w-4 accent-[#3EA898] cursor-pointer"
            />
            <span className="text-xs font-medium text-white">
              {settingsIsOpen ? "Accepting applications" : "Applications closed"}
            </span>
          </label>
        </div>
      </AdminModal>

      <AdminModal
        isOpen={showCreateModal}
        onClose={() => !creating && setShowCreateModal(false)}
        title="Create New Team"
        kicker="NEW UNIT"
        accentColor="#84CC3D"
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleCreateUnit()}
              disabled={creating || !createForm.label.trim()}
              className={`${TACTILE_SNOW} nd-tactile-join-right px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-2 disabled:opacity-45 cursor-pointer`}
            >
              {creating && <GearSpinner size={12} tone="dark" label="Creating" />}
              <span>{creating ? "Creating..." : "Create Team"}</span>
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className={ADMIN_LABEL}>Name *</label>
            <input
              type="text"
              value={createForm.label}
              onChange={(e) => setCreateForm((f) => ({ ...f, label: e.target.value }))}
              placeholder="e.g. Entrepreneurship Team"
              maxLength={80}
              className={ADMIN_INPUT}
            />
          </div>
          <div>
            <label className={ADMIN_LABEL}>Description (optional)</label>
            <textarea
              value={createForm.description}
              onChange={(e) => setCreateForm((f) => ({ ...f, description: e.target.value }))}
              placeholder="Brief description of this team..."
              rows={3}
              maxLength={500}
              className={`${ADMIN_INPUT} resize-none`}
            />
          </div>
          <div>
            <label className={ADMIN_LABEL}>Accent Color</label>
            <div className="flex flex-wrap gap-2">
              {COLOR_OPTIONS.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setCreateForm((f) => ({ ...f, colorKey: c.key }))}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 border font-mono text-[10px] uppercase cursor-pointer ${
                    createForm.colorKey === c.key
                      ? "border-white bg-white text-[#070707]"
                      : "border-white/15 bg-[#0B0B0E] text-white/70"
                  }`}
                >
                  <span className="h-2.5 w-2.5" style={{ backgroundColor: c.hex }} />
                  <span>{c.label}</span>
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className={ADMIN_LABEL}>Member Permissions</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {MEMBER_PERMISSION_OPTIONS.map((opt) => (
                <label
                  key={opt.key}
                  className="flex items-center gap-2.5 p-2.5 bg-[#0B0B0E] border border-white/12 text-xs text-white cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={createForm.memberPermissions.includes(opt.key)}
                    onChange={() =>
                      setCreateForm((prev) => ({
                        ...prev,
                        memberPermissions: prev.memberPermissions.includes(opt.key)
                          ? prev.memberPermissions.filter((p) => p !== opt.key)
                          : [...prev.memberPermissions, opt.key],
                      }))
                    }
                    className="h-3.5 w-3.5 accent-[#84CC3D] cursor-pointer"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
      </AdminModal>

      <AdminModal
        isOpen={Boolean(editingUnit)}
        onClose={() => !editSaving && setEditingUnit(null)}
        title={`Edit: ${editingUnit?.label || ""}`}
        kicker="EDIT UNIT"
        accentColor="#8E74D1"
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditingUnit(null)}
              className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleEditUnit()}
              disabled={editSaving || !editForm.label.trim()}
              className={`${TACTILE_SNOW} nd-tactile-join-right px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-2 disabled:opacity-45 cursor-pointer`}
            >
              {editSaving && <GearSpinner size={12} tone="dark" label="Saving" />}
              <span>{editSaving ? "Saving..." : "Save Changes"}</span>
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className={ADMIN_LABEL}>Name *</label>
            <input
              type="text"
              value={editForm.label}
              onChange={(e) => setEditForm((f) => ({ ...f, label: e.target.value }))}
              maxLength={80}
              className={ADMIN_INPUT}
            />
          </div>
          <div>
            <label className={ADMIN_LABEL}>Description</label>
            <textarea
              value={editForm.description}
              onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))}
              rows={3}
              maxLength={500}
              className={`${ADMIN_INPUT} resize-none`}
            />
          </div>
          <div>
            <label className={ADMIN_LABEL}>Accent Color</label>
            <div className="flex flex-wrap gap-2">
              {COLOR_OPTIONS.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setEditForm((f) => ({ ...f, colorKey: c.key }))}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 border font-mono text-[10px] uppercase cursor-pointer ${
                    editForm.colorKey === c.key
                      ? "border-white bg-white text-[#070707]"
                      : "border-white/15 bg-[#0B0B0E] text-white/70"
                  }`}
                >
                  <span className="h-2.5 w-2.5" style={{ backgroundColor: c.hex }} />
                  <span>{c.label}</span>
                </button>
              ))}
            </div>
          </div>
          {!editingUnit?.isStatic && (
            <div>
              <label className={ADMIN_LABEL}>Member Permissions</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {MEMBER_PERMISSION_OPTIONS.map((opt) => (
                  <label
                    key={opt.key}
                    className="flex items-center gap-2.5 p-2.5 bg-[#0B0B0E] border border-white/12 text-xs text-white cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={editForm.memberPermissions.includes(opt.key)}
                      onChange={() =>
                        setEditForm((prev) => ({
                          ...prev,
                          memberPermissions: prev.memberPermissions.includes(opt.key)
                            ? prev.memberPermissions.filter((p) => p !== opt.key)
                            : [...prev.memberPermissions, opt.key],
                        }))
                      }
                      className="h-3.5 w-3.5 accent-[#84CC3D] cursor-pointer"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>
      </AdminModal>

      <AdminModal
        isOpen={Boolean(setHeadUnit)}
        onClose={() => {
          setSetHeadUnit(null);
          setHeadSearch("");
          setHeadSearchResults([]);
        }}
        title={`Assign Lead — ${setHeadUnit?.label || ""}`}
        kicker="TEAM LEADERSHIP"
        accentColor="#84CC3D"
        size="md"
      >
        <div className="space-y-4">
          <div className="relative">
            <Search className="h-4 w-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={headSearch}
              onChange={(e) => handleHeadSearchChange(e.target.value)}
              placeholder="Search name, email, or matric number..."
              className={`${ADMIN_INPUT} !pl-10 !pr-10`}
            />
            {headSearching && (
              <div className="absolute right-3 top-1/2 -translate-y-1/2">
                <GearSpinner size={14} tone="light" label="Searching" />
              </div>
            )}
          </div>

          {headSearchResults.length > 0 ? (
            <div data-lenis-prevent className="space-y-1.5 max-h-64 overflow-y-auto minimal-scroll">
              {headSearchResults.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => void handleSetHead(u)}
                  disabled={assigningHead}
                  className="w-full flex items-center gap-3 p-3 bg-[#0B0B0E] border border-white/12 hover:border-[#84CC3D] text-left transition-colors disabled:opacity-45 cursor-pointer"
                >
                  {resolveProfileImageUrl(u) ? (
                    <Image
                      src={resolveProfileImageUrl(u)!}
                      alt=""
                      width={32}
                      height={32}
                      className="h-8 w-8 object-cover border border-white/20 shrink-0"
                    />
                  ) : (
                    <div className="h-8 w-8 bg-[#16161B] border border-white/15 flex items-center justify-center font-mono text-[10px] font-bold text-white/75 shrink-0">
                      {u.firstName?.[0]}
                      {u.lastName?.[0]}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-white truncate">
                      {u.firstName} {u.lastName}
                    </p>
                    <p className="font-mono text-[10px] text-white/45 truncate">
                      {u.email}
                      {u.matricNumber ? ` · ${u.matricNumber}` : ""}
                      {u.level ? ` · ${u.level}` : ""}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 border border-white/15 font-mono text-[9.5px] uppercase text-white/65">
                    {u.role}
                  </span>
                </button>
              ))}
            </div>
          ) : headSearch.length >= 2 && !headSearching ? (
            <p className="text-xs text-white/45 text-center py-6">
              No users found matching &quot;{headSearch}&quot;.
            </p>
          ) : (
            <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-white/40">
              Type at least 2 characters to search users.
            </p>
          )}
        </div>
      </AdminModal>

      <AdminModal
        isOpen={Boolean(reviewApp)}
        onClose={() => !reviewing && setReviewApp(null)}
        title="Review Application"
        description={reviewApp ? `${reviewApp.userName} · ${reviewApp.teamLabel}` : ""}
        kicker="DECISION"
        accentColor={reviewStatus === "accepted" ? "#3EA898" : "#F02B42"}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setReviewApp(null)}
              className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleReview()}
              disabled={reviewing}
              className={`${
                reviewStatus === "accepted" ? TACTILE_SNOW : TACTILE_CRIMSON
              } nd-tactile-join-right px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-2 disabled:opacity-45 cursor-pointer`}
            >
              {reviewing && (
                <GearSpinner
                  size={12}
                  tone={reviewStatus === "accepted" ? "dark" : "light"}
                  label="Processing"
                />
              )}
              <span>{reviewStatus === "accepted" ? "Accept" : "Reject"}</span>
            </button>
          </>
        }
      >
        {reviewApp && (
          <div className="space-y-4">
            <div className="p-3.5 bg-[#0B0B0E] border border-white/10 space-y-1">
              <p className={ADMIN_LABEL + " !mb-1"}>Motivation</p>
              <p className="text-xs text-white/80 leading-relaxed">{reviewApp.motivation}</p>
            </div>
            {reviewApp.skills && (
              <div className="p-3.5 bg-[#0B0B0E] border border-white/10 space-y-1">
                <p className={ADMIN_LABEL + " !mb-1"}>Skills</p>
                <p className="text-xs text-white/80">{reviewApp.skills}</p>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setReviewStatus("accepted")}
                className={`py-2.5 border font-mono text-[10.5px] font-bold uppercase cursor-pointer ${
                  reviewStatus === "accepted"
                    ? "bg-[#3EA898] text-[#070707] border-[#3EA898]"
                    : "bg-[#0B0B0E] text-white/60 border-white/15"
                }`}
              >
                Accept
              </button>
              <button
                type="button"
                onClick={() => setReviewStatus("rejected")}
                className={`py-2.5 border font-mono text-[10.5px] font-bold uppercase cursor-pointer ${
                  reviewStatus === "rejected"
                    ? "bg-[#F02B42] text-white border-[#F02B42]"
                    : "bg-[#0B0B0E] text-white/60 border-white/15"
                }`}
              >
                Reject
              </button>
            </div>
            {reviewStatus === "rejected" && (
              <div>
                <label className={ADMIN_LABEL}>Rejection Tag</label>
                <select
                  value={reviewRejectionTag}
                  onChange={(e) =>
                    setReviewRejectionTag(e.target.value as "warning" | "take_note" | "other")
                  }
                  className={ADMIN_SELECT}
                >
                  <option value="warning">Warning</option>
                  <option value="take_note">Take Note</option>
                  <option value="other">Other</option>
                </select>
              </div>
            )}
            <div>
              <label className={ADMIN_LABEL}>
                Feedback {reviewStatus === "rejected" && <span className="text-[#F02B42]">*</span>}
              </label>
              <textarea
                value={reviewFeedback}
                onChange={(e) => setReviewFeedback(e.target.value)}
                maxLength={500}
                rows={3}
                placeholder="Add feedback for the applicant..."
                className={`${ADMIN_INPUT} resize-none`}
              />
            </div>
          </div>
        )}
      </AdminModal>

      <AdminConfirmModal
        isOpen={Boolean(deleteConfirmUnit)}
        onClose={() => !deleting && setDeleteConfirmUnit(null)}
        onConfirm={handleDeleteUnit}
        title="Delete Team"
        message={`Delete "${deleteConfirmUnit?.label || ""}"? Teams with active members cannot be deleted.`}
        confirmLabel="Delete Team"
        variant="danger"
        isLoading={deleting}
      />

      <AdminConfirmModal
        isOpen={revokeConfirm.isOpen}
        onClose={() => !revoking && setRevokeConfirm({ isOpen: false, member: null, unit: null })}
        onConfirm={handleRevoke}
        title="Remove Member"
        message={`Remove ${revokeConfirm.member?.firstName || ""} ${revokeConfirm.member?.lastName || ""} from ${revokeConfirm.unit?.teamLabel || ""}?`}
        confirmLabel="Remove"
        variant="danger"
        isLoading={revoking}
      />
    </div>
  );
}

export default withAuth(TeamsPage, { anyPermission: ["team:review", "team:manage"] });
