"use client";

import { useState, useEffect, useMemo, useCallback, useRef, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { usePermissions } from "@/context/PermissionsContext";
import { getApiUrl } from "@/lib/api";
import FullScreenLoader from "@/components/ui/FullScreenLoader";
import { GearSpinner } from "@/components/ui/GearSpinner";
import {
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
  ScrollFocusReveal,
  StaggerReveal,
} from "@/components/landing/MotionPrimitives";
import { TextReveal } from "@/components/landing/TextReveal";
import {
  ChamferFrame,
  TACTILE_CRIMSON,
  TACTILE_DARK,
  TACTILE_LIGHT,
} from "@/components/student/StudentPrimitives";
import { Modal } from "@/components/ui/Modal";
import { Calendar, dateFnsLocalizer, View } from "react-big-calendar";
import { format } from "date-fns/format";
import { parse } from "date-fns/parse";
import { startOfWeek } from "date-fns/startOfWeek";
import { startOfMonth } from "date-fns/startOfMonth";
import { endOfMonth } from "date-fns/endOfMonth";
import { getDay } from "date-fns/getDay";
import { enUS } from "date-fns/locale/en-US";
import "react-big-calendar/lib/css/react-big-calendar.css";
import { addDays, addMonths, addWeeks, isSameDay, parseISO, startOfDay, endOfDay } from "date-fns";
import AcademicCalendarTab from "@/components/admin/AcademicCalendarTab";
import { buildSingleEventIcs, buildTimetableIcs, downloadIcsFile } from "@/lib/icsExport";
import { toast } from "sonner";
import { useStudentDashboard } from "@/hooks/useData";

/* ─── Calendar setup ────────────────────────────────────────────── */

const locales = { "en-US": enUS };
const localizer = dateFnsLocalizer({ format, parse, startOfWeek, getDay, locales });

/* ─── Types ─────────────────────────────────────────────────────── */

interface ClassSession {
  _id: string;
  courseCode: string;
  courseTitle: string;
  lecturer: string;
  day: string;
  startTime: string;
  endTime: string;
  venue: string;
  classType: "lecture" | "practical" | "tutorial";
  recurring: boolean;
  level: number;
  sessionId: string;
  createdBy: string;
  createdAt: string;
}

interface ClassCancellation {
  _id: string;
  classSessionId: string;
  date: string;
  reason: string;
  cancelledBy: string;
  cancelledAt: string;
}

interface CalendarEvent {
  id: string;
  title: string;
  start: Date;
  end: Date;
  resource: {
    classSession: ClassSession;
    isCancelled: boolean;
    classStatus?: "holding" | "suspended" | "not_holding" | "postponed" | "cancelled";
    classStatusNote?: string;
    isOngoing?: boolean;
    hasCollision?: boolean;
    cancellationReason?: string;
  };
}

interface ClassStatusUpdate {
  _id: string;
  classSessionId: string;
  date: string;
  status: "holding" | "suspended" | "not_holding" | "postponed" | "cancelled";
  note?: string;
  updatedAt: string;
}

interface ExamEntry {
  _id: string;
  courseCode: string;
  courseTitle: string;
  level: number;
  date: string;
  startTime: string;
  endTime: string;
  venue: string;
  examType: string;
}

/* ─── Constants ─────────────────────────────────────────────────── */

const typeStyles: Record<string, { bg: string; text: string; calColor: string; calText: string; calAccent: string; dot: string }> = {
  lecture: { bg: "bg-[#8E74D1]", text: "text-white", calColor: "#0B0B0B", calText: "#FFFFFF", calAccent: "#8E74D1", dot: "bg-[#8E74D1]" },
  practical: { bg: "bg-[#F02B42]", text: "text-white", calColor: "#F02B42", calText: "#FFFFFF", calAccent: "#E0B434", dot: "bg-[#F02B42]" },
  tutorial: { bg: "bg-[#3EA898]", text: "text-[#070707]", calColor: "#3EA898", calText: "#070707", calAccent: "#070707", dot: "bg-[#3EA898]" },
};

const TIMETABLE_VIEW_PREF_KEY = "timetable_view_pref";
const DAY_TO_INDEX: Record<string, number> = {
  Sunday: 0,
  Monday: 1,
  Tuesday: 2,
  Wednesday: 3,
  Thursday: 4,
  Friday: 5,
  Saturday: 6,
};

const VIEW_OPTIONS: Array<{ key: View; label: string }> = [
  { key: "day", label: "Day" },
  { key: "week", label: "Week" },
  { key: "month", label: "Month" },
  { key: "agenda", label: "Agenda" },
];

const VIEW_LABELS: Record<View, string> = {
  day: "Daily Schedule View",
  week: "Weekly Overview",
  month: "Monthly View",
  agenda: "Agenda List",
  work_week: "Work Week View",
};

const CLASS_STATUS_META: Record<ClassStatusUpdate["status"], { label: string; badge: string }> = {
  holding: { label: "Holding", badge: "bg-[#3EA898] text-[#070707]" },
  suspended: { label: "Suspended", badge: "bg-[#F02B42] text-white" },
  not_holding: { label: "Not Holding", badge: "bg-[#F02B42] text-white" },
  postponed: { label: "Postponed", badge: "bg-[#E0B434] text-[#070707]" },
  cancelled: { label: "Cancelled", badge: "bg-[#525252] text-white" },
};

const BLOCKED_CLASS_STATUSES = new Set<ClassStatusUpdate["status"]>(["suspended", "not_holding", "postponed", "cancelled"]);

function getDefaultViewByWidth(width: number): View {
  return width < 768 ? "day" : "week";
}

/* ─── Component ─────────────────────────────────────────────────── */

export default function TimetablePage() {
  return (
    <Suspense fallback={<FullScreenLoader size="md" label="Loading timetable..." />}>
      <TimetableContent />
    </Suspense>
  );
}

function TimetableContent() {
  const { userProfile, getAccessToken } = useAuth();
  const { hasPermission, loaded: permissionsLoaded } = usePermissions();
  const { data: dashboardData } = useStudentDashboard();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const [classes, setClasses] = useState<ClassSession[]>([]);
  const [cancellations, setCancellations] = useState<ClassCancellation[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [selectedSemester, setSelectedSemester] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<"classes" | "exams" | "calendar">(() =>
    tabParam === "calendar" || tabParam === "exams" || tabParam === "classes" ? tabParam : "classes",
  );

  useEffect(() => {
    if (tabParam === "calendar" || tabParam === "exams" || tabParam === "classes") {
      setActiveTab(tabParam);
    }
  }, [tabParam]);
  const [view, setView] = useState<View>(() => {
    if (typeof window === "undefined") return "week";
    const saved = window.localStorage.getItem(TIMETABLE_VIEW_PREF_KEY) as View | null;
    if (!saved) return getDefaultViewByWidth(window.innerWidth);
    return VIEW_OPTIONS.some((option) => option.key === saved) ? saved : "week";
  });
  const [date, setDate] = useState(new Date());
  const [screenSize, setScreenSize] = useState<"mobile" | "tablet" | "desktop">("desktop");
  const [detailEvent, setDetailEvent] = useState<CalendarEvent | null>(null);
  const [exams, setExams] = useState<ExamEntry[]>([]);
  const [classStatusUpdates, setClassStatusUpdates] = useState<ClassStatusUpdate[]>([]);
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [statusClassId, setStatusClassId] = useState<string>("");
  const [statusDate, setStatusDate] = useState<string>(new Date().toISOString().split("T")[0]);
  const [statusValue, setStatusValue] = useState<ClassStatusUpdate["status"]>("holding");
  const [statusNote, setStatusNote] = useState("");
  const [savingStatus, setSavingStatus] = useState(false);
  const [courseQuery, setCourseQuery] = useState("");
  const calendarRef = useRef<HTMLDivElement>(null);

  const userLevel = parseInt(String(userProfile?.level || userProfile?.currentLevel || "300")) || 300;
  const canUpdateClassStatus = permissionsLoaded && (hasPermission("timetable:cancel") || hasPermission("timetable:status"));
  const currentViewLabel = VIEW_LABELS[view] || "Schedule View";
  const isLecturePeriod = Boolean(dashboardData?.academicContext?.isLecturePeriod);

  const isExamApproaching = dashboardData?.academicContext?.nextEventType === "exam_period" && 
                            typeof dashboardData?.academicContext?.daysToNextEvent === "number" && 
                            dashboardData?.academicContext?.daysToNextEvent <= 7;
  const showExamsTab = dashboardData?.academicContext?.isExamPeriod || isExamApproaching;

  useEffect(() => {
    if (dashboardData?.academicContext && selectedSemester === null) {
      setSelectedSemester(dashboardData.academicContext.currentSemester);
      if (dashboardData.academicContext.isExamPeriod) {
        setActiveTab("exams");
      }
    }
  }, [dashboardData, selectedSemester]);

  /* ── Responsive ── */
  useEffect(() => {
    const handleResize = () => {
      const width = window.innerWidth;
      if (width < 768) { setScreenSize("mobile"); }
      else if (width < 1024) { setScreenSize("tablet"); }
      else setScreenSize("desktop");

      if (!window.localStorage.getItem(TIMETABLE_VIEW_PREF_KEY)) {
        setView(getDefaultViewByWidth(width));
      }
    };
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(TIMETABLE_VIEW_PREF_KEY, view);
  }, [view]);

  const getClassStatusForDate = useCallback((classSessionId: string, targetDate: Date) => {
    const key = format(targetDate, "yyyy-MM-dd");
    const matches = classStatusUpdates
      .filter((status) => status.classSessionId === classSessionId && status.date === key)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    return matches[0] || null;
  }, [classStatusUpdates]);

  /* ── Data fetching ── */
  const fetchTimetable = useCallback(async () => {
    try {
      setLoading(true);
      const token = await getAccessToken();
      const semQuery = selectedSemester ? `&semester=${selectedSemester}` : "";
      const classesRes = await fetch(getApiUrl(`/api/v1/timetable/classes?level=${userLevel}${semQuery}`), { headers: { Authorization: `Bearer ${token}` } });
      if (!classesRes.ok) throw new Error("Failed to fetch classes");
      setClasses(await classesRes.json());

      const weekStart = startOfWeek(date, { weekStartsOn: 1 });
      const cancellationsRes = await fetch(getApiUrl(`/api/v1/timetable/week?level=${userLevel}&week_start=${format(weekStart, "yyyy-MM-dd")}`), { headers: { Authorization: `Bearer ${token}` } });
      if (!cancellationsRes.ok) throw new Error("Failed to fetch cancellations");
      const weekData = await cancellationsRes.json();
      setCancellations(weekData.cancellations || []);

      // Fetch exams for this level
      try {
        const examsRes = await fetch(getApiUrl(`/api/v1/timetable/exams?level=${userLevel}${semQuery}`), { headers: { Authorization: `Bearer ${token}` } });
        if (examsRes.ok) setExams(await examsRes.json());
      } catch { /* exam fetch non-critical */ }

      // Fetch class status updates for the current window
      try {
        const statusStart = format(addDays(date, -1), "yyyy-MM-dd");
        const statusEnd = format(addDays(date, 14), "yyyy-MM-dd");
        const statusRes = await fetch(
          getApiUrl(`/api/v1/timetable/class-status?level=${userLevel}&start_date=${statusStart}&end_date=${statusEnd}`),
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (statusRes.ok) setClassStatusUpdates(await statusRes.json());
      } catch {
        // non-critical; timetable still renders
      }
    } catch {
      toast.error("Failed to load timetable. Please try again.");
    } finally {
      setLoading(false);
      setHasLoadedOnce(true);
    }
  }, [userLevel, date, getAccessToken, selectedSemester]);

  useEffect(() => { fetchTimetable(); }, [fetchTimetable]);

  useEffect(() => {
    const handleTimetableRealtimeUpdate = () => {
      void fetchTimetable();
    };

    window.addEventListener("sse:timetable", handleTimetableRealtimeUpdate);
    return () => window.removeEventListener("sse:timetable", handleTimetableRealtimeUpdate);
  }, [fetchTimetable]);

  useEffect(() => {
    if (!isLecturePeriod) return;
    let timer: ReturnType<typeof setInterval> | null = null;
    let stopped = false;

    const runReminderDispatch = async () => {
      try {
        const token = await getAccessToken();
        if (stopped) return;
        await fetch(getApiUrl(`/api/v1/timetable/reminders/dispatch?level=${userLevel}`), {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // non-critical
      }
    };

    runReminderDispatch();
    timer = setInterval(runReminderDispatch, 60_000);

    return () => {
      stopped = true;
      if (timer) clearInterval(timer);
    };
  }, [getAccessToken, userLevel, isLecturePeriod]);

  /* ── Auto-scroll ── */
  useEffect(() => {
    if (!loading && isLecturePeriod && calendarRef.current) {
      setTimeout(() => {
        const container = calendarRef.current;
        if (!container) return;
        const indicator = container.querySelector(".rbc-current-time-indicator");
        if (indicator) { indicator.scrollIntoView({ behavior: "smooth", block: "center" }); return; }
        const slots = container.querySelectorAll(".rbc-time-slot");
        if (slots.length > 0) {
          const target = (new Date().getHours() - 7) * 2;
          if (target >= 0 && target < slots.length) (slots[target] as HTMLElement).scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }, 300);
    }
  }, [loading, isLecturePeriod, view, date]);

  /* ── Calendar events ── */
  const events: CalendarEvent[] = useMemo(() => {
    let rangeStart: Date;
    let rangeEnd: Date;

    if (view === "day") {
      rangeStart = startOfDay(date);
      rangeEnd = endOfDay(date);
    } else if (view === "week") {
      const weekStart = startOfWeek(date, { weekStartsOn: 1 });
      rangeStart = startOfDay(weekStart);
      rangeEnd = endOfDay(addDays(weekStart, 6));
    } else if (view === "month") {
      rangeStart = startOfDay(startOfMonth(date));
      rangeEnd = endOfDay(endOfMonth(date));
    } else {
      rangeStart = startOfDay(date);
      rangeEnd = endOfDay(addDays(date, 30));
    }

    const calendarEvents: CalendarEvent[] = [];
    const normalizedQuery = courseQuery.trim().toLowerCase();

    classes.forEach((cls) => {
      if (normalizedQuery) {
        const hay = `${cls.courseCode} ${cls.courseTitle} ${cls.venue || ""} ${cls.lecturer || ""}`.toLowerCase();
        if (!hay.includes(normalizedQuery)) return;
      }
      const dayNum = DAY_TO_INDEX[cls.day];
      if (dayNum === undefined) return;

      for (let cursor = startOfDay(rangeStart); cursor <= rangeEnd; cursor = addDays(cursor, 1)) {
        if (cursor.getDay() !== dayNum) continue;

        const [startH, startM] = cls.startTime.split(":").map(Number);
        const [endH, endM] = cls.endTime.split(":").map(Number);
        const startDT = new Date(cursor);
        startDT.setHours(startH, startM, 0, 0);
        const endDT = new Date(cursor);
        endDT.setHours(endH, endM, 0, 0);
        const cancellationRecord = cancellations.find(
          (c) => c.classSessionId === cls._id && isSameDay(parseISO(c.date), cursor)
        );
        const cancellationReason = cancellationRecord
          ? (cancellationRecord as { reason?: string }).reason
          : undefined;
        const classStatus = getClassStatusForDate(cls._id, cursor);
        const statusLabel = classStatus ? ` • ${CLASS_STATUS_META[classStatus.status].label}` : "";

        calendarEvents.push({
          id: `${cls._id}-${format(cursor, "yyyy-MM-dd")}`,
          title: view === "agenda"
            ? `${cls.courseCode} - ${cls.courseTitle}${cls.lecturer ? ` • ${cls.lecturer}` : ""}${statusLabel}`
            : `${cls.courseCode} - ${cls.courseTitle}`,
          start: startDT,
          end: endDT,
          resource: {
            classSession: cls,
            isCancelled: !!cancellationRecord,
            cancellationReason,
            classStatus: classStatus?.status,
            classStatusNote: classStatus?.note,
            hasCollision: false,
          },
        });
      }
    });

    const byDate = new Map<string, CalendarEvent[]>();
    calendarEvents.forEach((event) => {
      const key = format(event.start, "yyyy-MM-dd");
      if (!byDate.has(key)) byDate.set(key, []);
      byDate.get(key)!.push(event);
    });

    byDate.forEach((dayEvents) => {
      dayEvents.sort((a, b) => a.start.getTime() - b.start.getTime());
      for (let i = 0; i < dayEvents.length; i += 1) {
        for (let j = i + 1; j < dayEvents.length; j += 1) {
          if (dayEvents[j].start < dayEvents[i].end && dayEvents[i].start < dayEvents[j].end) {
            dayEvents[i].resource.hasCollision = true;
            dayEvents[j].resource.hasCollision = true;
          }
        }
      }
    });

    return calendarEvents;
  }, [classes, cancellations, date, view, courseQuery, getClassStatusForDate]);

  const todaysClasses = useMemo(() => events.filter((e) => isSameDay(e.start, new Date())), [events]);

  const nextClass = useMemo(() => {
    const now = new Date();
    const ongoingCandidates: CalendarEvent[] = [];
    const upcomingCandidates: CalendarEvent[] = [];

    classes.forEach((cls) => {
      const dayNum = DAY_TO_INDEX[cls.day];
      if (dayNum === undefined) return;
      for (let i = 0; i <= 14; i += 1) {
        const candidate = addDays(startOfDay(now), i);
        if (candidate.getDay() !== dayNum) continue;

        const [startH, startM] = cls.startTime.split(":").map(Number);
        const [endH, endM] = cls.endTime.split(":").map(Number);
        const startDT = new Date(candidate);
        startDT.setHours(startH, startM, 0, 0);
        const endDT = new Date(candidate);
        endDT.setHours(endH, endM, 0, 0);

        const cancellationRecord = cancellations.find(
          (c) => c.classSessionId === cls._id && isSameDay(parseISO(c.date), candidate)
        );
        const cancellationReason = cancellationRecord
          ? (cancellationRecord as { reason?: string }).reason
          : undefined;
        const classStatus = getClassStatusForDate(cls._id, candidate);
        const statusValue = classStatus?.status;

        if (cancellationRecord || (statusValue && BLOCKED_CLASS_STATUSES.has(statusValue))) {
          continue;
        }

        const event: CalendarEvent = {
          id: `${cls._id}-${format(candidate, "yyyy-MM-dd")}-next`,
          title: `${cls.courseCode} - ${cls.courseTitle}`,
          start: startDT,
          end: endDT,
          resource: {
            classSession: cls,
            isCancelled: !!cancellationRecord,
            cancellationReason,
            classStatus: classStatus?.status,
            classStatusNote: classStatus?.note,
            isOngoing: startDT <= now && now < endDT,
            hasCollision: false,
          },
        };

        if (startDT <= now && now < endDT) {
          ongoingCandidates.push(event);
          continue;
        }

        if (startDT > now) {
          upcomingCandidates.push(event);
        }
      }
    });

    if (ongoingCandidates.length > 0) {
      return ongoingCandidates.sort((a, b) => a.start.getTime() - b.start.getTime())[0];
    }

    return upcomingCandidates.sort((a, b) => a.start.getTime() - b.start.getTime())[0] || null;
  }, [classes, cancellations, getClassStatusForDate]);

  const classStats = useMemo(() => ({
    total: events.length,
    lectures: events.filter((e) => e.resource.classSession.classType === "lecture").length,
    practicals: events.filter((e) => e.resource.classSession.classType === "practical").length,
    tutorials: events.filter((e) => e.resource.classSession.classType === "tutorial").length,
    cancelled: events.filter((e) => e.resource.isCancelled).length,
  }), [events]);

  /* ── Download ── */
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const downloadSchedule = () => {
    if (classes.length === 0) { toast.warning("No Classes", { description: "No timetable data to export." }); return; }

    const dayOrder = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
    const sortedClasses = [...classes].sort((a, b) => {
      const dayDiff = dayOrder.indexOf(a.day) - dayOrder.indexOf(b.day);
      if (dayDiff !== 0) return dayDiff;
      return a.startTime.localeCompare(b.startTime);
    });

    const quote = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
    const headers = ["Course Code", "Course Title", "Day", "Start Time", "End Time", "Duration (mins)", "Venue", "Lecturer", "Type", "Level"];
    const rows = sortedClasses.map((cls) => {
      const [startH, startM] = cls.startTime.split(":").map(Number);
      const [endH, endM] = cls.endTime.split(":").map(Number);
      const duration = Math.max(0, (endH * 60 + endM) - (startH * 60 + startM));
      return [
        quote(cls.courseCode),
        quote(cls.courseTitle),
        quote(cls.day),
        quote(cls.startTime),
        quote(cls.endTime),
        quote(String(duration)),
        quote(cls.venue),
        quote(cls.lecturer || ""),
        quote(cls.classType),
        quote(String(cls.level)),
      ];
    });

    const metadata = [
      [quote("IESA Timetable Export"), quote("")],
      [quote("Level"), quote(String(userLevel))],
      [quote("Exported At"), quote(new Date().toLocaleString("en-NG"))],
      [quote("Total Classes"), quote(String(sortedClasses.length))],
      [],
    ];

    const csv = [
      ...metadata.map((row) => row.join(",")),
      headers.join(","),
      ...rows.map((r) => r.join(",")),
    ].join("\n");

    const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = `IESA_Timetable_Level${userLevel}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const downloadIcs = () => {
    const q = courseQuery.trim().toLowerCase();
    const list = q
      ? classes.filter((cls) =>
          `${cls.courseCode} ${cls.courseTitle} ${cls.venue || ""} ${cls.lecturer || ""}`
            .toLowerCase()
            .includes(q),
        )
      : classes;
    if (list.length === 0) {
      toast.warning("No Classes", { description: "No classes match to export." });
      return;
    }
    const ics = buildTimetableIcs(list, {
      level: userLevel,
      semester: selectedSemester ?? undefined,
    });
    downloadIcsFile(`IESA_Timetable_Level${userLevel}_Sem${selectedSemester ?? 1}.ics`, ics);
    toast.success("Calendar File Downloaded", {
      description: `Exported ${list.length} class${list.length === 1 ? "" : "es"} to .ics`,
    });
  };

  const exportExamIcs = (ex: ExamEntry) => {
    const startDate = new Date(`${ex.date}T${ex.startTime || "09:00"}:00`);
    const endDate = new Date(`${ex.date}T${ex.endTime || "12:00"}:00`);
    const ics = buildSingleEventIcs({
      uid: `iesa-exam-${ex._id}`,
      title: `${ex.courseCode} Exam · ${ex.courseTitle}`,
      startDate,
      endDate,
      location: ex.venue,
      description: `${ex.examType || "Exam"} — ${ex.courseCode} ${ex.courseTitle}`,
    });
    downloadIcsFile(`IESA_Exam_${ex.courseCode.replace(/\s+/g, "_")}.ics`, ics);
    toast.success("Exam Added to Calendar File");
  };

  const downloadPdf = async () => {
    setDownloadingPdf(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/timetable/pdf?level=${userLevel}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) { const data = await res.json().catch(() => null); throw new Error(data?.detail || "Failed to generate PDF"); }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = `IESA_Timetable_Level${userLevel}.pdf`; a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error("PDF Error", { description: err instanceof Error ? err.message : "Failed to download PDF" });
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleUpdateClassStatus = async () => {
    if (!statusClassId || !statusDate || !statusValue) {
      toast.warning("Missing Fields", { description: "Please choose class, date, and status" });
      return;
    }
    setSavingStatus(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/timetable/classes/${statusClassId}/status`), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          date: statusDate,
          status: statusValue,
          note: statusNote.trim() || undefined,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.detail || "Failed to update class status");
      }

      toast.success("Status Updated", { description: "Students will now see the latest class status." });
      setShowStatusModal(false);
      setStatusNote("");
      await fetchTimetable();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to update class status";
      toast.error("Update Failed", { description: message });
    } finally {
      setSavingStatus(false);
    }
  };

  /* ── Calendar navigation step helper ── */
  const stepDate = (dir: -1 | 1) => {
    setDate((prev) => {
      if (view === "month") return addMonths(prev, dir);
      if (view === "week") return addWeeks(prev, dir);
      if (view === "agenda") return addDays(prev, dir * 14);
      return addDays(prev, dir);
    });
  };

  /* ── Calendar styling ── */
  const eventStyleGetter = (event: CalendarEvent) => {
    const style = typeStyles[event.resource.classSession.classType] || typeStyles.lecture;
    const hasCollision = event.resource.hasCollision;
    return {
      style: {
        backgroundColor: style.calColor,
        borderRadius: "0px",
        opacity: event.resource.isCancelled ? 0.42 : 1,
        color: style.calText,
        border: hasCollision ? "2px solid #E0B434" : "1px solid #070707",
        borderLeft: hasCollision ? "4px solid #E0B434" : `4px solid ${style.calAccent}`,
        textDecoration: event.resource.isCancelled ? "line-through" : "none",
        fontSize: "11px",
      },
    };
  };

  const EventComponent = ({ event }: { event: CalendarEvent }) => {
    const { classSession, isCancelled } = event.resource;
    return (
      <div className="p-1">
        <div className="font-bold text-xs">{classSession.courseCode}</div>
        <div className="text-[10px] opacity-80">{classSession.venue}</div>
        {isCancelled && <div className="text-[10px] font-bold">CANCELLED</div>}
      </div>
    );
  };

  /* ── Loading (initial load only — semester/view switches update inline) ── */
  if (loading && !hasLoadedOnce) {
    return (
      <div className="min-h-screen bg-[#F2F2F2]">
        <div className="bg-[#070707] text-white border-b border-white/[0.12] px-5 sm:px-10 py-14 text-center">
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/45">
            Level {userLevel}
          </p>
          <h1 className="font-display font-normal text-4xl sm:text-5xl text-white mt-2">Class Schedule.</h1>
        </div>
        <div className="flex-1 flex items-center justify-center min-h-[55vh]">
          <div className="text-center space-y-3">
            <GearSpinner size={34} className="text-[#070707] mx-auto" label="Loading timetable" />
            <p className="font-mono text-[10px] font-bold text-[#070707]/60 uppercase tracking-[0.2em]">Loading schedule...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F2F2F2] text-[#070707]">
      {/* ═══════════════════════════════════════════════════════
          FULL-VIEWPORT INITIAL FOLD: CENTERED HERO + 4-TILE STRIP
          ═══════════════════════════════════════════════════════ */}
      <div className="flex flex-col min-h-[calc(100svh-44px)]">
      <section className="relative flex-1 flex flex-col justify-center bg-[#070707] text-white border-b border-white/[0.12] overflow-x-clip">
        <HeroToroidalVortexCanvas variant="hero" />
        <FilmGrainOverlay opacity={0.48} />
        <LinedGrid dark withTicks />

        <div className="relative z-10 mx-auto w-full max-w-[1440px] px-4 sm:px-8 lg:px-10 py-14 sm:py-20">
          <div className="max-w-3xl mx-auto flex flex-col items-center text-center space-y-4">
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/45">
              Level {userLevel} · {selectedSemester === 1 ? "1st" : selectedSemester === 2 ? "2nd" : "Active"} Semester
            </span>

            <TextReveal
              as="h1"
              trigger="onAppear"
              duration={140}
              pause={0}
              delay={0}
              text="Class Schedule."
              revealColor="#F02B42"
              revealColor2="#FFFFFF"
              beforeColor="rgba(255,255,255,0.14)"
              afterColor="#FFFFFF"
              className="font-display font-normal tracking-[-0.035em] text-4xl sm:text-5xl lg:text-6xl text-white leading-[1.02]"
            />

            <p className="text-sm sm:text-base text-white/65 max-w-lg leading-relaxed">
              {nextClass && isLecturePeriod ? (
                <>
                  <span className="text-[#84CC3D] font-semibold">
                    {nextClass.resource.isOngoing ? "Happening now:" : "Up next:"}
                  </span>{" "}
                  {nextClass.resource.classSession.courseCode} · {nextClass.resource.classSession.venue} ·{" "}
                  {nextClass.resource.isOngoing
                    ? `ends ${format(nextClass.end, "h:mm a")}`
                    : format(nextClass.start, "EEE, h:mm a")}
                </>
              ) : (
                "Weekly classes, live updates, and offline exports."
              )}
            </p>

            {/* Clean centered segmented toggles with labels + compact exports */}
            <div className="flex flex-wrap items-end justify-center gap-4 pt-4">
              {/* View Mode Toggle */}
              <div className="flex flex-col items-center gap-1.5">
                <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-white/45">
                  Switch View
                </span>
                <div
                  role="tablist"
                  aria-label="Schedule view"
                  className="inline-flex items-stretch border border-white/20 bg-white/[0.04] p-0.5"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "classes"}
                    data-cursor="button"
                    onClick={() => setActiveTab("classes")}
                    className={`px-4 py-2 text-xs font-bold transition-colors ${
                      activeTab === "classes"
                        ? "bg-[#F02B42] text-white"
                        : "text-white/75 hover:text-white hover:bg-white/[0.06]"
                    }`}
                  >
                    Classes
                  </button>
                  {showExamsTab && (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === "exams"}
                      data-cursor="button"
                      onClick={() => setActiveTab("exams")}
                      className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-bold transition-colors ${
                        activeTab === "exams"
                          ? "bg-[#E0B434] text-[#070707]"
                          : "text-white/75 hover:text-white hover:bg-white/[0.06]"
                      }`}
                    >
                      <span>Exams</span>
                      {dashboardData?.academicContext?.isExamPeriod && (
                        <span className="nd-keep-circle w-1.5 h-1.5 rounded-full bg-[#F02B42] animate-pulse" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "calendar"}
                    data-cursor="button"
                    onClick={() => setActiveTab("calendar")}
                    className={`px-4 py-2 text-xs font-bold transition-colors ${
                      activeTab === "calendar"
                        ? "bg-[#3EA898] text-[#070707]"
                        : "text-white/75 hover:text-white hover:bg-white/[0.06]"
                    }`}
                  >
                    Calendar
                  </button>
                </div>
              </div>

              {/* Semester Segmented Toggle */}
              {activeTab !== "calendar" && (
                <div className="flex flex-col items-center gap-1.5">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.18em] text-white/45">
                    <span>Semester</span>
                    {loading && (
                      <GearSpinner size={10} className="text-[#84CC3D]" label="Updating semester" />
                    )}
                  </span>
                  <div
                    role="group"
                    aria-label="Semester"
                    className="inline-flex items-stretch border border-white/20 bg-white/[0.04] p-0.5"
                  >
                    {([1, 2] as const).map((sem) => (
                      <button
                        key={sem}
                        type="button"
                        data-cursor="button"
                        onClick={() => setSelectedSemester(sem)}
                        className={`px-3 py-2 text-[11px] font-mono font-bold uppercase tracking-wider transition-colors ${
                          selectedSemester === sem
                            ? "bg-white text-[#070707]"
                            : "text-white/70 hover:text-white hover:bg-white/[0.06]"
                        }`}
                      >
                        {sem === 1 ? "1st Sem" : "2nd Sem"}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Compact Exports */}
              <div className="flex flex-col items-center gap-1.5">
                <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-white/45">
                  Export
                </span>
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={downloadIcs}
                    disabled={classes.length === 0}
                    data-cursor="button"
                    className="px-3 py-2 text-[11px] font-mono font-bold uppercase tracking-wider border border-white/20 bg-white/[0.06] text-white/85 hover:bg-white hover:text-[#070707] transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
                  >
                    .ICS
                  </button>
                  <button
                    type="button"
                    onClick={downloadSchedule}
                    disabled={classes.length === 0}
                    data-cursor="button"
                    className="px-3 py-2 text-[11px] font-mono font-bold uppercase tracking-wider border border-white/20 bg-white/[0.06] text-white/85 hover:bg-white hover:text-[#070707] transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
                  >
                    CSV
                  </button>
                  <button
                    type="button"
                    onClick={downloadPdf}
                    disabled={downloadingPdf || classes.length === 0}
                    data-cursor="button"
                    className="px-3 py-2 text-[11px] font-mono font-bold uppercase tracking-wider border border-[#84CC3D] bg-[#84CC3D] text-[#070707] hover:bg-white hover:border-white transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
                  >
                    {downloadingPdf ? "…" : "PDF"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Full-width 4-tile IESA signal palette summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-[#070707]">
        {[
          { label: "Today", value: todaysClasses.length, bg: "#F02B42", ink: "#FFFFFF" },
          { label: "Lectures", value: classStats.lectures, bg: "#8E74D1", ink: "#FFFFFF" },
          { label: "Practicals", value: classStats.practicals, bg: "#E0B434", ink: "#070707" },
          { label: "Tutorials", value: classStats.tutorials, bg: "#3EA898", ink: "#070707" },
        ].map((tile) => (
          <div
            key={tile.label}
            className="px-5 sm:px-7 py-5 flex items-center justify-between gap-3 border-r last:border-r-0 border-black/15"
            style={{ backgroundColor: tile.bg, color: tile.ink }}
          >
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-85">
              {tile.label}
            </span>
            <span className="font-display font-bold text-2xl sm:text-3xl leading-none">
              {tile.value}
            </span>
          </div>
        ))}
      </div>
      </div>

      {/* ═══════════════════════════════════════════════════════
          ARCHITECTURAL TIMETABLE DRAFTING WORKSPACE
          ═══════════════════════════════════════════════════════ */}
      <section className="relative overflow-x-clip bg-[#F2F2F2]">
        <LinedGrid withTicks />
        <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10 py-10 sm:py-14 space-y-8">
        {activeTab === "classes" && !isLecturePeriod && (
          <div className="bg-[#161012] text-white border-2 border-[#8E1121] border-l-4 border-l-[#F02B42] px-5 py-4 flex items-center gap-3">
            <span className="px-2 py-0.5 bg-[#F02B42] text-white font-mono text-[10px] font-bold uppercase shrink-0">NOTICE</span>
            <p className="text-xs sm:text-sm font-medium text-white/85">Lectures have concluded for this semester. Your timetable is displayed for reference only.</p>
          </div>
        )}

        {activeTab === "classes" && (screenSize !== "desktop" && nextClass && isLecturePeriod) && (
          <div className="sticky top-14 z-20 lg:hidden">
            <button
              onClick={() => {
                setDate(nextClass.start);
                setView("day");
                setDetailEvent(nextClass);
              }}
              data-cursor="button"
              className={`${TACTILE_CRIMSON} w-full px-4 py-3 text-left flex-col !items-start gap-0.5`}
            >
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/85">
                {nextClass.resource.isOngoing ? "Ongoing Class" : "Next Class"}
              </span>
              <span className="font-display font-bold text-base text-white leading-tight">
                {nextClass.resource.classSession.courseCode} · {nextClass.resource.isOngoing ? `Now · ends ${format(nextClass.end, "h:mm a")}` : format(nextClass.start, "EEE, h:mm a")}
              </span>
              <span className="text-xs text-white/75 truncate">
                {nextClass.resource.classSession.venue} · {nextClass.resource.classSession.lecturer || "Lecturer TBA"}
              </span>
            </button>
          </div>
        )}

        {activeTab === "exams" ? (
        <>
          {/* ═══════════════════════════════════════════════════════
              UPCOMING EXAMS
              ═══════════════════════════════════════════════════════ */}
          {exams.length > 0 && (
            <ScrollFocusReveal maxBlur={4} maxShift={12}>
              <div className="space-y-5">
                <div className="flex items-center justify-between border-b border-black/15 pb-4">
                  <div>
                    <span className="nd-label text-[10px] text-[#F02B42]">01 / EXAM SCHEDULE</span>
                    <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#070707] mt-1">
                      Upcoming Exams ({exams.length})
                    </h2>
                  </div>
                </div>
                <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                  {exams
                    .filter(ex => new Date(ex.date + "T23:59:59") >= new Date())
                    .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))
                    .map((ex, idx) => {
                      const examDate = new Date(ex.date + "T00:00");
                      const daysUntil = Math.ceil((examDate.getTime() - Date.now()) / 86400000);
                      const isToday = daysUntil <= 0;
                      return (
                        <StaggerReveal key={ex._id} index={idx}>
                          <ChamferFrame
                            corner="tr"
                            borderColor={isToday ? "#F02B42" : "#070707"}
                            depthColor={isToday ? "#F02B42" : "#070707"}
                            surfaceClassName="bg-white text-[#070707]"
                            contentClassName="pt-7 pb-6 px-6 space-y-4 h-full"
                            className="h-full"
                            centeredDepth
                          >
                            <div className="flex items-start justify-between gap-2 border-b border-black/10 pb-3">
                              <div>
                                <p className="font-display font-bold text-xl text-[#070707]">{ex.courseCode}</p>
                                <p className="text-xs text-black/60 line-clamp-1">{ex.courseTitle}</p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="px-2 py-0.5 bg-[#070707] text-white font-mono text-[10px] font-bold uppercase">
                                  {ex.examType}
                                </span>
                                {isToday && <span className="px-2 py-0.5 bg-[#F02B42] text-white font-mono text-[10px] font-bold uppercase">Today</span>}
                              </div>
                            </div>
                            <div className="space-y-1.5 font-mono text-[11px] font-bold text-black/65 uppercase">
                              <p>
                                {examDate.toLocaleDateString("en-NG", { weekday: "short", day: "numeric", month: "short" })}
                                {daysUntil > 0 && <span className="ml-1.5 text-[#F02B42]">({daysUntil}d away)</span>}
                              </p>
                              <p>{ex.startTime} – {ex.endTime}</p>
                              <p>{ex.venue}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => exportExamIcs(ex)}
                              data-cursor="button"
                              className="w-full py-2 border border-black/25 bg-[#FAFAFA] hover:bg-[#070707] hover:text-white font-mono text-[10px] font-bold uppercase tracking-[0.12em] transition-colors"
                            >
                              Add to Calendar (.ics)
                            </button>
                          </ChamferFrame>
                        </StaggerReveal>
                      );
                    })}
                </div>
                {exams.filter(ex => new Date(ex.date + "T23:59:59") < new Date()).length > 0 && (
                  <p className="font-mono text-xs text-black/55 mt-3">
                    {exams.filter(ex => new Date(ex.date + "T23:59:59") < new Date()).length} past exam(s) archived
                  </p>
                )}
              </div>
            </ScrollFocusReveal>
          )}
        </>
        ) : activeTab === "calendar" ? (
          <div>
            <AcademicCalendarTab selectedSemester={selectedSemester} variant="student" />
          </div>
        ) : null}

        {activeTab === "classes" && (
          <>
            {/* ═══════════════════════════════════════════════════════
                TODAY'S CLASSES
                ═══════════════════════════════════════════════════════ */}
        {todaysClasses.length > 0 && (
          <ScrollFocusReveal maxBlur={4} maxShift={12}>
            <div className="space-y-5">
              <div className="border-b border-black/15 pb-4">
                <span className="nd-label text-[10px] text-[#54C1AF]">01 / LIVE SESSIONS</span>
                <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#070707] mt-1">Today&apos;s Classes</h2>
              </div>
              <div className="grid gap-6 md:grid-cols-2">
                {todaysClasses.map((event, idx) => {
                  const { classSession, isCancelled, cancellationReason, classStatus, classStatusNote, isOngoing } = event.resource;
                  const statusMeta = classStatus ? CLASS_STATUS_META[classStatus] : null;

                  return (
                    <StaggerReveal key={event.id} index={idx}>
                      <ChamferFrame
                        corner="tl"
                        borderColor={isOngoing ? "#54C1AF" : isCancelled ? "#9ca3af" : "#070707"}
                        depthColor={isOngoing ? "#54C1AF" : "#070707"}
                        surfaceClassName={`bg-white text-[#070707] ${isCancelled ? "opacity-60" : ""}`}
                        contentClassName="pt-7 pb-6 px-6"
                        centeredDepth
                      >
                        <button onClick={() => setDetailEvent(event)} className="text-left w-full space-y-3 cursor-pointer">
                          <div className="flex items-center justify-between gap-2 border-b border-black/10 pb-3">
                            <h3 className={`font-display font-bold text-xl ${isCancelled ? "line-through text-black/45" : "text-[#070707]"}`}>
                              {classSession.courseCode}
                            </h3>
                            <div className="flex items-center gap-1.5">
                              <span className="px-2.5 py-0.5 bg-[#070707] text-white font-mono text-[10px] font-bold uppercase">
                                {classSession.classType}
                              </span>
                              {statusMeta && (
                                <span className={`px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${statusMeta.badge}`}>
                                  {statusMeta.label}
                                </span>
                              )}
                              {isOngoing && (
                                <span className="px-2 py-0.5 bg-[#54C1AF] text-[#070707] font-mono text-[10px] font-bold uppercase">Live</span>
                              )}
                              {isCancelled && (
                                <span className="px-2 py-0.5 bg-[#F02B42] text-white font-mono text-[10px] font-bold uppercase">Cancelled</span>
                              )}
                            </div>
                          </div>
                          <p className="text-sm font-medium text-black/75">{classSession.courseTitle}</p>
                          <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] font-bold uppercase text-black/55">
                            <span>{format(event.start, "h:mm a")} – {format(event.end, "h:mm a")}</span>
                            <span>{classSession.venue}</span>
                            <span>{classSession.lecturer}</span>
                          </div>
                          {isCancelled && cancellationReason && (
                            <p className="text-xs font-bold text-[#F02B42]">Reason: {cancellationReason}</p>
                          )}
                          {!isCancelled && classStatusNote && (
                            <p className="text-xs font-bold text-[#070707]">Status: {classStatusNote}</p>
                          )}
                        </button>
                      </ChamferFrame>
                    </StaggerReveal>
                  );
                })}
              </div>
            </div>
          </ScrollFocusReveal>
        )}

        {/* ═══════════════════════════════════════════════════════
            CALENDAR MATRIX
            ═══════════════════════════════════════════════════════ */}
        <div
          className={`bg-white text-[#070707] border-2 border-[#070707] p-4 sm:p-7 space-y-5 transition-opacity duration-200 ${
            loading ? "opacity-60" : "opacity-100"
          }`}
        >
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-black/10 pb-4">
            <div>
              <span className="nd-label text-[10px] text-black/45">WEEKLY SCHEDULE</span>
              <div className="flex flex-wrap items-baseline gap-2.5 mt-1">
                <h2 className="font-display font-bold text-xl sm:text-2xl text-[#070707]">{currentViewLabel}</h2>
                <span className="font-mono text-xs text-black/50 uppercase">{format(date, "MMM d, yyyy")}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Quick Course Filter */}
              <input
                type="search"
                value={courseQuery}
                onChange={(e) => setCourseQuery(e.target.value)}
                placeholder="Filter course code or title…"
                aria-label="Filter courses"
                className="w-full sm:w-52 px-3 py-1.5 text-xs border border-black/20 bg-[#FAFAFA] text-[#070707] placeholder:text-black/40 focus:outline-none focus:border-[#070707]"
              />

              {/* Date Step + Quick Jump Segmented Rail */}
              <div className="inline-flex items-stretch border border-black/20 bg-[#FAFAFA] p-0.5">
                <button
                  type="button"
                  onClick={() => stepDate(-1)}
                  aria-label="Previous period"
                  data-cursor="button"
                  className="px-2.5 py-1.5 text-xs font-mono text-[#070707] hover:bg-[#0B0B0B] hover:text-white transition-colors"
                >
                  ‹
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDate(new Date());
                    setView("day");
                  }}
                  data-cursor="button"
                  className="px-2.5 sm:px-3 py-1.5 text-[11px] font-bold text-[#070707] border-x border-black/10 hover:bg-white transition-colors"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => stepDate(1)}
                  aria-label="Next period"
                  data-cursor="button"
                  className="px-2.5 py-1.5 text-xs font-mono text-[#070707] hover:bg-[#0B0B0B] hover:text-white transition-colors"
                >
                  ›
                </button>
              </div>

              <div className="inline-flex items-stretch border border-black/20 bg-[#FAFAFA] p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setDate(addDays(new Date(), 1));
                    setView("day");
                  }}
                  data-cursor="button"
                  className="px-2.5 sm:px-3 py-1.5 text-[11px] font-bold text-black/75 hover:text-[#070707] hover:bg-white transition-colors"
                >
                  Tomorrow
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDate(startOfWeek(new Date(), { weekStartsOn: 1 }));
                    setView("week");
                  }}
                  data-cursor="button"
                  className="px-2.5 sm:px-3 py-1.5 text-[11px] font-bold text-black/75 border-l border-black/10 hover:text-[#070707] hover:bg-white transition-colors"
                >
                  This Week
                </button>
              </div>

              {/* Calendar Granularity Segmented Rail */}
              <div className="inline-flex items-stretch border border-black/20 bg-[#FAFAFA] p-0.5">
                {VIEW_OPTIONS.map((option) => (
                  <button
                    type="button"
                    key={option.key}
                    onClick={() => setView(option.key)}
                    data-cursor="button"
                    className={`px-2.5 sm:px-3.5 py-1.5 text-[11px] font-bold transition-colors ${
                      view === option.key
                        ? "bg-[#0B0B0B] text-white"
                        : "text-black/70 hover:text-[#070707] hover:bg-white"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {classes.length === 0 && !loading && (
            <div className="bg-[#FAFAFA] border border-dashed border-black/20 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <span className="text-black/65">
                No classes published for <strong className="text-[#070707]">Level {userLevel}</strong> ·{" "}
                {selectedSemester === 1 ? "1st" : "2nd"} Semester yet.
              </span>
              <button
                type="button"
                onClick={() => setSelectedSemester(selectedSemester === 1 ? 2 : 1)}
                className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#F02B42] hover:underline self-start sm:self-auto"
              >
                Switch to {selectedSemester === 1 ? "2nd" : "1st"} Sem →
              </button>
            </div>
          )}

          {view !== "day" && view !== "agenda" && (
            <p className="md:hidden font-mono text-[10px] uppercase tracking-wider text-black/45">
              Swipe grid horizontally to see all days →
            </p>
          )}

          <div className="overflow-x-auto pb-2 -mx-1 px-1">
            <div className={view === "day" || view === "agenda" ? "min-w-full" : "min-w-[680px]"}>
              <div className="timetable-calendar" ref={calendarRef}>
                <Calendar
                  localizer={localizer}
                  events={events}
                  startAccessor="start"
                  endAccessor="end"
                  style={{ height: screenSize === "mobile" ? 450 : 520, minHeight: screenSize === "mobile" ? 400 : 470 }}
                  view={view}
                  onView={setView}
                  date={date}
                  onNavigate={setDate}
                  onSelectEvent={(event: CalendarEvent) => setDetailEvent(event)}
                  eventPropGetter={eventStyleGetter}
                  components={{ event: EventComponent }}
                  views={["day", "week", "month", "agenda"]}
                  defaultView="week"
                  toolbar={false}
                  step={30}
                  timeslots={2}
                  min={new Date(0, 0, 0, 7, 0, 0)}
                  max={new Date(0, 0, 0, 20, 0, 0)}
                />
              </div>
            </div>
          </div>

          {/* Legend */}
          <div className="mt-5 pt-5 border-t border-black/10 flex flex-wrap gap-5">
            {[
              { label: "Lecture", dot: "bg-[#8E74D1]" },
              { label: "Practical", dot: "bg-[#F02B42]" },
              { label: "Tutorial", dot: "bg-[#3EA898]" },
              { label: "Collision", dot: "bg-[#E0B434] border border-[#070707]" },
              { label: "Cancelled", dot: "bg-black/30 opacity-60" },
            ].map((l) => (
              <div key={l.label} className="flex items-center gap-2">
                <div className={`w-3 h-3 ${l.dot}`} />
                <span className="font-mono text-[10px] font-bold text-black/60 uppercase tracking-[0.14em]">{l.label}</span>
              </div>
            ))}
          </div>
        </div>
        </>
        )}

        {/* ═══════════════════════════════════════════════════════
            CLASS DETAIL MODAL
            ═══════════════════════════════════════════════════════ */}
        <Modal isOpen={!!detailEvent} onClose={() => setDetailEvent(null)} title="" size="md">
          {detailEvent && (() => {
            const { classSession, isCancelled, cancellationReason, classStatus, classStatusNote } = detailEvent.resource;
            const style = typeStyles[classSession.classType] || typeStyles.lecture;
            const statusMeta = classStatus ? CLASS_STATUS_META[classStatus] : null;
            return (
              <div className="space-y-5">
                {/* Header */}
                <div className="flex items-start justify-between gap-3 border-b border-black/10 pb-4">
                  <div>
                    <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#F02B42]">
                      Class Details
                    </span>
                    <h2 className="font-display font-bold text-2xl text-[#070707] leading-tight mt-0.5">
                      {classSession.courseCode}
                    </h2>
                    <p className="text-sm text-black/60 mt-1">{classSession.courseTitle}</p>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                    <span className={`font-mono text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 ${style.bg} ${style.text}`}>
                      {classSession.classType}
                    </span>
                    {statusMeta && (
                      <span className={`font-mono text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 ${statusMeta.badge}`}>
                        {statusMeta.label}
                      </span>
                    )}
                    {isCancelled && (
                      <span className="font-mono text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 bg-[#F02B42] text-white">
                        Cancelled
                      </span>
                    )}
                  </div>
                </div>

                {/* Info Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    {
                      label: "Time",
                      value: `${format(detailEvent.start, "h:mm a")} – ${format(detailEvent.end, "h:mm a")}`,
                    },
                    {
                      label: "Day",
                      value: `${classSession.day} · ${format(detailEvent.start, "MMM d, yyyy")}`,
                    },
                    {
                      label: "Venue",
                      value: classSession.venue,
                    },
                    {
                      label: "Lecturer",
                      value: classSession.lecturer || "TBA",
                    },
                  ].map((item) => (
                    <div key={item.label} className="bg-[#FAFAFA] border border-black/15 p-3.5">
                      <span className="font-mono text-[9px] font-bold text-black/45 uppercase tracking-[0.16em]">
                        {item.label}
                      </span>
                      <p className="text-sm font-bold text-[#070707] mt-1">{item.value}</p>
                    </div>
                  ))}
                </div>

                {/* Extra details */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="bg-[#F2F2F2] border border-black/15 px-2.5 py-1 font-mono text-[10px] font-bold text-[#070707] uppercase tracking-wider">
                    Level {classSession.level}
                  </span>
                  {classSession.recurring && (
                    <span className="bg-[#ECF6F4] border border-[#3EA898]/40 px-2.5 py-1 font-mono text-[10px] font-bold text-[#15574D] uppercase tracking-wider">
                      Recurring Weekly
                    </span>
                  )}
                  {canUpdateClassStatus && (
                    <button
                      type="button"
                      onClick={() => {
                        setStatusClassId(classSession._id);
                        setStatusDate(format(detailEvent.start, "yyyy-MM-dd"));
                        setStatusValue("holding");
                        setStatusNote("");
                        setShowStatusModal(true);
                      }}
                      data-cursor="button"
                      className={`${TACTILE_DARK} ml-auto px-3.5 py-1.5 text-[11px] font-bold`}
                    >
                      Update Status
                    </button>
                  )}
                </div>

                {/* Cancellation notice */}
                {isCancelled && (
                  <div className="bg-[#FFF1F2] border border-[#F02B42]/40 border-l-4 border-l-[#F02B42] p-4">
                    <p className="font-mono text-[10px] font-bold text-[#F02B42] uppercase tracking-[0.14em] mb-1">
                      Class Cancelled
                    </p>
                    {cancellationReason && (
                      <p className="text-sm text-[#070707]">{cancellationReason}</p>
                    )}
                  </div>
                )}

                {!isCancelled && statusMeta && classStatusNote && (
                  <div className="bg-[#FBF6E6] border border-[#E0B434]/50 border-l-4 border-l-[#E0B434] p-4">
                    <p className="font-mono text-[10px] font-bold text-[#6E5409] uppercase tracking-[0.14em] mb-1">
                      Status Note
                    </p>
                    <p className="text-sm text-[#070707]">{classStatusNote}</p>
                  </div>
                )}
              </div>
            );
          })()}
        </Modal>

        <Modal isOpen={showStatusModal} onClose={() => setShowStatusModal(false)} title="Update Class Status" size="md">
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="status-class" className="font-mono text-[10px] font-bold text-black/55 uppercase tracking-[0.14em]">Class</label>
              <select
                id="status-class"
                value={statusClassId}
                onChange={(e) => setStatusClassId(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#FAFAFA] border border-black/25 text-sm text-[#070707] focus:outline-none focus:border-[#070707] transition-colors"
              >
                <option value="">Choose a class…</option>
                {classes.map((cls) => (
                  <option key={cls._id} value={cls._id}>{cls.courseCode} - {cls.day} {cls.startTime}</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label htmlFor="status-date" className="font-mono text-[10px] font-bold text-black/55 uppercase tracking-[0.14em]">Date</label>
                <input
                  id="status-date"
                  type="date"
                  value={statusDate}
                  onChange={(e) => setStatusDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#FAFAFA] border border-black/25 text-sm text-[#070707] focus:outline-none focus:border-[#070707] transition-colors"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="status-value" className="font-mono text-[10px] font-bold text-black/55 uppercase tracking-[0.14em]">Status</label>
                <select
                  id="status-value"
                  value={statusValue}
                  onChange={(e) => setStatusValue(e.target.value as ClassStatusUpdate["status"])}
                  className="w-full px-3.5 py-2.5 bg-[#FAFAFA] border border-black/25 text-sm text-[#070707] focus:outline-none focus:border-[#070707] transition-colors"
                >
                  {Object.entries(CLASS_STATUS_META).map(([key, cfg]) => (
                    <option key={key} value={key}>{cfg.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="status-note" className="font-mono text-[10px] font-bold text-black/55 uppercase tracking-[0.14em]">Note (optional)</label>
              <textarea
                id="status-note"
                value={statusNote}
                onChange={(e) => setStatusNote(e.target.value)}
                rows={3}
                placeholder="Share a quick reason or venue change…"
                className="w-full px-3.5 py-2.5 bg-[#FAFAFA] border border-black/25 text-sm text-[#070707] focus:outline-none focus:border-[#070707] transition-colors resize-none"
              />
            </div>

            <div className="flex gap-3 pt-2 border-t border-black/10">
              <button
                type="button"
                onClick={() => setShowStatusModal(false)}
                data-cursor="button"
                className={`${TACTILE_LIGHT} flex-1 px-4 py-2.5 text-xs font-bold justify-center`}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleUpdateClassStatus}
                disabled={savingStatus || !statusClassId || !statusDate || !statusValue}
                data-cursor="button"
                className={`${TACTILE_CRIMSON} flex-1 px-4 py-2.5 text-xs font-bold justify-center`}
              >
                {savingStatus ? "Saving..." : "Save Status"}
              </button>
            </div>
          </div>
        </Modal>
        </div>
      </section>
    </div>
  );
}
