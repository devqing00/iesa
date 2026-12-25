"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Check,
  Download,
  ExternalLink,
  FileSpreadsheet,
  MapPin,
  Pencil,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { withAuth } from "@/lib/withAuth";
import { getApiUrl } from "@/lib/api/client";
import { getErrorMessage, throwApiError } from "@/lib/adminApiError";
import {
  APPLICATION_METHODS,
  NIGERIAN_STATES,
  PLACEMENT_SPECIALIZATIONS,
  PROGRAM_TYPES,
  STIPEND_BANDS,
  type PlacementEntry,
  type PlacementStatus,
  type ProgramType,
} from "@/lib/api/placements";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import {
  ADMIN_INPUT,
  ADMIN_LABEL,
  ADMIN_PANEL,
  ADMIN_SELECT,
  AdminConfirmModal,
  AdminModal,
} from "@/components/admin/AdminModal";
import { GearSpinner } from "@/components/ui/GearSpinner";
import {
  TACTILE_CRIMSON,
  TACTILE_GHOST,
  TACTILE_LIME,
  TACTILE_SNOW,
} from "@/components/student/StudentPrimitives";

type StatusTab = "pending" | "approved" | "rejected" | "all";

interface AdminCounts {
  pending: number;
  approved: number;
  rejected: number;
}

interface CsvImportResult {
  imported: number;
  skipped: number;
  errors: string[];
}

const STATUS_BADGE: Record<PlacementStatus, { label: string; cls: string }> = {
  pending: {
    label: "Pending",
    cls: "border-[#E0B434]/40 bg-[#E0B434]/12 text-[#E0B434]",
  },
  approved: {
    label: "Approved",
    cls: "border-[#84CC3D]/40 bg-[#84CC3D]/12 text-[#84CC3D]",
  },
  rejected: {
    label: "Rejected",
    cls: "border-[#F02B42]/40 bg-[#F02B42]/12 text-[#F02B42]",
  },
};

const PROGRAM_BADGE: Record<string, string> = {
  "IT 400L": "bg-[#F02B42] text-white",
  "SIWES 300L": "bg-[#3EA898] text-[#070707]",
  "SWEP 200L": "bg-[#E0B434] text-[#070707]",
};

const COMPANY_SUFFIXES = [
  "nigeria",
  "nig",
  "plc",
  "ltd",
  "limited",
  "inc",
  "incorporated",
  "corp",
  "corporation",
  "group",
  "holdings",
  "company",
  "co",
  "west africa",
];

