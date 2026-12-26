"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { mutate } from "swr";
import { Bell, Download, Plus, Search, SlidersHorizontal, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { withAuth, PermissionGate } from "@/lib/withAuth";
import { getApiUrl } from "@/lib/api";
import Pagination from "@/components/ui/Pagination";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { ToolHelpModal, useToolHelp } from "@/components/ui/ToolHelpModal";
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

interface Student {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  matricNumber: string;
  gender?: "male" | "female";
}

interface UserDTO {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  matricNumber?: string;
  gender?: "male" | "female";
  role?: string;
}

interface Session {
  id: string;
  name: string;
  isActive: boolean;
}

interface Enrollment {
  id: string;
  studentId: string;
  sessionId: string;
  level: string;
  student?: Student;
  session?: Session;
  createdAt: string;
}

interface UnenrolledStudent {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  matricNumber: string;
  currentLevel: string;
  department: string;
  hasCompletedOnboarding: boolean;
  createdAt?: string;
}

const LEVELS = ["100L", "200L", "300L", "400L", "500L"];

function EnrollmentsPage() {
  const { user, userProfile, loading: authLoading, getAccessToken } = useAuth();
  const { showHelp, openHelp, closeHelp } = useToolHelp("admin-enrollments");

  const [viewMode, setViewMode] = useState<"enrolled" | "unenrolled">("enrolled");
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [totalEnrollments, setTotalEnrollments] = useState(0);
  const [unenrolled, setUnenrolled] = useState<UnenrolledStudent[]>([]);
  const [totalUnenrolled, setTotalUnenrolled] = useState(0);
  const [unenrolledSessionName, setUnenrolledSessionName] = useState("");
  const [selectedUnenrolled, setSelectedUnenrolled] = useState<string[]>([]);
  const [notifyModalOpen, setNotifyModalOpen] = useState(false);
  const [notifyTitle, setNotifyTitle] = useState("Complete Your Session Enrollment");
  const [notifyMessage, setNotifyMessage] = useState(
    "Please sign in and confirm your current level and profile details so you are added to the active session roster.",
  );
  const [notifySendEmail, setNotifySendEmail] = useState(false);
  const [notifying, setNotifying] = useState(false);
  const [students, setStudents] = useState<Student[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [tableLoading, setTableLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [studentPickerQuery, setStudentPickerQuery] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState<{ isOpen: boolean; id: string }>({ isOpen: false, id: "" });
  const [enrollmentDeleting, setEnrollmentDeleting] = useState(false);

  const [filterSession, setFilterSession] = useState("all");
  const [filterLevel, setFilterLevel] = useState("all");
  const [sortBy, setSortBy] = useState<"time" | "name" | "level">("time");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersRef = useRef<HTMLDivElement>(null);
  const hasLoadedRef = useRef(false);

  const [enrPage, setEnrPage] = useState(1);
  const ENR_PAGE_SIZE = 20;

  const [formData, setFormData] = useState({
    studentId: "",
    sessionId: "",
    level: "100L",
  });

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchTerm), 300);
    return () => clearTimeout(t);
  }, [searchTerm]);

  useEffect(() => {
    setEnrPage(1);
    setSelectedUnenrolled([]);
  }, [filterSession, filterLevel, sortBy, sortOrder, debouncedSearch, viewMode]);

  const fetchDropdowns = useCallback(async () => {
    try {
      const token = await getAccessToken();
      if (!token) return;
      const [studentsRes, sessionsRes] = await Promise.all([
        fetch(getApiUrl("/api/v1/users/?limit=5000"), { headers: { Authorization: `Bearer ${token}` } }),
        fetch(getApiUrl("/api/v1/sessions/"), { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (!studentsRes.ok) await throwApiError(studentsRes, "load students");
      if (!sessionsRes.ok) await throwApiError(sessionsRes, "load sessions");

      const [studentsData, sessionsData] = await Promise.all([studentsRes.json(), sessionsRes.json()]);
      const users = (studentsData.items ?? studentsData) as UserDTO[];
      setStudents(
        users
          .filter((u) => u.role === "student")
          .map((u) => ({
            id: u.id,
            firstName: u.firstName,
            lastName: u.lastName,
            email: u.email,
            matricNumber: u.matricNumber || "",
            gender: u.gender,
          })),
      );
      setSessions(sessionsData);
      const active = sessionsData.find((s: Session) => s.isActive);
      if (active) {
        setFormData((prev) => (prev.sessionId ? prev : { ...prev, sessionId: active.id }));
      }
    } catch (err) {
      setError(getErrorMessage(err, "Failed to load students or sessions"));
    }
  }, [getAccessToken]);

  const fetchEnrollments = useCallback(async () => {
    if (!hasLoadedRef.current) setInitialLoading(true);
    else setTableLoading(true);

    try {
      const token = await getAccessToken();
      if (!token) return;
      const params = new URLSearchParams();
      params.set("limit", String(ENR_PAGE_SIZE));
      params.set("skip", String((enrPage - 1) * ENR_PAGE_SIZE));
      if (filterSession !== "all") params.set("session_id", filterSession);
      if (filterLevel !== "all") params.set("level", filterLevel);
      if (debouncedSearch) params.set("search", debouncedSearch);
      params.set("sort_by", sortBy);
      params.set("sort_order", sortOrder);

      const res = await fetch(getApiUrl(`/api/v1/enrollments/?${params}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "load enrollments");
      const data = await res.json();
      setEnrollments(data.items ?? data);
      setTotalEnrollments(data.total ?? (data.items ?? data).length);
    } catch (err) {
      setError(getErrorMessage(err, "Failed to load enrollments"));
    } finally {
      setTableLoading(false);
      if (!hasLoadedRef.current) {
        hasLoadedRef.current = true;
        setInitialLoading(false);
      }
    }
  }, [getAccessToken, enrPage, filterSession, filterLevel, sortBy, sortOrder, debouncedSearch]);

  const fetchUnenrolled = useCallback(async () => {
    setTableLoading(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const params = new URLSearchParams();
      params.set("limit", String(ENR_PAGE_SIZE));
      params.set("skip", String((enrPage - 1) * ENR_PAGE_SIZE));
      if (filterSession !== "all") params.set("session_id", filterSession);
      if (filterLevel !== "all") params.set("level", filterLevel);
      if (debouncedSearch) params.set("search", debouncedSearch);

      const res = await fetch(getApiUrl(`/api/v1/enrollments/unenrolled?${params}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "load unenrolled students");
      const data = await res.json();
      setUnenrolled(Array.isArray(data.items) ? data.items : []);
      setTotalUnenrolled(Number(data.total || 0));
      setUnenrolledSessionName(data.session?.name || "");
    } catch (err) {
      setError(getErrorMessage(err, "Failed to load unenrolled students"));
    } finally {
      setTableLoading(false);
    }
  }, [getAccessToken, enrPage, filterSession, filterLevel, debouncedSearch]);

  useEffect(() => {
    if (user && userProfile) {
      void fetchDropdowns();
    }
  }, [user, userProfile, fetchDropdowns]);

  useEffect(() => {
    if (user && userProfile) {
      if (viewMode === "enrolled") {
        void fetchEnrollments();
      } else {
        void fetchUnenrolled();
      }
    }
  }, [user, userProfile, viewMode, fetchEnrollments, fetchUnenrolled]);

  useEffect(() => {
    if (user && userProfile && viewMode === "enrolled" && totalUnenrolled === 0) {
      void (async () => {
        try {
          const token = await getAccessToken();
          if (!token) return;
          const res = await fetch(getApiUrl("/api/v1/enrollments/unenrolled?limit=1&skip=0"), {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (res.ok) {
            const d = await res.json();
            setTotalUnenrolled(Number(d.total || 0));
            setUnenrolledSessionName(d.session?.name || "");
          }
        } catch {
          // non-fatal badge fetch
        }
      })();
    }
  }, [user, userProfile, viewMode, totalUnenrolled, getAccessToken]);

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

  const handleCreateEnrollment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.studentId) {
      toast.error("Please select a student");
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl("/api/v1/enrollments/"), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      if (!res.ok) await throwApiError(res, "enroll student");
      await fetchEnrollments();
      if (viewMode === "unenrolled") await fetchUnenrolled();
      void mutate("/api/v1/admin/stats");
      setFormData((prev) => ({ studentId: "", sessionId: prev.sessionId, level: "100L" }));
      setStudentPickerQuery("");
      setShowModal(false);
      toast.success("Student enrolled");
    } catch (err) {
      const msg = getErrorMessage(err, "Failed to enroll student");
      setError(msg);
      toast.error(msg);
    } finally {
      setCreating(false);
    }
  };

  const confirmDeleteEnrollment = async () => {
    setEnrollmentDeleting(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl(`/api/v1/enrollments/${deleteConfirm.id}`), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "delete enrollment");
      await fetchEnrollments();
      if (viewMode === "unenrolled") await fetchUnenrolled();
      void mutate("/api/v1/admin/stats");
      toast.success("Enrollment removed");
      setDeleteConfirm({ isOpen: false, id: "" });
    } catch (err) {
      const msg = getErrorMessage(err, "Failed to delete enrollment");
      setError(msg);
      toast.error(msg);
    } finally {
      setEnrollmentDeleting(false);
    }
  };

  const filteredModalStudents = useMemo(() => {
    const q = studentPickerQuery.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        `${s.firstName} ${s.lastName}`.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.matricNumber.toLowerCase().includes(q),
    );
  }, [students, studentPickerQuery]);

  const handleSendReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotifying(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl("/api/v1/enrollments/notify-unenrolled"), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sessionId: filterSession !== "all" ? filterSession : undefined,
          studentIds: selectedUnenrolled.length > 0 ? selectedUnenrolled : undefined,
          title: notifyTitle.trim(),
          message: notifyMessage.trim(),
          sendEmail: notifySendEmail,
        }),
      });
      if (!res.ok) await throwApiError(res, "send reminder notification");
      const data = await res.json();
      toast.success(data.message || "Reminder sent");
      setNotifyModalOpen(false);
      setSelectedUnenrolled([]);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to send reminder"));
    } finally {
      setNotifying(false);
    }
  };

  const quickEnrollStudent = (stu: UnenrolledStudent) => {
    const targetSession =
      filterSession !== "all" ? filterSession : sessions.find((s) => s.isActive)?.id || "";
    setFormData({
      studentId: stu.id,
      sessionId: targetSession,
      level: LEVELS.includes(stu.currentLevel) ? stu.currentLevel : "100L",
    });
    setStudentPickerQuery(`${stu.firstName} ${stu.lastName}`.trim());
    setShowModal(true);
  };

  const activeFiltersCount = (filterSession !== "all" ? 1 : 0) + (filterLevel !== "all" ? 1 : 0);
  const activeTotal = viewMode === "enrolled" ? totalEnrollments : totalUnenrolled;
  const enrTotalPages = Math.ceil(activeTotal / ENR_PAGE_SIZE);

  const exportEnrollmentsCsv = () => {
    if (enrollments.length === 0) {
      toast.error("No enrollments to export");
      return;
    }
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const headers = ["Student Name", "Matric Number", "Email", "Level", "Session", "Enrolled Date"];
    const rows = enrollments.map((enr) => {
      const fullName = enr.student ? `${enr.student.firstName} ${enr.student.lastName}`.trim() : "";
      const matric = enr.student?.matricNumber || "";
      const email = enr.student?.email || "";
      const sessionName = enr.session?.name || "";
      const enrolledDate = enr.createdAt ? new Date(enr.createdAt).toLocaleDateString("en-NG") : "";
      return [fullName, matric, email, enr.level, sessionName, enrolledDate].map(esc).join(",");
    });
    const csv = [headers.map(esc).join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `iesa-enrollments-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${enrollments.length} enrollment row(s)`);
  };

  if (authLoading || initialLoading) {
    return (
      <div className="min-h-[420px] bg-[#121215] border border-white/[0.1] flex flex-col items-center justify-center gap-4">
        <GearSpinner size={44} tone="light" accentColor="#3EA898" label="Loading enrollments" />
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/45">
          Loading enrollments
        </span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      <ToolHelpModal toolId="admin-enrollments" isOpen={showHelp} onClose={closeHelp} />

      <AdminPageHeader
        kicker="PEOPLE & GOVERNANCE · ROSTERS"
        title="Enrollments."
        subtitle="Assign students to academic sessions and manage level rosters across 100L–500L."
        action={
          <div className="flex flex-wrap items-center gap-[6px]">
            <PermissionGate permission="enrollment:create">
              <button
                type="button"
                onClick={() => setShowModal(true)}
                className={`${TACTILE_CRIMSON} nd-tactile-join-left px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-1.5 cursor-pointer`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Enroll Student</span>
              </button>
            </PermissionGate>
            <button
              type="button"
              onClick={exportEnrollmentsCsv}
              disabled={enrollments.length === 0}
              className={`${TACTILE_GHOST} nd-tactile-join-mid px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer`}
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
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
            label: "TOTAL ENROLLMENTS",
            value: totalEnrollments.toLocaleString("en-US"),
            sublabel: activeFiltersCount > 0 ? "Matching active filters" : "All session rosters",
            accentColor: "#3EA898",
          },
          {
            label: "REGISTERED STUDENTS",
            value: students.length.toLocaleString("en-US"),
            sublabel: "Available for enrollment",
            accentColor: "#84CC3D",
          },
          {
            label: "ACTIVE FILTER",
            value: filterLevel !== "all" ? filterLevel : "ALL",
            sublabel: filterSession === "all" ? "All sessions" : "Session-scoped",
            accentColor: "#E0B434",
          },
          {
            label: "SHOWING",
            value: String(enrollments.length),
            delta: `PG ${enrPage}/${Math.max(1, enrTotalPages)}`,
            sublabel: "Records on current page",
            accentColor: "#8E74D1",
          },
        ]}
      />

      {error && (
        <div role="alert" className="bg-[#F02B42]/12 border border-[#F02B42]/50 px-4 py-3 text-sm text-[#FF99A6]">
          {error}
        </div>
      )}

      <section className={`${ADMIN_PANEL} space-y-5`}>
        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-dashed border-white/15 pb-4" ref={filtersRef}>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex border border-white/15 bg-[#0B0B0E]">
              <button
                type="button"
                onClick={() => setViewMode("enrolled")}
                className={`px-3.5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer transition-colors ${
                  viewMode === "enrolled"
                    ? "bg-white text-[#070707]"
                    : "text-white/60 hover:text-white"
                }`}
              >
                Enrolled ({totalEnrollments})
              </button>
              <button
                type="button"
                onClick={() => setViewMode("unenrolled")}
                className={`px-3.5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer transition-colors border-l border-white/15 inline-flex items-center gap-1.5 ${
                  viewMode === "unenrolled"
                    ? "bg-[#F02B42] text-white"
                    : "text-white/60 hover:text-white"
                }`}
              >
                <span>Unenrolled</span>
                <span
                  className={`px-1.5 py-0.5 text-[9px] ${
                    viewMode === "unenrolled"
                      ? "bg-[#070707] text-white"
                      : totalUnenrolled > 0
                        ? "bg-[#F02B42]/25 text-[#FF9AA6]"
                        : "bg-white/10 text-white/60"
                  }`}
                >
                  {totalUnenrolled}
                </span>
              </button>
            </div>

            {viewMode === "unenrolled" && totalUnenrolled > 0 && (
              <PermissionGate permission="enrollment:create">
                <button
                  type="button"
                  onClick={() => setNotifyModalOpen(true)}
                  className={`${TACTILE_CRIMSON} px-3.5 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-1.5 cursor-pointer`}
                >
                  <Bell className="h-3.5 w-3.5" />
                  <span>
                    {selectedUnenrolled.length > 0
                      ? `Remind Selected (${selectedUnenrolled.length})`
                      : "Remind All Unenrolled"}
                  </span>
                </button>
              </PermissionGate>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-white/35" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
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
                  ? "border-[#3EA898] bg-[#3EA898]/15 text-white"
                  : "border-white/15 bg-white/[0.04] text-white/75 hover:border-white/40"
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Filters{activeFiltersCount > 0 ? ` (${activeFiltersCount})` : ""}</span>
            </button>
          </div>

          {filtersOpen && (
            <div className="absolute right-0 top-[calc(100%+8px)] z-30 w-full sm:w-[460px] bg-[#141418] border border-white/20 p-4 shadow-[0_20px_50px_rgba(0,0,0,0.75)] grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={ADMIN_LABEL}>Session</label>
                <select value={filterSession} onChange={(e) => setFilterSession(e.target.value)} className={ADMIN_SELECT}>
                  <option value="all">All Sessions</option>
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} {s.isActive ? "(Active)" : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={ADMIN_LABEL}>Level</label>
                <select value={filterLevel} onChange={(e) => setFilterLevel(e.target.value)} className={ADMIN_SELECT}>
                  <option value="all">All Levels</option>
                  {LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>{lvl}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={ADMIN_LABEL}>Sort By</label>
                <select value={sortBy} onChange={(e) => setSortBy(e.target.value as "time" | "name" | "level")} className={ADMIN_SELECT}>
                  <option value="time">Enrolled Date</option>
                  <option value="name">Name</option>
                  <option value="level">Level</option>
                </select>
              </div>
              <div>
                <label className={ADMIN_LABEL}>Order</label>
                <select value={sortOrder} onChange={(e) => setSortOrder(e.target.value as "asc" | "desc")} className={ADMIN_SELECT}>
                  <option value="desc">Descending</option>
                  <option value="asc">Ascending</option>
                </select>
              </div>
            </div>
          )}
        </div>

        <div className="relative min-h-[260px]">
          {tableLoading && (
            <div className="absolute inset-0 z-20 bg-[#121215]/80 backdrop-blur-[1px] flex items-center justify-center">
              <GearSpinner size={36} tone="light" accentColor="#3EA898" label="Refreshing enrollments" />
            </div>
          )}

          {viewMode === "unenrolled" ? (
            <>
              <div className="hidden md:block overflow-x-auto border border-white/[0.1]">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#0B0B0E] border-b border-white/15">
                      <th className="px-4 py-3 w-10">
                        <input
                          type="checkbox"
                          checked={unenrolled.length > 0 && selectedUnenrolled.length === unenrolled.length}
                          onChange={(e) =>
                            setSelectedUnenrolled(e.target.checked ? unenrolled.map((u) => u.id) : [])
                          }
                          className="h-4 w-4 accent-[#F02B42]"
                          aria-label="Select all unenrolled students"
                        />
                      </th>
                      <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Student</th>
                      <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Matric</th>
                      <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Level</th>
                      <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Profile</th>
                      <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.07]">
                    {unenrolled.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-16 text-center font-mono text-xs uppercase tracking-[0.14em] text-[#84CC3D]">
                          Every active student is enrolled{unenrolledSessionName ? ` in ${unenrolledSessionName}` : ""}
                        </td>
                      </tr>
                    ) : (
                      unenrolled.map((stu) => {
                        const checked = selectedUnenrolled.includes(stu.id);
                        return (
                          <tr key={stu.id} className="hover:bg-white/[0.03] transition-colors">
                            <td className="px-4 py-3.5">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) =>
                                  setSelectedUnenrolled((prev) =>
                                    e.target.checked ? [...prev, stu.id] : prev.filter((id) => id !== stu.id),
                                  )
                                }
                                className="h-4 w-4 accent-[#F02B42]"
                                aria-label={`Select ${stu.firstName} ${stu.lastName}`}
                              />
                            </td>
                            <td className="px-4 py-3.5">
                              <p className="text-sm font-medium text-white">
                                {stu.firstName} {stu.lastName}
                              </p>
                              <p className="font-mono text-[10.5px] text-white/45">{stu.email}</p>
                            </td>
                            <td className="px-4 py-3.5 font-mono text-xs text-white/70">
                              {stu.matricNumber || "—"}
                            </td>
                            <td className="px-4 py-3.5">
                              {stu.currentLevel ? (
                                <span className="px-2 py-0.5 border border-white/15 bg-white/[0.05] font-mono text-[10px] font-bold text-white">
                                  {stu.currentLevel}
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 border border-[#F02B42]/45 bg-[#F02B42]/15 font-mono text-[10px] font-bold text-[#FF9AA6]">
                                  Missing
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3.5">
                              <span
                                className={`px-2 py-0.5 border font-mono text-[9.5px] font-bold uppercase tracking-[0.08em] ${
                                  stu.hasCompletedOnboarding
                                    ? "border-[#84CC3D]/40 bg-[#84CC3D]/12 text-[#84CC3D]"
                                    : "border-[#E0B434]/40 bg-[#E0B434]/12 text-[#E0B434]"
                                }`}
                              >
                                {stu.hasCompletedOnboarding ? "Complete" : "Incomplete"}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-right whitespace-nowrap">
                              <PermissionGate permission="enrollment:create">
                                <button
                                  type="button"
                                  onClick={() => quickEnrollStudent(stu)}
                                  className="h-8 px-3 inline-flex items-center gap-1.5 border border-[#3EA898]/45 bg-[#3EA898]/15 text-[#7DE2D1] hover:bg-[#3EA898] hover:text-[#070707] font-mono text-[10px] font-bold uppercase tracking-[0.08em] transition-colors cursor-pointer"
                                >
                                  <UserPlus className="h-3.5 w-3.5" />
                                  Enroll
                                </button>
                              </PermissionGate>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden space-y-3">
                {unenrolled.length === 0 ? (
                  <div className="border border-dashed border-[#84CC3D]/40 py-12 text-center font-mono text-xs uppercase tracking-[0.14em] text-[#84CC3D]">
                    Every active student is enrolled
                  </div>
                ) : (
                  unenrolled.map((stu) => (
                    <div key={stu.id} className="bg-[#16161B] border border-white/[0.1] p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white truncate">
                            {stu.firstName} {stu.lastName}
                          </p>
                          <p className="font-mono text-[10.5px] text-white/45 truncate">{stu.email}</p>
                        </div>
                        <span
                          className={`shrink-0 px-2 py-0.5 border font-mono text-[9px] font-bold uppercase ${
                            stu.hasCompletedOnboarding
                              ? "border-[#84CC3D]/40 text-[#84CC3D]"
                              : "border-[#E0B434]/40 text-[#E0B434]"
                          }`}
                        >
                          {stu.hasCompletedOnboarding ? "Complete" : "Incomplete"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="font-mono text-[10px] text-white/60">
                          Level: {stu.currentLevel || "Missing"} · {stu.matricNumber || "No matric"}
                        </span>
                        <PermissionGate permission="enrollment:create">
                          <button
                            type="button"
                            onClick={() => quickEnrollStudent(stu)}
                            className="h-8 px-3 inline-flex items-center gap-1 border border-[#3EA898]/45 bg-[#3EA898]/15 text-[#7DE2D1] font-mono text-[10px] font-bold uppercase cursor-pointer"
                          >
                            <UserPlus className="h-3.5 w-3.5" />
                            Enroll
                          </button>
                        </PermissionGate>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          ) : (
          <>
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto border border-white/[0.1]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#0B0B0E] border-b border-white/15">
                  <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Student</th>
                  <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Matric</th>
                  <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Session</th>
                  <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Level</th>
                  <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Enrolled</th>
                  <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.07]">
                {enrollments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-16 text-center font-mono text-xs uppercase tracking-[0.14em] text-white/40">
                      No enrollments found
                    </td>
                  </tr>
                ) : (
                  enrollments.map((enr) => (
                    <tr key={enr.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="h-9 w-9 shrink-0 bg-[#3EA898]/15 border border-[#3EA898]/40 flex items-center justify-center font-mono text-xs font-bold text-[#7DE2D1]">
                            {enr.student ? `${enr.student.firstName?.[0] || ""}${enr.student.lastName?.[0] || ""}` : "?"}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-white truncate">
                              {enr.student?.firstName} {enr.student?.lastName}
                            </p>
                            <p className="font-mono text-[10.5px] text-white/45 truncate">
                              {enr.student?.email}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-white/70">
                        {enr.student?.matricNumber || "—"}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-white/80">{enr.session?.name || "—"}</span>
                          {enr.session?.isActive && (
                            <span className="px-1.5 py-0.5 bg-[#84CC3D]/15 border border-[#84CC3D]/40 font-mono text-[9px] font-bold uppercase text-[#B4EC77]">
                              Live
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="px-2 py-0.5 border border-white/15 bg-white/[0.05] font-mono text-[10px] font-bold text-white">
                          {enr.level}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[11px] text-white/50 tabular-nums">
                        {enr.createdAt ? new Date(enr.createdAt).toLocaleDateString("en-NG") : "—"}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <PermissionGate permission="enrollment:delete">
                          <button
                            type="button"
                            onClick={() => setDeleteConfirm({ isOpen: true, id: enr.id })}
                            aria-label="Delete enrollment"
                            className="h-8 w-8 inline-flex items-center justify-center border border-white/15 text-white/55 hover:border-[#F02B42] hover:text-[#F02B42] transition-colors cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </PermissionGate>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {enrollments.length === 0 ? (
              <div className="border border-dashed border-white/15 py-12 text-center font-mono text-xs uppercase tracking-[0.14em] text-white/40">
                No enrollments found
              </div>
            ) : (
              enrollments.map((enr) => (
                <div key={enr.id} className="bg-[#16161B] border border-white/[0.1] p-4 flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-semibold text-white truncate">
                      {enr.student?.firstName} {enr.student?.lastName}
                    </p>
                    <p className="font-mono text-[10.5px] text-white/45 truncate">
                      {enr.student?.matricNumber || enr.student?.email}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1 font-mono text-[10px]">
                      <span className="px-1.5 py-0.5 border border-white/15 text-white">{enr.level}</span>
                      <span className="text-white/55">{enr.session?.name}</span>
                    </div>
                  </div>
                  <PermissionGate permission="enrollment:delete">
                    <button
                      type="button"
                      onClick={() => setDeleteConfirm({ isOpen: true, id: enr.id })}
                      aria-label="Delete enrollment"
                      className="h-8 w-8 shrink-0 inline-flex items-center justify-center border border-white/15 text-white/55 hover:border-[#F02B42] hover:text-[#F02B42] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </PermissionGate>
                </div>
              ))
            )}
          </div>
          </>
          )}

          <Pagination variant="dark" page={enrPage} totalPages={enrTotalPages} onPage={setEnrPage} className="mt-5" />
        </div>
      </section>

      {/* Create Enrollment Modal */}
      <AdminModal
        isOpen={showModal}
        onClose={() => !creating && setShowModal(false)}
        kicker="NEW ENROLLMENT"
        title="Enroll Student"
        accentColor="#3EA898"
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
              form="enroll-form"
              disabled={creating}
              className={`${TACTILE_SNOW} nd-tactile-join-right px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer`}
            >
              {creating && <GearSpinner size={14} label="Enrolling" />}
              <span>{creating ? "Enrolling..." : "Enroll Student"}</span>
            </button>
          </>
        }
      >
        <form id="enroll-form" onSubmit={handleCreateEnrollment} className="space-y-4">
          <div>
            <label className={ADMIN_LABEL}>Find Student</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-white/35" />
              <input
                type="text"
                value={studentPickerQuery}
                onChange={(e) => setStudentPickerQuery(e.target.value)}
                placeholder="Filter list by name, email, or matric..."
                className={`${ADMIN_INPUT} pl-9`}
              />
            </div>
          </div>

          <div>
            <label className={ADMIN_LABEL}>
              Student ({filteredModalStudents.length} matching)
            </label>
            <select
              value={formData.studentId}
              onChange={(e) => setFormData({ ...formData, studentId: e.target.value })}
              required
              className={ADMIN_SELECT}
            >
              <option value="">Select a student</option>
              {filteredModalStudents.slice(0, 150).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.firstName} {s.lastName} ({s.matricNumber || s.email})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={ADMIN_LABEL}>Session</label>
              <select
                value={formData.sessionId}
                onChange={(e) => setFormData({ ...formData, sessionId: e.target.value })}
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
              <label className={ADMIN_LABEL}>Level</label>
              <select
                value={formData.level}
                onChange={(e) => setFormData({ ...formData, level: e.target.value })}
                required
                className={ADMIN_SELECT}
              >
                {LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>{lvl}</option>
                ))}
              </select>
            </div>
          </div>
        </form>
      </AdminModal>

      {/* Notify Unenrolled Students Modal */}
      <AdminModal
        isOpen={notifyModalOpen}
        onClose={() => !notifying && setNotifyModalOpen(false)}
        kicker="ROSTER REMINDER"
        title={
          selectedUnenrolled.length > 0
            ? `Notify ${selectedUnenrolled.length} Selected Student(s)`
            : `Notify All Unenrolled Students (${totalUnenrolled})`
        }
        accentColor="#F02B42"
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={notifying}
              onClick={() => setNotifyModalOpen(false)}
              className={`${TACTILE_GHOST} px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="notify-unenrolled-form"
              disabled={notifying || !notifyMessage.trim()}
              className={`${TACTILE_CRIMSON} px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer`}
            >
              {notifying && <GearSpinner size={14} label="Sending" />}
              <span>{notifying ? "Sending..." : "Send Reminder"}</span>
            </button>
          </>
        }
      >
        <form id="notify-unenrolled-form" onSubmit={handleSendReminder} className="space-y-4">
          <div>
            <label className={ADMIN_LABEL}>Notification Title</label>
            <input
              type="text"
              required
              maxLength={120}
              value={notifyTitle}
              onChange={(e) => setNotifyTitle(e.target.value)}
              className={ADMIN_INPUT}
            />
          </div>
          <div>
            <label className={ADMIN_LABEL}>Message</label>
            <textarea
              required
              rows={4}
              maxLength={600}
              value={notifyMessage}
              onChange={(e) => setNotifyMessage(e.target.value)}
              className={ADMIN_INPUT}
            />
          </div>
          <label className="flex items-center gap-2.5 text-sm text-white/85 cursor-pointer">
            <input
              type="checkbox"
              checked={notifySendEmail}
              onChange={(e) => setNotifySendEmail(e.target.checked)}
              className="h-4 w-4 accent-[#F02B42]"
            />
            <span>Also send an email copy</span>
          </label>
        </form>
      </AdminModal>

      <AdminConfirmModal
        isOpen={deleteConfirm.isOpen}
        onClose={() => !enrollmentDeleting && setDeleteConfirm({ isOpen: false, id: "" })}
        onConfirm={confirmDeleteEnrollment}
        title="Delete Enrollment"
        message="Remove this student enrollment from the selected academic session?"
        confirmLabel="Delete"
        variant="danger"
        isLoading={enrollmentDeleting}
      />
    </div>
  );
}

export default withAuth(EnrollmentsPage, {
  requiredPermission: "enrollment:view",
});
