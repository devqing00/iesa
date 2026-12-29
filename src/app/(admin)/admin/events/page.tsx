"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  Calendar,
  CalendarClock,
  Check,
  CheckCheck,
  Clock,
  Download,
  HelpCircle,
  ImagePlus,
  MapPin,
  Pencil,
  Plus,
  QrCode,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { mutate } from "swr";
import { toast } from "sonner";
import { getApiUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useSession } from "@/context/SessionContext";
import { withAuth, PermissionGate } from "@/lib/withAuth";
import Pagination from "@/components/ui/Pagination";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { EventSchemaObject, flattenZodErrors } from "@/lib/schemas";
import { ToolHelpModal, useToolHelp } from "@/components/ui/ToolHelpModal";
import { throwApiError, getErrorMessage } from "@/lib/adminApiError";
import { resolveProfileImageUrl } from "@/lib/profileImage";
import { EventCheckInModal } from "@/components/events/EventCheckInModal";
import AIDraftButton from "@/components/admin/AIDraftButton";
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

/* ─── Types ──────────────────────────────── */

type EventCategory =
  | "Academic"
  | "Social"
  | "Career"
  | "Workshop"
  | "Competition"
  | "Other";

interface EventItem {
  _id: string;
  id?: string;
  title: string;
  description: string;
  date: string;
  location: string;
  category: EventCategory;
  maxAttendees?: number;
  registeredCount?: number;
  registrations?: string[];
  imageUrl?: string;
  requiresPayment?: boolean;
  paymentAmount?: number;
  registrationDeadline?: string;
  sessionId?: string;
}

interface RegistrantInfo {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  matricNumber: string;
  level: string;
  gender?: "male" | "female";
  profilePhotoURL?: string;
  profilePictureUrl?: string;
  hasAttended: boolean;
}

interface RegistrantsData {
  eventId: string;
  eventTitle: string;
  totalRegistered: number;
  totalAttended: number;
  attendanceWindowOpen?: boolean;
  attendanceWindowMessage?: string;
  registrants: RegistrantInfo[];
}

interface EventFormData {
  title: string;
  description: string;
  date: string;
  location: string;
  category: EventCategory;
  maxAttendees: string;
  imageUrl: string;
  requiresPayment: boolean;
  paymentAmount: string;
  registrationDeadline: string;
}

const CATEGORIES: EventCategory[] = [
  "Academic",
  "Social",
  "Career",
  "Workshop",
  "Competition",
  "Other",
];

const CATEGORY_STYLES: Record<EventCategory, string> = {
  Academic: "border-[#8E74D1]/45 bg-[#8E74D1]/15 text-[#C4B5FD]",
  Social: "border-[#F02B42]/45 bg-[#F02B42]/15 text-[#FF8A96]",
  Career: "border-[#3EA898]/45 bg-[#3EA898]/15 text-[#7DE2D1]",
  Workshop: "border-[#E0B434]/45 bg-[#E0B434]/15 text-[#F6D570]",
  Competition: "border-[#84CC3D]/45 bg-[#84CC3D]/15 text-[#B4EC77]",
  Other: "border-white/15 bg-white/[0.06] text-white/70",
};

const emptyForm: EventFormData = {
  title: "",
  description: "",
  date: "",
  location: "",
  category: "Other",
  maxAttendees: "",
  imageUrl: "",
  requiresPayment: false,
  paymentAmount: "",
  registrationDeadline: "",
};

const ITEMS_PER_PAGE = 9;

/* ─── Helpers ────────────────────────────── */

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function attendeeCount(event: EventItem) {
  return event.registrations?.length ?? event.registeredCount ?? 0;
}

function attendeePercent(event: EventItem) {
  if (!event.maxAttendees) return 0;
  return Math.min(100, Math.round((attendeeCount(event) / event.maxAttendees) * 100));
}

/* ─── Component ──────────────────────────── */

