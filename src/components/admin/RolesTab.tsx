"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  FileSearch,
  Lock,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { PermissionGate } from "@/lib/withAuth";
import { getApiUrl } from "@/lib/api";
import { GearSpinner } from "@/components/ui/GearSpinner";
import Pagination from "@/components/ui/Pagination";
import { throwApiError, getErrorMessage } from "@/lib/adminApiError";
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

/* ─── Types ─────────────────────────────────────────────────── */

interface User {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  gender?: "male" | "female" | null;
  matricNumber?: string;
  profilePhotoURL?: string;
  role: string;
}

interface Session {
  id: string;
  name: string;
  isActive: boolean;
}

interface Society {
  _id?: string;
  id?: string;
  name: string;
}

interface Role {
  id: string;
  userId: string;
  sessionId: string;
  position: string;
  societyId?: string | null;
  societyName?: string | null;
  permissions?: string[];
  user?: User;
  session?: Session;
  createdAt: string;
}

const ROLES_PER_PAGE = 12;

const POSITIONS = [
  { group: "Executive Officers", value: "president", label: "President" },
  { group: "Executive Officers", value: "vice_president", label: "Vice President" },
  { group: "Executive Officers", value: "general_secretary", label: "General Secretary" },
  { group: "Executive Officers", value: "assistant_general_secretary", label: "Asst. General Secretary" },
  { group: "Executive Officers", value: "treasurer", label: "Treasurer" },
  { group: "Executive Officers", value: "social_director", label: "Social Director" },
  { group: "Executive Officers", value: "sports_secretary", label: "Sports Secretary" },
  { group: "Executive Officers", value: "assistant_sports_secretary", label: "Asst. Sports Secretary" },
  { group: "Executive Officers", value: "pro", label: "Public Relations Officer" },
  { group: "Executive Officers", value: "financial_secretary", label: "Financial Secretary" },
  { group: "Class Representatives", value: "class_rep_100L", label: "100L Class Rep" },
  { group: "Class Representatives", value: "class_rep_200L", label: "200L Class Rep" },
  { group: "Class Representatives", value: "class_rep_300L", label: "300L Class Rep" },
  { group: "Class Representatives", value: "class_rep_400L", label: "400L Class Rep" },
  { group: "Class Representatives", value: "class_rep_500L", label: "500L Class Rep" },
  { group: "Class Representatives", value: "asst_class_rep_100L", label: "100L Asst. Class Rep" },
  { group: "Class Representatives", value: "asst_class_rep_200L", label: "200L Asst. Class Rep" },
  { group: "Class Representatives", value: "asst_class_rep_300L", label: "300L Asst. Class Rep" },
  { group: "Class Representatives", value: "asst_class_rep_400L", label: "400L Asst. Class Rep" },
  { group: "Class Representatives", value: "asst_class_rep_500L", label: "500L Asst. Class Rep" },
  { group: "Class Representatives", value: "freshers_coordinator", label: "Freshers Coordinator (100L)" },
  { group: "Team Heads", value: "ics_head", label: "ICS Head" },
  { group: "Team Heads", value: "academic_lead", label: "Academic Lead" },
  { group: "Team Heads", value: "team_head_industrial_visit", label: "Industrial Visit Head" },
  { group: "Team Heads", value: "team_head_conference", label: "Conference Head" },
  { group: "Team Heads", value: "team_head_logistics", label: "Logistics Head" },
  { group: "Team Heads", value: "team_head_welfare", label: "Welfare Head" },
  { group: "Team Heads", value: "team_head_alumni_relations", label: "Alumni & External Relations Head" },
  { group: "Team Heads", value: "team_head_dinner_award", label: "Dinner & Award Head" },
  { group: "Team Heads", value: "team_head_publicity_content_creation", label: "Publicity & Content Creation Head" },
  { group: "Team Members", value: "ics_member", label: "ICS Member" },
  { group: "Team Members", value: "committee_academic_member", label: "Academic Team Member" },
  { group: "Team Members", value: "team_industrial_visit_member", label: "Industrial Visit Member" },
  { group: "Team Members", value: "team_conference_member", label: "Conference Member" },
  { group: "Team Members", value: "team_logistics_member", label: "Logistics Member" },
  { group: "Team Members", value: "team_welfare_member", label: "Welfare Member" },
  { group: "Team Members", value: "team_alumni_relations_member", label: "Alumni & External Relations Member" },
  { group: "Team Members", value: "team_dinner_award_member", label: "Dinner & Award Member" },
  { group: "Team Members", value: "team_publicity_content_creation_member", label: "Publicity & Content Creation Member" },
  { group: "Team Members", value: "press_member", label: "Press Member" },
  { group: "IEPOD Roles", value: "iepod_hub_director", label: "IEPOD Hub Director" },
  { group: "IEPOD Roles", value: "iepod_hub_lead", label: "IEPOD Hub Lead" },
  { group: "IEPOD Roles", value: "iepod_conference_lead", label: "IEPOD Conference Lead" },
  { group: "IEPOD Roles", value: "iepod_program_coordinator", label: "IEPOD Program Coordinator" },
  { group: "IEPOD Roles", value: "iepod_communications_officer", label: "IEPOD Communications Officer" },
  { group: "IEPOD Roles", value: "iepod_communications_officer_1", label: "IEPOD Communications Officer 1" },
  { group: "TIMP Roles", value: "timp_lead", label: "TIMP Lead" },
  { group: "Press Roles", value: "press_editor_in_chief", label: "Editor-In-Chief" },
  { group: "Press Roles", value: "press_niche_editor", label: "Niche Editor" },
  { group: "Press Roles", value: "press_pro", label: "Press PRO" },
  { group: "Admin Roles", value: "admin", label: "Administrator" },
  { group: "Admin Roles", value: "super_admin", label: "Super Administrator" },
];

