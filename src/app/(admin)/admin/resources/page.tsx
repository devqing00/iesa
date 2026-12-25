"use client";

import { useState, useEffect, useCallback } from "react";
import {
  BookOpen,
  Check,
  ExternalLink,
  HelpCircle,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { getApiUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { throwApiError, getErrorMessage } from "@/lib/adminApiError";
import { ResourceSchema, type ResourceFormData, flattenZodErrors } from "@/lib/schemas";
import { withAuth, PermissionGate } from "@/lib/withAuth";
import Pagination from "@/components/ui/Pagination";
import { GearSpinner } from "@/components/ui/GearSpinner";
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

/* ── Types ─────────────────────────────────────── */

interface Resource {
  _id?: string;
  id?: string;
  title: string;
  description: string;
  type: string;
  courseCode: string;
  level: number;
  semester?: string | null;
  url: string;
  fileType?: string;
  fileSize?: number;
  uploaderName: string;
  tags: string[];
  viewCount: number;
  isApproved: boolean;
  createdAt: string;
}

const TYPE_STYLES: Record<string, string> = {
  slide: "border-[#8E74D1]/45 bg-[#8E74D1]/15 text-[#C4B5FD]",
  pastQuestion: "border-[#F02B42]/45 bg-[#F02B42]/15 text-[#FF8A96]",
  note: "border-[#3EA898]/45 bg-[#3EA898]/15 text-[#7DE2D1]",
  textbook: "border-[#E0B434]/45 bg-[#E0B434]/15 text-[#F6D570]",
  video: "border-white/25 bg-white/10 text-white",
};

const RESOURCE_TYPES = ["slide", "pastQuestion", "note", "textbook", "video"] as const;
const LEVELS = [100, 200, 300, 400, 500];
const PAGE_SIZE = 20;

/* ─── Component ─────────────────────────────────── */

function AdminResourcesPage() {
  const { getAccessToken } = useAuth();
  const { showHelp, openHelp, closeHelp } = useToolHelp("admin-resources");

  const [resources, setResources] = useState<Resource[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"pending" | "approved">("pending");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [pendingTotal, setPendingTotal] = useState(0);
  const [approvedTotal, setApprovedTotal] = useState(0);

  // Server-side filters
  const [search, setSearch] = useState("");
  const [levelFilter, setLevelFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [semesterFilter, setSemesterFilter] = useState("");

  // Add Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [formData, setFormData] = useState<Partial<ResourceFormData>>({});
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<keyof ResourceFormData, string>>
  >({});
  const [submitting, setSubmitting] = useState(false);

  // Row / Bulk actions
  const [approving, setApproving] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Resource | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<Resource | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkProcessing, setBulkProcessing] = useState(false);

  // Review modal
  const [reviewResource, setReviewResource] = useState<Resource | null>(null);
  const [reviewAction, setReviewAction] = useState(true);
  const [reviewFeedback, setReviewFeedback] = useState("");

  const fetchResources = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getAccessToken();
      const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};

      const activeParams = new URLSearchParams({
        approved: String(tab === "approved"),
        page: String(page),
        pageSize: String(PAGE_SIZE),
      });
      if (search.trim()) activeParams.set("search", search.trim());
      if (levelFilter) activeParams.set("level", levelFilter);
      if (typeFilter) activeParams.set("type", typeFilter);
      if (semesterFilter) activeParams.set("semester", semesterFilter);

      const oppParams = new URLSearchParams({
        approved: String(tab !== "approved"),
        page: "1",
        pageSize: "1",
      });

      const [activeRes, oppRes] = await Promise.all([
        fetch(getApiUrl(`/api/v1/resources?${activeParams}`), { headers }),
        fetch(getApiUrl(`/api/v1/resources?${oppParams}`), { headers }),
      ]);

      if (!activeRes.ok) await throwApiError(activeRes, "load resources");
      const activeData = await activeRes.json();
      const mapped = ((activeData.resources ?? []) as Resource[]).map((r) => ({
        ...r,
        id: r.id || r._id,
      }));
      setResources(mapped);
      const activeTotal = activeData.total ?? 0;
      setTotal(activeTotal);

      const hasFilters = Boolean(
        search.trim() || levelFilter || typeFilter || semesterFilter,
      );
      if (tab === "pending") {
        if (!hasFilters) setPendingTotal(activeTotal);
        if (oppRes.ok) {
          const oppData = (await oppRes.json()) as { total?: number };
          setApprovedTotal(oppData.total ?? 0);
        }
      } else {
        if (!hasFilters) setApprovedTotal(activeTotal);
        if (oppRes.ok) {
          const oppData = (await oppRes.json()) as { total?: number };
          setPendingTotal(oppData.total ?? 0);
        }
      }
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to load resources"));
    } finally {
      setLoading(false);
    }
  }, [getAccessToken, tab, page, search, levelFilter, typeFilter, semesterFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchResources();
    }, search ? 300 : 0);
    return () => clearTimeout(timer);
  }, [fetchResources, search]);

  const handleTabChange = (nextTab: "pending" | "approved") => {
    setTab(nextTab);
    setPage(1);
    setSelectedIds(new Set());
  };

  const approveResource = async (id: string, approve: boolean, feedback?: string) => {
    setApproving(id);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/resources/${id}/approve`), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ approved: approve, feedback: feedback || null }),
      });
      if (!res.ok) await throwApiError(res, approve ? "approve resource" : "reject resource");
      toast.success(approve ? "Resource approved" : "Resource rejected");
      setReviewResource(null);
      setReviewFeedback("");
      setRevokeTarget(null);
      setSelectedIds(new Set());
      await fetchResources();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to update resource"));
    } finally {
      setApproving(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id || deleteTarget._id || "";
    setDeleting(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/resources/${id}`), {
        method: "DELETE",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) await throwApiError(res, "delete resource");
      toast.success("Resource deleted");
      setDeleteTarget(null);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      await fetchResources();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to delete resource"));
    } finally {
      setDeleting(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === resources.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(
        new Set(resources.map((r) => r.id || r._id).filter((id): id is string => Boolean(id))),
      );
    }
  };

  const handleBulkAction = async (approve: boolean) => {
    if (selectedIds.size === 0) return;
    setBulkProcessing(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/resources/bulk-approve"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ resource_ids: [...selectedIds], approved: approve }),
      });
      if (!res.ok) await throwApiError(res, approve ? "approve selected" : "reject selected");
      const data = (await res.json()) as { message?: string };
      toast.success(data.message || `${selectedIds.size} resources updated`);
      setSelectedIds(new Set());
      await fetchResources();
    } catch (err) {
      toast.error(getErrorMessage(err, "Bulk action failed"));
    } finally {
      setBulkProcessing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});

    const result = ResourceSchema.safeParse(formData);
    if (!result.success) {
      setFieldErrors(flattenZodErrors(result.error));
      toast.error("Please fix the form errors");
      return;
    }

    setSubmitting(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/resources/add"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(result.data),
      });
      if (!res.ok) await throwApiError(res, "add resource");
      toast.success("Resource added successfully");
      setShowAddModal(false);
      setFormData({});
      await fetchResources();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to add resource"));
    } finally {
      setSubmitting(false);
    }
  };

  const updateField = <K extends keyof ResourceFormData>(
    key: K,
    value: ResourceFormData[K],
  ) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const totalPages = Math.ceil(total / PAGE_SIZE);

  return (
    <div className="space-y-6">
      <ToolHelpModal toolId="admin-resources" isOpen={showHelp} onClose={closeHelp} />

      <AdminPageHeader
        kicker="IESAUI® · ACADEMICS"
        title="Resource Library."
        subtitle="Review student-submitted study materials, past questions, slides, and reference videos."
        action={
          <div className="flex items-center gap-[6px]">
            <PermissionGate permission="resource:create">
              <button
                type="button"
                onClick={() => {
                  setFormData({});
                  setFieldErrors({});
                  setShowAddModal(true);
                }}
                className={`${TACTILE_CRIMSON} nd-tactile-join-left inline-flex items-center gap-2 px-5 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Resource</span>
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
            label: "Pending Review",
            value: String(pendingTotal),
            sublabel: "Awaiting moderation",
            accentColor: "#E0B434",
          },
          {
            label: "Approved Library",
            value: String(approvedTotal),
            sublabel: "Visible to students",
            accentColor: "#84CC3D",
          },
          {
            label: "Matching View",
            value: String(total),
            sublabel: `Tab: ${tab}`,
            accentColor: "#3EA898",
          },
          {
            label: "Selected",
            value: String(selectedIds.size),
            sublabel: "Ready for bulk action",
            accentColor: "#8E74D1",
          },
        ]}
      />

      {/* Tabs + Filters */}
      <div className={`${ADMIN_PANEL} space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex border border-white/15 bg-[#0B0B0E] p-0.5">
            <button
              type="button"
              onClick={() => handleTabChange("pending")}
              className={`px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                tab === "pending"
                  ? "bg-white text-[#070707]"
                  : "text-white/60 hover:text-white"
              }`}
            >
              Pending ({pendingTotal})
            </button>
            <button
              type="button"
              onClick={() => handleTabChange("approved")}
              className={`px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                tab === "approved"
                  ? "bg-white text-[#070707]"
                  : "text-white/60 hover:text-white"
              }`}
            >
              Approved ({approvedTotal})
            </button>
          </div>

          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-white/45 tabular-nums">
            {total} matching
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative sm:col-span-2 lg:col-span-1">
            <Search className="h-4 w-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search title, code, tag..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
                setSelectedIds(new Set());
              }}
              className={`${ADMIN_INPUT} !pl-10`}
            />
          </div>
          <select
            value={levelFilter}
            onChange={(e) => {
              setLevelFilter(e.target.value);
              setPage(1);
              setSelectedIds(new Set());
            }}
            aria-label="Filter by level"
            className={ADMIN_SELECT}
          >
            <option value="">All Levels</option>
            {LEVELS.map((l) => (
              <option key={l} value={String(l)}>
                {l} Level
              </option>
            ))}
          </select>
          <select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value);
              setPage(1);
              setSelectedIds(new Set());
            }}
            aria-label="Filter by type"
            className={ADMIN_SELECT}
          >
            <option value="">All Types</option>
            {RESOURCE_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <select
            value={semesterFilter}
            onChange={(e) => {
              setSemesterFilter(e.target.value);
              setPage(1);
              setSelectedIds(new Set());
            }}
            aria-label="Filter by semester"
            className={ADMIN_SELECT}
          >
            <option value="">All Semesters</option>
            <option value="first">1st Semester</option>
            <option value="second">2nd Semester</option>
          </select>
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center gap-2.5 p-3.5 border border-[#E0B434]/45 bg-[#E0B434]/10">
          <span className="font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#F6D570] tabular-nums">
            {selectedIds.size} selected
          </span>
          <PermissionGate permission="resource:approve">
            {tab === "pending" ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleBulkAction(true)}
                  disabled={bulkProcessing}
                  className="px-3 py-1.5 bg-[#84CC3D] text-[#070707] font-mono text-[10px] font-bold uppercase tracking-[0.1em] disabled:opacity-50 cursor-pointer"
                >
                  {bulkProcessing ? "Processing..." : "Approve All"}
                </button>
                <button
                  type="button"
                  onClick={() => void handleBulkAction(false)}
                  disabled={bulkProcessing}
                  className="px-3 py-1.5 bg-[#F02B42] text-white font-mono text-[10px] font-bold uppercase tracking-[0.1em] disabled:opacity-50 cursor-pointer"
                >
                  {bulkProcessing ? "Processing..." : "Reject All"}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void handleBulkAction(false)}
                disabled={bulkProcessing}
                className="px-3 py-1.5 bg-[#E0B434] text-[#070707] font-mono text-[10px] font-bold uppercase tracking-[0.1em] disabled:opacity-50 cursor-pointer"
              >
                {bulkProcessing ? "Processing..." : "Revoke All"}
              </button>
            )}
          </PermissionGate>
          <button
            type="button"
            onClick={() => setSelectedIds(new Set())}
            className="ml-auto font-mono text-[10px] uppercase tracking-[0.1em] text-white/60 hover:text-white cursor-pointer"
          >
            Clear
          </button>
        </div>
      )}

      {/* Table */}
      <div className="bg-[#121215] border border-white/[0.1] overflow-hidden">
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3">
            <GearSpinner size={32} tone="light" label="Loading resources" />
            <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/50">
              Loading resources...
            </p>
          </div>
        ) : resources.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <BookOpen className="h-8 w-8 text-white/25 mx-auto" />
            <p className="font-display font-medium text-lg text-white">
              No {tab} resources
            </p>
            <p className="text-sm text-white/45">
              Adjust your filters or switch tabs to inspect other materials.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto minimal-scroll">
            <table className="w-full text-sm min-w-[820px]">
              <thead>
                <tr className="border-b border-white/15 bg-[#0B0B0E]">
                  <th className="w-10 px-3 py-3.5 text-left">
                    <input
                      type="checkbox"
                      checked={resources.length > 0 && selectedIds.size === resources.length}
                      onChange={toggleSelectAll}
                      aria-label="Select all resources"
                      className="h-4 w-4 accent-[#84CC3D] cursor-pointer"
                    />
                  </th>
                  <th className="px-4 py-3.5 text-left font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">
                    Resource
                  </th>
                  <th className="px-4 py-3.5 text-left font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">
                    Type
                  </th>
                  <th className="px-4 py-3.5 text-left font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">
                    Course
                  </th>
                  <th className="px-4 py-3.5 text-left font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">
                    Level
                  </th>
                  <th className="px-4 py-3.5 text-left font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">
                    Uploader
                  </th>
                  <th className="px-4 py-3.5 text-left font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">
                    Views
                  </th>
                  <th className="px-4 py-3.5 text-right font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.07]">
                {resources.map((r) => {
                  const id = r.id || r._id || "";
                  const selected = selectedIds.has(id);
                  return (
                    <tr
                      key={id}
                      className={`transition-colors ${
                        selected ? "bg-[#E0B434]/10" : "hover:bg-white/[0.025]"
                      }`}
                    >
                      <td className="w-10 px-3 py-3.5">
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={() => toggleSelect(id)}
                          aria-label={`Select ${r.title}`}
                          className="h-4 w-4 accent-[#84CC3D] cursor-pointer"
                        />
                      </td>
                      <td className="px-4 py-3.5 max-w-[260px]">
                        <p className="font-medium text-white truncate">{r.title}</p>
                        <p className="text-xs text-white/45 truncate mt-0.5">
                          {r.description}
                        </p>
                        {r.tags.length > 0 && (
                          <div className="flex gap-1 mt-1.5 flex-wrap">
                            {r.tags.slice(0, 3).map((tag) => (
                              <span
                                key={tag}
                                className="px-1.5 py-0.5 bg-white/[0.06] font-mono text-[9.5px] text-white/55"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 border font-mono text-[9.5px] font-bold uppercase tracking-[0.08em] ${
                            TYPE_STYLES[r.type] ?? "border-white/15 bg-white/[0.06] text-white/70"
                          }`}
                        >
                          {r.type}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs font-bold text-white whitespace-nowrap">
                        {r.courseCode}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className="px-2 py-0.5 border border-[#8E74D1]/40 bg-[#8E74D1]/12 font-mono text-[10px] font-bold text-[#C4B5FD]">
                          {r.level}L
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-white/70 whitespace-nowrap">
                        {r.uploaderName}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap font-mono text-[10.5px] text-white/55 tabular-nums">
                        <div>{r.viewCount} views</div>
                        {r.semester && (
                          <div className="text-[9.5px] uppercase text-[#E0B434]">
                            {r.semester === "first" ? "1st Sem" : "2nd Sem"}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <a
                            href={r.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Open resource"
                            aria-label={`Open ${r.title}`}
                            className="h-8 w-8 border border-white/15 bg-[#0B0B0E] inline-flex items-center justify-center text-white/70 hover:border-white hover:text-white transition-colors"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>

                          {tab === "pending" ? (
                            <PermissionGate permission="resource:approve">
                              <button
                                type="button"
                                onClick={() => {
                                  setReviewResource(r);
                                  setReviewAction(true);
                                  setReviewFeedback("");
                                }}
                                title="Approve resource"
                                className="h-8 px-2.5 border border-[#84CC3D]/45 bg-[#84CC3D]/12 text-[#84CC3D] hover:bg-[#84CC3D] hover:text-[#070707] font-mono text-[9.5px] font-bold uppercase tracking-[0.08em] inline-flex items-center gap-1 transition-colors cursor-pointer"
                              >
                                <Check className="h-3 w-3" />
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setReviewResource(r);
                                  setReviewAction(false);
                                  setReviewFeedback("");
                                }}
                                title="Reject resource"
                                className="h-8 px-2.5 border border-[#F02B42]/45 bg-[#F02B42]/12 text-[#FF8A96] hover:bg-[#F02B42] hover:text-white font-mono text-[9.5px] font-bold uppercase tracking-[0.08em] inline-flex items-center gap-1 transition-colors cursor-pointer"
                              >
                                <X className="h-3 w-3" />
                                <span>Reject</span>
                              </button>
                            </PermissionGate>
                          ) : (
                            <PermissionGate permission="resource:approve">
                              <button
                                type="button"
                                disabled={approving === id}
                                onClick={() => setRevokeTarget(r)}
                                className="h-8 px-2.5 border border-[#E0B434]/45 bg-[#E0B434]/12 text-[#F6D570] hover:bg-[#E0B434] hover:text-[#070707] font-mono text-[9.5px] font-bold uppercase tracking-[0.08em] inline-flex items-center gap-1 transition-colors disabled:opacity-45 cursor-pointer"
                              >
                                <RotateCcw className="h-3 w-3" />
                                <span>Revoke</span>
                              </button>
                            </PermissionGate>
                          )}

                          <PermissionGate permission="resource:delete">
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(r)}
                              title="Delete resource"
                              aria-label={`Delete ${r.title}`}
                              className="h-8 w-8 border border-white/15 bg-[#0B0B0E] inline-flex items-center justify-center text-[#F02B42]/80 hover:border-[#F02B42] hover:bg-[#F02B42]/15 hover:text-[#F02B42] transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </PermissionGate>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {!loading && totalPages > 1 && (
        <Pagination page={page} totalPages={totalPages} onPage={setPage} variant="dark" />
      )}

      {/* ── Add Resource Modal ── */}
      <AdminModal
        isOpen={showAddModal}
        onClose={() => {
          setShowAddModal(false);
          setFormData({});
          setFieldErrors({});
        }}
        title="Add New Resource"
        kicker="RESOURCE LIBRARY"
        accentColor="#84CC3D"
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setShowAddModal(false);
                setFormData({});
                setFieldErrors({});
              }}
              className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="add-resource-form"
              disabled={submitting}
              className={`${TACTILE_SNOW} nd-tactile-join-right inline-flex items-center gap-2 px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-45 cursor-pointer`}
            >
              {submitting && <GearSpinner size={13} tone="dark" label="Adding" />}
              <span>{submitting ? "Adding..." : "Add Resource"}</span>
            </button>
          </>
        }
      >
        <form id="add-resource-form" onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className={ADMIN_LABEL}>Title *</label>
            <input
              type="text"
              placeholder="e.g. GEG 201 Past Questions 2023"
              value={formData.title ?? ""}
              onChange={(e) => updateField("title", e.target.value)}
              className={`${ADMIN_INPUT} ${fieldErrors.title ? "!border-[#F02B42]" : ""}`}
            />
            {fieldErrors.title && (
              <p className="mt-1 font-mono text-[10px] text-[#F02B42]">{fieldErrors.title}</p>
            )}
          </div>

          <div>
            <label className={ADMIN_LABEL}>Description *</label>
            <textarea
              rows={3}
              placeholder="Brief description of this resource..."
              value={formData.description ?? ""}
              onChange={(e) => updateField("description", e.target.value)}
              className={`${ADMIN_INPUT} resize-none ${
                fieldErrors.description ? "!border-[#F02B42]" : ""
              }`}
            />
            {fieldErrors.description && (
              <p className="mt-1 font-mono text-[10px] text-[#F02B42]">
                {fieldErrors.description}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={ADMIN_LABEL}>Type *</label>
              <select
                value={formData.type ?? ""}
                onChange={(e) => updateField("type", e.target.value as ResourceFormData["type"])}
                className={`${ADMIN_SELECT} ${fieldErrors.type ? "!border-[#F02B42]" : ""}`}
              >
                <option value="">Select type...</option>
                {RESOURCE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              {fieldErrors.type && (
                <p className="mt-1 font-mono text-[10px] text-[#F02B42]">{fieldErrors.type}</p>
              )}
            </div>

            <div>
              <label className={ADMIN_LABEL}>Level *</label>
              <select
                value={formData.level ?? ""}
                onChange={(e) =>
                  updateField("level", Number(e.target.value) as ResourceFormData["level"])
                }
                className={`${ADMIN_SELECT} ${fieldErrors.level ? "!border-[#F02B42]" : ""}`}
              >
                <option value="">Select level...</option>
                {LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {l}L
                  </option>
                ))}
              </select>
              {fieldErrors.level && (
                <p className="mt-1 font-mono text-[10px] text-[#F02B42]">{fieldErrors.level}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={ADMIN_LABEL}>Semester</label>
              <div className="grid grid-cols-2 gap-2">
                {(["first", "second"] as const).map((sem) => {
                  const active = formData.semester === sem;
                  return (
                    <button
                      key={sem}
                      type="button"
                      onClick={() => updateField("semester", active ? null : sem)}
                      className={`py-2.5 border font-mono text-[10px] font-bold uppercase tracking-[0.1em] transition-colors cursor-pointer ${
                        active
                          ? "bg-white text-[#070707] border-white"
                          : "bg-[#0B0B0E] text-white/60 border-white/15 hover:border-white/40 hover:text-white"
                      }`}
                    >
                      {sem === "first" ? "1st Sem" : "2nd Sem"}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className={ADMIN_LABEL}>Course Code *</label>
              <input
                type="text"
                placeholder="e.g. GEG201"
                value={formData.courseCode ?? ""}
                onChange={(e) => updateField("courseCode", e.target.value)}
                className={`${ADMIN_INPUT} ${fieldErrors.courseCode ? "!border-[#F02B42]" : ""}`}
              />
              {fieldErrors.courseCode && (
                <p className="mt-1 font-mono text-[10px] text-[#F02B42]">
                  {fieldErrors.courseCode}
                </p>
              )}
            </div>
          </div>

          <div>
            <label className={ADMIN_LABEL}>Tags (comma-separated)</label>
            <input
              type="text"
              placeholder="e.g. 2023, exam, mcq"
              value={formData.tags ?? ""}
              onChange={(e) => updateField("tags", e.target.value)}
              className={ADMIN_INPUT}
            />
          </div>

          <div>
            <label className={ADMIN_LABEL}>Google Drive or YouTube URL *</label>
            <input
              type="url"
              placeholder="https://drive.google.com/file/d/... or https://youtube.com/watch?v=..."
              value={formData.url ?? ""}
              onChange={(e) => updateField("url", e.target.value)}
              className={`${ADMIN_INPUT} ${fieldErrors.url ? "!border-[#F02B42]" : ""}`}
            />
            {fieldErrors.url && (
              <p className="mt-1 font-mono text-[10px] text-[#F02B42]">{fieldErrors.url}</p>
            )}
          </div>
        </form>
      </AdminModal>

      {/* ── Review Modal ── */}
      <AdminModal
        isOpen={Boolean(reviewResource)}
        onClose={() => {
          setReviewResource(null);
          setReviewFeedback("");
        }}
        title={reviewAction ? "Approve Resource" : "Reject Resource"}
        description={reviewResource ? `${reviewResource.title} · ${reviewResource.courseCode}` : ""}
        kicker="MODERATION DECISION"
        accentColor={reviewAction ? "#84CC3D" : "#F02B42"}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setReviewResource(null);
                setReviewFeedback("");
              }}
              className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={approving !== null}
              onClick={() => {
                if (!reviewResource) return;
                const id = reviewResource.id || reviewResource._id || "";
                void approveResource(id, reviewAction, reviewFeedback || undefined);
              }}
              className={`${
                reviewAction ? TACTILE_SNOW : TACTILE_CRIMSON
              } nd-tactile-join-right inline-flex items-center gap-2 px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-45 cursor-pointer`}
            >
              {approving !== null && (
                <GearSpinner
                  size={13}
                  tone={reviewAction ? "dark" : "light"}
                  label="Submitting"
                />
              )}
              <span>{reviewAction ? "Approve Resource" : "Reject Resource"}</span>
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setReviewAction(true)}
              className={`py-2.5 border font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                reviewAction
                  ? "bg-[#84CC3D] text-[#070707] border-[#84CC3D]"
                  : "bg-[#0B0B0E] text-white/60 border-white/15 hover:border-white/40"
              }`}
            >
              Approve
            </button>
            <button
              type="button"
              onClick={() => setReviewAction(false)}
              className={`py-2.5 border font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                !reviewAction
                  ? "bg-[#F02B42] text-white border-[#F02B42]"
                  : "bg-[#0B0B0E] text-white/60 border-white/15 hover:border-white/40"
              }`}
            >
              Reject
            </button>
          </div>

          <div>
            <label className={ADMIN_LABEL}>
              Feedback {!reviewAction && <span className="text-[#F02B42]">(recommended)</span>}
            </label>
            <textarea
              value={reviewFeedback}
              onChange={(e) => setReviewFeedback(e.target.value)}
              rows={3}
              placeholder={
                reviewAction
                  ? "Optional note for the student..."
                  : "Explain why this submission was rejected..."
              }
              className={`${ADMIN_INPUT} resize-none`}
            />
          </div>
        </div>
      </AdminModal>

      <AdminConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Resource"
        message={`Permanently delete "${deleteTarget?.title || ""}"? This cannot be undone.`}
        confirmLabel="Delete"
        variant="danger"
        isLoading={deleting}
      />

      <AdminConfirmModal
        isOpen={Boolean(revokeTarget)}
        onClose={() => !approving && setRevokeTarget(null)}
        onConfirm={async () => {
          if (!revokeTarget) return;
          await approveResource(revokeTarget.id || revokeTarget._id || "", false);
        }}
        title="Revoke Approval"
        message={`Move "${revokeTarget?.title || ""}" back to the pending review queue?`}
        confirmLabel="Revoke"
        variant="warning"
        isLoading={Boolean(approving)}
      />
    </div>
  );
}

export default withAuth(AdminResourcesPage, {
  anyPermission: ["resource:view", "resource:approve", "resource:create"],
});