function previewCompanyKey(name: string): string {
  let clean = (name || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ");
  clean = clean.replace(/\s+/g, " ").trim();
  const suffixRe = new RegExp(`\\b(?:${COMPANY_SUFFIXES.join("|")})\\b$`, "i");
  let prev = "";
  while (clean && clean !== prev) {
    prev = clean;
    clean = clean.replace(suffixRe, "").trim();
  }
  return clean;
}

const SAMPLE_CSV = [
  "companyName,state,area,specialization,programType,roleTitle,sessionCompleted,applicationMethod,applicationWindow,stipendBand,tips,shareContact,contactName,contactInfo",
  '"Nestlé Nigeria PLC","Ogun","Agbara","FMCG & Consumer Goods","IT 400L","Production Intern","2024/2025","Company Portal","Aug – Oct","₦50k – ₦100k / mo","Apply early through the careers page and follow up with your departmental letter.","no","",""',
  '"Fan Milk PLC","Oyo","Eleyele, Ibadan","Manufacturing & Production","SIWES 300L","Quality Control Intern","2024/2025","Departmental Letter","Jun – Jul","₦10k – ₦30k / mo","Submit your SIWES letter in person at the HR gate early in the morning.","no","",""',
].join("\n");

function AdminPlacementsPage() {
  const { getAccessToken } = useAuth();

  const [tab, setTab] = useState<StatusTab>("pending");
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<PlacementEntry[]>([]);
  const [counts, setCounts] = useState<AdminCounts>({
    pending: 0,
    approved: 0,
    rejected: 0,
  });
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Edit modal state
  const [editing, setEditing] = useState<PlacementEntry | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editForm, setEditForm] = useState({
    companyName: "",
    state: "Lagos",
    area: "",
    specialization: "Manufacturing & Production",
    programType: "IT 400L" as ProgramType,
    roleTitle: "",
    sessionCompleted: "2024/2025",
    applicationMethod: "",
    applicationWindow: "",
    stipendBand: "",
    tips: "",
    shareContact: false,
    contactName: "",
    contactInfo: "",
    status: "pending" as PlacementStatus,
    adminNote: "",
  });

  // Delete modal
  const [deleteTarget, setDeleteTarget] = useState<PlacementEntry | null>(null);
  const [deleting, setDeleting] = useState(false);

  // CSV Import modal
  const [importOpen, setImportOpen] = useState(false);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<CsvImportResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // CSV Export state
  const [exporting, setExporting] = useState(false);

  const loadPlacements = useCallback(
    async (activeTab: StatusTab, q: string) => {
      setLoading(true);
      try {
        const token = await getAccessToken();
        if (!token) return;
        const params = new URLSearchParams();
        params.set("status", activeTab);
        if (q.trim()) params.set("q", q.trim());

        const res = await fetch(getApiUrl(`/api/v1/placements/admin/all?${params.toString()}`), {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        if (!res.ok) await throwApiError(res, "load placement submissions");
        const data = await res.json();
        setItems(Array.isArray(data.items) ? data.items : []);
        if (data.counts) {
          setCounts({
            pending: Number(data.counts.pending || 0),
            approved: Number(data.counts.approved || 0),
            rejected: Number(data.counts.rejected || 0),
          });
        }
      } catch (err) {
        toast.error(getErrorMessage(err, "Could not load placements"));
      } finally {
        setLoading(false);
      }
    },
    [getAccessToken],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadPlacements(tab, search);
    }, 180);
    return () => clearTimeout(timer);
  }, [tab, search, loadPlacements]);

  const totalCount = counts.pending + counts.approved + counts.rejected;

  const openEdit = (entry: PlacementEntry) => {
    setEditing(entry);
    setEditForm({
      companyName: entry.companyName || "",
      state: entry.state || "Lagos",
      area: entry.area || "",
      specialization: entry.specialization || "Other",
      programType: entry.programType || "IT 400L",
      roleTitle: entry.roleTitle || "",
      sessionCompleted: entry.sessionCompleted || "2024/2025",
      applicationMethod: entry.applicationMethod || "",
      applicationWindow: entry.applicationWindow || "",
      stipendBand: entry.stipendBand || "",
      tips: entry.tips || "",
      shareContact: Boolean(entry.shareContact),
      contactName: entry.contactName || "",
      contactInfo: entry.contactInfo || "",
      status: entry.status || "pending",
      adminNote: entry.adminNote || "",
    });
  };

  const handleQuickStatus = async (entry: PlacementEntry, nextStatus: PlacementStatus) => {
    setBusyId(entry.id);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl(`/api/v1/placements/admin/${entry.id}`), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) await throwApiError(res, `${nextStatus} placement`);
      toast.success(
        nextStatus === "approved"
          ? `${entry.companyName} is now live in the directory.`
          : nextStatus === "rejected"
            ? `Rejected ${entry.companyName}.`
            : `Updated ${entry.companyName}.`,
      );
      await loadPlacements(tab, search);
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not update status"));
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    if (!editForm.companyName.trim()) {
      toast.error("Company name is required.");
      return;
    }
    setSavingEdit(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl(`/api/v1/placements/admin/${editing.id}`), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ...editForm,
          companyName: editForm.companyName.trim(),
          area: editForm.area.trim(),
          roleTitle: editForm.roleTitle.trim(),
          sessionCompleted: editForm.sessionCompleted.trim(),
          applicationWindow: editForm.applicationWindow.trim(),
          tips: editForm.tips.trim(),
          contactName: editForm.shareContact ? editForm.contactName.trim() : "",
          contactInfo: editForm.shareContact ? editForm.contactInfo.trim() : "",
          adminNote: editForm.adminNote.trim(),
        }),
      });
      if (!res.ok) await throwApiError(res, "save placement changes");
      toast.success("Placement updated.");
      setEditing(null);
      await loadPlacements(tab, search);
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not save changes"));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl(`/api/v1/placements/admin/${deleteTarget.id}`), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "delete placement");
      toast.success("Placement entry removed.");
      setDeleteTarget(null);
      await loadPlacements(tab, search);
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not delete entry"));
    } finally {
      setDeleting(false);
    }
  };

  const handleDownloadSample = () => {
    const blob = new Blob([SAMPLE_CSV], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "iesaui-it-placements-sample.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl(`/api/v1/placements/admin/export-csv?status=${tab}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "export placements CSV");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `iesaui-it-placements-${tab}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success("CSV exported.");
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not export CSV"));
    } finally {
      setExporting(false);
    }
  };

  const handleImportCsv = async () => {
    if (!csvFile) {
      toast.error("Choose a .csv file first.");
      return;
    }
    setImporting(true);
    setImportResult(null);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const formData = new FormData();
      formData.append("file", csvFile);
      const res = await fetch(getApiUrl("/api/v1/placements/admin/import-csv"), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      if (!res.ok) await throwApiError(res, "import CSV file");
      const result: CsvImportResult = await res.json();
      setImportResult(result);
      toast.success(
        `Imported ${result.imported} row${result.imported === 1 ? "" : "s"}${result.skipped ? `, skipped ${result.skipped}` : ""}.`,
      );
      await loadPlacements(tab, search);
    } catch (err) {
      toast.error(getErrorMessage(err, "CSV import failed"));
    } finally {
      setImporting(false);
    }
  };

  const stateOptions = useMemo(() => {
    const set = new Set<string>(NIGERIAN_STATES);
    if (editForm.state) set.add(editForm.state);
    return Array.from(set);
  }, [editForm.state]);

  const specOptions = useMemo(() => {
    const set = new Set<string>(PLACEMENT_SPECIALIZATIONS);
    if (editForm.specialization) set.add(editForm.specialization);
    return Array.from(set);
  }, [editForm.specialization]);

  const normalizedPreview = useMemo(
    () => previewCompanyKey(editForm.companyName),
    [editForm.companyName],
  );

  const tabs: { key: StatusTab; label: string; count: number }[] = [
    { key: "pending", label: "Pending", count: counts.pending },
    { key: "approved", label: "Approved", count: counts.approved },
    { key: "rejected", label: "Rejected", count: counts.rejected },
    { key: "all", label: "All", count: totalCount },
  ];

  return (
    <div className="space-y-6 pb-10">
      <AdminPageHeader
        kicker="UI IPE · Placement Moderation"
        title="IT & SIWES Directory."
        subtitle="Review 300L and 400L student placement submissions, clean up duplicate company names, or bulk import records from a spreadsheet."
        action={
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setCsvFile(null);
                setImportResult(null);
                setImportOpen(true);
              }}
              className={`${TACTILE_CRIMSON} px-4 py-2.5 inline-flex items-center gap-2 text-[11px] font-mono font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              <Upload className="h-3.5 w-3.5" />
              Import CSV
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={exporting}
              className={`${TACTILE_SNOW} px-4 py-2.5 inline-flex items-center gap-2 text-[11px] font-mono font-bold uppercase tracking-[0.12em] cursor-pointer disabled:opacity-60`}
            >
              <Download className="h-3.5 w-3.5" />
              {exporting ? "Exporting..." : "Export CSV"}
            </button>
            <Link
              href="/placements"
              target="_blank"
              rel="noopener noreferrer"
              className={`${TACTILE_GHOST} px-4 py-2.5 inline-flex items-center gap-2 text-[11px] font-mono font-bold uppercase tracking-[0.12em]`}
            >
              View Public
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>
        }
        metrics={[
          {
            label: "Pending Review",
            value: String(counts.pending),
            sublabel: "Awaiting moderation",
            accentColor: "#E0B434",
            delta: counts.pending > 0 ? "ACTION NEEDED" : "CLEAR",
            deltaAccent: counts.pending > 0,
          },
          {
            label: "Approved Live",
            value: String(counts.approved),
            sublabel: "Visible to 300L & 400L",
            accentColor: "#84CC3D",
          },
          {
            label: "Rejected",
            value: String(counts.rejected),
            sublabel: "Hidden from directory",
            accentColor: "#F02B42",
          },
          {
            label: "Total Records",
            value: String(totalCount),
            sublabel: "Forms & CSV imports",
            accentColor: "#3EA898",
          },
        ]}
      />

      {/* Filter & Search Bar */}
      <section className={ADMIN_PANEL}>
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {tabs.map((t) => {
              const active = tab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTab(t.key)}
                  className={`px-3.5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.14em] border transition-colors cursor-pointer inline-flex items-center gap-2 ${
                    active
                      ? "bg-white text-[#070707] border-white"
                      : "bg-[#0B0B0E] text-white/65 border-white/15 hover:border-white/40 hover:text-white"
                  }`}
                >
                  <span>{t.label}</span>
                  <span
                    className={`px-1.5 py-0.5 text-[9.5px] ${
                      active ? "bg-[#070707] text-white" : "bg-white/10 text-white/75"
                    }`}
                  >
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full lg:w-80">
            <Search className="h-4 w-4 text-white/40 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search company, state, student..."
              className={`${ADMIN_INPUT} pl-9 pr-9`}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/45 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Listings */}
      <section className={`${ADMIN_PANEL} !p-0 overflow-hidden`}>
        {loading ? (
          <div className="min-h-[260px] flex flex-col items-center justify-center gap-3">
            <GearSpinner size={42} tone="light" accentColor="#F02B42" label="Loading placements" />
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/45">
              Loading placement records
            </span>
          </div>
        ) : items.length === 0 ? (
          <div className="min-h-[240px] flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
            <p className="font-display text-lg text-white">No placement records here</p>
            <p className="text-sm text-white/55 max-w-md">
              {search
                ? "Try clearing your search or switching to another status tab."
                : tab === "pending"
                  ? "Every submission has been reviewed. Import a spreadsheet or check the Approved tab."
                  : "Upload a CSV spreadsheet to seed companies for 300L and 400L students."}
            </p>
            {tab !== "pending" || !search ? (
              <button
                type="button"
                onClick={() => {
                  setCsvFile(null);
                  setImportResult(null);
                  setImportOpen(true);
                }}
                className={`${TACTILE_GHOST} mt-2 px-4 py-2 text-[10.5px] font-mono font-bold uppercase tracking-[0.12em] inline-flex items-center gap-2 cursor-pointer`}
              >
                <Upload className="h-3.5 w-3.5" />
                Import CSV
              </button>
            ) : null}
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-dashed border-white/15 bg-[#0D0D10] font-mono text-[10px] uppercase tracking-[0.14em] text-white/50">
                    <th className="py-3.5 px-5 font-bold">Company &amp; Role</th>
                    <th className="py-3.5 px-4 font-bold">Location</th>
                    <th className="py-3.5 px-4 font-bold">Program / Sector</th>
                    <th className="py-3.5 px-4 font-bold">Contributor</th>
                    <th className="py-3.5 px-4 font-bold">Status</th>
                    <th className="py-3.5 px-5 font-bold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.08]">
                  {items.map((entry) => {
                    const badge = STATUS_BADGE[entry.status] || STATUS_BADGE.pending;
                    const busy = busyId === entry.id;
                    return (
                      <tr key={entry.id} className="hover:bg-white/[0.025] transition-colors align-top">
                        <td className="py-4 px-5 max-w-[280px]">
                          <p className="font-display font-medium text-[15px] text-white leading-snug">
                            {entry.companyName}
                          </p>
                          <p className="font-mono text-[10px] text-white/40 mt-0.5 truncate">
                            key: {entry.companyNormalized || previewCompanyKey(entry.companyName)}
                          </p>
                          {entry.roleTitle && (
                            <p className="text-xs text-white/65 mt-1">{entry.roleTitle}</p>
                          )}
                          {entry.tips && (
                            <p className="text-xs text-white/45 mt-1 line-clamp-2">{entry.tips}</p>
                          )}
                        </td>
                        <td className="py-4 px-4 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5 text-sm text-white/85">
                            <MapPin className="h-3.5 w-3.5 text-[#3EA898] shrink-0" />
                            <span>{entry.state}</span>
                          </div>
                          {entry.area && (
                            <p className="text-xs text-white/50 mt-0.5 pl-5">{entry.area}</p>
                          )}
                          <p className="font-mono text-[10px] text-white/40 mt-1 pl-5">
                            {entry.sessionCompleted}
                          </p>
                        </td>
                        <td className="py-4 px-4">
                          <span
                            className={`inline-block px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] ${
                              PROGRAM_BADGE[entry.programType] || "bg-white/15 text-white"
                            }`}
                          >
                            {entry.programType}
                          </span>
                          <p className="text-xs text-white/65 mt-1.5">{entry.specialization}</p>
                          {entry.stipendBand && (
                            <p className="font-mono text-[10px] text-white/45 mt-0.5">{entry.stipendBand}</p>
                          )}
                        </td>
                        <td className="py-4 px-4">
                          <p className="text-xs text-white/85">{entry.submittedByName || "Member"}</p>
                          <p className="text-[11px] text-white/45 mt-0.5">
                            {entry.contributorLevel || "—"} · {entry.source === "csv" ? "CSV" : "Form"}
                          </p>
                          {entry.shareContact && entry.contactInfo && (
                            <p className="font-mono text-[10px] text-[#3EA898] mt-1 truncate max-w-[170px]">
                              Opt-in: {entry.contactInfo}
                            </p>
                          )}
                        </td>
                        <td className="py-4 px-4 whitespace-nowrap">
                          <span className={`inline-block px-2 py-0.5 border font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-4 px-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {entry.status !== "approved" && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleQuickStatus(entry, "approved")}
                                title="Approve"
                                className="h-8 px-2.5 inline-flex items-center gap-1 border border-[#84CC3D]/40 bg-[#84CC3D]/15 text-[#84CC3D] hover:bg-[#84CC3D] hover:text-[#070707] font-mono text-[10px] font-bold uppercase tracking-[0.08em] transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <Check className="h-3.5 w-3.5" />
                                Approve
                              </button>
                            )}
                            {entry.status !== "rejected" && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleQuickStatus(entry, "rejected")}
                                title="Reject"
                                className="h-8 w-8 inline-flex items-center justify-center border border-[#E0B434]/35 bg-[#E0B434]/10 text-[#E0B434] hover:bg-[#E0B434] hover:text-[#070707] transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEdit(entry)}
                              title="Edit"
                              className="h-8 w-8 inline-flex items-center justify-center border border-white/15 bg-white/[0.04] text-white/75 hover:border-white hover:text-white transition-colors cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(entry)}
                              title="Delete"
                              className="h-8 w-8 inline-flex items-center justify-center border border-[#F02B42]/35 bg-[#F02B42]/10 text-[#F02B42] hover:bg-[#F02B42] hover:text-white transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile & tablet cards */}
            <div className="lg:hidden divide-y divide-white/[0.08]">
              {items.map((entry) => {
                const badge = STATUS_BADGE[entry.status] || STATUS_BADGE.pending;
                const busy = busyId === entry.id;
                return (
                  <div key={entry.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-display font-medium text-base text-white leading-snug">
                          {entry.companyName}
                        </p>
                        <p className="text-xs text-white/55 mt-0.5">
                          {entry.area ? `${entry.area}, ` : ""}
                          {entry.state} · {entry.sessionCompleted}
                        </p>
                      </div>
                      <span className={`shrink-0 px-2 py-0.5 border font-mono text-[9px] font-bold uppercase tracking-[0.12em] ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.12em] ${
                          PROGRAM_BADGE[entry.programType] || "bg-white/15 text-white"
                        }`}
                      >
                        {entry.programType}
                      </span>
                      <span className="text-xs text-white/65">{entry.specialization}</span>
                    </div>

                    {entry.tips && (
                      <p className="text-xs text-white/55 leading-relaxed line-clamp-3">{entry.tips}</p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {entry.status !== "approved" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleQuickStatus(entry, "approved")}
                          className="h-8 px-3 inline-flex items-center gap-1.5 border border-[#84CC3D]/40 bg-[#84CC3D]/15 text-[#84CC3D] font-mono text-[10px] font-bold uppercase tracking-[0.1em] cursor-pointer disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Approve
                        </button>
                      )}
                      {entry.status !== "rejected" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleQuickStatus(entry, "rejected")}
                          className="h-8 px-3 inline-flex items-center gap-1.5 border border-[#E0B434]/35 bg-[#E0B434]/10 text-[#E0B434] font-mono text-[10px] font-bold uppercase tracking-[0.1em] cursor-pointer disabled:opacity-50"
                        >
                          <X className="h-3.5 w-3.5" />
                          Reject
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEdit(entry)}
                        className="h-8 px-3 inline-flex items-center gap-1.5 border border-white/15 bg-white/[0.04] text-white/80 font-mono text-[10px] font-bold uppercase tracking-[0.1em] cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(entry)}
                        className="h-8 px-3 inline-flex items-center gap-1.5 border border-[#F02B42]/35 bg-[#F02B42]/10 text-[#F02B42] font-mono text-[10px] font-bold uppercase tracking-[0.1em] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* Edit Modal */}
      <AdminModal
        isOpen={Boolean(editing)}
        onClose={() => setEditing(null)}
        kicker="Moderation & Deduplication"
        title={editing ? `Edit ${editing.companyName}` : "Edit Placement"}
        description="Standardize the company name so multiple student reports group under one card."
        size="lg"
        accentColor="#3EA898"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className={`${TACTILE_GHOST} px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="edit-placement-form"
              disabled={savingEdit}
              className={`${TACTILE_LIME} px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer disabled:opacity-60`}
            >
              {savingEdit ? "Saving..." : "Save Changes"}
            </button>
          </>
        }
      >
        <form id="edit-placement-form" onSubmit={handleSaveEdit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className={ADMIN_LABEL}>Company Name</label>
              <input
                type="text"
                required
                value={editForm.companyName}
                onChange={(e) => setEditForm((f) => ({ ...f, companyName: e.target.value }))}
                className={ADMIN_INPUT}
              />
              <p className="font-mono text-[10px] text-white/45 mt-1">
                Grouping key: <span className="text-[#3EA898]">{normalizedPreview || "—"}</span>
                {" "}(entries with the same key combine automatically)
              </p>
            </div>

            <div>
              <label className={ADMIN_LABEL}>State</label>
              <select
                value={editForm.state}
                onChange={(e) => setEditForm((f) => ({ ...f, state: e.target.value }))}
                className={ADMIN_SELECT}
              >
                {stateOptions.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={ADMIN_LABEL}>Area / City</label>
              <input
                type="text"
                value={editForm.area}
                onChange={(e) => setEditForm((f) => ({ ...f, area: e.target.value }))}
                placeholder="e.g. Ikeja, Agbara, Eleyele"
                className={ADMIN_INPUT}
              />
            </div>

            <div>
              <label className={ADMIN_LABEL}>Specialization / Sector</label>
              <select
                value={editForm.specialization}
                onChange={(e) => setEditForm((f) => ({ ...f, specialization: e.target.value }))}
                className={ADMIN_SELECT}
              >
                {specOptions.map((sp) => (
                  <option key={sp} value={sp}>
                    {sp}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={ADMIN_LABEL}>Program Type</label>
              <select
                value={editForm.programType}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, programType: e.target.value as ProgramType }))
                }
                className={ADMIN_SELECT}
              >
                {PROGRAM_TYPES.map((pt) => (
                  <option key={pt} value={pt}>
                    {pt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={ADMIN_LABEL}>Role / Unit</label>
              <input
                type="text"
                value={editForm.roleTitle}
                onChange={(e) => setEditForm((f) => ({ ...f, roleTitle: e.target.value }))}
                placeholder="e.g. Production Intern"
                className={ADMIN_INPUT}
              />
            </div>

            <div>
              <label className={ADMIN_LABEL}>Session Completed</label>
              <input
                type="text"
                value={editForm.sessionCompleted}
                onChange={(e) => setEditForm((f) => ({ ...f, sessionCompleted: e.target.value }))}
                placeholder="e.g. 2024/2025"
                className={ADMIN_INPUT}
              />
            </div>

            <div>
              <label className={ADMIN_LABEL}>How They Applied</label>
              <select
                value={editForm.applicationMethod}
                onChange={(e) => setEditForm((f) => ({ ...f, applicationMethod: e.target.value }))}
                className={ADMIN_SELECT}
              >
                <option value="">Not specified</option>
                {APPLICATION_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={ADMIN_LABEL}>Stipend Band</label>
              <select
                value={editForm.stipendBand}
                onChange={(e) => setEditForm((f) => ({ ...f, stipendBand: e.target.value }))}
                className={ADMIN_SELECT}
              >
                <option value="">Not specified</option>
                {STIPEND_BANDS.map((sb) => (
                  <option key={sb} value={sb}>
                    {sb}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={ADMIN_LABEL}>Typical Window</label>
              <input
                type="text"
                value={editForm.applicationWindow}
                onChange={(e) => setEditForm((f) => ({ ...f, applicationWindow: e.target.value }))}
                placeholder="e.g. Aug – Oct"
                className={ADMIN_INPUT}
              />
            </div>

            <div>
              <label className={ADMIN_LABEL}>Status</label>
              <select
                value={editForm.status}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, status: e.target.value as PlacementStatus }))
                }
                className={ADMIN_SELECT}
              >
                <option value="pending">Pending</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className={ADMIN_LABEL}>Short Review / Tips</label>
              <textarea
                rows={3}
                value={editForm.tips}
                onChange={(e) => setEditForm((f) => ({ ...f, tips: e.target.value }))}
                className={ADMIN_INPUT}
              />
            </div>

            <div className="sm:col-span-2 border-t border-dashed border-white/15 pt-4 space-y-3">
              <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={editForm.shareContact}
                  onChange={(e) => setEditForm((f) => ({ ...f, shareContact: e.target.checked }))}
                  className="h-4 w-4 accent-[#3EA898]"
                />
                <span className="text-xs text-white/80">
                  Contributor opted in to share contact details with signed-in students
                </span>
              </label>

              {editForm.shareContact && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={ADMIN_LABEL}>Contact Name</label>
                    <input
                      type="text"
                      value={editForm.contactName}
                      onChange={(e) => setEditForm((f) => ({ ...f, contactName: e.target.value }))}
                      className={ADMIN_INPUT}
                    />
                  </div>
                  <div>
                    <label className={ADMIN_LABEL}>Contact (Email / Phone / LinkedIn)</label>
                    <input
                      type="text"
                      value={editForm.contactInfo}
                      onChange={(e) => setEditForm((f) => ({ ...f, contactInfo: e.target.value }))}
                      className={ADMIN_INPUT}
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="sm:col-span-2">
              <label className={ADMIN_LABEL}>Admin Note (Optional)</label>
              <input
                type="text"
                value={editForm.adminNote}
                onChange={(e) => setEditForm((f) => ({ ...f, adminNote: e.target.value }))}
                placeholder="Reason for rejection or internal note"
                className={ADMIN_INPUT}
              />
            </div>
          </div>
        </form>
      </AdminModal>

      {/* CSV Bulk Import Modal */}
      <AdminModal
        isOpen={importOpen}
        onClose={() => setImportOpen(false)}
        kicker="Spreadsheet Upload"
        title="Bulk Import Placements (CSV)"
        description="Upload past IT and SIWES records directly into the approved directory. Duplicate entries are skipped automatically."
        size="md"
        accentColor="#F02B42"
        footer={
          <>
            <button
              type="button"
              onClick={handleDownloadSample}
              className={`${TACTILE_GHOST} px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-2 cursor-pointer`}
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Download Sample
            </button>
            <button
              type="button"
              onClick={handleImportCsv}
              disabled={!csvFile || importing}
              className={`${TACTILE_CRIMSON} px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-2 cursor-pointer disabled:opacity-50`}
            >
              <Upload className="h-3.5 w-3.5" />
              {importing ? "Importing..." : "Upload & Import"}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="bg-[#0B0B0E] border border-dashed border-white/20 p-5 text-center space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0] || null;
                setCsvFile(f);
                setImportResult(null);
              }}
            />
            <FileSpreadsheet className="h-7 w-7 text-[#F02B42] mx-auto" />
            <div className="space-y-1">
              <p className="text-sm text-white">
                {csvFile ? csvFile.name : "Select a .csv spreadsheet (up to 5 MB)"}
              </p>
              <p className="text-xs text-white/50">
                Required columns: <span className="font-mono text-white/75">companyName</span>,{" "}
                <span className="font-mono text-white/75">state</span>. Optional: area, specialization,
                programType, roleTitle, sessionCompleted, applicationMethod, applicationWindow,
                stipendBand, tips, shareContact, contactName, contactInfo.
              </p>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`${TACTILE_SNOW} px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              {csvFile ? "Choose Another File" : "Browse CSV File"}
            </button>
          </div>

          {importResult && (
            <div className="bg-[#0B0B0E] border border-white/15 p-4 space-y-2 text-sm">
              <div className="flex flex-wrap items-center gap-4 font-mono text-xs">
                <span className="text-[#84CC3D]">IMPORTED: {importResult.imported}</span>
                <span className="text-[#E0B434]">SKIPPED: {importResult.skipped}</span>
                <span className="text-[#F02B42]">ERRORS: {importResult.errors.length}</span>
              </div>
              {importResult.errors.length > 0 && (
                <ul className="max-h-32 overflow-y-auto text-xs text-white/65 space-y-1 pt-1 list-disc pl-4">
                  {importResult.errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </AdminModal>

      {/* Delete Confirmation Modal */}
      <AdminConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete placement record?"
        message={
          deleteTarget
            ? `This will permanently remove "${deleteTarget.companyName}" (${deleteTarget.state}, ${deleteTarget.programType}) from the directory.`
            : ""
        }
        confirmLabel="Delete Record"
        variant="danger"
        isLoading={deleting}
      />
    </div>
  );
}

const ProtectedAdminPlacementsPage = withAuth(AdminPlacementsPage, {
  anyPermission: ["resource:approve", "user:view_all", "team:manage", "admin:dashboard"],
});

export default function AdminPlacementsPageWrapper() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[420px] bg-[#121215] border border-white/[0.1] flex flex-col items-center justify-center gap-4">
          <GearSpinner size={48} tone="light" accentColor="#F02B42" label="Loading IT directory" />
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/45">
            Loading placement console
          </span>
        </div>
      }
    >
      <ProtectedAdminPlacementsPage />
    </Suspense>
  );
}
