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

  useEffect(() => {
    void fetchSessions();
  }, [fetchSessions]);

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
        body: JSON.stringify({ isActive: true }),
      });
      if (!res.ok) await throwApiError(res, "set active session");
      await fetchSessions();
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
          }),
        },
      );
      if (!res.ok) await throwApiError(res, "execute rollover");
      const result = await res.json();
      const extra = result.enrolledInTargetSession
        ? ` · ${result.enrolledInTargetSession} enrolled into ${result.targetSessionName}`
        : "";
      toast.success(
        `Session concluded: ${result.graduatedCount ?? 0} transitioned to Alumni${extra}.`,
      );
      setRolloverTarget(null);
      setRolloverPreview(null);
      setTargetSessionId("");
      setActivateTarget(false);
      await fetchSessions();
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
            </div>

            {/* Target Session Auto-Enrollment & Activation */}
            <div className="border-t border-dashed border-white/15 pt-4 space-y-3">
              <div>
                <label className={ADMIN_LABEL}>Next Session for Roster Sync (Optional)</label>
                <select
                  value={targetSessionId}
                  onChange={(e) => setTargetSessionId(e.target.value)}
                  className={ADMIN_INPUT}
                >
                  <option value="">Do not enroll into a new session yet</option>
                  {sessions
                    .filter((s) => s.id !== rolloverTarget?.id)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} {s.isActive ? "(Active)" : ""}
                      </option>
                    ))}
                </select>
              </div>
              {targetSessionId && (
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
                    <span>Switch active session to the selected session when done</span>
                  </label>
                </div>
              )}
            </div>
          </div>
        )}
      </AdminModal>

      <AdminConfirmModal
        isOpen={activateConfirm.isOpen}
        onClose={() => !activating && setActivateConfirm({ isOpen: false, id: "", name: "" })}
        onConfirm={async () => {
          await toggleActive(activateConfirm.id);
          setActivateConfirm({ isOpen: false, id: "", name: "" });
        }}
        title="Activate Session"
        message={`Set "${activateConfirm.name}" as the active session? This deactivates the current active session.`}
        confirmLabel="Activate"
        variant="warning"
        isLoading={activating}
      />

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