const POSITION_GROUPS = Array.from(new Set(POSITIONS.map((p) => p.group)));

type CategoryTab =
  | "all"
  | "executives"
  | "admins"
  | "team_heads"
  | "team_members"
  | "iepod"
  | "press"
  | "timp"
  | "class_reps";

const EXECUTIVE_VALUES = new Set([
  "president",
  "vice_president",
  "general_secretary",
  "assistant_general_secretary",
  "treasurer",
  "social_director",
  "sports_secretary",
  "assistant_sports_secretary",
  "pro",
  "financial_secretary",
  "director_of_socials",
  "director_of_sports",
]);

function getRoleCategory(position: string): CategoryTab {
  if (EXECUTIVE_VALUES.has(position)) return "executives";
  const grp = POSITIONS.find((p) => p.value === position)?.group;
  if (grp === "Admin Roles") return "admins";
  if (grp === "Team Heads") return "team_heads";
  if (grp === "Team Members") return "team_members";
  if (grp === "IEPOD Roles") return "iepod";
  if (grp === "Press Roles") return "press";
  if (position === "timp_lead") return "timp";
  if (grp === "Class Representatives") return "class_reps";
  return "all";
}

function getCategoryAccent(cat: CategoryTab): { badge: string; dot: string } {
  switch (cat) {
    case "executives":
      return { badge: "border-[#84CC3D]/50 bg-[#84CC3D]/15 text-[#B4EC77]", dot: "#84CC3D" };
    case "admins":
      return { badge: "border-[#F02B42]/50 bg-[#F02B42]/15 text-[#FF8594]", dot: "#F02B42" };
    case "team_heads":
      return { badge: "border-[#E0B434]/50 bg-[#E0B434]/15 text-[#F6D570]", dot: "#E0B434" };
    case "iepod":
    case "class_reps":
      return { badge: "border-[#8E74D1]/50 bg-[#8E74D1]/15 text-[#C4B5FD]", dot: "#8E74D1" };
    case "press":
      return { badge: "border-[#F02B42]/45 bg-[#F02B42]/10 text-[#FF99A6]", dot: "#F02B42" };
    case "timp":
    case "team_members":
      return { badge: "border-[#3EA898]/50 bg-[#3EA898]/15 text-[#7DE2D1]", dot: "#3EA898" };
    default:
      return { badge: "border-white/20 bg-white/[0.06] text-white/80", dot: "#71717A" };
  }
}

function getPositionLabel(position: string) {
  return (
    POSITIONS.find((p) => p.value === position)?.label ||
    position.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase())
  );
}

function getRoleLabel(role: Pick<Role, "position" | "societyName">) {
  const base = getPositionLabel(role.position);
  return role.position === "iepod_hub_lead" && role.societyName
    ? `${base} (${role.societyName})`
    : base;
}

/* ─── Component ─────────────────────────────────────────────── */

