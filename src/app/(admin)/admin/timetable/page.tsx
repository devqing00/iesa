"use client";

import { useState, useEffect, useCallback, useMemo, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import {
  Calendar,
  Clock,
  FileText,
  GraduationCap,
  HelpCircle,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { withAuth, PermissionGate } from "@/lib/withAuth";
import { getApiUrl } from "@/lib/api";
import { GearSpinner } from "@/components/ui/GearSpinner";
import AcademicCalendarTab from "@/components/admin/AcademicCalendarTab";
import { ToolHelpModal, useToolHelp } from "@/components/ui/ToolHelpModal";
import { throwApiError, getErrorMessage } from "@/lib/adminApiError";
import { useAdminStats } from "@/hooks/useData";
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
} from "@/components/student/StudentPrimitives";

/* ─── Types ──────────────────────────────── */

type TimetableTab = "classes" | "exams" | "calendar";

interface ClassSession {
  _id: string;
  sessionId: string;
  courseCode: string;
  courseTitle: string;
  level: number;
  semester: number;
  day: string;
  startTime: string;
  endTime: string;
  venue: string;
  lecturer: string | null;
  type: "lecture" | "practical" | "tutorial";
  recurring: boolean;
  createdAt: string;
}

interface ExamEntry {
  _id: string;
  sessionId: string;
  courseCode: string;
  courseTitle: string;
  level: number;
  semester: number;
  date: string;
  startTime: string;
  endTime: string;
  venue: string;
  examType: string;
  createdAt: string;
}

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const LEVELS = [100, 200, 300, 400, 500];
const CLASS_TYPES = ["lecture", "practical", "tutorial"] as const;
const EXAM_TYPES = ["written", "practical", "oral", "cbt"] as const;

const CLASS_TYPE_STYLES: Record<string, string> = {
  lecture: "border-[#8E74D1]/45 bg-[#8E74D1]/15 text-[#C4B5FD]",
  practical: "border-[#F02B42]/45 bg-[#F02B42]/15 text-[#FF8A96]",
  tutorial: "border-[#3EA898]/45 bg-[#3EA898]/15 text-[#7DE2D1]",
};

const EXAM_TYPE_STYLES: Record<string, string> = {
  written: "border-white/25 bg-white/10 text-white",
  practical: "border-[#F02B42]/45 bg-[#F02B42]/15 text-[#FF8A96]",
  oral: "border-[#8E74D1]/45 bg-[#8E74D1]/15 text-[#C4B5FD]",
  cbt: "border-[#3EA898]/45 bg-[#3EA898]/15 text-[#7DE2D1]",
};

/* ─── Component ──────────────────────────── */

function AdminTimetablePage() {
  const { user, getAccessToken } = useAuth();
  const searchParams = useSearchParams();
  const { showHelp, openHelp, closeHelp } = useToolHelp("admin-timetable");
  const { data: adminStats } = useAdminStats();
  const defaultSemester = adminStats?.academicContext?.currentSemester || 1;

  const [activeTab, setActiveTab] = useState<TimetableTab>(() => {
    const tabParam = searchParams.get("tab");
    if (tabParam === "classes" || tabParam === "exams" || tabParam === "calendar") {
      return tabParam;
    }
    return "classes";
  });

  // Classes state
  const [classes, setClasses] = useState<ClassSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterLevel, setFilterLevel] = useState<number | "">("");
  const [filterSemester, setFilterSemester] = useState<number | "">("");
  const [filterDay, setFilterDay] = useState<string>("");
  const [showModal, setShowModal] = useState(false);
  const [editingClass, setEditingClass] = useState<ClassSession | null>(null);
  const [savingClass, setSavingClass] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ClassSession | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [formData, setFormData] = useState({
    courseCode: "",
    courseTitle: "",
    level: 100,
    semester: defaultSemester,
    day: "Monday",
    startTime: "08:00",
    endTime: "10:00",
    venue: "",
    lecturer: "",
    type: "lecture" as "lecture" | "practical" | "tutorial",
    recurring: true,
  });

  // Exams state
  const [exams, setExams] = useState<ExamEntry[]>([]);
  const [examsLoading, setExamsLoading] = useState(true);
  const [examFilterLevel, setExamFilterLevel] = useState<number | "">("");
  const [examFilterSemester, setExamFilterSemester] = useState<number | "">("");
  const [showExamModal, setShowExamModal] = useState(false);
  const [editingExam, setEditingExam] = useState<ExamEntry | null>(null);
  const [savingExam, setSavingExam] = useState(false);
  const [examDeleteTarget, setExamDeleteTarget] = useState<ExamEntry | null>(null);
  const [deletingExam, setDeletingExam] = useState(false);

  const [examForm, setExamForm] = useState({
    courseCode: "",
    courseTitle: "",
    level: 100,
    semester: defaultSemester,
    date: "",
    startTime: "09:00",
    endTime: "12:00",
    venue: "",
    examType: "written",
  });

  /* ── Fetch ──────────────────────── */

  const fetchClasses = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const token = await getAccessToken();
      const params = new URLSearchParams();
      if (filterLevel) params.set("level", String(filterLevel));
      if (filterSemester) params.set("semester", String(filterSemester));
      if (filterDay) params.set("day", filterDay);
      const url = getApiUrl(`/api/v1/timetable/classes${params.toString() ? `?${params}` : ""}`);
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "load timetable");
      setClasses((await res.json()) as ClassSession[]);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to load timetable"));
    } finally {
      setLoading(false);
    }
  }, [user, getAccessToken, filterLevel, filterSemester, filterDay]);

  const fetchExams = useCallback(async () => {
    if (!user) return;
    setExamsLoading(true);
    try {
      const token = await getAccessToken();
      const params = new URLSearchParams();
      if (examFilterLevel) params.set("level", String(examFilterLevel));
      if (examFilterSemester) params.set("semester", String(examFilterSemester));
      const url = getApiUrl(`/api/v1/timetable/exams${params.toString() ? `?${params}` : ""}`);
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "load exams");
      setExams((await res.json()) as ExamEntry[]);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to load exams"));
    } finally {
      setExamsLoading(false);
    }
  }, [user, getAccessToken, examFilterLevel, examFilterSemester]);

  useEffect(() => {
    void fetchClasses();
  }, [fetchClasses]);

  useEffect(() => {
    void fetchExams();
  }, [fetchExams]);

  /* ── Class CRUD ─────────────────── */

  const openCreateModal = () => {
    setEditingClass(null);
    setFormData({
      courseCode: "",
      courseTitle: "",
      level: 100,
      semester: defaultSemester,
      day: "Monday",
      startTime: "08:00",
      endTime: "10:00",
      venue: "",
      lecturer: "",
      type: "lecture",
      recurring: true,
    });
    setShowModal(true);
  };

  const openEditModal = (cls: ClassSession) => {
    setEditingClass(cls);
    setFormData({
      courseCode: cls.courseCode,
      courseTitle: cls.courseTitle,
      level: cls.level,
      semester: cls.semester,
      day: cls.day,
      startTime: cls.startTime,
      endTime: cls.endTime,
      venue: cls.venue,
      lecturer: cls.lecturer ?? "",
      type: cls.type,
      recurring: cls.recurring,
    });
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingClass(true);
    try {
      const token = await getAccessToken();
      const isEdit = Boolean(editingClass);
      const url = isEdit
        ? getApiUrl(`/api/v1/timetable/classes/${editingClass!._id}`)
        : getApiUrl("/api/v1/timetable/classes");
      const res = await fetch(url, {
        method: isEdit ? "PATCH" : "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...formData,
          lecturer: formData.lecturer || null,
        }),
      });
      if (!res.ok) await throwApiError(res, isEdit ? "update class" : "create class");
      toast.success(isEdit ? "Class updated" : "Class created");
      setShowModal(false);
      setEditingClass(null);
      await fetchClasses();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to save class"));
    } finally {
      setSavingClass(false);
    }
  };

  const handleDeleteClass = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/timetable/classes/${deleteTarget._id}`), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "delete class");
      toast.success("Class deleted");
      setDeleteTarget(null);
      await fetchClasses();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to delete class"));
    } finally {
      setDeleting(false);
    }
  };

  /* ── Exam CRUD ──────────────────── */

  const openExamCreate = () => {
    setEditingExam(null);
    setExamForm({
      courseCode: "",
      courseTitle: "",
      level: 100,
      semester: defaultSemester,
      date: "",
      startTime: "09:00",
      endTime: "12:00",
      venue: "",
      examType: "written",
    });
    setShowExamModal(true);
  };

  const openExamEdit = (ex: ExamEntry) => {
    setEditingExam(ex);
    setExamForm({
      courseCode: ex.courseCode,
      courseTitle: ex.courseTitle,
      level: ex.level,
      semester: ex.semester,
      date: ex.date,
      startTime: ex.startTime,
      endTime: ex.endTime,
      venue: ex.venue,
      examType: ex.examType,
    });
    setShowExamModal(true);
  };

  const handleExamSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingExam(true);
    try {
      const token = await getAccessToken();
      const isEdit = Boolean(editingExam);
      const url = isEdit
        ? getApiUrl(`/api/v1/timetable/exams/${editingExam!._id}`)
        : getApiUrl("/api/v1/timetable/exams");
      const res = await fetch(url, {
        method: isEdit ? "PATCH" : "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(examForm),
      });
      if (!res.ok) await throwApiError(res, isEdit ? "update exam" : "create exam");
      toast.success(isEdit ? "Exam updated" : "Exam created");
      setShowExamModal(false);
      setEditingExam(null);
      await fetchExams();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to save exam"));
    } finally {
      setSavingExam(false);
    }
  };

  const handleExamDelete = async () => {
    if (!examDeleteTarget) return;
    setDeletingExam(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/timetable/exams/${examDeleteTarget._id}`), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "delete exam");
      toast.success("Exam deleted");
      setExamDeleteTarget(null);
      await fetchExams();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to delete exam"));
    } finally {
      setDeletingExam(false);
    }
  };

  /* ── Derived ────────────────────── */

  const groupedClasses = useMemo(() => {
    return DAYS.reduce<Record<string, ClassSession[]>>((acc, day) => {
      acc[day] = classes
        .filter((c) => c.day === day)
        .sort((a, b) => a.startTime.localeCompare(b.startTime));
      return acc;
    }, {});
  }, [classes]);

  const sortedExams = useMemo(() => {
    return [...exams].sort(
      (a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime),
    );
  }, [exams]);

  const uniqueCourses = useMemo(
    () => new Set(classes.map((c) => c.courseCode)).size,
    [classes],
  );

  return (
    <div className="space-y-6">
      <ToolHelpModal toolId="admin-timetable" isOpen={showHelp} onClose={closeHelp} />

      <AdminPageHeader
        kicker="IESAUI® · ACADEMICS"
        title="Timetable Manager."
        subtitle="Coordinate weekly class schedules, exam sittings, and the academic calendar."
        action={
          <div className="flex items-center gap-[6px]">
            <PermissionGate permission="timetable:create">
              {activeTab === "classes" && (
                <button
                  type="button"
                  onClick={openCreateModal}
                  className={`${TACTILE_CRIMSON} nd-tactile-join-left inline-flex items-center gap-2 px-5 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Class</span>
                </button>
              )}
              {activeTab === "exams" && (
                <button
                  type="button"
                  onClick={openExamCreate}
                  className={`${TACTILE_CRIMSON} nd-tactile-join-left inline-flex items-center gap-2 px-5 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Exam</span>
                </button>
              )}
            </PermissionGate>
            <button
              type="button"
              onClick={openHelp}
              className={`${TACTILE_GHOST} ${
                activeTab !== "calendar" ? "nd-tactile-join-right" : ""
              } inline-flex items-center gap-1.5 px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              <HelpCircle className="h-3.5 w-3.5" />
              <span>Guide</span>
            </button>
          </div>
        }
        metrics={[
          {
            label: "Scheduled Classes",
            value: String(classes.length),
            sublabel: "Across Monday – Friday",
            accentColor: "#3EA898",
          },
          {
            label: "Unique Courses",
            value: String(uniqueCourses),
            sublabel: "Active course codes",
            accentColor: "#84CC3D",
          },
          {
            label: "Exams Logged",
            value: String(exams.length),
            sublabel: "Current filtered view",
            accentColor: "#F02B42",
          },
          {
            label: "Active Semester",
            value: defaultSemester === 2 ? "2nd Sem" : "1st Sem",
            sublabel: "Default session context",
            accentColor: "#8E74D1",
          },
        ]}
      />

      {/* Sharp Tab Switcher */}
      <div className="inline-flex flex-wrap border border-white/15 bg-[#121215] p-1 gap-1">
        {(
          [
            { id: "classes", label: "Class Schedule" },
            { id: "exams", label: "Exam Timetable" },
            { id: "calendar", label: "Academic Calendar" },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                active
                  ? "bg-white text-[#070707]"
                  : "text-white/60 hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ── CLASSES TAB ── */}
      {activeTab === "classes" && (
        <div className="space-y-5">
          <div className={`${ADMIN_PANEL} grid grid-cols-1 sm:grid-cols-3 gap-3`}>
            <div>
              <label className={ADMIN_LABEL}>Filter Level</label>
              <select
                value={filterLevel}
                onChange={(e) => setFilterLevel(e.target.value ? Number(e.target.value) : "")}
                aria-label="Filter by level"
                className={ADMIN_SELECT}
              >
                <option value="">All Levels</option>
                {LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {l} Level
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={ADMIN_LABEL}>Filter Semester</label>
              <select
                value={filterSemester}
                onChange={(e) => setFilterSemester(e.target.value ? Number(e.target.value) : "")}
                aria-label="Filter by semester"
                className={ADMIN_SELECT}
              >
                <option value="">All Semesters</option>
                <option value={1}>1st Semester</option>
                <option value={2}>2nd Semester</option>
              </select>
            </div>
            <div>
              <label className={ADMIN_LABEL}>Filter Day</label>
              <select
                value={filterDay}
                onChange={(e) => setFilterDay(e.target.value)}
                aria-label="Filter by day"
                className={ADMIN_SELECT}
              >
                <option value="">All Days</option>
                {DAYS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loading ? (
            <div className={`${ADMIN_PANEL} py-20 flex flex-col items-center justify-center gap-3`}>
              <GearSpinner size={32} tone="light" label="Loading classes" />
              <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/50">
                Loading class schedule...
              </p>
            </div>
          ) : classes.length === 0 ? (
            <div className={`${ADMIN_PANEL} py-16 text-center space-y-3`}>
              <Clock className="h-8 w-8 text-white/25 mx-auto" />
              <p className="font-display font-medium text-lg text-white">No classes scheduled</p>
              <p className="text-sm text-white/50">
                Add class sessions to build the weekly timetable.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {DAYS.map((day) => {
                const dayClasses = groupedClasses[day];
                if (dayClasses.length === 0) return null;
                return (
                  <section key={day} className="space-y-3">
                    <div className="flex items-center gap-2.5 pb-2 border-b border-dashed border-white/15">
                      <h2 className="font-display font-medium text-lg text-white">{day}</h2>
                      <span className="px-2 py-0.5 bg-white/10 border border-white/15 font-mono text-[10px] font-bold text-white/75 tabular-nums">
                        {dayClasses.length}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {dayClasses.map((cls) => (
                        <article
                          key={cls._id}
                          className="bg-[#121215] border border-white/[0.1] hover:border-white/25 transition-colors p-5 flex flex-col gap-3.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-display font-medium text-lg text-white">
                                {cls.courseCode}
                              </p>
                              <p className="text-sm text-white/55 line-clamp-1">
                                {cls.courseTitle}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 px-2 py-0.5 border font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] ${
                                CLASS_TYPE_STYLES[cls.type] ?? CLASS_TYPE_STYLES.lecture
                              }`}
                            >
                              {cls.type}
                            </span>
                          </div>

                          <div className="space-y-1.5 font-mono text-[10.5px] text-white/60">
                            <div className="flex items-center gap-2">
                              <Clock className="h-3.5 w-3.5 text-[#3EA898] shrink-0" />
                              <span className="tabular-nums">
                                {cls.startTime} – {cls.endTime}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <MapPin className="h-3.5 w-3.5 text-white/40 shrink-0" />
                              <span className="truncate">{cls.venue}</span>
                            </div>
                            {cls.lecturer && (
                              <div className="flex items-center gap-2">
                                <User className="h-3.5 w-3.5 text-white/40 shrink-0" />
                                <span className="truncate">{cls.lecturer}</span>
                              </div>
                            )}
                            <div className="flex items-center gap-2 flex-wrap pt-1">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 border border-white/12 bg-[#0B0B0E] text-[9.5px] text-white/75">
                                <GraduationCap className="h-3 w-3" />
                                {cls.level}L
                              </span>
                              <span className="px-2 py-0.5 border border-white/12 bg-[#0B0B0E] text-[9.5px] text-white/65">
                                {cls.semester === 2 ? "2nd Sem" : "1st Sem"}
                              </span>
                              {cls.recurring && (
                                <span className="px-2 py-0.5 border border-[#84CC3D]/35 bg-[#84CC3D]/10 text-[9.5px] text-[#84CC3D]">
                                  Weekly
                                </span>
                              )}
                            </div>
                          </div>

                          <PermissionGate permission="timetable:edit">
                            <div className="mt-auto pt-3 border-t border-dashed border-white/12 flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditModal(cls)}
                                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 border border-white/15 bg-[#0B0B0E] font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-white/80 hover:border-white hover:text-white transition-colors cursor-pointer"
                              >
                                <Pencil className="h-3 w-3" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(cls)}
                                aria-label={`Delete ${cls.courseCode}`}
                                className="h-[34px] w-[34px] border border-white/15 bg-[#0B0B0E] inline-flex items-center justify-center text-[#F02B42]/80 hover:border-[#F02B42] hover:bg-[#F02B42]/15 hover:text-[#F02B42] transition-colors cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </PermissionGate>
                        </article>
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── EXAMS TAB ── */}
      {activeTab === "exams" && (
        <div className="space-y-5">
          <div className={`${ADMIN_PANEL} grid grid-cols-1 sm:grid-cols-2 gap-3`}>
            <div>
              <label className={ADMIN_LABEL}>Filter Level</label>
              <select
                value={examFilterLevel}
                onChange={(e) => setExamFilterLevel(e.target.value ? Number(e.target.value) : "")}
                aria-label="Filter exams by level"
                className={ADMIN_SELECT}
              >
                <option value="">All Levels</option>
                {LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {l} Level
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={ADMIN_LABEL}>Filter Semester</label>
              <select
                value={examFilterSemester}
                onChange={(e) =>
                  setExamFilterSemester(e.target.value ? Number(e.target.value) : "")
                }
                aria-label="Filter exams by semester"
                className={ADMIN_SELECT}
              >
                <option value="">All Semesters</option>
                <option value={1}>1st Semester</option>
                <option value={2}>2nd Semester</option>
              </select>
            </div>
          </div>

          {examsLoading ? (
            <div className={`${ADMIN_PANEL} py-20 flex flex-col items-center justify-center gap-3`}>
              <GearSpinner size={32} tone="light" label="Loading exams" />
              <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/50">
                Loading exam timetable...
              </p>
            </div>
          ) : sortedExams.length === 0 ? (
            <div className={`${ADMIN_PANEL} py-16 text-center space-y-3`}>
              <FileText className="h-8 w-8 text-white/25 mx-auto" />
              <p className="font-display font-medium text-lg text-white">No exams scheduled</p>
              <p className="text-sm text-white/50">
                Add exam entries so students can track upcoming sittings.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {sortedExams.map((ex) => (
                <article
                  key={ex._id}
                  className="bg-[#121215] border border-white/[0.1] hover:border-white/25 transition-colors p-5 flex flex-col gap-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-display font-medium text-lg text-white">
                        {ex.courseCode}
                      </p>
                      <p className="text-sm text-white/55 line-clamp-1">{ex.courseTitle}</p>
                    </div>
                    <span
                      className={`shrink-0 px-2 py-0.5 border font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] ${
                        EXAM_TYPE_STYLES[ex.examType] ?? EXAM_TYPE_STYLES.written
                      }`}
                    >
                      {ex.examType}
                    </span>
                  </div>

                  <div className="space-y-1.5 font-mono text-[10.5px] text-white/60">
                    <div className="flex items-center gap-2">
                      <Calendar className="h-3.5 w-3.5 text-[#F02B42] shrink-0" />
                      <span>
                        {new Date(`${ex.date}T00:00`).toLocaleDateString("en-NG", {
                          weekday: "short",
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Clock className="h-3.5 w-3.5 text-[#3EA898] shrink-0" />
                      <span className="tabular-nums">
                        {ex.startTime} – {ex.endTime}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <MapPin className="h-3.5 w-3.5 text-white/40 shrink-0" />
                      <span className="truncate">{ex.venue}</span>
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <span className="px-2 py-0.5 border border-white/12 bg-[#0B0B0E] text-[9.5px] text-white/75">
                        {ex.level}L
                      </span>
                      <span className="px-2 py-0.5 border border-white/12 bg-[#0B0B0E] text-[9.5px] text-white/65">
                        {ex.semester === 2 ? "2nd Sem" : "1st Sem"}
                      </span>
                    </div>
                  </div>

                  <PermissionGate permission="timetable:edit">
                    <div className="mt-auto pt-3 border-t border-dashed border-white/12 flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => openExamEdit(ex)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 border border-white/15 bg-[#0B0B0E] font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-white/80 hover:border-white hover:text-white transition-colors cursor-pointer"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setExamDeleteTarget(ex)}
                        aria-label={`Delete ${ex.courseCode}`}
                        className="h-[34px] w-[34px] border border-white/15 bg-[#0B0B0E] inline-flex items-center justify-center text-[#F02B42]/80 hover:border-[#F02B42] hover:bg-[#F02B42]/15 hover:text-[#F02B42] transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </PermissionGate>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── CALENDAR TAB ── */}
      {activeTab === "calendar" && <AcademicCalendarTab />}

      {/* ── CLASS MODAL ── */}
      <AdminModal
        isOpen={showModal}
        onClose={() => {
          setShowModal(false);
          setEditingClass(null);
        }}
        title={editingClass ? `Edit ${editingClass.courseCode}` : "Add Class Session"}
        kicker={editingClass ? "EDIT CLASS" : "NEW CLASS"}
        accentColor="#3EA898"
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setShowModal(false);
                setEditingClass(null);
              }}
              className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="class-form"
              disabled={savingClass}
              className={`${TACTILE_CRIMSON} nd-tactile-join-right inline-flex items-center gap-2 px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-45 cursor-pointer`}
            >
              {savingClass && <GearSpinner size={13} tone="light" label="Saving" />}
              <span>
                {savingClass
                  ? "Saving..."
                  : editingClass
                    ? "Update Class"
                    : "Create Class"}
              </span>
            </button>
          </>
        }
      >
        <form id="class-form" onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={ADMIN_LABEL}>Course Code</label>
              <input
                type="text"
                required
                value={formData.courseCode}
                onChange={(e) =>
                  setFormData({ ...formData, courseCode: e.target.value.toUpperCase() })
                }
                placeholder="IEE 301"
                className={ADMIN_INPUT}
              />
            </div>
            <div>
              <label className={ADMIN_LABEL}>Level</label>
              <select
                value={formData.level}
                onChange={(e) => setFormData({ ...formData, level: Number(e.target.value) })}
                className={ADMIN_SELECT}
              >
                {LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {l} Level
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={ADMIN_LABEL}>Course Title</label>
              <input
                type="text"
                required
                value={formData.courseTitle}
                onChange={(e) => setFormData({ ...formData, courseTitle: e.target.value })}
                placeholder="Systems Engineering"
                className={ADMIN_INPUT}
              />
            </div>
            <div>
              <label className={ADMIN_LABEL}>Semester</label>
              <select
                value={formData.semester}
                onChange={(e) =>
                  setFormData({ ...formData, semester: Number(e.target.value) })
                }
                className={ADMIN_SELECT}
              >
                <option value={1}>1st Semester</option>
                <option value={2}>2nd Semester</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={ADMIN_LABEL}>Day</label>
              <select
                value={formData.day}
                onChange={(e) => setFormData({ ...formData, day: e.target.value })}
                className={ADMIN_SELECT}
              >
                {DAYS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={ADMIN_LABEL}>Type</label>
              <select
                value={formData.type}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    type: e.target.value as "lecture" | "practical" | "tutorial",
                  })
                }
                className={ADMIN_SELECT}
              >
                {CLASS_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t.charAt(0).toUpperCase() + t.slice(1)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={ADMIN_LABEL}>Start Time</label>
              <input
                type="time"
                required
                value={formData.startTime}
                onChange={(e) => setFormData({ ...formData, startTime: e.target.value })}
                className={`${ADMIN_INPUT} [color-scheme:dark]`}
              />
            </div>
            <div>
              <label className={ADMIN_LABEL}>End Time</label>
              <input
                type="time"
                required
                value={formData.endTime}
                onChange={(e) => setFormData({ ...formData, endTime: e.target.value })}
                className={`${ADMIN_INPUT} [color-scheme:dark]`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={ADMIN_LABEL}>Venue</label>
              <input
                type="text"
                required
                value={formData.venue}
                onChange={(e) => setFormData({ ...formData, venue: e.target.value })}
                placeholder="LT 5"
                className={ADMIN_INPUT}
              />
            </div>
            <div>
              <label className={ADMIN_LABEL}>Lecturer (optional)</label>
              <input
                type="text"
                value={formData.lecturer}
                onChange={(e) => setFormData({ ...formData, lecturer: e.target.value })}
                placeholder="Dr. Adeola"
                className={ADMIN_INPUT}
              />
            </div>
          </div>

          <label className="flex items-center gap-3 p-3.5 border border-white/12 bg-[#0B0B0E] cursor-pointer hover:border-white/25 transition-colors">
            <input
              type="checkbox"
              checked={formData.recurring}
              onChange={(e) => setFormData({ ...formData, recurring: e.target.checked })}
              className="h-4 w-4 accent-[#84CC3D] cursor-pointer"
            />
            <span className="text-xs font-medium text-white">Recurring weekly class</span>
          </label>
        </form>
      </AdminModal>

      {/* ── EXAM MODAL ── */}
      <AdminModal
        isOpen={showExamModal}
        onClose={() => {
          setShowExamModal(false);
          setEditingExam(null);
        }}
        title={editingExam ? `Edit ${editingExam.courseCode}` : "Add Exam Entry"}
        kicker={editingExam ? "EDIT EXAM" : "NEW EXAM"}
        accentColor="#F02B42"
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setShowExamModal(false);
                setEditingExam(null);
              }}
              className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="exam-form"
              disabled={savingExam}
              className={`${TACTILE_CRIMSON} nd-tactile-join-right inline-flex items-center gap-2 px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-45 cursor-pointer`}
            >
              {savingExam && <GearSpinner size={13} tone="light" label="Saving" />}
              <span>
                {savingExam ? "Saving..." : editingExam ? "Update Exam" : "Create Exam"}
              </span>
            </button>
          </>
        }
      >
        <form id="exam-form" onSubmit={handleExamSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={ADMIN_LABEL}>Course Code</label>
              <input
                type="text"
                required
                value={examForm.courseCode}
                onChange={(e) =>
                  setExamForm({ ...examForm, courseCode: e.target.value.toUpperCase() })
                }
                placeholder="IEE 301"
                className={ADMIN_INPUT}
              />
            </div>
            <div>
              <label className={ADMIN_LABEL}>Level</label>
              <select
                value={examForm.level}
                onChange={(e) => setExamForm({ ...examForm, level: Number(e.target.value) })}
                className={ADMIN_SELECT}
              >
                {LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {l} Level
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={ADMIN_LABEL}>Course Title</label>
              <input
                type="text"
                required
                value={examForm.courseTitle}
                onChange={(e) => setExamForm({ ...examForm, courseTitle: e.target.value })}
                placeholder="Systems Engineering"
                className={ADMIN_INPUT}
              />
            </div>
            <div>
              <label className={ADMIN_LABEL}>Semester</label>
              <select
                value={examForm.semester}
                onChange={(e) =>
                  setExamForm({ ...examForm, semester: Number(e.target.value) })
                }
                className={ADMIN_SELECT}
              >
                <option value={1}>1st Semester</option>
                <option value={2}>2nd Semester</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={ADMIN_LABEL}>Date</label>
              <input
                type="date"
                required
                value={examForm.date}
                onChange={(e) => setExamForm({ ...examForm, date: e.target.value })}
                className={`${ADMIN_INPUT} [color-scheme:dark]`}
              />
            </div>
            <div>
              <label className={ADMIN_LABEL}>Exam Type</label>
              <select
                value={examForm.examType}
                onChange={(e) => setExamForm({ ...examForm, examType: e.target.value })}
                className={ADMIN_SELECT}
              >
                {EXAM_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t.charAt(0).toUpperCase() + t.slice(1)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={ADMIN_LABEL}>Start Time</label>
              <input
                type="time"
                required
                value={examForm.startTime}
                onChange={(e) => setExamForm({ ...examForm, startTime: e.target.value })}
                className={`${ADMIN_INPUT} [color-scheme:dark]`}
              />
            </div>
            <div>
              <label className={ADMIN_LABEL}>End Time</label>
              <input
                type="time"
                required
                value={examForm.endTime}
                onChange={(e) => setExamForm({ ...examForm, endTime: e.target.value })}
                className={`${ADMIN_INPUT} [color-scheme:dark]`}
              />
            </div>
          </div>

          <div>
            <label className={ADMIN_LABEL}>Venue</label>
            <input
              type="text"
              required
              value={examForm.venue}
              onChange={(e) => setExamForm({ ...examForm, venue: e.target.value })}
              placeholder="Exam Hall A"
              className={ADMIN_INPUT}
            />
          </div>
        </form>
      </AdminModal>

      <AdminConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={handleDeleteClass}
        title="Delete Class"
        message={`Remove ${deleteTarget?.courseCode || "this class"} (${deleteTarget?.day || ""}) from the timetable?`}
        confirmLabel="Delete"
        variant="danger"
        isLoading={deleting}
      />

      <AdminConfirmModal
        isOpen={Boolean(examDeleteTarget)}
        onClose={() => !deletingExam && setExamDeleteTarget(null)}
        onConfirm={handleExamDelete}
        title="Delete Exam"
        message={`Remove the ${examDeleteTarget?.courseCode || ""} exam entry from the timetable?`}
        confirmLabel="Delete"
        variant="danger"
        isLoading={deletingExam}
      />
    </div>
  );
}

const ProtectedAdminTimetablePage = withAuth(AdminTimetablePage, {
  anyPermission: ["timetable:create", "timetable:edit", "timetable:view"],
});

export default function AdminTimetablePageWrapper() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60vh] bg-[#09090B] flex flex-col items-center justify-center gap-3">
          <GearSpinner size={36} tone="light" label="Loading timetable" />
          <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/50">
            Loading timetable...
          </p>
        </div>
      }
    >
      <ProtectedAdminTimetablePage />
    </Suspense>
  );
}