function AdminEventsPage() {
  const { user, getAccessToken } = useAuth();
  const { currentSession } = useSession();
  const { showHelp, openHelp, closeHelp } = useToolHelp("admin-events");

  const [viewMode, setViewMode] = useState<"upcoming" | "past">("upcoming");
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState<EventCategory | "All">("All");
  const [page, setPage] = useState(1);
  const [totalEventCount, setTotalEventCount] = useState(0);

  // Create/Edit Modal
  const [showModal, setShowModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState<EventItem | null>(null);
  const [form, setForm] = useState<EventFormData>(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [imageUploading, setImageUploading] = useState(false);
  const [formErrors, setFormErrors] = useState<Partial<Record<keyof EventFormData, string>>>({});

  // Confirm Modals
  const [deleteTarget, setDeleteTarget] = useState<EventItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [removeRegConfirm, setRemoveRegConfirm] = useState<{
    isOpen: boolean;
    eventId: string;
    userId: string;
    name: string;
  }>({ isOpen: false, eventId: "", userId: "", name: "" });
  const [removingReg, setRemovingReg] = useState(false);

  // Attendance panel state
  const [registrantsEvent, setRegistrantsEvent] = useState<EventItem | null>(null);
  const [registrantsData, setRegistrantsData] = useState<RegistrantsData | null>(null);
  const [registrantsLoading, setRegistrantsLoading] = useState(false);
  const [registrantSearch, setRegistrantSearch] = useState("");
  const [registrantLevelFilter, setRegistrantLevelFilter] = useState("all");
  const [showDownloadMenu, setShowDownloadMenu] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const attendanceSectionRef = useRef<HTMLDivElement | null>(null);
  const [showCheckInModal, setShowCheckInModal] = useState(false);

  /* ── Fetch ──────────────────────── */

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getAccessToken();
      const params = new URLSearchParams();
      params.set("limit", String(ITEMS_PER_PAGE));
      params.set("skip", String((page - 1) * ITEMS_PER_PAGE));
      if (search.trim()) params.set("search", search.trim());
      if (catFilter !== "All") params.set("category", catFilter);
      params.set("upcoming_only", viewMode === "upcoming" ? "true" : "false");

      const res = await fetch(getApiUrl(`/api/v1/events/?${params}`), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) await throwApiError(res, "load events");
      const data = await res.json();
      const items = (data.items ?? data) as Array<EventItem & { _id?: string }>;
      setEvents(items.map((e) => ({ ...e, id: e.id || e._id })));
      setTotalEventCount(data.total ?? items.length);
    } catch (err) {
      toast.error(getErrorMessage(err, "load events"));
    } finally {
      setLoading(false);
    }
  }, [getAccessToken, page, search, catFilter, viewMode]);

  useEffect(() => {
    const debounce = setTimeout(() => {
      void fetchEvents();
    }, search ? 300 : 0);
    return () => clearTimeout(debounce);
  }, [fetchEvents, search]);

  const totalEventPages = Math.ceil(totalEventCount / ITEMS_PER_PAGE);

  const handleViewMode = (mode: "upcoming" | "past") => {
    setViewMode(mode);
    setPage(1);
  };
  const handleEventSearch = (v: string) => {
    setSearch(v);
    setPage(1);
  };
  const handleCatFilter = (c: EventCategory | "All") => {
    setCatFilter(c);
    setPage(1);
  };

  /* ── CRUD ───────────────────────── */

  const handleImageUpload = async (file: File) => {
    const token = (await getAccessToken()) ?? "";
    setImageUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(getApiUrl("/api/v1/events/upload-image"), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      if (!res.ok) await throwApiError(res, "upload image");
      const data = (await res.json()) as { url: string };
      setForm((f) => ({ ...f, imageUrl: data.url }));
      toast.success("Cover image uploaded");
    } catch (err) {
      toast.error(getErrorMessage(err, "upload image"));
    } finally {
      setImageUploading(false);
    }
  };

  const openCreate = () => {
    setEditingEvent(null);
    setForm(emptyForm);
    setFormErrors({});
    setShowModal(true);
  };

  const openEdit = (event: EventItem) => {
    setEditingEvent(event);
    setForm({
      title: event.title,
      description: event.description,
      date: event.date ? new Date(event.date).toISOString().slice(0, 16) : "",
      location: event.location,
      category: event.category,
      maxAttendees: event.maxAttendees?.toString() ?? "",
      imageUrl: event.imageUrl ?? "",
      requiresPayment: event.requiresPayment ?? false,
      paymentAmount: event.paymentAmount?.toString() ?? "",
      registrationDeadline: event.registrationDeadline
        ? new Date(event.registrationDeadline).toISOString().slice(0, 16)
        : "",
    });
    setFormErrors({});
    setShowModal(true);
  };

  const handleSubmit = async () => {
    const CoreSchema = EventSchemaObject.pick({
      title: true,
      description: true,
      date: true,
      location: true,
      category: true,
    });
    const parsed = CoreSchema.safeParse(form);
    if (!parsed.success) {
      setFormErrors(flattenZodErrors(parsed.error));
      return;
    }
    setFormErrors({});
    setSubmitting(true);
    const token = (await getAccessToken()) ?? "";

    try {
      const body: Record<string, unknown> = {
        title: form.title,
        description: form.description,
        date: new Date(form.date).toISOString(),
        location: form.location,
        category: form.category,
        ...(form.maxAttendees ? { maxAttendees: parseInt(form.maxAttendees, 10) } : {}),
        ...(form.imageUrl ? { imageUrl: form.imageUrl } : {}),
        requiresPayment: form.requiresPayment,
        ...(form.requiresPayment && form.paymentAmount
          ? { paymentAmount: parseFloat(form.paymentAmount) }
          : {}),
        ...(form.registrationDeadline
          ? { registrationDeadline: new Date(form.registrationDeadline).toISOString() }
          : {}),
      };

      if (editingEvent) {
        const res = await fetch(getApiUrl(`/api/v1/events/${editingEvent.id}`), {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify(body),
        });
        if (!res.ok) await throwApiError(res, "update event");
      } else {
        if (!currentSession?.id) throw new Error("No active academic session found");
        const res = await fetch(getApiUrl("/api/v1/events/"), {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            ...body,
            sessionId: currentSession.id,
            createdBy: user?.id ?? "",
          }),
        });
        if (!res.ok) await throwApiError(res, "create event");
      }

      await fetchEvents();
      void mutate("/api/v1/admin/stats");
      setShowModal(false);
      setEditingEvent(null);
      setForm(emptyForm);
      toast.success(editingEvent ? "Event updated" : "Event created");
    } catch (err) {
      toast.error(getErrorMessage(err, "save event"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget?.id) return;
    setDeleting(true);
    try {
      const token = (await getAccessToken()) ?? "";
      const res = await fetch(getApiUrl(`/api/v1/events/${deleteTarget.id}`), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "delete event");
      if (registrantsEvent?.id === deleteTarget.id) {
        setRegistrantsEvent(null);
        setRegistrantsData(null);
      }
      setDeleteTarget(null);
      await fetchEvents();
      void mutate("/api/v1/admin/stats");
      toast.success("Event deleted");
    } catch (err) {
      toast.error(getErrorMessage(err, "delete event"));
    } finally {
      setDeleting(false);
    }
  };

  /* ── Attendance ─────────────────── */

  const openRegistrants = async (event: EventItem) => {
    setRegistrantsEvent(event);
    setRegistrantSearch("");
    setRegistrantsData(null);
    setRegistrantsLoading(true);
    requestAnimationFrame(() => {
      attendanceSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    try {
      const token = (await getAccessToken()) ?? "";
      const res = await fetch(getApiUrl(`/api/v1/events/${event.id}/registrations`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "load registrants");
      setRegistrantsData((await res.json()) as RegistrantsData);
    } catch (err) {
      toast.error(getErrorMessage(err, "load registrants"));
    } finally {
      setRegistrantsLoading(false);
    }
  };

  const toggleAttendance = async (eventId: string, userId: string, hasAttended: boolean) => {
    const token = (await getAccessToken()) ?? "";
    try {
      const res = hasAttended
        ? await fetch(getApiUrl(`/api/v1/events/${eventId}/attendees/${userId}`), {
            method: "DELETE",
            headers: { Authorization: `Bearer ${token}` },
          })
        : await fetch(getApiUrl(`/api/v1/events/${eventId}/attendees`), {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify({ userId }),
          });
      if (!res.ok) await throwApiError(res, "update attendance");
      if (registrantsEvent) await openRegistrants(registrantsEvent);
    } catch (err) {
      toast.error(getErrorMessage(err, "update attendance"));
    }
  };

  const removeRegistration = async () => {
    const { eventId, userId } = removeRegConfirm;
    if (!eventId || !userId) return;
    setRemovingReg(true);
    try {
      const token = (await getAccessToken()) ?? "";
      const res = await fetch(getApiUrl(`/api/v1/events/${eventId}/registrations/${userId}`), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "remove registration");
      toast.success("Registration removed");
      setRemoveRegConfirm({ isOpen: false, eventId: "", userId: "", name: "" });
      if (registrantsEvent) {
        await openRegistrants(registrantsEvent);
        await fetchEvents();
      }
    } catch (err) {
      toast.error(getErrorMessage(err, "remove registration"));
    } finally {
      setRemovingReg(false);
    }
  };

  const downloadRegistrants = async (format: "csv" | "json" | "pdf") => {
    if (!registrantsData || !registrantsEvent) return;
    const { registrants, eventTitle } = registrantsData;
    const filename = `${eventTitle.replace(/[^a-z0-9]/gi, "_").toLowerCase()}_registrants`;

    if (format === "pdf") {
      try {
        const token = (await getAccessToken()) ?? "";
        const res = await fetch(
          getApiUrl(`/api/v1/events/${registrantsEvent.id}/registrations/export/pdf`),
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (!res.ok) await throwApiError(res, "export registrants PDF");
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${filename}.pdf`;
        a.click();
        URL.revokeObjectURL(url);
      } catch (err) {
        toast.error(getErrorMessage(err, "export registrants PDF"));
      } finally {
        setShowDownloadMenu(false);
      }
      return;
    }

    const lvlTag = registrantLevelFilter !== "all" ? `_${registrantLevelFilter.toLowerCase()}` : "";
    const exportList = filteredRegistrants;
    let blob: Blob;
    if (format === "csv") {
      const header = "Name,Matric No,Email,Level,Gender,Attended";
      const rows = exportList.map((r) =>
        [
          `${r.firstName} ${r.lastName}`,
          r.matricNumber,
          r.email,
          r.level,
          r.gender || "",
          r.hasAttended ? "Yes" : "No",
        ]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(","),
      );
      blob = new Blob(["\ufeff" + [header, ...rows].join("\n")], { type: "text/csv;charset=utf-8" });
    } else {
      blob = new Blob(
        [JSON.stringify({ ...registrantsData, filterLevel: registrantLevelFilter, registrants: exportList }, null, 2)],
        { type: "application/json" },
      );
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${filename}${lvlTag}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
    setShowDownloadMenu(false);
  };

  const markAllAttended = async () => {
    if (!registrantsEvent || !registrantsData) return;
    const unattended = registrantsData.registrants.filter((r) => !r.hasAttended);
    if (unattended.length === 0) {
      toast.info("All registrants are already marked attended");
      return;
    }
    setMarkingAll(true);
    try {
      const token = (await getAccessToken()) ?? "";
      const res = await fetch(getApiUrl(`/api/v1/events/${registrantsEvent.id}/attendees/bulk`), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ userIds: unattended.map((r) => r.id) }),
      });
      if (!res.ok) await throwApiError(res, "mark all attended");
      toast.success(`Marked ${unattended.length} registrant(s) as attended`);
      await openRegistrants(registrantsEvent);
    } catch (err) {
      toast.error(getErrorMessage(err, "mark all attended"));
    } finally {
      setMarkingAll(false);
    }
  };

  const totalAttendees = events.reduce((s, e) => s + attendeeCount(e), 0);
  const attendanceWindowOpen = Boolean(registrantsData?.attendanceWindowOpen);
  const attendanceWindowMessage =
    registrantsData?.attendanceWindowMessage ||
    "Attendance opens on the event date at the scheduled time.";

  const filteredRegistrants = registrantsData
    ? registrantsData.registrants.filter((r) => {
        const normLvl = String(r.level || "").trim().toUpperCase();
        const levelToken = ["100", "200", "300", "400", "500"].includes(normLvl)
          ? `${normLvl}L`
          : normLvl;
        if (registrantLevelFilter !== "all" && levelToken !== registrantLevelFilter) {
          return false;
        }
        const q = registrantSearch.trim().toLowerCase();
        if (!q) return true;
        return (
          `${r.firstName} ${r.lastName}`.toLowerCase().includes(q) ||
          r.matricNumber.toLowerCase().includes(q) ||
          r.email.toLowerCase().includes(q)
        );
      })
    : [];

  return (
    <div className="space-y-6">
      <ToolHelpModal toolId="admin-events" isOpen={showHelp} onClose={closeHelp} />

      <AdminPageHeader
        kicker="IESAUI® · CAMPUS OPERATIONS"
        title="Events & Attendance."
        subtitle="Schedule departmental events, manage paid registrations, and run live QR check-in."
        action={
          <div className="flex items-center gap-[6px]">
            <PermissionGate permission="event:create">
              <button
                type="button"
                onClick={openCreate}
                className={`${TACTILE_CRIMSON} nd-tactile-join-left inline-flex items-center gap-2 px-5 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create Event</span>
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
            label: viewMode === "upcoming" ? "Upcoming Events" : "Past Events",
            value: String(totalEventCount),
            sublabel: `Filtered by ${viewMode}`,
            accentColor: "#84CC3D",
          },
          {
            label: "On This Page",
            value: String(events.length),
            sublabel: `Category: ${catFilter}`,
            accentColor: "#3EA898",
          },
          {
            label: "Registrations",
            value: String(totalAttendees),
            sublabel: "Across displayed events",
            accentColor: "#8E74D1",
          },
          {
            label: "Attendance Active",
            value: registrantsData
              ? `${registrantsData.totalAttended}/${registrantsData.totalRegistered}`
              : "None",
            sublabel: registrantsEvent ? registrantsEvent.title : "Select an event below",
            accentColor: "#E0B434",
          },
        ]}
      />

      {/* Filter Bar */}
      <div className={`${ADMIN_PANEL} flex flex-col md:flex-row md:items-center gap-3`}>
        <div className="inline-flex border border-white/15 bg-[#0B0B0E] p-0.5 shrink-0">
          <button
            type="button"
            onClick={() => handleViewMode("upcoming")}
            className={`px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
              viewMode === "upcoming"
                ? "bg-white text-[#070707]"
                : "text-white/60 hover:text-white"
            }`}
          >
            Upcoming
          </button>
          <button
            type="button"
            onClick={() => handleViewMode("past")}
            className={`px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
              viewMode === "past"
                ? "bg-white text-[#070707]"
                : "text-white/60 hover:text-white"
            }`}
          >
            Past
          </button>
        </div>

        <div className="relative flex-1">
          <Search className="h-4 w-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder="Search events by title or description..."
            value={search}
            onChange={(e) => handleEventSearch(e.target.value)}
            className={`${ADMIN_INPUT} !pl-10`}
          />
        </div>

        <select
          value={catFilter}
          onChange={(e) => handleCatFilter(e.target.value as EventCategory | "All")}
          aria-label="Filter by category"
          className={`${ADMIN_SELECT} md:w-48`}
        >
          <option value="All">All Categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {/* Events Grid */}
      <div aria-live="polite" className="space-y-5">
        {loading ? (
          <div className={`${ADMIN_PANEL} py-20 flex flex-col items-center justify-center gap-3`}>
            <GearSpinner size={32} tone="light" label="Loading events" />
            <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/50">
              Loading events...
            </p>
          </div>
        ) : events.length === 0 ? (
          <div className={`${ADMIN_PANEL} py-16 text-center space-y-4`}>
            <CalendarClock className="h-9 w-9 text-white/25 mx-auto" />
            <div className="space-y-1">
              <h3 className="font-display font-medium text-lg text-white">
                No {viewMode} events
              </h3>
              <p className="text-sm text-white/50">
                {viewMode === "upcoming"
                  ? "Create an event to publish it to the student calendar."
                  : "Past events for this session will appear here."}
              </p>
            </div>
            {viewMode === "upcoming" && (
              <PermissionGate permission="event:create">
                <button
                  type="button"
                  onClick={openCreate}
                  className={`${TACTILE_CRIMSON} inline-flex items-center gap-2 px-5 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Create Event</span>
                </button>
              </PermissionGate>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {events.map((event) => {
              const isSelected = registrantsEvent?.id === event.id;
              return (
                <article
                  key={event.id}
                  className={`bg-[#121215] border transition-colors flex flex-col overflow-hidden ${
                    isSelected
                      ? "border-[#84CC3D]"
                      : "border-white/[0.1] hover:border-white/25"
                  }`}
                >
                  {event.imageUrl && (
                    <div className="relative h-40 overflow-hidden bg-[#0B0B0E] border-b border-white/10">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={event.imageUrl}
                        alt={event.title}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                      <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#0B0B0E]/90 border border-white/20 font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-white">
                        <Calendar className="h-3 w-3 text-[#84CC3D]" />
                        {formatDate(event.date)}
                      </span>
                    </div>
                  )}

                  <div className="p-5 flex-1 flex flex-col gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 border font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] ${CATEGORY_STYLES[event.category] ?? CATEGORY_STYLES.Other}`}
                      >
                        {event.category}
                      </span>
                      {event.requiresPayment && (
                        <span className="px-2 py-0.5 border border-[#E0B434]/45 bg-[#E0B434]/12 text-[#F6D570] font-mono text-[9.5px] font-bold uppercase tracking-[0.08em] tabular-nums">
                          ₦{event.paymentAmount?.toLocaleString() ?? "Paid"}
                        </span>
                      )}
                      {!event.imageUrl && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 border border-white/12 bg-[#0B0B0E] font-mono text-[9.5px] text-white/65">
                          <Calendar className="h-3 w-3" />
                          {formatDate(event.date)}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 border border-white/12 bg-[#0B0B0E] font-mono text-[9.5px] text-white/65">
                        <Clock className="h-3 w-3" />
                        {formatTime(event.date)}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <h3 className="font-display font-medium text-lg text-white leading-snug">
                        {event.title}
                      </h3>
                      <p className="text-sm text-white/55 line-clamp-2 leading-relaxed">
                        {event.description}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 font-mono text-[10.5px] text-white/55">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-[#3EA898]" />
                      <span className="truncate">{event.location}</span>
                    </div>

                    {event.maxAttendees ? (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between font-mono text-[10px] text-white/50 tabular-nums">
                          <span>
                            {attendeeCount(event)} / {event.maxAttendees} registered
                          </span>
                          <span>{attendeePercent(event)}%</span>
                        </div>
                        <div className="h-1 bg-white/10 overflow-hidden">
                          <div
                            className="h-full bg-[#3EA898] transition-all duration-500"
                            style={{ width: `${attendeePercent(event)}%` }}
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="font-mono text-[10px] text-white/45 tabular-nums">
                        {attendeeCount(event)} registered · Unlimited capacity
                      </div>
                    )}

                    {/* Actions */}
                    <div className="mt-auto pt-3 border-t border-dashed border-white/12 flex items-center gap-1.5">
                      <PermissionGate permission="event:edit">
                        <button
                          type="button"
                          onClick={() => openEdit(event)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 border border-white/15 bg-[#0B0B0E] font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-white/80 hover:border-white hover:text-white transition-colors cursor-pointer"
                        >
                          <Pencil className="h-3 w-3" />
                          <span>Edit</span>
                        </button>
                      </PermissionGate>
                      <PermissionGate permission="event:manage">
                        <button
                          type="button"
                          onClick={() => openRegistrants(event)}
                          className={`inline-flex items-center gap-1.5 px-3 py-2 border font-mono text-[10px] font-bold uppercase tracking-[0.1em] transition-colors cursor-pointer tabular-nums ${
                            isSelected
                              ? "border-[#84CC3D] bg-[#84CC3D]/15 text-[#84CC3D]"
                              : "border-[#8E74D1]/45 bg-[#8E74D1]/12 text-[#C4B5FD] hover:bg-[#8E74D1] hover:text-white"
                          }`}
                          title="Manage attendance"
                        >
                          <Users className="h-3.5 w-3.5" />
                          <span>{attendeeCount(event)}</span>
                        </button>
                      </PermissionGate>
                      <PermissionGate permission="event:delete">
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(event)}
                          aria-label="Delete event"
                          className="h-[34px] w-[34px] border border-white/15 bg-[#0B0B0E] inline-flex items-center justify-center text-[#F02B42]/80 hover:border-[#F02B42] hover:bg-[#F02B42]/15 hover:text-[#F02B42] transition-colors cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </PermissionGate>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {!loading && totalEventPages > 1 && (
          <Pagination
            page={page}
            totalPages={totalEventPages}
            onPage={setPage}
            variant="dark"
          />
        )}
      </div>

      {/* ── Event Attendance Section ────── */}
      <section
        ref={attendanceSectionRef}
        id="attendance-section"
        className={`${ADMIN_PANEL} space-y-5`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-dashed border-white/15">
          <div>
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#3EA898] mb-1">
              LIVE CHECK-IN
            </p>
            <h2 className="font-display font-medium text-xl text-white">
              Event Attendance
            </h2>
            <p className="text-xs text-white/50 mt-0.5">
              {registrantsEvent
                ? registrantsEvent.title
                : "Select an event card above to load its registrant roster."}
            </p>
          </div>

          {registrantsEvent && registrantsData && (
            <div className="flex flex-wrap items-center gap-[6px]">
              <PermissionGate permission="event:manage">
                <button
                  type="button"
                  onClick={() => setShowCheckInModal(true)}
                  disabled={!attendanceWindowOpen}
                  className={`${TACTILE_CRIMSON} nd-tactile-join-left inline-flex items-center gap-1.5 px-3.5 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer`}
                >
                  <QrCode className="h-3.5 w-3.5" />
                  <span>Scan QR</span>
                </button>
                <button
                  type="button"
                  onClick={markAllAttended}
                  disabled={
                    markingAll ||
                    !attendanceWindowOpen ||
                    registrantsData.registrants.every((r) => r.hasAttended)
                  }
                  className={`${TACTILE_SNOW} nd-tactile-join-mid inline-flex items-center gap-1.5 px-3.5 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer`}
                >
                  {markingAll ? (
                    <GearSpinner size={12} tone="dark" label="Marking" />
                  ) : (
                    <CheckCheck className="h-3.5 w-3.5" />
                  )}
                  <span>{markingAll ? "Marking..." : "Mark All"}</span>
                </button>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowDownloadMenu((v) => !v)}
                    disabled={registrantsData.registrants.length === 0}
                    className={`${TACTILE_GHOST} nd-tactile-join-right inline-flex items-center gap-1.5 px-3.5 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer`}
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Export</span>
                  </button>
                  {showDownloadMenu && (
                    <div className="absolute right-0 top-full mt-1.5 w-36 bg-[#141418] border border-white/20 shadow-[0_16px_40px_rgba(0,0,0,0.7)] z-20">
                      {(["csv", "pdf", "json"] as const).map((fmt) => (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => downloadRegistrants(fmt)}
                          className="w-full px-3.5 py-2.5 text-left font-mono text-[10.5px] font-bold uppercase tracking-[0.1em] text-white/80 hover:bg-white hover:text-[#070707] transition-colors cursor-pointer"
                        >
                          {fmt.toUpperCase()} (.{fmt})
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </PermissionGate>
            </div>
          )}
        </div>

        {!registrantsEvent ? (
          <div className="py-12 text-center border border-dashed border-white/12 bg-[#0B0B0E]">
            <Users className="h-7 w-7 text-white/25 mx-auto mb-2" />
            <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-white/55">
              No event selected
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {registrantsData && (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-1 border border-[#8E74D1]/45 bg-[#8E74D1]/12 text-[#C4B5FD] font-mono text-[10px] font-bold uppercase tracking-[0.1em] tabular-nums">
                    {registrantsData.totalRegistered} registered
                  </span>
                  <span className="px-2.5 py-1 border border-[#84CC3D]/45 bg-[#84CC3D]/12 text-[#84CC3D] font-mono text-[10px] font-bold uppercase tracking-[0.1em] tabular-nums">
                    {registrantsData.totalAttended} attended
                  </span>
                </div>

                <div
                  className={`px-3.5 py-2.5 border font-mono text-[10.5px] ${
                    attendanceWindowOpen
                      ? "border-[#3EA898]/45 bg-[#3EA898]/12 text-[#7DE2D1]"
                      : "border-[#E0B434]/45 bg-[#E0B434]/12 text-[#F6D570]"
                  }`}
                >
                  {attendanceWindowOpen
                    ? "Attendance window is open for check-in."
                    : attendanceWindowMessage}
                </div>
              </>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search registrants by name, matric number, or email..."
                  value={registrantSearch}
                  onChange={(e) => setRegistrantSearch(e.target.value)}
                  className={`${ADMIN_INPUT} !pl-10`}
                />
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {(["all", "100L", "200L", "300L", "400L", "500L"] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setRegistrantLevelFilter(lvl)}
                    className={`px-2.5 py-2 border font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] cursor-pointer ${
                      registrantLevelFilter === lvl
                        ? "bg-white text-[#070707] border-white"
                        : "border-white/12 bg-[#0B0B0E] text-white/55 hover:text-white"
                    }`}
                  >
                    {lvl === "all" ? "All" : lvl}
                  </button>
                ))}
              </div>
            </div>

            {registrantsLoading ? (
              <div className="py-12 flex flex-col items-center justify-center gap-3">
                <GearSpinner size={28} tone="light" label="Loading registrants" />
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/50">
                  Loading registrants...
                </p>
              </div>
            ) : !registrantsData || filteredRegistrants.length === 0 ? (
              <p className="py-8 text-center font-mono text-[10.5px] uppercase tracking-[0.1em] text-white/45">
                {registrantsData?.registrants.length
                  ? "No registrants match your search."
                  : "No registrations yet for this event."}
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {filteredRegistrants.map((r) => {
                  const photoUrl = resolveProfileImageUrl(r);
                  return (
                    <div
                      key={r.id}
                      className={`flex items-center justify-between gap-3 p-3 border transition-colors ${
                        r.hasAttended
                          ? "border-[#84CC3D]/45 bg-[#84CC3D]/10"
                          : "border-white/12 bg-[#0B0B0E]"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {photoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={photoUrl}
                            alt=""
                            className="h-9 w-9 object-cover shrink-0 border border-white/20"
                          />
                        ) : (
                          <div className="h-9 w-9 bg-[#141418] border border-white/15 flex items-center justify-center shrink-0 font-mono text-[10.5px] font-bold text-white/75">
                            {r.firstName[0]}
                            {r.lastName[0]}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-white truncate">
                            {r.firstName} {r.lastName}
                          </p>
                          <p className="font-mono text-[10px] text-white/45 truncate">
                            {r.matricNumber || r.email}
                            {r.level && ` · ${r.level}`}
                            {r.gender && ` · ${r.gender === "male" ? "Male" : "Female"}`}
                          </p>
                        </div>
                      </div>

                      <PermissionGate permission="event:manage">
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              toggleAttendance(registrantsEvent.id!, r.id, r.hasAttended)
                            }
                            disabled={!attendanceWindowOpen}
                            title={r.hasAttended ? "Mark absent" : "Mark attended"}
                            className={`h-8 w-8 border inline-flex items-center justify-center transition-colors disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer ${
                              r.hasAttended
                                ? "border-[#84CC3D] bg-[#84CC3D] text-[#070707]"
                                : "border-white/15 bg-[#141418] text-white/55 hover:border-[#84CC3D] hover:text-[#84CC3D]"
                            }`}
                          >
                            <Check className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setRemoveRegConfirm({
                                isOpen: true,
                                eventId: registrantsEvent.id!,
                                userId: r.id,
                                name: `${r.firstName} ${r.lastName}`,
                              })
                            }
                            title="Remove registration"
                            className="h-8 w-8 border border-white/15 bg-[#141418] inline-flex items-center justify-center text-[#F02B42]/80 hover:border-[#F02B42] hover:bg-[#F02B42]/15 hover:text-[#F02B42] transition-colors cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </PermissionGate>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* ── Create / Edit Event Modal ───── */}
      <AdminModal
        isOpen={showModal}
        onClose={() => {
          setShowModal(false);
          setEditingEvent(null);
          setFormErrors({});
        }}
        title={editingEvent ? "Edit Event" : "Create Event"}
        kicker={editingEvent ? "UPDATE EVENT" : "NEW EVENT"}
        accentColor="#3EA898"
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setShowModal(false);
                setEditingEvent(null);
                setFormErrors({});
              }}
              className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting}
              className={`${TACTILE_CRIMSON} nd-tactile-join-right inline-flex items-center gap-2 px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-45 cursor-pointer`}
            >
              {submitting && <GearSpinner size={13} tone="light" label="Saving" />}
              <span>
                {submitting
                  ? "Saving..."
                  : editingEvent
                    ? "Save Changes"
                    : "Create Event"}
              </span>
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className={ADMIN_LABEL}>Title</label>
            <input
              type="text"
              value={form.title}
              onChange={(e) => {
                setForm((f) => ({ ...f, title: e.target.value }));
                setFormErrors((p) => ({ ...p, title: undefined }));
              }}
              placeholder="e.g. Annual Department Dinner"
              className={`${ADMIN_INPUT} ${formErrors.title ? "!border-[#F02B42]" : ""}`}
            />
            {formErrors.title && (
              <p className="mt-1 font-mono text-[10px] text-[#F02B42]">{formErrors.title}</p>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className={ADMIN_LABEL + " !mb-0"}>Description</label>
              <AIDraftButton
                type="event"
                className="!bg-[#0B0B0E] !text-white !border !border-white/20 !shadow-none hover:!border-[#8E74D1]"
                onDraftGenerated={(content) => {
                  setForm((f) => ({ ...f, description: content }));
                  setFormErrors((p) => ({ ...p, description: undefined }));
                }}
              />
            </div>
            <textarea
              value={form.description}
              onChange={(e) => {
                setForm((f) => ({ ...f, description: e.target.value }));
                setFormErrors((p) => ({ ...p, description: undefined }));
              }}
              rows={3}
              placeholder="Describe the event..."
              className={`${ADMIN_INPUT} resize-none ${
                formErrors.description ? "!border-[#F02B42]" : ""
              }`}
            />
            {formErrors.description && (
              <p className="mt-1 font-mono text-[10px] text-[#F02B42]">
                {formErrors.description}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={ADMIN_LABEL}>Date &amp; Time</label>
              <input
                type="datetime-local"
                value={form.date}
                onChange={(e) => {
                  setForm((f) => ({ ...f, date: e.target.value }));
                  setFormErrors((p) => ({ ...p, date: undefined }));
                }}
                className={`${ADMIN_INPUT} [color-scheme:dark] ${
                  formErrors.date ? "!border-[#F02B42]" : ""
                }`}
              />
              {formErrors.date && (
                <p className="mt-1 font-mono text-[10px] text-[#F02B42]">{formErrors.date}</p>
              )}
            </div>
            <div>
              <label className={ADMIN_LABEL}>Category</label>
              <select
                value={form.category}
                onChange={(e) =>
                  setForm((f) => ({ ...f, category: e.target.value as EventCategory }))
                }
                aria-label="Event category"
                className={ADMIN_SELECT}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={ADMIN_LABEL}>Location</label>
              <input
                type="text"
                value={form.location}
                onChange={(e) => {
                  setForm((f) => ({ ...f, location: e.target.value }));
                  setFormErrors((p) => ({ ...p, location: undefined }));
                }}
                placeholder="e.g. Faculty Auditorium"
                className={`${ADMIN_INPUT} ${formErrors.location ? "!border-[#F02B42]" : ""}`}
              />
              {formErrors.location && (
                <p className="mt-1 font-mono text-[10px] text-[#F02B42]">
                  {formErrors.location}
                </p>
              )}
            </div>
            <div>
              <label className={ADMIN_LABEL}>Max Attendees</label>
              <input
                type="number"
                value={form.maxAttendees}
                onChange={(e) => setForm((f) => ({ ...f, maxAttendees: e.target.value }))}
                placeholder="Unlimited"
                className={ADMIN_INPUT}
              />
            </div>
          </div>

          <div>
            <label className={ADMIN_LABEL}>Cover Image (optional)</label>
            {form.imageUrl ? (
              <div className="relative h-36 border border-white/15 bg-[#0B0B0E] overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={form.imageUrl}
                  alt="Preview"
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, imageUrl: "" }))}
                  className="absolute top-2 right-2 h-7 w-7 bg-[#0B0B0E]/90 border border-white/20 text-white hover:border-[#F02B42] hover:text-[#F02B42] inline-flex items-center justify-center transition-colors cursor-pointer"
                  aria-label="Remove image"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <label
                className={`flex flex-col items-center justify-center gap-2 h-28 border border-dashed border-white/20 hover:border-white/45 bg-[#0B0B0E] cursor-pointer transition-colors ${
                  imageUploading ? "opacity-60 pointer-events-none" : ""
                }`}
              >
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleImageUpload(f);
                  }}
                />
                {imageUploading ? (
                  <>
                    <GearSpinner size={20} tone="light" label="Uploading image" />
                    <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-white/55">
                      Uploading...
                    </span>
                  </>
                ) : (
                  <>
                    <ImagePlus className="h-5 w-5 text-white/40" />
                    <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-white/60">
                      Click to upload cover image (PNG, JPG, WebP)
                    </span>
                  </>
                )}
              </label>
            )}
          </div>

          <div className="pt-3 border-t border-dashed border-white/15 space-y-4">
            <label className="flex items-center gap-3 p-3.5 border border-white/12 bg-[#0B0B0E] cursor-pointer hover:border-white/25 transition-colors">
              <input
                type="checkbox"
                checked={form.requiresPayment}
                onChange={(e) =>
                  setForm((f) => ({ ...f, requiresPayment: e.target.checked }))
                }
                className="h-4 w-4 accent-[#E0B434] cursor-pointer"
              />
              <div>
                <p className="text-xs font-medium text-white">Requires Payment</p>
                <p className="text-[11px] text-white/45">
                  Attendees must complete payment before registration is confirmed.
                </p>
              </div>
            </label>

            {form.requiresPayment && (
              <div>
                <label className={ADMIN_LABEL}>Payment Amount (₦)</label>
                <input
                  type="number"
                  min="0"
                  step="100"
                  value={form.paymentAmount}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, paymentAmount: e.target.value }))
                  }
                  placeholder="e.g. 2000"
                  className={ADMIN_INPUT}
                />
              </div>
            )}

            <div>
              <label className={ADMIN_LABEL}>Registration Deadline (optional)</label>
              <input
                type="datetime-local"
                value={form.registrationDeadline}
                onChange={(e) =>
                  setForm((f) => ({ ...f, registrationDeadline: e.target.value }))
                }
                className={`${ADMIN_INPUT} [color-scheme:dark]`}
              />
            </div>
          </div>
        </div>
      </AdminModal>

      <AdminConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Event"
        message={`Permanently delete "${deleteTarget?.title || ""}"? Registrations and attendance records for this event will be lost.`}
        confirmLabel="Delete"
        variant="danger"
        isLoading={deleting}
      />

      <AdminConfirmModal
        isOpen={removeRegConfirm.isOpen}
        onClose={() =>
          !removingReg &&
          setRemoveRegConfirm({ isOpen: false, eventId: "", userId: "", name: "" })
        }
        onConfirm={removeRegistration}
        title="Remove Registration"
        message={`Remove ${removeRegConfirm.name}'s registration from this event?`}
        confirmLabel="Remove"
        variant="danger"
        isLoading={removingReg}
      />

      <EventCheckInModal
        isOpen={showCheckInModal}
        onClose={() => setShowCheckInModal(false)}
        eventId={registrantsEvent?.id}
        eventTitle={registrantsEvent?.title}
        onCheckInSuccess={() => {
          if (registrantsEvent) void openRegistrants(registrantsEvent);
        }}
      />
    </div>
  );
}

export default withAuth(AdminEventsPage, {
  anyPermission: ["event:create", "event:edit", "event:view", "event:manage"],
});