export default function RolesTab({ onOpenHelp }: { onOpenHelp?: () => void } = {}) {
  const { user, userProfile, loading: authLoading, getAccessToken } = useAuth();
  const [roles, setRoles] = useState<Role[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [societies, setSocieties] = useState<Society[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [filterSession, setFilterSession] = useState<string>("all");
  const [activeCategory, setActiveCategory] = useState<CategoryTab>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [rolePage, setRolePage] = useState(1);

  /* ── Assign Role modal state (lazy-loaded users + societies) ── */
  const [showModal, setShowModal] = useState(false);
  const [formData, setFormData] = useState({ userId: "", sessionId: "", position: "", societyId: "" });
  const [selectedModalUser, setSelectedModalUser] = useState<User | null>(null);
  const [modalUsers, setModalUsers] = useState<User[]>([]);
  const [modalUsersLoading, setModalUsersLoading] = useState(false);
  const [userSearchQuery, setUserSearchQuery] = useState("");
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [useCustomPosition, setUseCustomPosition] = useState(false);
  const [customPosition, setCustomPosition] = useState("");
  const [assigning, setAssigning] = useState(false);
  const societiesLoadedRef = useRef(false);

  /* ── Delete state ── */
  const [deleteConfirm, setDeleteConfirm] = useState<{ isOpen: boolean; id: string; label: string }>({
    isOpen: false,
    id: "",
    label: "",
  });
  const [roleDeleting, setRoleDeleting] = useState(false);

  /* ── Permissions edit modal (lazy-loaded catalog + defaults) ── */
  const [editPermsRole, setEditPermsRole] = useState<Role | null>(null);
  const [permCatalogue, setPermCatalogue] = useState<Record<string, { key: string; description: string }[]>>({});
  const [defaultPermsByPosition, setDefaultPermsByPosition] = useState<Record<string, string[]>>({});
  const [permsLoading, setPermsLoading] = useState(false);
  const [selectedPerms, setSelectedPerms] = useState<Set<string>>(new Set());
  const [savingPerms, setSavingPerms] = useState(false);
  const permsLoadedRef = useRef(false);

  // Initial load: ONLY roles + sessions (no 5,000-user dump!)
  const fetchData = useCallback(async () => {
    try {
      const token = await getAccessToken();
      if (!token) return;
      const [rolesRes, sessionsRes] = await Promise.all([
        fetch(getApiUrl("/api/v1/roles/"), { headers: { Authorization: `Bearer ${token}` } }),
        fetch(getApiUrl("/api/v1/sessions/"), { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (!rolesRes.ok) await throwApiError(rolesRes, "load roles");
      if (!sessionsRes.ok) await throwApiError(sessionsRes, "load sessions");

      const [rolesData, sessionsData] = await Promise.all([
        rolesRes.json(),
        sessionsRes.json(),
      ]);

      setRoles(
        rolesData.map((r: Role & { _id?: string }) => ({
          ...r,
          id: r.id || r._id || "",
          user: r.user ? { ...r.user, id: (r.user as User & { _id?: string }).id || (r.user as User & { _id?: string })._id || "" } : r.user,
          session: r.session ? { ...r.session, id: (r.session as Session & { _id?: string }).id || (r.session as Session & { _id?: string })._id || "" } : r.session,
        })),
      );

      const normSessions: Session[] = sessionsData.map((s: Session & { _id?: string }) => ({
        ...s,
        id: s.id || s._id || "",
      }));
      setSessions(normSessions);

      const activeSession = normSessions.find((s) => s.isActive);
      if (activeSession) {
        setFilterSession((prev) => (prev === "all" ? activeSession.id : prev));
        setFormData((prev) => (prev.sessionId ? prev : { ...prev, sessionId: activeSession.id }));
      }
    } catch (err) {
      setError(getErrorMessage(err, "Failed to load roles"));
    } finally {
      setLoading(false);
    }
  }, [getAccessToken]);

  useEffect(() => {
    if (user && userProfile) {
      void fetchData();
    }
  }, [user, userProfile, fetchData]);

  // Lazy-load societies only when Assign Role modal opens
  useEffect(() => {
    if (!showModal || societiesLoadedRef.current) return;
    societiesLoadedRef.current = true;
    (async () => {
      try {
        const token = await getAccessToken();
        if (!token) return;
        const res = await fetch(getApiUrl("/api/v1/iepod/societies?active_only=true"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = await res.json();
        setSocieties((data || []).map((soc: Society & { _id?: string }) => ({ ...soc, id: soc.id || soc._id || "" })));
      } catch {
        societiesLoadedRef.current = false;
      }
    })();
  }, [showModal, getAccessToken]);

  // On-demand debounced user search inside Assign Role modal (limit 25 instead of 5000)
  useEffect(() => {
    if (!showModal) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setModalUsersLoading(true);
      try {
        const token = await getAccessToken();
        if (!token || cancelled) return;
        const params = new URLSearchParams({ limit: "25" });
        if (userSearchQuery.trim()) params.set("search", userSearchQuery.trim());
        const res = await fetch(getApiUrl(`/api/v1/users/?${params}`), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        const list = (data.items ?? data) as Array<User & { _id?: string }>;
        if (!cancelled) {
          setModalUsers(list.map((u) => ({ ...u, id: u.id || u._id || "" })));
        }
      } catch {
        // silent
      } finally {
        if (!cancelled) setModalUsersLoading(false);
      }
    }, userSearchQuery ? 250 : 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [showModal, userSearchQuery, getAccessToken]);

  // Lazy-load permission catalogue only when Edit Permissions modal opens
  const loadPermCatalogueIfNeeded = useCallback(async () => {
    if (permsLoadedRef.current) return;
    permsLoadedRef.current = true;
    setPermsLoading(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const [catalogRes, defaultsRes] = await Promise.all([
        fetch(getApiUrl("/api/v1/roles/permissions"), { headers: { Authorization: `Bearer ${token}` } }),
        fetch(getApiUrl("/api/v1/roles/permissions/defaults"), { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (catalogRes.ok) {
        const data = await catalogRes.json();
        setPermCatalogue(data.grouped || {});
      }
      if (defaultsRes.ok) {
        const data = await defaultsRes.json();
        setDefaultPermsByPosition(data.defaults || {});
      }
    } catch {
      permsLoadedRef.current = false;
    } finally {
      setPermsLoading(false);
    }
  }, [getAccessToken]);

  const openEditPerms = (role: Role) => {
    setEditPermsRole(role);
    setSelectedPerms(new Set(role.permissions || []));
    void loadPermCatalogueIfNeeded();
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const effectivePosition = useCustomPosition ? customPosition.trim() : formData.position;
    const requiresSociety = effectivePosition === "iepod_hub_lead";
    if (!formData.userId) {
      toast.error("Select a user first");
      return;
    }
    if (!effectivePosition) {
      toast.error("Select or enter a position");
      return;
    }
    if (requiresSociety && !formData.societyId) {
      toast.error("Select a society for IEPOD Hub Lead");
      return;
    }

    setAssigning(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl("/api/v1/roles/"), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: formData.userId,
          sessionId: formData.sessionId,
          position: effectivePosition,
          societyId: requiresSociety ? formData.societyId : undefined,
        }),
      });
      if (!res.ok) await throwApiError(res, "assign role");
      const raw = await res.json();
      const newRole: Role = { ...raw, id: raw.id || raw._id || "" };

      await fetchData();
      setFormData((prev) => ({ userId: "", sessionId: prev.sessionId, position: "", societyId: "" }));
      setSelectedModalUser(null);
      setCustomPosition("");
      setUseCustomPosition(false);
      setUserSearchQuery("");
      setUserDropdownOpen(false);
      setShowModal(false);
      toast.success("Role assigned");

      if (useCustomPosition && newRole) {
        openEditPerms(newRole);
        toast.info("Configure permissions for this custom role");
      }
    } catch (err) {
      const msg = getErrorMessage(err, "Failed to assign role");
      setError(msg);
      toast.error(msg);
    } finally {
      setAssigning(false);
    }
  };

  const confirmDeleteRole = async () => {
    setRoleDeleting(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl(`/api/v1/roles/${deleteConfirm.id}`), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "remove role");
      await fetchData();
      toast.success("Role removed");
      setDeleteConfirm({ isOpen: false, id: "", label: "" });
    } catch (err) {
      const msg = getErrorMessage(err, "Failed to remove role");
      setError(msg);
      toast.error(msg);
    } finally {
      setRoleDeleting(false);
    }
  };

  const savePermissions = async () => {
    if (!editPermsRole) return;
    setSavingPerms(true);
    const roleId = editPermsRole.id || (editPermsRole as Role & { _id?: string })._id;
    if (!roleId) {
      toast.error("Role ID is missing");
      setSavingPerms(false);
      return;
    }
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl(`/api/v1/roles/${roleId}`), {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ permissions: Array.from(selectedPerms) }),
      });
      if (!res.ok) await throwApiError(res, "update permissions");
      await fetchData();
      setEditPermsRole(null);
      toast.success("Permissions updated");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to update permissions"));
    } finally {
      setSavingPerms(false);
    }
  };

  const sessionScopedRoles = useMemo(
    () => (filterSession === "all" ? roles : roles.filter((r) => r.sessionId === filterSession)),
    [roles, filterSession],
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryTab, number> = {
      all: sessionScopedRoles.length,
      executives: 0,
      admins: 0,
      team_heads: 0,
      team_members: 0,
      iepod: 0,
      press: 0,
      timp: 0,
      class_reps: 0,
    };
    for (const r of sessionScopedRoles) {
      const cat = getRoleCategory(r.position);
      if (cat !== "all") counts[cat] += 1;
    }
    return counts;
  }, [sessionScopedRoles]);

  const displayedRoles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sessionScopedRoles.filter((r) => {
      if (activeCategory !== "all" && getRoleCategory(r.position) !== activeCategory) return false;
      if (!q) return true;
      const name = `${r.user?.firstName || ""} ${r.user?.lastName || ""}`.toLowerCase();
      const email = (r.user?.email || "").toLowerCase();
      const label = getRoleLabel(r).toLowerCase();
      return name.includes(q) || email.includes(q) || label.includes(q);
    });
  }, [sessionScopedRoles, activeCategory, searchQuery]);

  // Reset pagination whenever filters change
  useEffect(() => {
    setRolePage(1);
  }, [filterSession, activeCategory, searchQuery]);

  const totalRolePages = Math.ceil(displayedRoles.length / ROLES_PER_PAGE);
  const paginatedRoles = useMemo(
    () => displayedRoles.slice((rolePage - 1) * ROLES_PER_PAGE, rolePage * ROLES_PER_PAGE),
    [displayedRoles, rolePage],
  );

  const categoryTabs: Array<{ id: CategoryTab; label: string }> = [
    { id: "all", label: "All" },
    { id: "executives", label: "Executives" },
    { id: "admins", label: "Admins" },
    { id: "team_heads", label: "Team Heads" },
    { id: "team_members", label: "Members" },
    { id: "iepod", label: "IEPOD" },
    { id: "press", label: "Press" },
    { id: "timp", label: "TIMP" },
    { id: "class_reps", label: "Class Reps" },
  ];

  if (authLoading || loading) {
    return (
      <div className="min-h-[420px] bg-[#121215] border border-white/[0.1] flex flex-col items-center justify-center gap-4">
        <GearSpinner size={44} tone="light" accentColor="#F02B42" label="Loading roles" />
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/45">
          Loading roles &amp; permissions
        </span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      <AdminPageHeader
        kicker="PEOPLE & GOVERNANCE · ACCESS CONTROL"
        title="Roles & Permissions."
        subtitle="Assign leadership offices, scope IEPOD leads, and tune granular permissions per session."
        action={
          <div className="flex flex-wrap items-center">
            <PermissionGate permission="role:create">
              <button
                type="button"
                onClick={() => setShowModal(true)}
                className={`${TACTILE_CRIMSON} nd-tactile-join-left px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-1.5 cursor-pointer`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Assign Role</span>
              </button>
            </PermissionGate>
            <PermissionGate permission="audit:view">
              <Link
                href="/admin/roles/audit"
                className={`${TACTILE_SNOW} nd-tactile-join-mid px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-1.5`}
              >
                <FileSearch className="h-3.5 w-3.5" />
                <span>Audit Logs</span>
              </Link>
            </PermissionGate>
            {onOpenHelp && (
              <button
                type="button"
                onClick={onOpenHelp}
                className={`${TACTILE_GHOST} nd-tactile-join-right px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
              >
                Guide
              </button>
            )}
          </div>
        }
        metrics={[
          {
            label: "ACTIVE ROLES",
            value: String(sessionScopedRoles.length),
            sublabel: filterSession === "all" ? "Across all sessions" : "In selected session",
            accentColor: "#F02B42",
          },
          {
            label: "EXECUTIVES",
            value: String(categoryCounts.executives),
            sublabel: "Core officer seats",
            accentColor: "#84CC3D",
          },
          {
            label: "TEAM & PROGRAM LEADS",
            value: String(categoryCounts.team_heads + categoryCounts.iepod + categoryCounts.timp),
            sublabel: "Heads, IEPOD & TIMP",
            accentColor: "#E0B434",
          },
          {
            label: "CLASS REPS",
            value: String(categoryCounts.class_reps),
            sublabel: "100L–500L representatives",
            accentColor: "#8E74D1",
          },
        ]}
      />

      {error && (
        <div role="alert" className="bg-[#F02B42]/12 border border-[#F02B42]/50 px-4 py-3 text-sm text-[#FF99A6]">
          {error}
        </div>
      )}

      {/* ── Unified Paginated Role Directory Sheet ── */}
      <section className={`${ADMIN_PANEL} space-y-5`}>
        <div className="flex flex-col md:flex-row gap-3 border-b border-dashed border-white/15 pb-4">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-white/35" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, email, or position..."
              className={`${ADMIN_INPUT} pl-9`}
            />
          </div>
          <select
            value={filterSession}
            onChange={(e) => setFilterSession(e.target.value)}
            aria-label="Filter by session"
            className={`${ADMIN_SELECT} md:w-56`}
          >
            <option value="all">All Sessions</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} {s.isActive ? "(Active)" : ""}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {categoryTabs.map((tab) => {
              const count = categoryCounts[tab.id];
              const active = activeCategory === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveCategory(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 border font-mono text-[10px] font-bold uppercase tracking-[0.1em] transition-colors cursor-pointer ${
                    active
                      ? "bg-white text-[#070707] border-white"
                      : "bg-white/[0.03] text-white/60 border-white/12 hover:border-white/35 hover:text-white"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className={active ? "text-black/55" : "text-white/35"}>{count}</span>
                </button>
              );
            })}
          </div>
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-white/40 tabular-nums">
            Showing {paginatedRoles.length} of {displayedRoles.length}
          </span>
        </div>

        {paginatedRoles.length === 0 ? (
          <div className="border border-dashed border-white/15 py-16 text-center font-mono text-xs uppercase tracking-[0.14em] text-white/40">
            No role assignments match this filter
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {paginatedRoles.map((role) => {
              const cat = getRoleCategory(role.position);
              const accent = getCategoryAccent(cat);
              const initials = role.user
                ? `${role.user.firstName?.[0] || "?"}${role.user.lastName?.[0] || ""}`
                : "??";
              const permCount = role.permissions?.length ?? 0;

              return (
                <div
                  key={role.id}
                  className="bg-[#16161B] border border-white/[0.1] hover:border-white/25 transition-colors p-5 flex flex-col justify-between gap-4"
                  style={{ borderTopWidth: 2, borderTopColor: accent.dot }}
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <span className={`px-2 py-0.5 border font-mono text-[9.5px] font-bold uppercase tracking-[0.06em] ${accent.badge}`}>
                        {getRoleLabel(role)}
                      </span>
                      <span className="font-mono text-[9.5px] text-white/40 shrink-0 tabular-nums">
                        {permCount} perms
                      </span>
                    </div>

                    <div className="flex items-center gap-3 min-w-0">
                      <span className="h-9 w-9 shrink-0 bg-white/[0.06] border border-white/15 flex items-center justify-center font-mono text-xs font-bold text-white">
                        {initials}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {role.user?.firstName} {role.user?.lastName}
                        </p>
                        <p className="font-mono text-[10.5px] text-white/45 truncate">
                          {role.user?.email}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-dashed border-white/12 flex items-center justify-between gap-2">
                    <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-white/40">
                      {new Date(role.createdAt).toLocaleDateString("en-NG", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <PermissionGate permission="role:edit">
                        <button
                          type="button"
                          onClick={() => openEditPerms(role)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-white/15 font-mono text-[9.5px] font-bold uppercase tracking-[0.08em] text-white/75 hover:border-[#8E74D1] hover:text-[#C4B5FD] transition-colors cursor-pointer"
                        >
                          <Lock className="h-3 w-3" />
                          <span>Perms</span>
                        </button>
                      </PermissionGate>
                      <PermissionGate permission="role:delete">
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteConfirm({
                              isOpen: true,
                              id: role.id,
                              label: `${role.user?.firstName || "user"} from ${getRoleLabel(role)}`,
                            })
                          }
                          aria-label={`Remove ${getRoleLabel(role)}`}
                          className="h-7 w-7 inline-flex items-center justify-center border border-white/15 text-white/55 hover:border-[#F02B42] hover:text-[#F02B42] transition-colors cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </PermissionGate>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <Pagination
          variant="dark"
          page={rolePage}
          totalPages={totalRolePages}
          onPage={setRolePage}
          className="pt-2"
        />
      </section>

      {/* ── Assign Role Modal ── */}
      <AdminModal
        isOpen={showModal}
        onClose={() => {
          if (assigning) return;
          setShowModal(false);
          setUserSearchQuery("");
          setUserDropdownOpen(false);
        }}
        kicker="NEW ASSIGNMENT"
        title="Assign Role"
        accentColor="#F02B42"
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setShowModal(false)}
              className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="assign-role-form"
              disabled={assigning}
              className={`${TACTILE_CRIMSON} nd-tactile-join-right px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer`}
            >
              {assigning && <GearSpinner size={14} tone="light" label="Assigning" />}
              <span>{assigning ? "Assigning..." : "Assign Role"}</span>
            </button>
          </>
        }
      >
        <form id="assign-role-form" onSubmit={handleCreateRole} className="space-y-4">
          {/* Lazy-Loaded Searchable User Combobox */}
          <div>
            <label className={ADMIN_LABEL}>User</label>
            {selectedModalUser ? (
              <div className="flex items-center justify-between gap-3 bg-[#3EA898]/15 border border-[#3EA898]/50 px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">
                    {selectedModalUser.firstName} {selectedModalUser.lastName}
                  </p>
                  <p className="font-mono text-[10.5px] text-white/60 truncate">
                    {selectedModalUser.matricNumber || selectedModalUser.email}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedModalUser(null);
                    setFormData((prev) => ({ ...prev, userId: "" }));
                    setUserSearchQuery("");
                    setUserDropdownOpen(true);
                  }}
                  aria-label="Change user"
                  className="p-1 text-white/70 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-white/35" />
                <input
                  type="text"
                  placeholder="Type name, matric, or email..."
                  value={userSearchQuery}
                  onChange={(e) => {
                    setUserSearchQuery(e.target.value);
                    setUserDropdownOpen(true);
                  }}
                  onFocus={() => setUserDropdownOpen(true)}
                  onBlur={() => setTimeout(() => setUserDropdownOpen(false), 180)}
                  className={`${ADMIN_INPUT} pl-9 pr-9`}
                />
                {modalUsersLoading && (
                  <span className="absolute right-3 top-1/2 -translate-y-1/2">
                    <GearSpinner size={14} tone="light" label="Searching" />
                  </span>
                )}
                {userDropdownOpen && (
                  <div
                    data-lenis-prevent
                    className="absolute z-20 top-full mt-1 w-full max-h-52 overflow-y-auto minimal-scroll bg-[#0B0B0E] border border-white/20 shadow-[0_18px_40px_rgba(0,0,0,0.8)] divide-y divide-white/[0.06]"
                  >
                    {modalUsers.length === 0 ? (
                      <p className="px-3.5 py-3 font-mono text-[11px] text-white/45">
                        {modalUsersLoading ? "Searching..." : "No users found"}
                      </p>
                    ) : (
                      modalUsers.map((u) => (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => {
                            setSelectedModalUser(u);
                            setFormData((prev) => ({ ...prev, userId: u.id }));
                            setUserSearchQuery("");
                            setUserDropdownOpen(false);
                          }}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-white/[0.06] transition-colors cursor-pointer"
                        >
                          <p className="text-sm font-medium text-white truncate">
                            {u.firstName} {u.lastName}
                          </p>
                          <p className="font-mono text-[10px] text-white/45 truncate">
                            {u.matricNumber || u.email}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div>
            <label className={ADMIN_LABEL}>Academic Session</label>
            <select
              value={formData.sessionId}
              onChange={(e) => setFormData((prev) => ({ ...prev, sessionId: e.target.value }))}
              required
              className={ADMIN_SELECT}
            >
              <option value="">Select session</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} {s.isActive ? "(Active)" : ""}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/55">
                Position
              </label>
              <button
                type="button"
                onClick={() => {
                  setUseCustomPosition((v) => !v);
                  setFormData((prev) => ({ ...prev, position: "", societyId: "" }));
                  setCustomPosition("");
                }}
                className="font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-[#8E74D1] hover:text-white cursor-pointer"
              >
                {useCustomPosition ? "← Choose preset" : "Custom position →"}
              </button>
            </div>
            {useCustomPosition ? (
              <input
                type="text"
                placeholder="e.g. logistics_coordinator"
                value={customPosition}
                onChange={(e) => setCustomPosition(e.target.value)}
                required
                className={ADMIN_INPUT}
              />
            ) : (
              <select
                value={formData.position}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    position: e.target.value,
                    societyId: e.target.value === "iepod_hub_lead" ? prev.societyId : "",
                  }))
                }
                required
                className={ADMIN_SELECT}
              >
                <option value="">Select position</option>
                {POSITION_GROUPS.map((grp) => (
                  <optgroup key={grp} label={grp}>
                    {POSITIONS.filter((p) => p.group === grp).map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            )}
          </div>

          {!useCustomPosition && formData.position === "iepod_hub_lead" && (
            <div>
              <label className={ADMIN_LABEL}>IEPOD Society Scope</label>
              <select
                value={formData.societyId}
                onChange={(e) => setFormData((prev) => ({ ...prev, societyId: e.target.value }))}
                required
                className={ADMIN_SELECT}
              >
                <option value="">Select society</option>
                {societies.map((soc) => (
                  <option key={soc.id || soc._id} value={soc.id || soc._id}>
                    {soc.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </form>
      </AdminModal>

      {/* ── Edit Permissions Modal ── */}
      <AdminModal
        isOpen={!!editPermsRole}
        onClose={() => !savingPerms && setEditPermsRole(null)}
        kicker="PERMISSION MATRIX"
        title={editPermsRole ? getRoleLabel(editPermsRole) : ""}
        description={
          editPermsRole?.user
            ? `${editPermsRole.user.firstName} ${editPermsRole.user.lastName} · ${selectedPerms.size} selected`
            : `${selectedPerms.size} selected`
        }
        accentColor="#8E74D1"
        size="xl"
        footer={
          <div className="w-full flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                if (!editPermsRole) return;
                const defaults = defaultPermsByPosition[editPermsRole.position] || [];
                setSelectedPerms(new Set(defaults));
                toast.info(`Loaded ${defaults.length} default permissions`);
              }}
              className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#E0B434] hover:text-white cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset to Defaults</span>
            </button>

            <div className="flex items-center">
              <button
                type="button"
                onClick={() => setEditPermsRole(null)}
                className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={savePermissions}
                disabled={savingPerms}
                className={`${TACTILE_SNOW} nd-tactile-join-right px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer`}
              >
                {savingPerms && <GearSpinner size={14} tone="dark" label="Saving" />}
                <span>{savingPerms ? "Saving..." : "Save Permissions"}</span>
              </button>
            </div>
          </div>
        }
      >
        <div className="space-y-5">
          {permsLoading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3">
              <GearSpinner size={36} tone="light" accentColor="#8E74D1" label="Loading permissions" />
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/45">
                Loading permission catalogue...
              </span>
            </div>
          ) : Object.entries(permCatalogue).length === 0 ? (
            <p className="py-10 text-center font-mono text-xs uppercase tracking-[0.14em] text-white/40">
              Permission catalogue unavailable
            </p>
          ) : (
            Object.entries(permCatalogue).map(([groupName, perms]) => {
              const allChecked = perms.every((p) => selectedPerms.has(p.key));
              const toggleGroup = () => {
                setSelectedPerms((prev) => {
                  const next = new Set(prev);
                  if (allChecked) perms.forEach((p) => next.delete(p.key));
                  else perms.forEach((p) => next.add(p.key));
                  return next;
                });
              };

              return (
                <div key={groupName} className="space-y-2.5">
                  <div className="flex items-center justify-between border-b border-dashed border-white/15 pb-1.5">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white/65">
                      {groupName}
                    </span>
                    <button
                      type="button"
                      onClick={toggleGroup}
                      className="font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] text-[#3EA898] hover:text-white cursor-pointer"
                    >
                      {allChecked ? "Clear Group" : "Select All"}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {perms.map((p) => {
                      const checked = selectedPerms.has(p.key);
                      return (
                        <button
                          key={p.key}
                          type="button"
                          onClick={() => {
                            setSelectedPerms((prev) => {
                              const next = new Set(prev);
                              if (next.has(p.key)) next.delete(p.key);
                              else next.add(p.key);
                              return next;
                            });
                          }}
                          className={`flex items-start gap-2.5 border p-2.5 text-left transition-colors cursor-pointer ${
                            checked
                              ? "border-[#8E74D1]/60 bg-[#8E74D1]/15"
                              : "border-white/10 bg-[#0B0B0E] hover:border-white/25"
                          }`}
                        >
                          <span
                            className={`mt-0.5 h-3.5 w-3.5 shrink-0 border flex items-center justify-center text-[9px] font-bold ${
                              checked
                                ? "bg-[#8E74D1] border-[#8E74D1] text-white"
                                : "border-white/30"
                            }`}
                          >
                            {checked ? "✓" : ""}
                          </span>
                          <span className="min-w-0">
                            <span className="block font-mono text-[10.5px] font-bold text-white break-all">
                              {p.key}
                            </span>
                            <span className="block text-[11px] text-white/50 leading-snug mt-0.5">
                              {p.description}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </AdminModal>

      <AdminConfirmModal
        isOpen={deleteConfirm.isOpen}
        onClose={() => !roleDeleting && setDeleteConfirm({ isOpen: false, id: "", label: "" })}
        onConfirm={confirmDeleteRole}
        title="Remove Role"
        message={`Remove ${deleteConfirm.label}? Their associated executive permissions will be revoked immediately.`}
        confirmLabel="Remove"
        variant="danger"
        isLoading={roleDeleting}
      />
    </div>
  );
}
