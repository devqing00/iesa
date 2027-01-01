"use client";

import { useState, useEffect, useCallback } from "react";
import { Calendar, GraduationCap, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { useSession } from "@/context/SessionContext";
import { withAuth, PermissionGate } from "@/lib/withAuth";
import { getApiUrl } from "@/lib/api";
import { throwApiError, getErrorMessage } from "@/lib/adminApiError";
import { SessionSchema, flattenZodErrors, type SessionFormData } from "@/lib/schemas";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { ToolHelpModal, useToolHelp } from "@/components/ui/ToolHelpModal";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import {
  ADMIN_INPUT,
  ADMIN_LABEL,
  ADMIN_PANEL,
  AdminConfirmModal,
  AdminModal,
} from "@/components/admin/AdminModal";
import AcademicCalendarTab from "@/components/admin/AcademicCalendarTab";
import {
  TACTILE_CRIMSON,
  TACTILE_GHOST,
  TACTILE_LIME,
  TACTILE_SNOW,
} from "@/components/student/StudentPrimitives";

/* ─── Types ─────────────────────────────────────────────────── */

interface Session {
  id: string;
  name: string;
  startDate?: string;
  endDate?: string;
  semester1StartDate?: string;
  semester1EndDate?: string;
  semester2StartDate?: string;
  semester2EndDate?: string;
  currentSemester: 1 | 2;
  isActive: boolean;
  createdAt: string;
}

interface AcademicMode {
  holidayMode: boolean;
  isHolidayMode: boolean;
  sessionName?: string | null;
  sessionConcluded: boolean;
  holidayLabel: string;
  holidayMessage: string;
  expectedResumptionDate?: string | null;
  reason: string;
}

interface RolloverPreview {
  sessionId: string;
  sessionName: string;
  isConcluded: boolean;
  concludedAt?: string | null;
  suggestedGraduationYear: number;
  ipeOnly: boolean;
  transitions: {
    fromLevel: string;
    toLevel: string;
    ipeCount: number;
    externalCount: number;
    selectedCount: number;
  }[];
  totalWillGraduate: number;
  totalWillPromote: number;
  alreadyProcessedCount: number;
  graduatingRolesToRevoke?: {
    userId: string;
    name: string;
    email: string;
    positions: string[];
  }[];
  graduatingSuperAdmins?: {
    userId: string;
    name: string;
    email: string;
  }[];
  remainingUndergraduateSuperAdmins?: number;
  superAdminLockoutWarning?: boolean;
  readiness?: {
    pendingBankTransfers500L: number;
    pendingBankTransfersTotal: number;
    pendingPressReviews: number;
    pendingTeamApplications500L: number;
    activeTimpPairs: number;
    oldSessionClassRepRoles: number;
  };
  graduatingStudents?: {
    id: string;
    name: string;
    matricNumber: string;
    email: string;
  }[];
}

function formatDate(d?: string | null): string {
  if (!d) return "Not set";
  const parsed = new Date(d);
  return Number.isNaN(parsed.getTime())
    ? "Not set"
    : parsed.toLocaleDateString("en-NG", { month: "short", day: "numeric", year: "numeric" });
}

/* ─── Component ─────────────────────────────────────────────── */

function AdminSessionsPage() {
  const { user, getAccessToken } = useAuth();
  const { showHelp, openHelp, closeHelp } = useToolHelp("admin-sessions");
  const { refreshSessions } = useSession();

  const [activeTab, setActiveTab] = useState<"sessions" | "calendar">("sessions");
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingSession, setEditingSession] = useState<Session | null>(null);
  const [saving, setSaving] = useState(false);

  const [activateConfirm, setActivateConfirm] = useState<{ isOpen: boolean; id: string; name: string }>({
    isOpen: false,
    id: "",
    name: "",
  });
  const [deleteConfirm, setDeleteConfirm] = useState<{ isOpen: boolean; id: string; name: string }>({
    isOpen: false,
    id: "",
    name: "",
  });
  const [activating, setActivating] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [rolloverTarget, setRolloverTarget] = useState<Session | null>(null);
  const [rolloverPreview, setRolloverPreview] = useState<RolloverPreview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [executingRollover, setExecutingRollover] = useState(false);
  const [gradYear, setGradYear] = useState(2026);
  const [graduateFinalYear, setGraduateFinalYear] = useState(true);
  const [promoteUndergrads, setPromoteUndergrads] = useState(true);
  const [ipeOnlyRollover, setIpeOnlyRollover] = useState(true);
  const [targetSessionId, setTargetSessionId] = useState("");
  const [autoEnrollTarget, setAutoEnrollTarget] = useState(true);
  const [activateTarget, setActivateTarget] = useState(false);
  const [enterHolidayMode, setEnterHolidayMode] = useState(true);
  const [rolloverHolidayLabel, setRolloverHolidayLabel] = useState("");
  const [rolloverResumption, setRolloverResumption] = useState("");
  const [excludeUserIds, setExcludeUserIds] = useState<string[]>([]);
  const [excludeSearch, setExcludeSearch] = useState("");
  const [showExcludeList, setShowExcludeList] = useState(false);
  const [revokeSuperAdminOnGrad, setRevokeSuperAdminOnGrad] = useState(false);
  const [closeConcludedTimpPairs, setCloseConcludedTimpPairs] = useState(true);
  const [revokeOldClassRepsOnPromote, setRevokeOldClassRepsOnPromote] = useState(true);

  // Holiday / Session Break Mode state
  const [academicMode, setAcademicMode] = useState<AcademicMode | null>(null);
  const [holidayLabelDraft, setHolidayLabelDraft] = useState("Session Break");
  const [holidayMessageDraft, setHolidayMessageDraft] = useState(
    "Academic session break is active. Regular lectures and timetable alerts are paused.",
  );
  const [resumptionDraft, setResumptionDraft] = useState("");
  const [savingHolidayMode, setSavingHolidayMode] = useState(false);

  // Activate session smart options
  const [activateAutoEnroll, setActivateAutoEnroll] = useState(true);
  const [activateExitHoliday, setActivateExitHoliday] = useState(true);

  const [formErrors, setFormErrors] = useState<Partial<Record<keyof SessionFormData, string>>>({});
  const [formData, setFormData] = useState({
    name: "",
    semester1StartDate: "",
    semester1EndDate: "",
    semester2StartDate: "",
    semester2EndDate: "",
    isActive: false,
  });

  const resetForm = () => {
    setFormErrors({});
    setFormData({
      name: "",
      semester1StartDate: "",
      semester1EndDate: "",
      semester2StartDate: "",
      semester2EndDate: "",
      isActive: false,
    });
  };

  const fetchSessions = useCallback(async () => {
    if (!user) return;
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/sessions/"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "load sessions");
      setSessions(await res.json());
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to load sessions"));
    } finally {
      setLoading(false);
    }
  }, [user, getAccessToken]);

  const fetchAcademicMode = useCallback(async () => {
    try {
      const res = await fetch(getApiUrl("/api/v1/settings/academic-mode"));
      if (!res.ok) return;
      const mode: AcademicMode = await res.json();
      setAcademicMode(mode);
      setHolidayLabelDraft(mode.holidayLabel || "Session Break");
      setHolidayMessageDraft(
        mode.holidayMessage ||
          "Academic session break is active. Regular lectures and timetable alerts are paused.",
      );
      setResumptionDraft(mode.expectedResumptionDate || "");
    } catch {
      /* non-fatal */
    }
  }, []);

  const saveHolidayMode = async (nextHolidayMode: boolean) => {
    if (!user) return;
    setSavingHolidayMode(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/settings/academic-mode"), {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          holidayMode: nextHolidayMode,
          holidayLabel: holidayLabelDraft.trim() || "Session Break",
          holidayMessage: holidayMessageDraft.trim() || undefined,
          expectedResumptionDate: resumptionDraft.trim() || null,
          reason: nextHolidayMode ? "post_session" : "manual",
        }),
      });
      if (!res.ok) await throwApiError(res, "update holiday mode");
      const updated: AcademicMode = await res.json();
      setAcademicMode(updated);
      toast.success(
        nextHolidayMode
          ? "Holiday / Session Break Mode enabled — lecture alerts paused."
          : "Holiday Mode disabled — session resumed.",
      );
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to update holiday mode"));
    } finally {
      setSavingHolidayMode(false);
    }
  };

  useEffect(() => {
    void fetchSessions();
    void fetchAcademicMode();
  }, [fetchSessions, fetchAcademicMode]);

  const handleSaveSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setFormErrors({});
    const parsed = SessionSchema.safeParse(formData);
    if (!parsed.success) {
      setFormErrors(flattenZodErrors<SessionFormData>(parsed.error));
      toast.error("Please fix the form errors");
      return;
    }

    setSaving(true);
    try {
      const token = await getAccessToken();
      const isEdit = Boolean(editingSession);
      const url = isEdit
        ? getApiUrl(`/api/v1/sessions/${editingSession!.id}`)
        : getApiUrl("/api/v1/sessions/");
      const res = await fetch(url, {
        method: isEdit ? "PATCH" : "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(formData),
      });
      if (!res.ok) await throwApiError(res, isEdit ? "update session" : "create session");
      await fetchSessions();
      await refreshSessions();
      setShowCreateModal(false);
      setEditingSession(null);
      resetForm();
      toast.success(isEdit ? "Session updated" : "Session created");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to save session"));
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (session: Session) => {
    setEditingSession(session);
    setFormErrors({});
    setFormData({
      name: session.name,
      semester1StartDate: session.semester1StartDate ? session.semester1StartDate.split("T")[0] : "",
      semester1EndDate: session.semester1EndDate ? session.semester1EndDate.split("T")[0] : "",
      semester2StartDate: session.semester2StartDate ? session.semester2StartDate.split("T")[0] : "",
      semester2EndDate: session.semester2EndDate ? session.semester2EndDate.split("T")[0] : "",
      isActive: session.isActive,
    });
    setShowCreateModal(true);
  };

  const toggleActive = async (sessionId: string) => {
    if (!user) return;
    setActivating(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/sessions/${sessionId}`), {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          isActive: true,
          autoEnrollUndergrads: activateAutoEnroll,
          exitHolidayMode: activateExitHoliday,
        }),
      });
      if (!res.ok) await throwApiError(res, "set active session");
      await fetchSessions();
      await fetchAcademicMode();
      await refreshSessions();
      toast.success("Session activated");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to activate session"));
    } finally {
      setActivating(false);
    }
  };

  const deleteSession = async (sessionId: string) => {
    if (!user) return;
    setDeleting(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/sessions/${sessionId}`), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "delete session");
      await fetchSessions();
      await refreshSessions();
      toast.success("Session deleted");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to delete session"));
    } finally {
      setDeleting(false);
    }
  };

  const openRolloverModal = async (session: Session, ipeOnlyFlag = true) => {
    setRolloverTarget(session);
    setLoadingPreview(true);
    setRolloverPreview(null);
    setExcludeUserIds([]);
    setExcludeSearch("");
    setShowExcludeList(false);
    setRevokeSuperAdminOnGrad(false);
    setRolloverHolidayLabel(`Session Break · ${session.name} Concluded`);
    try {
      const token = await getAccessToken();
      const res = await fetch(
        getApiUrl(`/api/v1/sessions/${session.id}/rollover-preview?ipe_only=${ipeOnlyFlag}`),
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (!res.ok) await throwApiError(res, "load rollover preview");
      const data: RolloverPreview = await res.json();
      setRolloverPreview(data);
      setGradYear(data.suggestedGraduationYear || 2026);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to preview rollover"));
    } finally {
      setLoadingPreview(false);
    }
  };

  const executeSessionRollover = async () => {
    if (!rolloverTarget) return;
    setExecutingRollover(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(
        getApiUrl(`/api/v1/sessions/${rolloverTarget.id}/conclude-and-promote`),
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            graduationYear: gradYear,
            graduateFinalYear,
            promoteUndergraduates: promoteUndergrads,
            ipeOnly: ipeOnlyRollover,
            sendAlumniWelcomeNotification: true,
            targetSessionId: targetSessionId || null,
            autoEnrollInTargetSession: Boolean(targetSessionId) && autoEnrollTarget,
            activateTargetSession: Boolean(targetSessionId) && activateTarget,
            enterHolidayMode: !(Boolean(targetSessionId) && activateTarget) && enterHolidayMode,
            holidayLabel: rolloverHolidayLabel.trim() || undefined,
            expectedResumptionDate: rolloverResumption.trim() || null,
            excludeUserIds,
            revokeSuperAdminOnGraduation: revokeSuperAdminOnGrad,
            closeConcludedTimpPairs,
            revokeOldClassRepsOnPromote: promoteUndergrads && revokeOldClassRepsOnPromote,
            closeGraduatedTeamApplications: true,
          }),
        },
      );
      if (!res.ok) await throwApiError(res, "execute rollover");
      const result = await res.json();
      const parts: string[] = [
        `${result.graduatedCount ?? 0} transitioned to Alumni`,
      ];
      if (result.revokedRolesCount) parts.push(`${result.revokedRolesCount} role(s) revoked`);
      if (result.holidayModeActivated) parts.push("Holiday Mode enabled");
      if (result.enrolledInTargetSession) {
        parts.push(`${result.enrolledInTargetSession} enrolled into ${result.targetSessionName}`);
      }
      if (result.superAdminPreservedForSafety) {
        parts.push("Super Admin preserved (Zero-Lockout safeguard)");
      }
      toast.success(`Session concluded: ${parts.join(" · ")}.`);
      setRolloverTarget(null);
      setRolloverPreview(null);
      setTargetSessionId("");
      setActivateTarget(false);
      await fetchSessions();
      await fetchAcademicMode();
      await refreshSessions();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to execute rollover"));
    } finally {
      setExecutingRollover(false);
    }
  };

  const activeSession = sessions.find((s) => s.isActive);
  const inactiveSessions = sessions.filter((s) => !s.isActive);

  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      <ToolHelpModal toolId="admin-sessions" isOpen={showHelp} onClose={closeHelp} />

      <AdminPageHeader
        kicker="PEOPLE & GOVERNANCE · ACADEMIC YEARS"
        title="Academic Sessions."
        subtitle="Manage session timelines, calendar milestones, and end-of-session level rollovers."
        action={
          <div className="flex flex-wrap items-center">
            <PermissionGate permission="session:create">
              <button
                type="button"
                onClick={() => {
                  setEditingSession(null);
                  resetForm();
                  setShowCreateModal(true);
                }}
                className={`${TACTILE_CRIMSON} nd-tactile-join-left px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-1.5 cursor-pointer`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New Session</span>
              </button>
            </PermissionGate>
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
            label: "TOTAL SESSIONS",
            value: String(sessions.length),
            sublabel: "Configured academic years",
            accentColor: "#F02B42",
          },
          {
            label: "ACTIVE SESSION",
            value: activeSession?.name || "NONE",
            sublabel: activeSession ? "Currently live" : "Activate a session",
            accentColor: "#84CC3D",
          },
          {
            label: "CURRENT SEMESTER",
            value: activeSession ? `SEM ${activeSession.currentSemester}` : "—",
            sublabel: "Derived from dates",
            accentColor: "#3EA898",
          },
          {
            label: "ARCHIVED",
            value: String(inactiveSessions.length),
            sublabel: "Inactive sessions",
            accentColor: "#8E74D1",
          },
        ]}
      />

      <section className={`${ADMIN_PANEL} space-y-5`}>
        {/* Unified Tabs */}
        <div className="flex items-center justify-between border-b border-dashed border-white/15 pb-4">
          <div className="inline-flex border border-white/15 bg-white/[0.04] p-0.5">
            <button
              type="button"
              onClick={() => setActiveTab("sessions")}
              className={`px-4 py-1.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                activeTab === "sessions" ? "bg-white text-[#070707]" : "text-white/60 hover:text-white"
              }`}
            >
              Sessions
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("calendar")}
              className={`px-4 py-1.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                activeTab === "calendar" ? "bg-white text-[#070707]" : "text-white/60 hover:text-white"
              }`}
            >
              Academic Calendar
            </button>
          </div>
        </div>

        {activeTab === "calendar" ? (
          <AcademicCalendarTab selectedSemester={activeSession?.currentSemester ?? null} />
        ) : loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3">
            <GearSpinner size={40} tone="light" accentColor="#84CC3D" label="Loading sessions" />
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/45">
              Loading sessions
            </span>
          </div>
        ) : sessions.length === 0 ? (
          <div className="border border-dashed border-white/15 py-16 text-center space-y-2">
            <Calendar className="h-6 w-6 text-white/30 mx-auto" />
            <p className="font-mono text-xs uppercase tracking-[0.14em] text-white/45">
              No academic sessions yet
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Holiday / Session Break Mode Control Panel */}
            <PermissionGate permission="session:edit">
              <div
                className={`border p-5 sm:p-6 space-y-4 ${
                  academicMode?.isHolidayMode
                    ? "bg-[#15120A] border-[#E0B434]/50 border-l-[3px] border-l-[#E0B434]"
                    : "bg-[#0B0B0E] border-white/15 border-l-[3px] border-l-[#3EA898]"
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.14em] border ${
                          academicMode?.isHolidayMode
                            ? "bg-[#E0B434]/15 border-[#E0B434]/60 text-[#F5D66F]"
                            : "bg-[#3EA898]/15 border-[#3EA898]/60 text-[#7EE0D0]"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 ${
                            academicMode?.isHolidayMode ? "bg-[#E0B434]" : "bg-[#3EA898]"
                          }`}
                        />
                        {academicMode?.isHolidayMode ? "Holiday / Session Break Active" : "In Session"}
                      </span>
                      {academicMode?.sessionConcluded && (
                        <span className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-white/50">
                          Auto-active (session concluded)
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-white/60">
                      Pauses all lecture alerts, timetable reminders, and live class banners across Student, Admin, Alumni, and IESA AI until you resume.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={savingHolidayMode}
                    onClick={() => saveHolidayMode(!academicMode?.holidayMode)}
                    className={`shrink-0 px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] border cursor-pointer disabled:opacity-50 transition-colors ${
                      academicMode?.holidayMode
                        ? "border-white/30 bg-white text-[#070707] hover:bg-[#84CC3D]"
                        : "border-[#E0B434]/70 bg-[#E0B434]/15 text-[#F5D66F] hover:bg-[#E0B434] hover:text-[#070707]"
                    }`}
                  >
                    {savingHolidayMode
                      ? "Saving..."
                      : academicMode?.holidayMode
                        ? "Exit Holiday Mode"
                        : "Enter Holiday Mode"}
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-dashed border-white/10">
                  <div>
                    <label className={ADMIN_LABEL}>Break Label</label>
                    <input
                      value={holidayLabelDraft}
                      onChange={(e) => setHolidayLabelDraft(e.target.value)}
                      placeholder="Session Break"
                      className={ADMIN_INPUT}
                    />
                  </div>
                  <div>
                    <label className={ADMIN_LABEL}>Expected Resumption (Optional)</label>
                    <input
                      type="date"
                      value={resumptionDraft}
                      onChange={(e) => setResumptionDraft(e.target.value)}
                      className={ADMIN_INPUT}
                    />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="button"
                      disabled={savingHolidayMode}
                      onClick={() => saveHolidayMode(Boolean(academicMode?.holidayMode))}
                      className={`${TACTILE_GHOST} w-full py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer disabled:opacity-50`}
                    >
                      Save Break Notice
                    </button>
                  </div>
                </div>
                <div>
                  <label className={ADMIN_LABEL}>Notice Message</label>
                  <input
                    value={holidayMessageDraft}
                    onChange={(e) => setHolidayMessageDraft(e.target.value)}
                    placeholder="Academic session break is active..."
                    className={ADMIN_INPUT}
                  />
                </div>
              </div>
            </PermissionGate>

            {/* Featured Active Session */}
            {activeSession && (
              <div className="bg-[#0B0B0E] border border-white/15 border-l-[3px] border-l-[#84CC3D] p-5 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-[#84CC3D]/15 border border-[#84CC3D]/50 font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] text-[#B4EC77]">
                      <span className="h-1.5 w-1.5 bg-[#84CC3D]" />
                      Active Session
                    </span>
                    <span className="px-2 py-0.5 border border-white/15 font-mono text-[9.5px] uppercase tracking-[0.12em] text-white/65">
                      Semester {activeSession.currentSemester}
                    </span>
                  </div>
                  <h2 className="font-display !font-medium text-2xl sm:text-3xl tracking-[-0.03em] text-white">
                    {activeSession.name}
                  </h2>
                  <p className="font-mono text-[11px] text-white/50">
                    {formatDate(activeSession.startDate)} — {formatDate(activeSession.endDate)}
                  </p>
                </div>

                <PermissionGate permission="session:edit">
                  <div className="flex flex-wrap items-center">
                    <button
                      type="button"
                      onClick={() => openRolloverModal(activeSession, ipeOnlyRollover)}
                      className={`${TACTILE_LIME} nd-tactile-join-left px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-1.5 cursor-pointer`}
                    >
                      <GraduationCap className="h-3.5 w-3.5" />
                      <span>Conclude &amp; Graduate 500L</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(activeSession)}
                      className={`${TACTILE_GHOST} nd-tactile-join-right px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-1.5 cursor-pointer`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </button>
                  </div>
                </PermissionGate>
              </div>
            )}

            {/* Other Sessions Grid */}
            {inactiveSessions.length > 0 && (
              <div className="space-y-3">
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white/45">
                  Other Sessions ({inactiveSessions.length})
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {inactiveSessions.map((session) => (
                    <div
                      key={session.id}
                      className="bg-[#16161B] border border-white/[0.1] hover:border-white/25 transition-colors p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-display !font-medium text-xl text-white">
                            {session.name}
                          </h3>
                          <span className="px-2 py-0.5 border border-white/15 font-mono text-[9.5px] uppercase text-white/55">
                            Sem {session.currentSemester}
                          </span>
                        </div>
                        <p className="font-mono text-[10.5px] text-white/45">
                          {formatDate(session.startDate)} — {formatDate(session.endDate)}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 pt-3 border-t border-dashed border-white/12">
                        <PermissionGate permission="session:activate">
                          <button
                            type="button"
                            onClick={() =>
                              setActivateConfirm({ isOpen: true, id: session.id, name: session.name })
                            }
                            className="flex-1 py-1.5 border border-[#84CC3D]/50 bg-[#84CC3D]/10 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#B4EC77] hover:bg-[#84CC3D] hover:text-[#070707] transition-colors cursor-pointer"
                          >
                            Activate
                          </button>
                        </PermissionGate>
                        <PermissionGate permission="session:edit">
                          <button
                            type="button"
                            onClick={() => openEditModal(session)}
                            aria-label={`Edit ${session.name}`}
                            className="h-8 w-8 inline-flex items-center justify-center border border-white/15 text-white/65 hover:border-white hover:text-white transition-colors cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        </PermissionGate>
                        <PermissionGate permission="session:delete">
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteConfirm({ isOpen: true, id: session.id, name: session.name })
                            }
                            aria-label={`Delete ${session.name}`}
                            className="h-8 w-8 inline-flex items-center justify-center border border-white/15 text-white/55 hover:border-[#F02B42] hover:text-[#F02B42] transition-colors cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </PermissionGate>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Create / Edit Session Modal */}
      <AdminModal
        isOpen={showCreateModal}
        onClose={() => {
          if (saving) return;
          setShowCreateModal(false);
          setEditingSession(null);
        }}
        kicker={editingSession ? "UPDATE SESSION" : "NEW ACADEMIC YEAR"}
        title={editingSession ? `Edit ${editingSession.name}` : "Create Session"}
        accentColor="#84CC3D"
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setShowCreateModal(false);
                setEditingSession(null);
              }}
              className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="session-form"
              disabled={saving}
              className={`${TACTILE_SNOW} nd-tactile-join-right px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer`}
            >
              {saving && <GearSpinner size={14} label="Saving" />}
              <span>{saving ? "Saving..." : editingSession ? "Update Session" : "Create Session"}</span>
            </button>
          </>
        }
      >
        <form id="session-form" onSubmit={handleSaveSession} className="space-y-4">
          <div>
            <label className={ADMIN_LABEL}>Session Name (YYYY/YYYY)</label>
            <input
              type="text"
              required
              pattern="\d{4}/\d{4}"
              value={formData.name}
              onChange={(e) => {
                setFormData({ ...formData, name: e.target.value });
                setFormErrors((p) => ({ ...p, name: undefined }));
              }}
              placeholder="2025/2026"
              className={`${ADMIN_INPUT} ${formErrors.name ? "border-[#F02B42]" : ""}`}
            />
            {formErrors.name && <p className="font-mono text-[10px] text-[#FF8594] mt-1">{formErrors.name}</p>}
          </div>

          <div className="space-y-2.5 pt-1">
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white/45">
              Semester 1
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={ADMIN_LABEL}>Start Date</label>
                <input
                  type="date"
                  required
                  value={formData.semester1StartDate}
                  onChange={(e) => setFormData({ ...formData, semester1StartDate: e.target.value })}
                  className={ADMIN_INPUT}
                />
              </div>
              <div>
                <label className={ADMIN_LABEL}>End Date</label>
                <input
                  type="date"
                  required
                  value={formData.semester1EndDate}
                  onChange={(e) => setFormData({ ...formData, semester1EndDate: e.target.value })}
                  className={ADMIN_INPUT}
                />
              </div>
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white/45">
              Semester 2
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={ADMIN_LABEL}>Start Date</label>
                <input
                  type="date"
                  required
                  value={formData.semester2StartDate}
                  onChange={(e) => setFormData({ ...formData, semester2StartDate: e.target.value })}
                  className={ADMIN_INPUT}
                />
              </div>
              <div>
                <label className={ADMIN_LABEL}>End Date</label>
                <input
                  type="date"
                  required
                  value={formData.semester2EndDate}
                  onChange={(e) => setFormData({ ...formData, semester2EndDate: e.target.value })}
                  className={ADMIN_INPUT}
                />
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setFormData((prev) => ({ ...prev, isActive: !prev.isActive }))}
            className={`w-full flex items-center justify-between gap-3 border px-4 py-3 text-left transition-colors cursor-pointer ${
              formData.isActive
                ? "border-[#84CC3D]/60 bg-[#84CC3D]/12"
                : "border-white/12 bg-[#0B0B0E]"
            }`}
          >
            <span className="text-xs font-medium text-white">
              Set as active session (deactivates others)
            </span>
            <span
              className={`relative h-5 w-10 shrink-0 border transition-colors ${
                formData.isActive ? "bg-[#84CC3D] border-[#84CC3D]" : "bg-white/10 border-white/20"
              }`}
            >
              <span
                className={`absolute top-0.5 h-3.5 w-3.5 bg-[#070707] transition-all ${
                  formData.isActive ? "left-[20px]" : "left-0.5 bg-white"
                }`}
              />
            </span>
          </button>
        </form>
      </AdminModal>

      {/* Rollover Modal */}
      <AdminModal
        isOpen={!!rolloverTarget}
        onClose={() => !executingRollover && setRolloverTarget(null)}
        kicker="END-OF-SESSION ROLLOVER"
        title={rolloverTarget ? `Conclude ${rolloverTarget.name}` : ""}
        accentColor="#84CC3D"
        size="lg"
        footer={
          rolloverPreview ? (
            <>
              <button
                type="button"
                disabled={executingRollover}
                onClick={() => setRolloverTarget(null)}
                className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={executingRollover || (!graduateFinalYear && !promoteUndergrads)}
                onClick={executeSessionRollover}
                className={`${TACTILE_LIME} nd-tactile-join-right px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer`}
              >
                {executingRollover && <GearSpinner size={14} label="Executing" />}
                <span>{executingRollover ? "Processing..." : "Execute Rollover"}</span>
              </button>
            </>
          ) : undefined
        }
      >
        {loadingPreview || !rolloverPreview ? (
          <div className="py-12 flex flex-col items-center justify-center gap-3">
            <GearSpinner size={36} tone="light" accentColor="#84CC3D" label="Loading preview" />
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/45">
              Scanning active cohorts...
            </span>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="border border-white/[0.1] bg-[#0B0B0E] divide-y divide-white/[0.07]">
              <div className="px-4 py-2.5 flex items-center justify-between font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/45">
                <span>Level Transition Preview</span>
                <span>{rolloverPreview.alreadyProcessedCount} already rolled</span>
              </div>
              {rolloverPreview.transitions.map((t) => (
                <div key={t.fromLevel} className="px-4 py-2.5 flex items-center justify-between text-sm">
                  <span className="font-medium text-white">
                    {t.fromLevel} →{" "}
                    <span className={t.toLevel === "Alumni" ? "text-[#F02B42]" : "text-[#3EA898]"}>
                      {t.toLevel}
                    </span>
                  </span>
                  <span className="font-mono text-[11px] text-white/60 tabular-nums">
                    {t.selectedCount} selected ({t.ipeCount} IPE / {t.externalCount} ext)
                  </span>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className={ADMIN_LABEL}>Graduation Year</label>
                <input
                  type="number"
                  min={2000}
                  max={2040}
                  value={gradYear}
                  onChange={(e) => setGradYear(Number(e.target.value))}
                  className={ADMIN_INPUT}
                />
              </div>
              <label className="flex items-center gap-2.5 px-3.5 py-2.5 border border-white/15 bg-[#0B0B0E] cursor-pointer self-end h-[42px]">
                <input
                  type="checkbox"
                  checked={ipeOnlyRollover}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setIpeOnlyRollover(next);
                    if (rolloverTarget) void openRolloverModal(rolloverTarget, next);
                  }}
                  className="h-4 w-4 accent-[#84CC3D]"
                />
                <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-white/80">
                  UI IPE students only
                </span>
              </label>
            </div>

            {/* Pre-Wrap-Up Readiness Check */}
            {rolloverPreview.readiness &&
              (rolloverPreview.readiness.pendingBankTransfers500L > 0 ||
                rolloverPreview.readiness.pendingPressReviews > 0 ||
                rolloverPreview.readiness.pendingTeamApplications500L > 0 ||
                rolloverPreview.readiness.activeTimpPairs > 0 ||
                rolloverPreview.readiness.oldSessionClassRepRoles > 0) && (
                <div className="border border-white/15 bg-[#0B0B0E] p-3.5 space-y-2">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#7EE0D0]">
                    Pre-Wrap-Up Readiness Check
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-white/80">
                    {rolloverPreview.readiness.pendingBankTransfers500L > 0 && (
                      <a href="/admin/payments" className="hover:text-[#F5D66F] underline underline-offset-2">
                        {rolloverPreview.readiness.pendingBankTransfers500L} pending 500L bank transfer(s)
                      </a>
                    )}
                    {rolloverPreview.readiness.pendingPressReviews > 0 && (
                      <span className="text-white/75">
                        {rolloverPreview.readiness.pendingPressReviews} pending Press article review(s)
                      </span>
                    )}
                    {rolloverPreview.readiness.pendingTeamApplications500L > 0 && (
                      <a href="/admin/applications" className="hover:text-[#F5D66F] underline underline-offset-2">
                        {rolloverPreview.readiness.pendingTeamApplications500L} pending 500L team app(s) (auto-closed)
                      </a>
                    )}
                    {rolloverPreview.readiness.activeTimpPairs > 0 && (
                      <a href="/admin/timp" className="hover:text-[#F5D66F] underline underline-offset-2">
                        {rolloverPreview.readiness.activeTimpPairs} active TIMP pair(s) (marked completed)
                      </a>
                    )}
                    {rolloverPreview.readiness.oldSessionClassRepRoles > 0 && (
                      <span className="text-white/75">
                        {rolloverPreview.readiness.oldSessionClassRepRoles} old-session Class Rep role(s)
                      </span>
                    )}
                  </div>
                </div>
              )}

            <div className="space-y-2">
              <label className="flex items-center gap-2.5 text-sm text-white/85 cursor-pointer">
                <input
                  type="checkbox"
                  checked={graduateFinalYear}
                  onChange={(e) => setGraduateFinalYear(e.target.checked)}
                  className="h-4 w-4 accent-[#84CC3D]"
                />
                <span>Graduate 500L to Alumni ({rolloverPreview.totalWillGraduate} accounts)</span>
              </label>
              <label className="flex items-center gap-2.5 text-sm text-white/85 cursor-pointer">
                <input
                  type="checkbox"
                  checked={promoteUndergrads}
                  onChange={(e) => setPromoteUndergrads(e.target.checked)}
                  className="h-4 w-4 accent-[#84CC3D]"
                />
                <span>Promote 100L–400L up one level ({rolloverPreview.totalWillPromote} accounts)</span>
              </label>
              {promoteUndergrads && (
                <label className="flex items-center gap-2.5 pl-6 text-xs text-white/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={revokeOldClassRepsOnPromote}
                    onChange={(e) => setRevokeOldClassRepsOnPromote(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#3EA898]"
                  />
                  <span>Archive old-session Class Rep roles (prevents off-by-1 level mismatch)</span>
                </label>
              )}
              <label className="flex items-center gap-2.5 text-xs text-white/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={closeConcludedTimpPairs}
                  onChange={(e) => setCloseConcludedTimpPairs(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[#3EA898]"
                />
                <span>Mark active concluded-session TIMP mentorship pairs as completed</span>
              </label>
            </div>

            {/* Roles to auto-revoke summary */}
            {(rolloverPreview.graduatingRolesToRevoke?.length ?? 0) > 0 && (
              <div className="border border-[#F02B42]/40 bg-[#F02B42]/10 p-3.5 space-y-2">
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#FF8C9B]">
                  Roles Auto-Revoked on Graduation ({rolloverPreview.graduatingRolesToRevoke!.length})
                </p>
                <div className="max-h-28 overflow-y-auto space-y-1 text-xs text-white/80">
                  {rolloverPreview.graduatingRolesToRevoke!.map((r) => (
                    <div key={r.userId} className="flex justify-between gap-2">
                      <span className="truncate">{r.name}</span>
                      <span className="font-mono text-[10px] text-white/55 shrink-0">
                        {r.positions.join(", ")}
                      </span>
                    </div>
                  ))}
                </div>
                <p className="text-[11px] text-white/60">
                  These accounts will lose Student/Admin portal access immediately and route only to the Alumni Desk.
                </p>
              </div>
            )}

            {/* Zero-Lockout Super Admin Safeguard */}
            {(rolloverPreview.graduatingSuperAdmins?.length ?? 0) > 0 && (
              <div className="border border-[#E0B434]/50 bg-[#E0B434]/10 p-3.5 space-y-2">
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#F5D66F]">
                  Super Admin Zero-Lockout Safeguard
                </p>
                {rolloverPreview.superAdminLockoutWarning ? (
                  <p className="text-xs text-white/80">
                    All active Super Admins are in the graduating 500L cohort. To prevent permanent platform lockout, their{" "}
                    <code className="font-mono text-[#F5D66F]">super_admin</code> console access will remain active until a new undergraduate Super Admin is assigned.
                  </p>
                ) : (
                  <label className="flex items-center gap-2.5 text-xs text-white/85 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={revokeSuperAdminOnGrad}
                      onChange={(e) => setRevokeSuperAdminOnGrad(e.target.checked)}
                      className="h-4 w-4 accent-[#E0B434]"
                    />
                    <span>
                      Also revoke Super Admin from graduating 500L ({rolloverPreview.remainingUndergraduateSuperAdmins} other active Super Admin(s) remain)
                    </span>
                  </label>
                )}
              </div>
            )}

            {/* Carryover / Spillover exclusion picker */}
            {(rolloverPreview.graduatingStudents?.length ?? 0) > 0 && (
              <div className="border border-white/12 bg-[#0B0B0E]">
                <button
                  type="button"
                  onClick={() => setShowExcludeList((v) => !v)}
                  className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-mono uppercase tracking-[0.1em] text-white/75 hover:text-white cursor-pointer"
                >
                  <span>
                    Exclude Carryover / Extra-Year 500L ({excludeUserIds.length} excluded)
                  </span>
                  <span>{showExcludeList ? "−" : "+"}</span>
                </button>
                {showExcludeList && (
                  <div className="px-4 pb-3 space-y-2 border-t border-white/10 pt-2.5">
                    <input
                      value={excludeSearch}
                      onChange={(e) => setExcludeSearch(e.target.value)}
                      placeholder="Filter 500L by name or matric..."
                      className={ADMIN_INPUT}
                    />
                    <div className="max-h-40 overflow-y-auto divide-y divide-white/[0.06]">
                      {rolloverPreview.graduatingStudents!
                        .filter((s) => {
                          const q = excludeSearch.trim().toLowerCase();
                          if (!q) return true;
                          return (
                            s.name.toLowerCase().includes(q) ||
                            s.matricNumber.toLowerCase().includes(q) ||
                            s.email.toLowerCase().includes(q)
                          );
                        })
                        .map((s) => {
                          const checked = excludeUserIds.includes(s.id);
                          return (
                            <label
                              key={s.id}
                              className="py-1.5 flex items-center justify-between gap-2 text-xs text-white/80 cursor-pointer"
                            >
                              <span className="inline-flex items-center gap-2 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setExcludeUserIds((prev) =>
                                      checked
                                        ? prev.filter((id) => id !== s.id)
                                        : [...prev, s.id],
                                    )
                                  }
                                  className="h-3.5 w-3.5 accent-[#E0B434]"
                                />
                                <span className="truncate">{s.name}</span>
                              </span>
                              <span className="font-mono text-[10px] text-white/45 shrink-0">
                                {s.matricNumber || s.email}
                              </span>
                            </label>
                          );
                        })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Target Session Auto-Enrollment & Holiday Mode Coordination */}
            <div className="border-t border-dashed border-white/15 pt-4 space-y-3">
              <div>
                <label className={ADMIN_LABEL}>Next Session for Roster Sync (Optional)</label>
                <select
                  value={targetSessionId}
                  onChange={(e) => {
                    setTargetSessionId(e.target.value);
                    if (!e.target.value) setActivateTarget(false);
                  }}
                  className={ADMIN_INPUT}
                >
                  <option value="">Wrap up into Holiday Mode (migrate later)</option>
                  {sessions
                    .filter((s) => s.id !== rolloverTarget?.id)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} {s.isActive ? "(Active)" : ""}
                      </option>
                    ))}
                </select>
              </div>
              {targetSessionId ? (
                <div className="space-y-2">
                  <label className="flex items-center gap-2.5 text-sm text-white/85 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoEnrollTarget}
                      onChange={(e) => setAutoEnrollTarget(e.target.checked)}
                      className="h-4 w-4 accent-[#3EA898]"
                    />
                    <span>Automatically enroll promoted students into the selected session</span>
                  </label>
                  <label className="flex items-center gap-2.5 text-sm text-white/85 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activateTarget}
                      onChange={(e) => setActivateTarget(e.target.checked)}
                      className="h-4 w-4 accent-[#E0B434]"
                    />
                    <span>Switch active session to the selected session immediately</span>
                  </label>
                </div>
              ) : null}

              {!(targetSessionId && activateTarget) && (
                <div className="p-3.5 border border-[#E0B434]/35 bg-[#E0B434]/[0.06] space-y-3">
                  <label className="flex items-center gap-2.5 text-sm text-white/90 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enterHolidayMode}
                      onChange={(e) => setEnterHolidayMode(e.target.checked)}
                      className="h-4 w-4 accent-[#E0B434]"
                    />
                    <span>Enter Holiday / Session Break Mode after wrap-up (Recommended)</span>
                  </label>
                  {enterHolidayMode && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className={ADMIN_LABEL}>Break Label</label>
                        <input
                          value={rolloverHolidayLabel}
                          onChange={(e) => setRolloverHolidayLabel(e.target.value)}
                          className={ADMIN_INPUT}
                        />
                      </div>
                      <div>
                        <label className={ADMIN_LABEL}>Expected Resumption (Optional)</label>
                        <input
                          type="date"
                          value={rolloverResumption}
                          onChange={(e) => setRolloverResumption(e.target.value)}
                          className={ADMIN_INPUT}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </AdminModal>

      <AdminModal
        isOpen={activateConfirm.isOpen}
        onClose={() => !activating && setActivateConfirm({ isOpen: false, id: "", name: "" })}
        kicker="DEFERRED SESSION ACTIVATION"
        title={`Activate ${activateConfirm.name}`}
        accentColor="#84CC3D"
        size="sm"
        footer={
          <>
            <button
              type="button"
              disabled={activating}
              onClick={() => setActivateConfirm({ isOpen: false, id: "", name: "" })}
              className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={activating}
              onClick={async () => {
                await toggleActive(activateConfirm.id);
                setActivateConfirm({ isOpen: false, id: "", name: "" });
              }}
              className={`${TACTILE_LIME} nd-tactile-join-right px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-2 cursor-pointer`}
            >
              {activating && <GearSpinner size={13} label="Activating" />}
              <span>{activating ? "Activating..." : "Activate Session"}</span>
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-white/75">
            Set <strong className="text-white">{activateConfirm.name}</strong> as the live active session across the platform.
          </p>
          <div className="space-y-2.5 border-t border-dashed border-white/15 pt-3">
            <label className="flex items-center gap-2.5 text-sm text-white/85 cursor-pointer">
              <input
                type="checkbox"
                checked={activateAutoEnroll}
                onChange={(e) => setActivateAutoEnroll(e.target.checked)}
                className="h-4 w-4 accent-[#3EA898]"
              />
              <span>Auto-enroll all active 100L–500L students into {activateConfirm.name}</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm text-white/85 cursor-pointer">
              <input
                type="checkbox"
                checked={activateExitHoliday}
                onChange={(e) => setActivateExitHoliday(e.target.checked)}
                className="h-4 w-4 accent-[#84CC3D]"
              />
              <span>Exit Holiday / Session Break Mode</span>
            </label>
          </div>
          <div className="border border-white/12 bg-[#0B0B0E] p-3 space-y-1 text-[11px] text-white/65">
            <p className="font-mono text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#7EE0D0]">
              Day-1 Launch Checklist (After Activation)
            </p>
            <p>1. Assign new Exco, Class Rep &amp; Unit Head roles in Roles</p>
            <p>2. Create the new session&apos;s Basic Dues in Payments</p>
            <p>3. Add Academic Calendar lecture/holiday dates</p>
            <p>4. Publish the new semester Timetable</p>
          </div>
        </div>
      </AdminModal>

      <AdminConfirmModal
        isOpen={deleteConfirm.isOpen}
        onClose={() => !deleting && setDeleteConfirm({ isOpen: false, id: "", name: "" })}
        onConfirm={async () => {
          await deleteSession(deleteConfirm.id);
          setDeleteConfirm({ isOpen: false, id: "", name: "" });
        }}
        title="Delete Session"
        message={`Delete "${deleteConfirm.name}" and all session-scoped records? This cannot be undone.`}
        confirmLabel="Delete"
        variant="danger"
        isLoading={deleting}
      />
    </div>
  );
}

export default withAuth(AdminSessionsPage, {
  requiredPermission: "session:view",
});
