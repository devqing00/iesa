"use client";

import { useState, useEffect, useCallback } from "react";
import { Calendar, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { PermissionGate } from "@/lib/withAuth";
import { getErrorMessage } from "@/lib/adminApiError";
import { GearSpinner } from "@/components/ui/GearSpinner";
import {
  listAcademicEvents,
  createAcademicEvent,
  updateAcademicEvent,
  deleteAcademicEvent,
  EVENT_TYPE_LABELS,
  ALL_EVENT_TYPES,
  type AcademicEvent,
  type AcademicEventType,
  type CreateAcademicEventData,
} from "@/lib/api";
import {
  ADMIN_INPUT,
  ADMIN_LABEL,
  ADMIN_SELECT,
  AdminModal,
} from "@/components/admin/AdminModal";
import {
  TACTILE_CRIMSON,
  TACTILE_GHOST,
  TACTILE_SNOW,
} from "@/components/student/StudentPrimitives";

function formatDate(d: string) {
  return new Date(d).toLocaleDateString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function getEventAccent(type: AcademicEventType): string {
  switch (type) {
    case "exam_period":
    case "deadline":
      return "#F02B42";
    case "holiday":
    case "break_period":
      return "#E0B434";
    case "registration":
    case "orientation":
    case "lecture_start":
      return "#84CC3D";
    case "add_drop":
    case "lecture_end":
      return "#3EA898";
    default:
      return "#8E74D1";
  }
}

const EMPTY_FORM: CreateAcademicEventData = {
  title: "",
  eventType: "exam_period",
  startDate: "",
  endDate: null,
  semester: 1,
  description: "",
};

interface AcademicCalendarTabProps {
  selectedSemester?: number | null;
  variant?: "admin" | "student";
}

export default function AcademicCalendarTab({
  selectedSemester,
  variant = "admin",
}: AcademicCalendarTabProps = {}) {
  const isLight = variant === "student";
  const { user, getAccessToken } = useAuth();
  const [events, setEvents] = useState<AcademicEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterSemester, setFilterSemester] = useState<number | "">(selectedSemester ?? "");
  const [filterType, setFilterType] = useState<string>("");
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<AcademicEvent | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState<CreateAcademicEventData>({ ...EMPTY_FORM });

  useEffect(() => {
    if (selectedSemester !== undefined && selectedSemester !== null) {
      setFilterSemester(selectedSemester);
    }
  }, [selectedSemester]);

  const fetchEvents = useCallback(async () => {
    if (!user) return;
    try {
      await getAccessToken();
      const filters: Record<string, string | number> = {};
      if (filterSemester) filters.semester = filterSemester;
      if (filterType) filters.eventType = filterType;
      const data = await listAcademicEvents(filters as { semester?: number; eventType?: string });
      setEvents(data);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to load academic calendar"));
    } finally {
      setLoading(false);
    }
  }, [user, getAccessToken, filterSemester, filterType]);

  useEffect(() => {
    void fetchEvents();
  }, [fetchEvents]);

  const openCreate = () => {
    setEditing(null);
    setFormData({ ...EMPTY_FORM });
    setShowModal(true);
  };

  const openEdit = (ev: AcademicEvent) => {
    setEditing(ev);
    setFormData({
      title: ev.title,
      eventType: ev.eventType,
      startDate: ev.startDate.slice(0, 16),
      endDate: ev.endDate ? ev.endDate.slice(0, 16) : null,
      semester: ev.semester,
      description: ev.description || "",
    });
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setEditing(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    try {
      if (editing) {
        await updateAcademicEvent(editing.id, {
          title: formData.title,
          eventType: formData.eventType,
          startDate: formData.startDate,
          endDate: formData.endDate || undefined,
          semester: formData.semester,
          description: formData.description || undefined,
        });
        toast.success("Calendar event updated");
      } else {
        await createAcademicEvent({
          ...formData,
          endDate: formData.endDate || null,
          description: formData.description || undefined,
        });
        toast.success("Calendar event added");
      }
      closeModal();
      await fetchEvents();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to save calendar event"));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!user) return;
    setDeleting(id);
    try {
      await deleteAcademicEvent(id);
      toast.success("Event deleted");
      await fetchEvents();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to delete calendar event"));
    } finally {
      setDeleting(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Slim Controls Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:w-auto">
          <select
            value={filterSemester}
            onChange={(e) => setFilterSemester(e.target.value ? Number(e.target.value) : "")}
            aria-label="Filter by semester"
            className={
              isLight
                ? "sm:w-48 bg-white border-2 border-[#070707] px-3 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#070707] focus:outline-none focus:border-[#F02B42]"
                : `${ADMIN_SELECT} sm:w-48`
            }
          >
            <option value="">Both Semesters</option>
            <option value={1}>First Semester</option>
            <option value={2}>Second Semester</option>
          </select>

          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            aria-label="Filter by event type"
            className={
              isLight
                ? "sm:w-52 bg-white border-2 border-[#070707] px-3 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#070707] focus:outline-none focus:border-[#F02B42]"
                : `${ADMIN_SELECT} sm:w-52`
            }
          >
            <option value="">All Event Types</option>
            {ALL_EVENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {EVENT_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </div>

        <PermissionGate permission="timetable:create">
          <button
            type="button"
            onClick={openCreate}
            className={`${TACTILE_CRIMSON} inline-flex items-center justify-center gap-1.5 px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Calendar Event</span>
          </button>
        </PermissionGate>
      </div>

      {/* Compact Industrial Training Reference Strip */}
      <div
        className={
          isLight
            ? "grid grid-cols-1 md:grid-cols-3 bg-white border-2 border-[#070707] divide-y md:divide-y-0 md:divide-x divide-black/15"
            : "grid grid-cols-1 md:grid-cols-3 bg-[#0B0B0E] border border-white/[0.1] divide-y md:divide-y-0 md:divide-x divide-white/10"
        }
      >
        {[
          { tag: "200L SWEP", span: "6–8 WKS", desc: "Starts right after 2nd semester break", color: isLight ? "#4E8A18" : "#84CC3D" },
          { tag: "300L SIWES", span: "3 MOS", desc: "After 2nd semester (9–12 weeks)", color: isLight ? "#9E7208" : "#E0B434" },
          { tag: "400L IT", span: "6 MOS", desc: "Full 2nd semester industrial placement", color: "#F02B42" },
        ].map((item) => (
          <div key={item.tag} className="px-4 py-3 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em]" style={{ color: item.color }}>
                {item.tag}
              </p>
              <p className={`text-xs mt-0.5 ${isLight ? "text-black/65" : "text-white/55"}`}>{item.desc}</p>
            </div>
            <span className={`font-mono text-[9.5px] uppercase tracking-[0.1em] shrink-0 ${isLight ? "text-black/50" : "text-white/40"}`}>
              {item.span}
            </span>
          </div>
        ))}
      </div>

      {/* Semester-Grouped Ledger */}
      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-3">
          <GearSpinner size={36} tone={isLight ? "dark" : "light"} accentColor="#3EA898" label="Loading calendar" />
          <span className={`font-mono text-[10px] uppercase tracking-[0.16em] ${isLight ? "text-black/55" : "text-white/45"}`}>
            Loading calendar
          </span>
        </div>
      ) : events.length === 0 ? (
        <div className={`border border-dashed py-16 text-center space-y-2 ${isLight ? "border-black/25 bg-white" : "border-white/15"}`}>
          <Calendar className={`h-6 w-6 mx-auto ${isLight ? "text-black/35" : "text-white/30"}`} />
          <p className={`font-mono text-xs uppercase tracking-[0.14em] ${isLight ? "text-black/55" : "text-white/45"}`}>
            No calendar events scheduled
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {[1, 2].map((sem) => {
            if (filterSemester && Number(filterSemester) !== sem) return null;
            const semEvents = events.filter((e) => Number(e.semester) === sem);
            if (semEvents.length === 0) return null;

            return (
              <div key={sem} className="space-y-2.5">
                <div className="flex items-center gap-2.5">
                  <h3 className={`font-mono text-[10.5px] font-bold uppercase tracking-[0.16em] ${isLight ? "text-[#070707]" : "text-white/65"}`}>
                    {sem === 1 ? "First Semester" : "Second Semester"}
                  </h3>
                  <span className={`font-mono text-[10px] ${isLight ? "text-black/45" : "text-white/35"}`}>
                    {semEvents.length}
                  </span>
                </div>

                <div
                  className={
                    isLight
                      ? "bg-white border-2 border-[#070707] divide-y divide-black/10"
                      : "bg-[#121215] border border-white/[0.1] divide-y divide-white/[0.07]"
                  }
                >
                  {semEvents.map((ev) => {
                    const accent = getEventAccent(ev.eventType);
                    return (
                      <div
                        key={ev.id}
                        className={
                          isLight
                            ? "bg-white px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F7F7F7] transition-colors"
                            : "bg-[#16161B] px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#1E1E25] transition-colors"
                        }
                        style={{ borderLeftWidth: 3, borderLeftColor: accent }}
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="px-2 py-0.5 border font-mono text-[9px] font-bold uppercase tracking-[0.1em]"
                              style={{
                                borderColor: `${accent}88`,
                                backgroundColor: isLight ? `${accent}14` : `${accent}1A`,
                                color: isLight && accent === "#E0B434" ? "#8F6700" : isLight && accent === "#84CC3D" ? "#3D6E12" : accent,
                              }}
                            >
                              {EVENT_TYPE_LABELS[ev.eventType]}
                            </span>
                            <span className={`font-mono text-[10.5px] ${isLight ? "text-black/55" : "text-white/50"}`}>
                              {formatDate(ev.startDate)}
                              {ev.endDate ? ` — ${formatDate(ev.endDate)}` : ""}
                            </span>
                          </div>
                          <p className={`text-sm font-semibold ${isLight ? "text-[#070707]" : "text-white"}`}>{ev.title}</p>
                          {ev.description && (
                            <p className={`text-xs ${isLight ? "text-black/65" : "text-white/55"}`}>{ev.description}</p>
                          )}
                        </div>

                        <PermissionGate permission="timetable:edit">
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEdit(ev)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 border font-mono text-[9.5px] font-bold uppercase tracking-[0.08em] hover:border-[#3EA898] hover:text-[#3EA898] transition-colors cursor-pointer ${
                                isLight ? "border-black/20 text-black/70" : "border-white/15 text-white/75"
                              }`}
                            >
                              <Pencil className="h-3 w-3" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(ev.id)}
                              disabled={deleting === ev.id}
                              className={`inline-flex items-center justify-center h-7 w-7 border hover:border-[#F02B42] hover:text-[#F02B42] disabled:opacity-40 transition-colors cursor-pointer ${
                                isLight ? "border-black/20 text-black/60" : "border-white/15 text-white/55"
                              }`}
                              aria-label={`Delete ${ev.title}`}
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </PermissionGate>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      <AdminModal
        isOpen={showModal}
        onClose={() => !saving && closeModal()}
        kicker={editing ? "EDIT MILESTONE" : "NEW MILESTONE"}
        title={editing ? "Edit Calendar Event" : "Add Calendar Event"}
        accentColor="#3EA898"
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={closeModal}
              className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="calendar-event-form"
              disabled={saving}
              className={`${TACTILE_SNOW} nd-tactile-join-right px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer`}
            >
              {saving && <GearSpinner size={14} tone="dark" label="Saving" />}
              <span>{saving ? "Saving..." : editing ? "Update Event" : "Create Event"}</span>
            </button>
          </>
        }
      >
        <form id="calendar-event-form" onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className={ADMIN_LABEL}>Title</label>
            <input
              type="text"
              required
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              placeholder="First Semester Examinations"
              className={ADMIN_INPUT}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={ADMIN_LABEL}>Event Type</label>
              <select
                value={formData.eventType}
                onChange={(e) => setFormData({ ...formData, eventType: e.target.value as AcademicEventType })}
                className={ADMIN_SELECT}
              >
                {ALL_EVENT_TYPES.map((t) => (
                  <option key={t} value={t}>{EVENT_TYPE_LABELS[t]}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={ADMIN_LABEL}>Semester</label>
              <select
                value={formData.semester}
                onChange={(e) => setFormData({ ...formData, semester: Number(e.target.value) })}
                className={ADMIN_SELECT}
              >
                <option value={1}>First Semester</option>
                <option value={2}>Second Semester</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={ADMIN_LABEL}>Start Date</label>
              <input
                type="datetime-local"
                required
                value={formData.startDate}
                onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                className={`${ADMIN_INPUT} [color-scheme:dark]`}
              />
            </div>
            <div>
              <label className={ADMIN_LABEL}>End Date (Optional)</label>
              <input
                type="datetime-local"
                value={formData.endDate || ""}
                onChange={(e) => setFormData({ ...formData, endDate: e.target.value || null })}
                className={`${ADMIN_INPUT} [color-scheme:dark]`}
              />
            </div>
          </div>

          <div>
            <label className={ADMIN_LABEL}>Description (Optional)</label>
            <textarea
              rows={3}
              value={formData.description || ""}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Additional notes about this milestone..."
              className={`${ADMIN_INPUT} resize-none`}
            />
          </div>
        </form>
      </AdminModal>
    </div>
  );
}
