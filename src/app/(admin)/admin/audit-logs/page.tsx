"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  ArrowRight,
  ChevronDown,
  Download,
  FileText,
  Filter,
  HelpCircle,
  Lock,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { getApiUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { withAuth, PermissionGate } from "@/lib/withAuth";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { ToolHelpModal, useToolHelp } from "@/components/ui/ToolHelpModal";
import { throwApiError, getErrorMessage } from "@/lib/adminApiError";
import Pagination from "@/components/ui/Pagination";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import {
  ADMIN_INPUT,
  ADMIN_LABEL,
  ADMIN_PANEL,
  ADMIN_SELECT,
} from "@/components/admin/AdminModal";
import {
  TACTILE_GHOST,
  TACTILE_SNOW,
} from "@/components/student/StudentPrimitives";

/* ── Types ────────────────────────────────────── */

interface AuditLogEntry {
  id: string;
  action: string;
  actor: { id: string; email: string; name?: string };
  resource: { type: string; id?: string; label?: string };
  sessionId?: string;
  details: Record<string, unknown>;
  metadata: { ipAddress?: string; userAgent?: string };
  timestamp: string;
}

interface AuditSummary {
  total: number;
  last24h: number;
  last7d: number;
  destructive7d: number;
  uniqueActors7d: number;
  topResources: { type: string; count: number }[];
  distinctActions: string[];
  distinctResources: string[];
}

interface DiffEntry {
  before: unknown;
  after: unknown;
}

/* ── Helpers ──────────────────────────────────── */

const CATEGORY_TABS = [
  { id: "", label: "All Events" },
  { id: "security", label: "Security & Roles" },
  { id: "finance", label: "Finance" },
  { id: "people", label: "People" },
  { id: "comms", label: "Comms" },
  { id: "programs", label: "Programs" },
  { id: "moderation", label: "Moderation" },
] as const;

function getActionStyle(action: string): string {
  const lower = action.toLowerCase();
  if (lower.includes("deleted") || lower.includes("revoked") || lower.includes("refunded") || lower.includes("reversed") || lower.includes("rejected")) {
    return "border-[#F02B42]/45 bg-[#F02B42]/15 text-[#FF8A96]";
  }
  if (lower.includes("created") || lower.includes("assigned") || lower.includes("approved") || lower.includes("recorded")) {
    return "border-[#3EA898]/45 bg-[#3EA898]/15 text-[#7DE2D1]";
  }
  if (lower.includes("activated") || lower.includes("verified") || lower.includes("published")) {
    return "border-[#84CC3D]/45 bg-[#84CC3D]/15 text-[#84CC3D]";
  }
  if (lower.includes("updated") || lower.includes("toggled")) {
    return "border-[#8E74D1]/45 bg-[#8E74D1]/15 text-[#C4B5FD]";
  }
  if (lower.includes("changed") || lower.includes("resent") || lower.includes("reminder") || lower.includes("dispatched")) {
    return "border-[#E0B434]/45 bg-[#E0B434]/15 text-[#F6D570]";
  }
  return "border-white/15 bg-white/[0.06] text-white/75";
}

function formatAction(action: string): string {
  return action.replace(/[.:]/g, " · ").replace(/_/g, " ");
}

function formatTimestamp(ts: string): { date: string; time: string } {
  const d = new Date(ts);
  return {
    date: d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }),
    time: d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
  };
}

