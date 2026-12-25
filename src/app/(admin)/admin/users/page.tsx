"use client";

import { useState, useEffect, useCallback, useMemo, useRef, Suspense } from "react";
import Link from "next/link";
import {
  Cake,
  Download,
  Eye,
  Mail,
  Pencil,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { getApiUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { throwApiError, getErrorMessage } from "@/lib/adminApiError";
import Pagination from "@/components/ui/Pagination";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { withAuth, PermissionGate } from "@/lib/withAuth";
import { ToolHelpModal, useToolHelp } from "@/components/ui/ToolHelpModal";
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
  _id: string;
  id?: string;
  firstName: string;
  lastName: string;
  email: string;
  role: string;
  level?: number;
  currentLevel?: string;
  admissionYear?: number;
  matricNumber?: string;
  phone?: string;
  gender?: "male" | "female";
  dateOfBirth?: string;
  emailVerified?: boolean;
  hasCompletedOnboarding?: boolean;
  isExternalStudent?: boolean;
  createdAt?: string;
  updatedAt?: string;
  department?: string;
  isActive?: boolean;
  authProvider?: string;
}

interface RoleAssignment {
  userId: string;
  position: string;
  societyId?: string | null;
  societyName?: string | null;
  isActive?: boolean;
  session?: { isActive?: boolean };
}

interface AssignedRoleTag {
  key: string;
  position: string;
  label: string;
}

const POSITION_LABELS: Record<string, string> = {
  president: "President",
  vice_president: "Vice President",
  general_secretary: "General Secretary",
  assistant_general_secretary: "Asst. General Secretary",
  treasurer: "Treasurer",
  social_director: "Social Director",
  sports_secretary: "Sports Secretary",
  assistant_sports_secretary: "Asst. Sports Secretary",
  pro: "PRO",
  financial_secretary: "Financial Secretary",
  class_rep_100L: "100L Class Rep",
  class_rep_200L: "200L Class Rep",
  class_rep_300L: "300L Class Rep",
  class_rep_400L: "400L Class Rep",
  class_rep_500L: "500L Class Rep",
  asst_class_rep_100L: "100L Asst. Rep",
  asst_class_rep_200L: "200L Asst. Rep",
  asst_class_rep_300L: "300L Asst. Rep",
  asst_class_rep_400L: "400L Asst. Rep",
  asst_class_rep_500L: "500L Asst. Rep",
  freshers_coordinator: "Freshers Coord.",
  academic_lead: "Academic Lead",
  committee_academic_member: "Academic Member",
  timp_lead: "TIMP Lead",
  iepod_hub_director: "IEPOD Director",
  iepod_hub_lead: "IEPOD Lead",
  iepod_conference_lead: "Conference Lead",
  iepod_program_coordinator: "Program Coord.",
  iepod_communications_officer: "Comms Officer",
  iepod_communications_officer_1: "Comms Officer 1",
  admin: "Admin",
  super_admin: "Super Admin",
};

const EXEC_POSITIONS = new Set([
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
]);

function getPositionLabel(position: string): string {
  return POSITION_LABELS[position] || position.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function getRoleAssignmentLabel(role: Pick<RoleAssignment, "position" | "societyName">): string {
  const base = getPositionLabel(role.position);
  if (role.position === "iepod_hub_lead" && role.societyName) {
    return `${base} (${role.societyName})`;
  }
  return base;
}

function getPositionBadgeClass(position: string): string {
  if (position === "admin" || position === "super_admin") {
    return "border-[#8E74D1]/50 bg-[#8E74D1]/15 text-[#C4B5FD]";
  }
  if (position === "timp_lead") {
    return "border-[#3EA898]/50 bg-[#3EA898]/15 text-[#7DE2D1]";
  }
  if (position.startsWith("iepod_") || EXEC_POSITIONS.has(position)) {
    return "border-[#F02B42]/50 bg-[#F02B42]/15 text-[#FF8594]";
  }
  if (
    position.startsWith("class_rep_") ||
    position.startsWith("asst_class_rep_") ||
    position === "freshers_coordinator"
  ) {
    return "border-[#E0B434]/50 bg-[#E0B434]/15 text-[#F6D570]";
  }
  if (position.includes("head") || position.endsWith("_lead") || position === "academic_lead") {
    return "border-[#84CC3D]/50 bg-[#84CC3D]/15 text-[#B4EC77]";
  }
  return "border-white/15 bg-white/[0.06] text-white/75";
}

function DarkToggleRow({
  label,
  hint,
  checked,
  onToggle,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      role="switch"
      aria-checked={checked}
      className={`w-full flex items-center justify-between gap-4 border px-4 py-3 text-left transition-colors cursor-pointer ${
        checked
          ? "border-[#3EA898]/60 bg-[#3EA898]/12"
          : "border-white/12 bg-[#0B0B0E] hover:border-white/25"
      }`}
    >
      <div className="min-w-0">
        <p className="text-sm font-medium text-white">{label}</p>
        <p className="font-mono text-[10px] text-white/45 mt-0.5">{hint}</p>
      </div>
      <span
        className={`relative h-5 w-10 shrink-0 border transition-colors ${
          checked ? "bg-[#3EA898] border-[#3EA898]" : "bg-white/10 border-white/20"
        }`}
      >
        <span
          className={`absolute top-0.5 h-3.5 w-3.5 bg-white transition-all ${
            checked ? "left-[20px]" : "left-0.5"
          }`}
        />
      </span>
    </button>
  );
}

/* ─── Component ─────────────────────────────────────────────── */

function AdminUsersPage() {
  const { getAccessToken } = useAuth();
  const { showHelp, openHelp, closeHelp } = useToolHelp("admin-users");

  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [deptFilter, setDeptFilter] = useState("all");
  const [levelFilter, setLevelFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"time" | "name" | "level">("time");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalUsers, setTotalUsers] = useState(0);
  const ITEMS_PER_PAGE = 15;

  /* ── Edit modal state ── */
  const [editUser, setEditUser] = useState<User | null>(null);
  const [editRole, setEditRole] = useState<"student" | "exco" | "admin">("student");
  const [editLevel, setEditLevel] = useState("");
  const [editAdmissionYear, setEditAdmissionYear] = useState("");
  const [editIsActive, setEditIsActive] = useState(true);
  const [editFirstName, setEditFirstName] = useState("");
  const [editLastName, setEditLastName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editMatricNumber, setEditMatricNumber] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editStudentType, setEditStudentType] = useState<"ipe" | "external">("ipe");
  const [editDepartment, setEditDepartment] = useState("");
  const [editGender, setEditGender] = useState<"" | "male" | "female">("");
  const [editDateOfBirth, setEditDateOfBirth] = useState("");
  const [editEmailVerified, setEditEmailVerified] = useState(false);
  const [editHasCompletedOnboarding, setEditHasCompletedOnboarding] = useState(false);
  const [activeSessionSecondYear, setActiveSessionSecondYear] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [viewLoading, setViewLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmBatchOnboarding, setConfirmBatchOnboarding] = useState(false);
  const [batchOnboardingLoading, setBatchOnboardingLoading] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersRef = useRef<HTMLDivElement>(null);
  const [activePositionsByUserId, setActivePositionsByUserId] = useState<Record<string, AssignedRoleTag[]>>({});
  const [exportingUsersPdf, setExportingUsersPdf] = useState(false);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getAccessToken();
      const params = new URLSearchParams();
      params.set("limit", String(ITEMS_PER_PAGE));
      params.set("skip", String((page - 1) * ITEMS_PER_PAGE));
      if (roleFilter !== "all") params.set("role", roleFilter);
      if (deptFilter !== "all") params.set("department", deptFilter);
      if (levelFilter !== "all") params.set("level", levelFilter);
      if (statusFilter !== "all") params.set("status", statusFilter);
      params.set("sort_by", sortBy);
      params.set("sort_order", sortOrder);
      if (searchQuery.trim()) params.set("search", searchQuery.trim());

      const response = await fetch(getApiUrl(`/api/v1/users/?${params}`), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (response.ok) {
        const data = await response.json();
        const items = data.items ?? data;
        setUsers(items.map((item: User & { _id?: string }) => ({ ...item, id: item.id || item._id })));
        setTotalUsers(data.total ?? items.length);
      }
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to load users"));
    } finally {
      setLoading(false);
    }
  }, [getAccessToken, page, roleFilter, deptFilter, levelFilter, statusFilter, sortBy, sortOrder, searchQuery]);

  useEffect(() => {
    const t = setTimeout(() => fetchUsers(), searchQuery ? 300 : 0);
    return () => clearTimeout(t);
  }, [fetchUsers, searchQuery]);

  const fetchRoleAssignments = useCallback(async () => {
    try {
      const token = await getAccessToken();
      const response = await fetch(getApiUrl("/api/v1/roles/"), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!response.ok) {
        setActivePositionsByUserId({});
        return;
      }
      const roles: RoleAssignment[] = await response.json();
      const mapped: Record<string, AssignedRoleTag[]> = {};
      for (const role of roles) {
        if (!role?.userId || !role?.position) continue;
        if (role.isActive === false || role.session?.isActive === false) continue;
        if (!mapped[role.userId]) mapped[role.userId] = [];
        const roleKey =
          role.position === "iepod_hub_lead"
            ? `${role.position}:${role.societyId || role.societyName || "__unspecified__"}`
            : role.position;
        if (!mapped[role.userId].some((entry) => entry.key === roleKey)) {
          mapped[role.userId].push({
            key: roleKey,
            position: role.position,
            label: getRoleAssignmentLabel(role),
          });
        }
      }
      setActivePositionsByUserId(mapped);
    } catch {
      setActivePositionsByUserId({});
    }
  }, [getAccessToken]);

  useEffect(() => {
    void fetchRoleAssignments();
  }, [fetchRoleAssignments]);

  useEffect(() => {
    (async () => {
      try {
        const token = await getAccessToken();
        const res = await fetch(getApiUrl("/api/v1/sessions/"), {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) return;
        const sessions: Array<{ name?: string; isActive?: boolean }> = await res.json();
        const active = sessions.find((s) => s.isActive && typeof s.name === "string");
        const secondYear = active?.name ? Number(active.name.split("/")[1]) : NaN;
        if (!Number.isNaN(secondYear)) setActiveSessionSecondYear(secondYear);
      } catch {
        // leave null
      }
    })();
  }, [getAccessToken]);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (filtersRef.current && !filtersRef.current.contains(e.target as Node)) {
        setFiltersOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFiltersOpen(false);
    };
    if (filtersOpen) {
      document.addEventListener("mousedown", onDocDown);
      document.addEventListener("keydown", onKey);
    }
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [filtersOpen]);

  const deriveAdmissionYearFromLevel = (level: string): string => {
    if (!activeSessionSecondYear) return "";
    const levelNum = Number(level.replace(/L$/i, ""));
    if (![100, 200, 300, 400, 500].includes(levelNum)) return "";
    const yr = activeSessionSecondYear - (levelNum / 100 - 1);
    return yr >= 2000 && yr <= 2030 ? String(yr) : "";
  };

  const deriveLevelFromAdmissionYear = (val: string): string => {
    if (!activeSessionSecondYear) return "";
    const yr = Number(val);
    if (Number.isNaN(yr)) return "";
    const clamped = Math.max(100, Math.min(500, (activeSessionSecondYear - yr) * 100 + 100));
    return [100, 200, 300, 400, 500].includes(clamped) ? `${clamped}L` : "";
  };

  const exportUsersPDF = async () => {
    setExportingUsersPdf(true);
    try {
      const token = await getAccessToken();
      const params = new URLSearchParams();
      if (roleFilter !== "all") params.set("role", roleFilter);
      if (deptFilter !== "all") params.set("department", deptFilter);
      if (levelFilter !== "all") params.set("level", levelFilter);
      if (statusFilter !== "all") params.set("status", statusFilter);
      params.set("sort_by", sortBy);
      params.set("sort_order", sortOrder);
      if (searchQuery.trim()) params.set("search", searchQuery.trim());

      const res = await fetch(getApiUrl(`/api/v1/users/export/pdf?${params}`), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) await throwApiError(res, "export users PDF");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `iesa-users-${new Date().toISOString().split("T")[0]}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Users PDF exported");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to export users PDF"));
    } finally {
      setExportingUsersPdf(false);
    }
  };

  const openEdit = (u: User) => {
    setSelectedUser(null);
    setEditUser(u);
    setEditRole(u.role === "admin" || u.role === "exco" ? u.role : "student");
    setEditLevel(u.currentLevel || "");
    setEditAdmissionYear(u.admissionYear ? String(u.admissionYear) : "");
    setEditIsActive(u.isActive !== false);
    setEditFirstName(u.firstName || "");
    setEditLastName(u.lastName || "");
    setEditEmail(u.email || "");
    setEditMatricNumber(u.matricNumber || "");
    setEditPhone(u.phone || "");
    const isIPE = !u.department || u.department === "Industrial Engineering";
    setEditStudentType(isIPE ? "ipe" : "external");
    setEditDepartment(u.department || "Industrial Engineering");
    setEditGender(u.gender || "");
    setEditDateOfBirth(u.dateOfBirth ? String(u.dateOfBirth).split("T")[0] : "");
    setEditEmailVerified(!!u.emailVerified);
    setEditHasCompletedOnboarding(!!u.hasCompletedOnboarding);
  };

  const handleSave = async () => {
    if (!editUser) return;
    setSaving(true);
    const token = await getAccessToken();
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;

    try {
      const originalDob = editUser.dateOfBirth ? String(editUser.dateOfBirth).split("T")[0] : "";
      const profileChanged =
        editFirstName !== (editUser.firstName || "") ||
        editLastName !== (editUser.lastName || "") ||
        editEmail !== (editUser.email || "") ||
        editMatricNumber !== (editUser.matricNumber || "") ||
        editPhone !== (editUser.phone || "") ||
        editDepartment !== (editUser.department || "Industrial Engineering") ||
        editGender !== (editUser.gender || "") ||
        editDateOfBirth !== originalDob ||
        editEmailVerified !== !!editUser.emailVerified ||
        editHasCompletedOnboarding !== !!editUser.hasCompletedOnboarding ||
        (editStudentType === "external") !== !!editUser.isExternalStudent;

      if (profileChanged) {
        const res = await fetch(getApiUrl(`/api/v1/users/${editUser._id}/profile-info`), {
          method: "PATCH",
          headers,
          body: JSON.stringify({
            firstName: editFirstName.trim(),
            lastName: editLastName.trim(),
            email: editEmail.trim().toLowerCase(),
            matricNumber: editMatricNumber.trim() || null,
            phone: editPhone.trim() || null,
            department: editDepartment.trim() || "Industrial Engineering",
            gender: editGender || null,
            isExternalStudent: editStudentType === "external",
            dateOfBirth: editDateOfBirth || null,
            emailVerified: editEmailVerified,
            hasCompletedOnboarding: editHasCompletedOnboarding,
          }),
        });
        if (!res.ok) await throwApiError(res, "update user profile details");
      }

      const academicChanged =
        editLevel !== (editUser.currentLevel || "") ||
        editAdmissionYear !== (editUser.admissionYear ? String(editUser.admissionYear) : "");
      if (academicChanged) {
        const params = new URLSearchParams();
        if (editLevel) params.set("current_level", editLevel);
        if (editAdmissionYear) params.set("admission_year", editAdmissionYear);
        const res = await fetch(getApiUrl(`/api/v1/users/${editUser._id}/academic-info?${params}`), {
          method: "PATCH",
          headers,
        });
        if (!res.ok) await throwApiError(res, "update academic info");
      }

      if (editRole !== (editUser.role || "student")) {
        const res = await fetch(getApiUrl(`/api/v1/users/${editUser._id}/role?new_role=${editRole}`), {
          method: "PATCH",
          headers,
        });
        if (!res.ok) await throwApiError(res, "update user role");
      }

      if (editIsActive !== (editUser.isActive !== false)) {
        const res = await fetch(getApiUrl(`/api/v1/users/${editUser._id}/status?is_active=${editIsActive}`), {
          method: "PATCH",
          headers,
        });
        if (!res.ok) await throwApiError(res, "update user status");
      }

      toast.success("User updated");
      setEditUser(null);
      void fetchUsers();
      void fetchRoleAssignments();
    } catch (err) {
      toast.error(getErrorMessage(err, "Update failed"));
    } finally {
      setSaving(false);
    }
  };

  const openUserDetails = async (u: User) => {
    setSelectedUser(u);
    setViewLoading(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/users/${u._id}`), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        await throwApiError(res, "load user details");
        return;
      }
      const data = await res.json();
      setSelectedUser((prev) => ({ ...(prev || u), ...data, id: data.id || data._id }));
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to load user details"));
    } finally {
      setViewLoading(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/users/${deleteTarget._id}`), {
        method: "DELETE",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        await throwApiError(res, "delete user");
        return;
      }
      toast.success("User deleted");
      setDeleteTarget(null);
      setSelectedUser((prev) => (prev?._id === deleteTarget._id ? null : prev));
      void fetchUsers();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to delete user"));
    } finally {
      setDeleting(false);
    }
  };

  const handleBatchOnboarding = async () => {
    setBatchOnboardingLoading(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/users/batch-onboarding-emails"), {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        await throwApiError(res, "send batch emails");
        return;
      }
      const data = await res.json();
      toast.success(data.message || "Reminder emails sent");
      setConfirmBatchOnboarding(false);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to send reminders"));
    } finally {
      setBatchOnboardingLoading(false);
    }
  };

  const totalPages = Math.ceil(totalUsers / ITEMS_PER_PAGE);
  const activeOnPage = useMemo(() => users.filter((u) => u.isActive !== false).length, [users]);
  const externalOnPage = useMemo(
    () => users.filter((u) => u.department && u.department !== "Industrial Engineering").length,
    [users],
  );

  const activeFiltersCount =
    (roleFilter !== "all" ? 1 : 0) +
    (deptFilter !== "all" ? 1 : 0) +
    (levelFilter !== "all" ? 1 : 0) +
    (statusFilter !== "all" ? 1 : 0);

  const resetFilters = () => {
    setRoleFilter("all");
    setDeptFilter("all");
    setLevelFilter("all");
    setStatusFilter("all");
    setSortBy("time");
    setSortOrder("desc");
    setSearchQuery("");
    setPage(1);
  };

  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      <ToolHelpModal toolId="admin-users" isOpen={showHelp} onClose={closeHelp} />

      <AdminPageHeader
        kicker="PEOPLE & GOVERNANCE · DIRECTORY"
        title="Users Directory."
        subtitle="Inspect accounts, edit academic profiles, verify onboarding, and export clean rosters."
        action={
          <div className="flex flex-wrap items-center">
            <PermissionGate permission="user:export">
              <button
                type="button"
                onClick={exportUsersPDF}
                disabled={exportingUsersPdf}
                className={`${TACTILE_SNOW} nd-tactile-join-left px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer`}
              >
                {exportingUsersPdf ? (
                  <GearSpinner size={14} tone="dark" label="Exporting" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>Export PDF</span>
              </button>
            </PermissionGate>
            <PermissionGate permission="user:edit_role">
              <button
                type="button"
                onClick={() => setConfirmBatchOnboarding(true)}
                className={`${TACTILE_CRIMSON} nd-tactile-join-mid px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-2 cursor-pointer`}
              >
                <Mail className="h-3.5 w-3.5" />
                <span>Remind Incomplete</span>
              </button>
            </PermissionGate>
            <Link
              href="/admin/users/birthdays"
              className={`${TACTILE_GHOST} nd-tactile-join-mid px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-1.5`}
            >
              <Cake className="h-3.5 w-3.5" />
              <span>Birthdays</span>
            </Link>
            <button
              type="button"
              onClick={openHelp}
              className={`${TACTILE_GHOST} nd-tactile-join-right px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              Guide
            </button>
          </div>
        }
        metrics={[
          {
            label: "TOTAL ACCOUNTS",
            value: totalUsers.toLocaleString("en-US"),
            sublabel: activeFiltersCount > 0 ? "Matching active filters" : "Across portal",
            accentColor: "#F02B42",
          },
          {
            label: "ACTIVE ON PAGE",
            value: activeOnPage.toLocaleString("en-US"),
            delta: `${users.length} SHOWN`,
            sublabel: "Accounts able to sign in",
            accentColor: "#84CC3D",
          },
          {
            label: "EXTERNAL STUDENTS",
            value: externalOnPage.toLocaleString("en-US"),
            sublabel: "Non-IPE on current page",
            accentColor: "#3EA898",
          },
          {
            label: "PAGE WINDOW",
            value: `${page}/${Math.max(1, totalPages)}`,
            delta: activeFiltersCount > 0 ? `${activeFiltersCount} FILTERS` : "ALL",
            sublabel: `${ITEMS_PER_PAGE} accounts per page`,
            accentColor: "#E0B434",
          },
        ]}
      />

      {/* ── Workspace Sheet ── */}
      <section className={`${ADMIN_PANEL} space-y-5`}>
        <div
          className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-dashed border-white/15 pb-4"
          ref={filtersRef}
        >
          <p className="font-mono text-[10.5px] font-bold uppercase tracking-[0.14em] text-white/55">
            {totalUsers.toLocaleString("en-US")} Registered Accounts
          </p>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1 sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-white/35" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search name, email, matric..."
                className={`${ADMIN_INPUT} pl-9`}
              />
            </div>
            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              aria-expanded={filtersOpen}
              className={`inline-flex items-center justify-center gap-2 border px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                filtersOpen || activeFiltersCount > 0
                  ? "border-[#F02B42] bg-[#F02B42]/15 text-white"
                  : "border-white/15 bg-white/[0.04] text-white/75 hover:border-white/40"
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Filters{activeFiltersCount > 0 ? ` (${activeFiltersCount})` : ""}</span>
            </button>
            {activeFiltersCount > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center justify-center gap-1.5 border border-white/15 px-3 py-2.5 font-mono text-[10px] uppercase tracking-[0.1em] text-white/65 hover:text-white cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset</span>
              </button>
            )}
          </div>

          {filtersOpen && (
            <div className="absolute right-0 top-[calc(100%+8px)] z-30 w-full sm:w-[460px] bg-[#141418] border border-white/20 p-4 shadow-[0_20px_50px_rgba(0,0,0,0.75)] grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={ADMIN_LABEL}>Account Role</label>
                <select value={roleFilter} onChange={(e) => { setRoleFilter(e.target.value); setPage(1); }} className={ADMIN_SELECT}>
                  <option value="all">All Roles</option>
                  <option value="student">Student</option>
                  <option value="exco">Exco</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div>
                <label className={ADMIN_LABEL}>Department</label>
                <select value={deptFilter} onChange={(e) => { setDeptFilter(e.target.value); setPage(1); }} className={ADMIN_SELECT}>
                  <option value="all">All Departments</option>
                  <option value="ipe">IPE Students</option>
                  <option value="external">External Students</option>
                </select>
              </div>
              <div>
                <label className={ADMIN_LABEL}>Level</label>
                <select value={levelFilter} onChange={(e) => { setLevelFilter(e.target.value); setPage(1); }} className={ADMIN_SELECT}>
                  <option value="all">All Levels</option>
                  {["100L", "200L", "300L", "400L", "500L"].map((lvl) => (
                    <option key={lvl} value={lvl}>{lvl}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={ADMIN_LABEL}>Status</label>
                <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className={ADMIN_SELECT}>
                  <option value="all">All Statuses</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
              <div>
                <label className={ADMIN_LABEL}>Sort By</label>
                <select value={sortBy} onChange={(e) => { setSortBy(e.target.value as "time" | "name" | "level"); setPage(1); }} className={ADMIN_SELECT}>
                  <option value="time">Join Date</option>
                  <option value="name">Name</option>
                  <option value="level">Level</option>
                </select>
              </div>
              <div>
                <label className={ADMIN_LABEL}>Order</label>
                <select value={sortOrder} onChange={(e) => { setSortOrder(e.target.value as "asc" | "desc"); setPage(1); }} className={ADMIN_SELECT}>
                  <option value="desc">Descending</option>
                  <option value="asc">Ascending</option>
                </select>
              </div>
            </div>
          )}
        </div>

        <div className="relative min-h-[260px]">
          {loading && (
            <div className="absolute inset-0 z-20 bg-[#121215]/80 backdrop-blur-[1px] flex items-center justify-center">
              <GearSpinner size={36} tone="light" accentColor="#F02B42" label="Loading users" />
            </div>
          )}

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto border border-white/[0.1]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#0B0B0E] border-b border-white/15">
                  <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">User</th>
                  <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Academic</th>
                  <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Role &amp; Positions</th>
                  <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Status</th>
                  <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.07]">
                {!loading && users.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-16 text-center font-mono text-xs uppercase tracking-[0.14em] text-white/40">
                      No users match your filters
                    </td>
                  </tr>
                ) : (
                  users.map((u) => {
                    const uid = u._id || u.id || "";
                    const assigned = activePositionsByUserId[uid] || [];
                    const isActive = u.isActive !== false;
                    return (
                      <tr key={uid} className="hover:bg-white/[0.03] transition-colors">
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="h-9 w-9 shrink-0 bg-white/[0.06] border border-white/15 flex items-center justify-center font-mono text-xs font-bold text-white/85">
                              {(u.firstName?.[0] || "?")}{(u.lastName?.[0] || "")}
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-white truncate">
                                {u.firstName} {u.lastName}
                              </p>
                              <p className="font-mono text-[11px] text-white/45 truncate">{u.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="text-xs font-medium text-white/85">
                            {u.currentLevel || "—"}
                            {u.matricNumber ? ` · ${u.matricNumber}` : ""}
                          </p>
                          <p className="font-mono text-[10px] text-white/45 truncate max-w-[180px]">
                            {u.department || "Industrial Engineering"}
                          </p>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="px-2 py-0.5 border border-white/15 bg-white/[0.05] font-mono text-[9.5px] font-bold uppercase tracking-[0.08em] text-white/80">
                              {u.role || "student"}
                            </span>
                            {assigned.slice(0, 2).map((tag) => (
                              <span
                                key={tag.key}
                                className={`px-2 py-0.5 border font-mono text-[9.5px] font-bold ${getPositionBadgeClass(tag.position)}`}
                              >
                                {tag.label}
                              </span>
                            ))}
                            {assigned.length > 2 && (
                              <span className="font-mono text-[9.5px] text-white/45">
                                +{assigned.length - 2}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.1em]">
                            <span
                              className={`h-2 w-2 ${isActive ? "bg-[#84CC3D]" : "bg-[#F02B42]"}`}
                            />
                            <span className={isActive ? "text-[#B4EC77]" : "text-[#FF8594]"}>
                              {isActive ? "Active" : "Inactive"}
                            </span>
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openUserDetails(u)}
                              title="View details"
                              aria-label={`View ${u.firstName} ${u.lastName}`}
                              className="h-8 w-8 inline-flex items-center justify-center border border-white/15 text-white/65 hover:border-white hover:text-white transition-colors cursor-pointer"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            <PermissionGate anyPermission={["user:edit", "user:edit_academic", "user:edit_role"]}>
                              <button
                                type="button"
                                onClick={() => openEdit(u)}
                                title="Edit user"
                                aria-label={`Edit ${u.firstName} ${u.lastName}`}
                                className="h-8 w-8 inline-flex items-center justify-center border border-white/15 text-white/65 hover:border-[#3EA898] hover:text-[#3EA898] transition-colors cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                            </PermissionGate>
                            <PermissionGate permission="user:delete">
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(u)}
                                title="Delete user"
                                aria-label={`Delete ${u.firstName} ${u.lastName}`}
                                className="h-8 w-8 inline-flex items-center justify-center border border-white/15 text-white/65 hover:border-[#F02B42] hover:text-[#F02B42] transition-colors cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </PermissionGate>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {!loading && users.length === 0 ? (
              <div className="border border-dashed border-white/15 py-12 text-center font-mono text-xs uppercase tracking-[0.14em] text-white/40">
                No users match your filters
              </div>
            ) : (
              users.map((u) => {
                const uid = u._id || u.id || "";
                const assigned = activePositionsByUserId[uid] || [];
                const isActive = u.isActive !== false;
                return (
                  <div key={uid} className="bg-[#16161B] border border-white/[0.1] p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {u.firstName} {u.lastName}
                        </p>
                        <p className="font-mono text-[11px] text-white/45 truncate">{u.email}</p>
                      </div>
                      <span
                        className={`px-2 py-0.5 font-mono text-[9px] font-bold uppercase ${
                          isActive
                            ? "bg-[#84CC3D]/15 text-[#B4EC77] border border-[#84CC3D]/40"
                            : "bg-[#F02B42]/15 text-[#FF8594] border border-[#F02B42]/40"
                        }`}
                      >
                        {isActive ? "Active" : "Off"}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-white/60">
                      <span>{u.currentLevel || "—"}</span>
                      <span>·</span>
                      <span className="uppercase">{u.role}</span>
                      {assigned[0] && (
                        <span className={`px-1.5 py-0.5 border ${getPositionBadgeClass(assigned[0].position)}`}>
                          {assigned[0].label}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 pt-2 border-t border-dashed border-white/10">
                      <button
                        type="button"
                        onClick={() => openUserDetails(u)}
                        className="flex-1 py-1.5 border border-white/15 font-mono text-[10px] uppercase tracking-[0.1em] text-white/75 hover:border-white cursor-pointer"
                      >
                        View
                      </button>
                      <PermissionGate anyPermission={["user:edit", "user:edit_academic", "user:edit_role"]}>
                        <button
                          type="button"
                          onClick={() => openEdit(u)}
                          className="flex-1 py-1.5 border border-[#3EA898]/50 font-mono text-[10px] uppercase tracking-[0.1em] text-[#7DE2D1] cursor-pointer"
                        >
                          Edit
                        </button>
                      </PermissionGate>
                      <PermissionGate permission="user:delete">
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(u)}
                          className="px-3 py-1.5 border border-[#F02B42]/40 font-mono text-[10px] uppercase text-[#FF8594] cursor-pointer"
                        >
                          Del
                        </button>
                      </PermissionGate>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <Pagination variant="dark" page={page} totalPages={totalPages} onPage={setPage} className="mt-5" />
        </div>
      </section>

      {/* ── Edit User Modal ── */}
      <AdminModal
        isOpen={!!editUser}
        onClose={() => !saving && setEditUser(null)}
        kicker="ACCOUNT EDITOR"
        title="Edit User"
        description={editUser ? `${editUser.firstName} ${editUser.lastName} · ${editUser.email}` : ""}
        accentColor="#3EA898"
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditUser(null)}
              className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className={`${TACTILE_SNOW} nd-tactile-join-right px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer`}
            >
              {saving && <GearSpinner size={14} tone="dark" label="Saving" />}
              <span>{saving ? "Saving..." : "Save Changes"}</span>
            </button>
          </>
        }
      >
        <div className="space-y-6">
          <PermissionGate permission="user:edit">
            <div className="space-y-3">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white/45 border-b border-dashed border-white/15 pb-2">
                Profile Information
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className={ADMIN_LABEL}>First Name</label>
                  <input type="text" value={editFirstName} onChange={(e) => setEditFirstName(e.target.value)} className={ADMIN_INPUT} />
                </div>
                <div>
                  <label className={ADMIN_LABEL}>Last Name</label>
                  <input type="text" value={editLastName} onChange={(e) => setEditLastName(e.target.value)} className={ADMIN_INPUT} />
                </div>
                <div className="sm:col-span-2">
                  <label className={ADMIN_LABEL}>Email</label>
                  <input type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} className={ADMIN_INPUT} />
                </div>
                <div>
                  <label className={ADMIN_LABEL}>Matric Number</label>
                  <input type="text" value={editMatricNumber} onChange={(e) => setEditMatricNumber(e.target.value)} placeholder="e.g. 236123" className={ADMIN_INPUT} />
                </div>
                <div>
                  <label className={ADMIN_LABEL}>Phone</label>
                  <input type="text" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} placeholder="e.g. 09123456789" className={ADMIN_INPUT} />
                </div>
                <div>
                  <label className={ADMIN_LABEL}>Student Type</label>
                  <select
                    value={editStudentType}
                    onChange={(e) => {
                      const t = e.target.value as "ipe" | "external";
                      setEditStudentType(t);
                      if (t === "ipe") setEditDepartment("Industrial Engineering");
                      else if (editDepartment === "Industrial Engineering") setEditDepartment("");
                    }}
                    className={ADMIN_SELECT}
                  >
                    <option value="ipe">Industrial Engineering (IPE)</option>
                    <option value="external">External Student</option>
                  </select>
                </div>
                <div>
                  <label className={ADMIN_LABEL}>Gender</label>
                  <select value={editGender} onChange={(e) => setEditGender(e.target.value as "" | "male" | "female")} className={ADMIN_SELECT}>
                    <option value="">Not set</option>
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                  </select>
                </div>
                {editStudentType === "external" && (
                  <div className="sm:col-span-2">
                    <label className={ADMIN_LABEL}>Department Name</label>
                    <input type="text" value={editDepartment} onChange={(e) => setEditDepartment(e.target.value)} placeholder="e.g. Mechanical Engineering" className={ADMIN_INPUT} />
                  </div>
                )}
                <div className="sm:col-span-2">
                  <label className={ADMIN_LABEL}>Date of Birth</label>
                  <input type="date" value={editDateOfBirth} onChange={(e) => setEditDateOfBirth(e.target.value)} className={ADMIN_INPUT} />
                </div>
              </div>
            </div>
          </PermissionGate>

          <PermissionGate permission="user:edit_academic">
            <div className="space-y-3">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white/45 border-b border-dashed border-white/15 pb-2">
                Academic Information
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className={ADMIN_LABEL}>Current Level</label>
                  <select
                    value={editLevel}
                    onChange={(e) => {
                      setEditLevel(e.target.value);
                      const derived = deriveAdmissionYearFromLevel(e.target.value);
                      if (derived) setEditAdmissionYear(derived);
                    }}
                    className={ADMIN_SELECT}
                  >
                    <option value="">Not set</option>
                    {["100L", "200L", "300L", "400L", "500L"].map((lvl) => (
                      <option key={lvl} value={lvl}>{lvl}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={ADMIN_LABEL}>Admission Year</label>
                  <input
                    type="number"
                    min={2000}
                    max={2030}
                    value={editAdmissionYear}
                    onChange={(e) => {
                      setEditAdmissionYear(e.target.value);
                      if (e.target.value.trim()) {
                        const derived = deriveLevelFromAdmissionYear(e.target.value);
                        if (derived) setEditLevel(derived);
                      }
                    }}
                    placeholder="e.g. 2023"
                    className={ADMIN_INPUT}
                  />
                </div>
              </div>
            </div>
          </PermissionGate>

          <PermissionGate permission="user:edit_role">
            <div>
              <label className={ADMIN_LABEL}>Account Role</label>
              <select value={editRole} onChange={(e) => setEditRole(e.target.value as "student" | "exco" | "admin")} className={ADMIN_SELECT}>
                <option value="student">Student</option>
                <option value="exco">Exco (Account)</option>
                <option value="admin">Admin</option>
              </select>
            </div>
          </PermissionGate>

          <PermissionGate permission="user:edit">
            <div className="space-y-2.5">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white/45 border-b border-dashed border-white/15 pb-2">
                Flags &amp; Access
              </p>
              <DarkToggleRow
                label="Account Active"
                hint={editIsActive ? "User can sign in normally" : "User is locked out"}
                checked={editIsActive}
                onToggle={() => setEditIsActive((v) => !v)}
              />
              <DarkToggleRow
                label="Email Verified"
                hint={editEmailVerified ? "Verified address" : "Not yet verified"}
                checked={editEmailVerified}
                onToggle={() => setEditEmailVerified((v) => !v)}
              />
              <DarkToggleRow
                label="Onboarding Completed"
                hint={editHasCompletedOnboarding ? "Profile setup complete" : "Setup pending"}
                checked={editHasCompletedOnboarding}
                onToggle={() => setEditHasCompletedOnboarding((v) => !v)}
              />
            </div>
          </PermissionGate>
        </div>
      </AdminModal>

      {/* ── View User Modal ── */}
      <AdminModal
        isOpen={!!selectedUser}
        onClose={() => setSelectedUser(null)}
        kicker="USER RECORD"
        title={selectedUser ? `${selectedUser.firstName} ${selectedUser.lastName}` : ""}
        description={selectedUser?.email}
        accentColor="#8E74D1"
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setSelectedUser(null)}
              className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              Close
            </button>
            <PermissionGate anyPermission={["user:edit", "user:edit_academic", "user:edit_role"]}>
              <button
                type="button"
                onClick={() => selectedUser && openEdit(selectedUser)}
                className={`${TACTILE_SNOW} nd-tactile-join-right px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
              >
                Edit User
              </button>
            </PermissionGate>
          </>
        }
      >
        {selectedUser && (
          <div className="space-y-4">
            {viewLoading && (
              <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-white/50">
                <GearSpinner size={14} tone="light" label="Refreshing details" />
                <span>Refreshing record...</span>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {[
                ["Matric Number", selectedUser.matricNumber || "—"],
                ["Phone", selectedUser.phone || "—"],
                ["Department", selectedUser.department || "—"],
                [
                  "Assigned Roles",
                  (() => {
                    const uid = selectedUser._id || selectedUser.id || "";
                    const list = activePositionsByUserId[uid] || [];
                    return list.length > 0 ? list.map((r) => r.label).join(", ") : selectedUser.role || "—";
                  })(),
                ],
                ["Current Level", selectedUser.currentLevel || "—"],
                ["Admission Year", selectedUser.admissionYear ? String(selectedUser.admissionYear) : "—"],
                ["Gender", selectedUser.gender ? (selectedUser.gender === "male" ? "Male" : "Female") : "—"],
                ["Date of Birth", selectedUser.dateOfBirth ? new Date(selectedUser.dateOfBirth).toLocaleDateString() : "—"],
                ["Status", selectedUser.isActive !== false ? "Active" : "Inactive"],
                ["Email Verified", selectedUser.emailVerified ? "Yes" : "No"],
                [
                  "Auth Method",
                  selectedUser.authProvider === "google.com"
                    ? "Google"
                    : selectedUser.authProvider === "password"
                      ? "Email / Password"
                      : selectedUser.authProvider || "—",
                ],
                ["Onboarding", selectedUser.hasCompletedOnboarding ? "Completed" : "Incomplete"],
              ].map(([k, v]) => (
                <div key={k} className="bg-[#0B0B0E] border border-white/10 p-3">
                  <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/45">{k}</p>
                  <p className="text-sm font-medium text-white mt-0.5 break-words">{v}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </AdminModal>

      <AdminConfirmModal
        isOpen={!!deleteTarget}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={handleDeleteUser}
        title="Delete User"
        message={`Delete ${deleteTarget?.firstName || "this"} ${deleteTarget?.lastName || "user"}? This action is permanent and anonymizes financial records kept for audit.`}
        confirmLabel="Delete"
        variant="danger"
        isLoading={deleting}
      />

      <AdminConfirmModal
        isOpen={confirmBatchOnboarding}
        onClose={() => !batchOnboardingLoading && setConfirmBatchOnboarding(false)}
        onConfirm={handleBatchOnboarding}
        title="Send Onboarding Reminders"
        message="Send email reminders to all active users who have not completed their onboarding profile?"
        confirmLabel="Send Reminders"
        isLoading={batchOnboardingLoading}
      />
    </div>
  );
}

const ProtectedAdminUsersPage = withAuth(AdminUsersPage, {
  requiredPermission: "user:view_all",
});

export default function AdminUsersPageWrapper() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[420px] bg-[#121215] border border-white/[0.1] flex flex-col items-center justify-center gap-4">
          <GearSpinner size={44} tone="light" accentColor="#F02B42" label="Loading user directory" />
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/45">
            Loading user directory
          </span>
        </div>
      }
    >
      <ProtectedAdminUsersPage />
    </Suspense>
  );
}