function formatDetailKey(key: string): string {
  return key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function stringifyVal(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function extractDiffs(details: Record<string, unknown>): [string, DiffEntry][] {
  const out: [string, DiffEntry][] = [];
  const changes = details.changes;
  if (changes && typeof changes === "object" && !Array.isArray(changes)) {
    for (const [k, v] of Object.entries(changes as Record<string, unknown>)) {
      if (v && typeof v === "object" && ("before" in v || "after" in v)) {
        const entry = v as DiffEntry;
        out.push([k, entry]);
      }
    }
    return out;
  }
  if (
    details.old &&
    details.new &&
    typeof details.old === "object" &&
    typeof details.new === "object"
  ) {
    const oldMap = details.old as Record<string, unknown>;
    const newMap = details.new as Record<string, unknown>;
    const keys = Array.from(new Set([...Object.keys(oldMap), ...Object.keys(newMap)]));
    for (const k of keys) {
      if (JSON.stringify(oldMap[k]) !== JSON.stringify(newMap[k])) {
        out.push([k, { before: oldMap[k], after: newMap[k] }]);
      }
    }
  }
  return out;
}

const LIMIT = 25;

/* ── Component ────────────────────────────────── */

function AuditLogsPage() {
  const { getAccessToken } = useAuth();
  const { showHelp, openHelp, closeHelp } = useToolHelp("admin-audit-logs");

  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [summary, setSummary] = useState<AuditSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [page, setPage] = useState(1);

  const [category, setCategory] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [resourceTypeFilter, setResourceTypeFilter] = useState("");
  const [actorEmailFilter, setActorEmailFilter] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const [expandedId, setExpandedId] = useState<string | null>(null);

  const fetchSummary = useCallback(async () => {
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/audit-logs/summary"), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) return;
      setSummary((await res.json()) as AuditSummary);
    } catch {
      // summary is supplementary
    }
  }, [getAccessToken]);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getAccessToken();
      const skip = (page - 1) * LIMIT;
      const params = new URLSearchParams({
        limit: String(LIMIT),
        skip: String(skip),
      });
      if (category) params.set("category", category);
      if (actionFilter) params.set("action", actionFilter);
      if (resourceTypeFilter) params.set("resource_type", resourceTypeFilter);
      if (actorEmailFilter) params.set("actor_email", actorEmailFilter);
      if (searchQuery) params.set("search", searchQuery);
      if (fromDate) params.set("from_date", fromDate);
      if (toDate) params.set("to_date", toDate);

      const res = await fetch(getApiUrl(`/api/v1/audit-logs/?${params}`), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) await throwApiError(res, "load audit logs");
      const headerTotal = Number(res.headers.get("X-Total-Count"));
      const data = (await res.json()) as AuditLogEntry[];
      setLogs(data);
      setTotalCount(Number.isFinite(headerTotal) && headerTotal >= 0 ? headerTotal : skip + data.length);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to load audit logs"));
    } finally {
      setLoading(false);
    }
  }, [getAccessToken, page, category, actionFilter, resourceTypeFilter, actorEmailFilter, searchQuery, fromDate, toDate]);

  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs]);

  useEffect(() => {
    void fetchSummary();
  }, [fetchSummary]);

  const actionOptions = useMemo(() => {
    const dynamic = [
      ...(summary?.distinctActions || []),
      ...logs.map((entry) => entry.action).filter(Boolean),
    ];
    return ["", ...Array.from(new Set(dynamic)).sort((a, b) => a.localeCompare(b))];
  }, [summary, logs]);

  const resourceTypeOptions = useMemo(() => {
    const dynamic = [
      ...(summary?.distinctResources || []),
      ...logs.map((entry) => entry.resource?.type).filter(Boolean),
    ];
    return ["", ...Array.from(new Set(dynamic)).sort((a, b) => a.localeCompare(b))];
  }, [summary, logs]);

  const buildFilterParams = (extra?: Record<string, string>) => {
    const params = new URLSearchParams(extra);
    if (category) params.set("category", category);
    if (actionFilter) params.set("action", actionFilter);
    if (resourceTypeFilter) params.set("resource_type", resourceTypeFilter);
    if (actorEmailFilter) params.set("actor_email", actorEmailFilter);
    if (searchQuery) params.set("search", searchQuery);
    if (fromDate) params.set("from_date", fromDate);
    if (toDate) params.set("to_date", toDate);
    return params;
  };

  const exportCSV = () => {
    const headers = ["Timestamp", "Actor Name", "Actor Email", "Action", "Resource Type", "Target", "IP Address", "Details"];
    const rows = logs.map((l) => [
      new Date(l.timestamp).toISOString(),
      l.actor.name ?? "",
      l.actor.email,
      l.action,
      l.resource.type,
      l.resource.label ?? l.resource.id ?? "",
      l.metadata?.ipAddress ?? "",
      JSON.stringify(l.details),
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportPDF = async () => {
    setExportingPdf(true);
    try {
      const token = await getAccessToken();
      const params = buildFilterParams({ limit: "1000" });

      const res = await fetch(getApiUrl(`/api/v1/audit-logs/export/pdf?${params}`), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) await throwApiError(res, "export audit logs PDF");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `audit-logs-${new Date().toISOString().slice(0, 10)}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Audit logs PDF exported");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to export audit logs PDF"));
    } finally {
      setExportingPdf(false);
    }
  };

  const clearFilters = () => {
    setCategory("");
    setActionFilter("");
    setResourceTypeFilter("");
    setActorEmailFilter("");
    setSearchInput("");
    setSearchQuery("");
    setFromDate("");
    setToDate("");
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / LIMIT));
  const hasActiveFilters = Boolean(
    category || actionFilter || resourceTypeFilter || actorEmailFilter || searchQuery || fromDate || toDate,
  );

  return (
    <div className="space-y-6">
      <ToolHelpModal toolId="admin-audit-logs" isOpen={showHelp} onClose={closeHelp} />

      <AdminPageHeader
        kicker="IESAUI® · SECURITY & COMPLIANCE"
        title="Audit Logs."
        subtitle="Record of admin actions, before-and-after changes, and affected items."
        action={
          <div className="flex flex-wrap items-center gap-[6px]">
            <button
              type="button"
              onClick={() => {
                void fetchLogs();
                void fetchSummary();
              }}
              disabled={loading}
              className={`${TACTILE_SNOW} nd-tactile-join-left inline-flex items-center gap-1.5 px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-45 cursor-pointer`}
            >
              {loading ? (
                <GearSpinner size={12} tone="dark" label="Refreshing" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              <span>Refresh</span>
            </button>
            <PermissionGate permission="audit:export">
              <button
                type="button"
                onClick={exportCSV}
                className={`${TACTILE_GHOST} nd-tactile-join-mid inline-flex items-center gap-1.5 px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
              >
                <Download className="h-3.5 w-3.5" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() => void exportPDF()}
                disabled={exportingPdf}
                className={`${TACTILE_GHOST} nd-tactile-join-mid inline-flex items-center gap-1.5 px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-45 cursor-pointer`}
              >
                {exportingPdf ? (
                  <GearSpinner size={12} tone="light" label="Exporting PDF" />
                ) : (
                  <FileText className="h-3.5 w-3.5" />
                )}
                <span>{exportingPdf ? "Exporting..." : "PDF"}</span>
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
            label: "Total Logged",
            value: summary ? summary.total.toLocaleString() : String(totalCount),
            sublabel: hasActiveFilters ? `${totalCount.toLocaleString()} matching filter` : "Activity record",
            accentColor: "#8E74D1",
          },
          {
            label: "Last 24 Hours",
            value: summary ? summary.last24h.toLocaleString() : "—",
            sublabel: summary ? `${summary.last7d.toLocaleString()} in past 7 days` : "Loading chart",
            accentColor: "#84CC3D",
          },
          {
            label: "Active Actors (7d)",
            value: summary ? String(summary.uniqueActors7d) : "—",
            sublabel: "Distinct admins & staff",
            accentColor: "#3EA898",
          },
          {
            label: "High-Impact (7d)",
            value: summary ? String(summary.destructive7d) : "—",
            sublabel: "Deletes, revokes, refunds",
            accentColor: "#F02B42",
          },
        ]}
      />

      {/* Category Filter Rail */}
      <div
        className="flex items-center gap-1.5 overflow-x-auto minimal-scroll bg-[#121215] border border-white/[0.1] p-2"
      >
        {CATEGORY_TABS.map((tab) => {
          const active = category === tab.id;
          return (
            <button
              key={tab.id || "all"}
              type="button"
              onClick={() => {
                setCategory(tab.id);
                setResourceTypeFilter("");
                setPage(1);
              }}
              className={`shrink-0 px-3.5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                active
                  ? "bg-white text-[#070707] border border-white"
                  : "bg-[#0B0B0E] text-white/60 border border-white/10 hover:text-white hover:border-white/30"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Filter Panel */}
      <div className={`${ADMIN_PANEL} space-y-4`}>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <div>
            <label htmlFor="audit-search" className={ADMIN_LABEL}>
              Search Actor, Action, Target or Reference
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="h-3.5 w-3.5 text-white/40 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="audit-search"
                  type="text"
                  placeholder="Email, title, reference, action..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      setSearchQuery(searchInput.trim());
                      setPage(1);
                    }
                  }}
                  className={`${ADMIN_INPUT} !pl-9`}
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery(searchInput.trim());
                  setPage(1);
                }}
                className="px-4 bg-white text-[#070707] font-mono text-[10px] font-bold uppercase tracking-[0.1em] hover:bg-[#84CC3D] transition-colors cursor-pointer"
              >
                Go
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="audit-resource-type" className={ADMIN_LABEL}>
              Resource Type
            </label>
            <select
              id="audit-resource-type"
              value={resourceTypeFilter}
              onChange={(e) => {
                setResourceTypeFilter(e.target.value);
                setPage(1);
              }}
              className={ADMIN_SELECT}
            >
              {resourceTypeOptions.map((t) => (
                <option key={t} value={t}>
                  {t || "All resource types"}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="audit-action-type" className={ADMIN_LABEL}>
              Action
            </label>
            <select
              id="audit-action-type"
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
              }}
              className={ADMIN_SELECT}
            >
              {actionOptions.map((a) => (
                <option key={a} value={a}>
                  {a ? formatAction(a) : "All actions"}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 items-end">
          <div>
            <label htmlFor="audit-actor" className={ADMIN_LABEL}>
              Actor Email (exact/partial)
            </label>
            <input
              id="audit-actor"
              type="text"
              placeholder="e.g. president@..."
              value={actorEmailFilter}
              onChange={(e) => {
                setActorEmailFilter(e.target.value);
                setPage(1);
              }}
              className={ADMIN_INPUT}
            />
          </div>
          <div>
            <label htmlFor="audit-from-date" className={ADMIN_LABEL}>
              From Date
            </label>
            <input
              id="audit-from-date"
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
              className={`${ADMIN_INPUT} [color-scheme:dark]`}
            />
          </div>
          <div>
            <label htmlFor="audit-to-date" className={ADMIN_LABEL}>
              To Date
            </label>
            <input
              id="audit-to-date"
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
              className={`${ADMIN_INPUT} [color-scheme:dark]`}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          {summary && summary.topResources.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-white/45">
              <span className="uppercase tracking-[0.12em]">7d Top:</span>
              {summary.topResources.map((tr) => (
                <button
                  key={tr.type}
                  type="button"
                  onClick={() => {
                    setResourceTypeFilter(tr.type);
                    setCategory("");
                    setPage(1);
                  }}
                  className="px-2 py-0.5 bg-[#0B0B0E] border border-white/10 hover:border-[#84CC3D] text-white/70 hover:text-white transition-colors cursor-pointer"
                >
                  {tr.type} ({tr.count})
                </button>
              ))}
            </div>
          ) : (
            <span />
          )}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#FF8A96] hover:text-white transition-colors cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              <span>Clear filters</span>
            </button>
          )}
        </div>
      </div>

      {/* Audit Table */}
      <div className="bg-[#121215] border border-white/[0.1] overflow-hidden">
        {loading ? (
          <div className="py-24 flex flex-col items-center justify-center gap-3">
            <GearSpinner size={32} tone="light" label="Loading audit logs" />
            <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/50">
              Loading audit trail...
            </p>
          </div>
        ) : logs.length === 0 ? (
          <div className="py-20 text-center space-y-2">
            <Lock className="h-8 w-8 text-white/25 mx-auto" />
            <p className="font-display font-medium text-lg text-white">No logs found</p>
            <p className="text-sm text-white/45">Try adjusting your filters or date range.</p>
          </div>
        ) : (
          <div className="overflow-x-auto minimal-scroll">
            <table className="w-full min-w-[820px] text-sm">
              <thead>
                <tr className="border-b border-white/15 bg-[#0B0B0E]">
                  <th className="px-5 py-3.5 text-left font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">
                    Timestamp
                  </th>
                  <th className="px-5 py-3.5 text-left font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">
                    Actor
                  </th>
                  <th className="px-5 py-3.5 text-left font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">
                    Action
                  </th>
                  <th className="px-5 py-3.5 text-left font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">
                    Target
                  </th>
                  <th className="px-5 py-3.5 text-right font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">
                    Inspect
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.07]">
                {logs.map((log) => {
                  const { date, time } = formatTimestamp(log.timestamp);
                  const isExpanded = expandedId === log.id;
                  const diffs = extractDiffs(log.details);
                  const targetDisplay =
                    log.resource.label ||
                    (typeof log.details?.title === "string" ? log.details.title : "") ||
                    (typeof log.details?.name === "string" ? log.details.name : "") ||
                    (typeof log.details?.targetEmail === "string" ? log.details.targetEmail : "") ||
                    log.resource.id ||
                    "—";
                  return (
                    <React.Fragment key={log.id}>
                      <tr
                        onClick={() => setExpandedId(isExpanded ? null : log.id)}
                        className={`cursor-pointer transition-colors ${
                          isExpanded ? "bg-[#1A1A22]" : "hover:bg-[#191920]"
                        }`}
                      >
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <p className="font-mono text-xs font-medium text-white">{date}</p>
                          <p className="font-mono text-[10px] text-white/45">{time}</p>
                        </td>
                        <td className="px-5 py-3.5 max-w-[220px]">
                          {log.actor.name && (
                            <p className="text-xs font-medium text-white truncate">{log.actor.name}</p>
                          )}
                          <p className={`text-xs truncate ${log.actor.name ? "text-white/55 font-mono text-[10px]" : "text-white"}`}>
                            {log.actor.email}
                          </p>
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 border font-mono text-[9.5px] font-bold uppercase tracking-[0.08em] ${getActionStyle(log.action)}`}
                          >
                            {formatAction(log.action)}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 max-w-[220px]">
                          <p className="font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-white/55">
                            {log.resource.type}
                          </p>
                          <p className="text-xs text-white/90 truncate" title={targetDisplay}>
                            {targetDisplay}
                          </p>
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-white/55">
                            {diffs.length > 0 && (
                              <span className="px-1.5 py-0.5 bg-[#8E74D1]/20 border border-[#8E74D1]/40 text-[#C4B5FD] text-[9px] font-bold">
                                {diffs.length} DIFF
                              </span>
                            )}
                            <ChevronDown
                              className={`h-3.5 w-3.5 transition-transform ${
                                isExpanded ? "rotate-180 text-[#84CC3D]" : ""
                              }`}
                            />
                          </span>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-[#0B0B0E]">
                          <td colSpan={5} className="p-5 space-y-4">
                            {diffs.length > 0 && (
                              <div className="bg-[#121215] border border-[#8E74D1]/35 p-4 space-y-2.5">
                                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#C4B5FD]">
                                  Field Changes (Before → After)
                                </p>
                                <div className="divide-y divide-white/[0.08]">
                                  {diffs.map(([field, diff]) => (
                                    <div
                                      key={field}
                                      className="py-2 grid grid-cols-1 md:grid-cols-[180px_1fr_auto_1fr] gap-2 items-start text-xs"
                                    >
                                      <span className="font-mono text-[10px] uppercase text-white/55">
                                        {formatDetailKey(field)}
                                      </span>
                                      <div className="bg-[#F02B42]/10 border border-[#F02B42]/25 px-2.5 py-1 text-[#FF8A96] font-mono text-[10.5px] break-words">
                                        {stringifyVal(diff.before)}
                                      </div>
                                      <ArrowRight className="hidden md:block h-3.5 w-3.5 text-white/35 mt-1.5" />
                                      <div className="bg-[#3EA898]/10 border border-[#3EA898]/25 px-2.5 py-1 text-[#7DE2D1] font-mono text-[10.5px] break-words">
                                        {stringifyVal(diff.after)}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                              <div className="bg-[#121215] border border-white/12 p-4 space-y-2">
                                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#84CC3D]">
                                  Context &amp; Details
                                </p>
                                {Object.keys(log.details).filter((k) => k !== "changes" && k !== "old" && k !== "new").length === 0 ? (
                                  <p className="text-white/45">No extra context recorded.</p>
                                ) : (
                                  <dl className="space-y-2">
                                    {Object.entries(log.details)
                                      .filter(([k]) => k !== "changes" && k !== "old" && k !== "new")
                                      .map(([k, v]) => (
                                        <div key={k} className="space-y-0.5">
                                          <dt className="font-mono text-[9.5px] uppercase text-white/45">
                                            {formatDetailKey(k)}
                                          </dt>
                                          <dd className="text-white/85 break-words font-mono text-[10.5px]">
                                            {stringifyVal(v)}
                                          </dd>
                                        </div>
                                      ))}
                                  </dl>
                                )}
                              </div>

                              <div className="bg-[#121215] border border-white/12 p-4 space-y-2">
                                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#3EA898]">
                                  Request Metadata
                                </p>
                                <dl className="space-y-2">
                                  <div>
                                    <dt className="font-mono text-[9.5px] uppercase text-white/45">
                                      IP Address
                                    </dt>
                                    <dd className="font-mono text-white/85">
                                      {log.metadata.ipAddress ?? "Not recorded"}
                                    </dd>
                                  </div>
                                  <div>
                                    <dt className="font-mono text-[9.5px] uppercase text-white/45">
                                      User Agent
                                    </dt>
                                    <dd className="text-white/70 break-all">
                                      {log.metadata.userAgent ?? "Not recorded"}
                                    </dd>
                                  </div>
                                </dl>
                              </div>

                              <div className="bg-[#121215] border border-white/12 p-4 space-y-3">
                                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#8E74D1]">
                                  References &amp; Pivots
                                </p>
                                <dl className="space-y-2 font-mono text-[10.5px]">
                                  <div>
                                    <dt className="text-[9.5px] uppercase text-white/45">Log ID</dt>
                                    <dd className="text-white/80 truncate">{log.id}</dd>
                                  </div>
                                  <div>
                                    <dt className="text-[9.5px] uppercase text-white/45">Resource ID</dt>
                                    <dd className="text-white/80 truncate">{log.resource.id ?? "—"}</dd>
                                  </div>
                                  <div>
                                    <dt className="text-[9.5px] uppercase text-white/45">Session</dt>
                                    <dd className="text-white/80 truncate">{log.sessionId ?? "—"}</dd>
                                  </div>
                                </dl>
                                <div className="flex flex-wrap gap-2 pt-1">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setActorEmailFilter(log.actor.email);
                                      setPage(1);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#0B0B0E] border border-white/15 hover:border-[#84CC3D] font-mono text-[9.5px] uppercase text-white/80 hover:text-white cursor-pointer"
                                  >
                                    <Filter className="h-3 w-3" />
                                    <span>Actor</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setResourceTypeFilter(log.resource.type);
                                      setCategory("");
                                      setPage(1);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#0B0B0E] border border-white/15 hover:border-[#3EA898] font-mono text-[9.5px] uppercase text-white/80 hover:text-white cursor-pointer"
                                  >
                                    <Filter className="h-3 w-3" />
                                    <span>{log.resource.type}</span>
                                  </button>
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Accurate Pagination */}
      {!loading && totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-white/50 tabular-nums">
            Showing {(page - 1) * LIMIT + 1}–{Math.min(page * LIMIT, totalCount)} of {totalCount.toLocaleString()}
          </p>
          <Pagination page={page} totalPages={totalPages} onPage={setPage} variant="dark" />
        </div>
      )}
    </div>
  );
}

export default withAuth(AuditLogsPage, {
  anyPermission: ["audit:view", "audit:export"],
});
