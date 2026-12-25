"use client";

import React, { useState, useMemo, useId } from "react";
import {
  Mail,
  Sparkles,
  Trash2,
  Copy,
  Check,
  Plus,
  ArrowUpDown,
  Layers,
  Search,
  CheckCircle2,
  Globe,
  UserCheck,
  ClipboardPaste,
} from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/lib/api/client";
import {
  ADMIN_INPUT,
  AdminConfirmModal,
} from "@/components/admin/AdminModal";

interface RegisteredStudentInfo {
  email: string;
  name: string;
  matricNumber: string;
  level: string;
  department: string;
}

interface CustomEmailListManagerProps {
  emails: string[];
  onChange: (emails: string[]) => void;
  disabled?: boolean;
}

export const EMAIL_REGEX = /[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+/g;

export function parseAndFormatEmailBlob(raw: string): {
  uniqueEmails: string[];
  totalExtracted: number;
  duplicatesRemoved: number;
} {
  if (!raw) return { uniqueEmails: [], totalExtracted: 0, duplicatesRemoved: 0 };
  const matches = raw.match(EMAIL_REGEX) || [];
  const uniqueSet = new Set<string>();
  const uniqueEmails: string[] = [];

  for (const m of matches) {
    const cleaned = m.toLowerCase().trim();
    if (cleaned && !uniqueSet.has(cleaned)) {
      uniqueSet.add(cleaned);
      uniqueEmails.push(cleaned);
    }
  }

  return {
    uniqueEmails,
    totalExtracted: matches.length,
    duplicatesRemoved: matches.length - uniqueEmails.length,
  };
}

export function CustomEmailListManager({
  emails = [],
  onChange,
  disabled = false,
}: CustomEmailListManagerProps) {
  const pasteTextareaId = useId();
  const singleEmailInputId = useId();
  const searchFilterInputId = useId();
  const [pasteInput, setPasteInput] = useState("");
  const [singleInput, setSingleInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedDomain, setSelectedDomain] = useState<string>("all");
  const [copied, setCopied] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [registeredMap, setRegisteredMap] = useState<Record<string, RegisteredStudentInfo>>({});
  const [showPasteZone, setShowPasteZone] = useState(emails.length === 0);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const pastePreview = useMemo(() => {
    return parseAndFormatEmailBlob(pasteInput);
  }, [pasteInput]);

  const domainStats = useMemo(() => {
    const stats: Record<string, number> = {};
    for (const email of emails) {
      const parts = email.split("@");
      const domain = parts[1] || "other";
      stats[domain] = (stats[domain] || 0) + 1;
    }
    return stats;
  }, [emails]);

  const displayedEmails = useMemo(() => {
    return emails.filter((email) => {
      const matchesSearch =
        !searchQuery || email.toLowerCase().includes(searchQuery.toLowerCase().trim());
      const domain = email.split("@")[1] || "other";
      const matchesDomain = selectedDomain === "all" || domain === selectedDomain;
      return matchesSearch && matchesDomain;
    });
  }, [emails, searchQuery, selectedDomain]);

  const verifyRegisteredEmails = async (emailList: string[]) => {
    if (emailList.length === 0) return;
    setIsVerifying(true);
    try {
      const res = await apiClient.post<{
        registeredStudents?: RegisteredStudentInfo[];
      }>(
        "/api/v1/announcements/parse-custom-emails",
        { emails: emailList },
        { showErrorToast: false },
      );

      const students = res?.registeredStudents;
      if (students && Array.isArray(students)) {
        const map: Record<string, RegisteredStudentInfo> = {};
        for (const st of students) {
          map[st.email.toLowerCase()] = st;
        }
        setRegisteredMap(map);
      }
    } catch {
      // Non-blocking background verification
    } finally {
      setIsVerifying(false);
    }
  };

  const handleApplyPaste = () => {
    if (!pasteInput.trim()) {
      toast.error("Please paste or type some emails first");
      return;
    }

    const { uniqueEmails, duplicatesRemoved } = parseAndFormatEmailBlob(pasteInput);

    if (uniqueEmails.length === 0) {
      toast.error("No valid email addresses found in the pasted content");
      return;
    }

    const combinedSet = new Set(emails);
    let newlyAdded = 0;
    for (const e of uniqueEmails) {
      if (!combinedSet.has(e)) {
        combinedSet.add(e);
        newlyAdded++;
      }
    }

    const updated = Array.from(combinedSet);
    onChange(updated);
    setPasteInput("");
    setShowPasteZone(false);

    const dupMsg =
      duplicatesRemoved > 0
        ? ` (${duplicatesRemoved} duplicate${duplicatesRemoved > 1 ? "s" : ""} removed)`
        : "";
    toast.success(`Added ${newlyAdded} new email${newlyAdded === 1 ? "" : "s"}${dupMsg}`);
    void verifyRegisteredEmails(updated);
  };

  const handleAddSingle = () => {
    const trimmed = singleInput.toLowerCase().trim();
    if (!trimmed) return;

    if (!trimmed.includes("@") || !trimmed.includes(".")) {
      toast.error("Please enter a valid email address");
      return;
    }

    if (emails.includes(trimmed)) {
      toast.info("This email is already in your recipient list");
      setSingleInput("");
      return;
    }

    const next = [...emails, trimmed];
    onChange(next);
    setSingleInput("");
    toast.success(`Added ${trimmed}`);
  };

  const handleRemoveEmail = (emailToRemove: string) => {
    onChange(emails.filter((e) => e !== emailToRemove));
  };

  const handleClearConfirmed = () => {
    onChange([]);
    setRegisteredMap({});
    setShowPasteZone(true);
    setConfirmClearOpen(false);
    toast.info("Recipient list cleared");
  };

  const handleSortAZ = () => {
    onChange([...emails].sort((a, b) => a.localeCompare(b)));
    toast.success("Sorted A–Z");
  };

  const handleGroupByDomain = () => {
    onChange(
      [...emails].sort((a, b) => {
        const domainA = a.split("@")[1] || "";
        const domainB = b.split("@")[1] || "";
        if (domainA !== domainB) return domainA.localeCompare(domainB);
        return a.localeCompare(b);
      }),
    );
    toast.success("Grouped by domain");
  };

  const handleCopyCleanList = async () => {
    if (emails.length === 0) return;
    try {
      await navigator.clipboard.writeText(emails.join(", "));
      setCopied(true);
      toast.success(`Copied ${emails.length} emails to clipboard`);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Failed to copy to clipboard");
    }
  };

  const registeredCount = useMemo(() => {
    return emails.filter((e) => Boolean(registeredMap[e])).length;
  }, [emails, registeredMap]);

  return (
    <div className="space-y-3.5">
      {/* Summary Header */}
      <div className="p-4 bg-[#121215] border border-[#E0B434]/40">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="h-9 w-9 bg-[#E0B434]/15 border border-[#E0B434]/45 text-[#E0B434] flex items-center justify-center shrink-0">
              <Mail className="h-4 w-4" />
            </div>
            <div>
              <h4 className="font-mono text-[11px] font-bold text-white uppercase tracking-[0.14em] flex items-center gap-2 flex-wrap">
                <span>Custom Recipient List</span>
                {emails.length > 0 && (
                  <span className="px-2 py-0.5 text-[10px] bg-white text-[#070707] tabular-nums">
                    {emails.length}
                  </span>
                )}
              </h4>
              <p className="text-xs text-white/55 mt-0.5">
                Paste messy text, spreadsheet columns, or comma-separated emails. Duplicates are stripped automatically.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <button
              type="button"
              onClick={() => setShowPasteZone((v) => !v)}
              className="px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] border border-white/15 bg-[#0B0B0E] text-white/85 hover:border-[#E0B434] hover:text-white transition-colors inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ClipboardPaste className="h-3.5 w-3.5 text-[#E0B434]" />
              <span>{showPasteZone ? "Hide Paste Box" : "Paste / Import"}</span>
            </button>

            {emails.length > 0 && (
              <button
                type="button"
                onClick={handleCopyCleanList}
                className="px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] border border-white/15 bg-[#0B0B0E] text-white/85 hover:border-[#84CC3D] hover:text-white transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                title="Copy clean formatted list"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-[#84CC3D]" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-white/60" />
                )}
                <span>{copied ? "Copied" : "Copy List"}</span>
              </button>
            )}
          </div>
        </div>

        {emails.length > 0 && (
          <div className="mt-3 pt-3 border-t border-dashed border-white/12 flex flex-wrap items-center justify-between text-xs gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 text-[#84CC3D] font-medium">
                <UserCheck className="h-3.5 w-3.5" />
                {registeredCount > 0 ? (
                  <span>
                    <strong className="tabular-nums">{registeredCount}</strong> registered student
                    {registeredCount === 1 ? "" : "s"} recognized
                  </span>
                ) : (
                  <span className="text-white/55">No matched student profiles yet</span>
                )}
              </span>
              <span className="text-white/25">·</span>
              <span className="text-white/55 tabular-nums">
                {emails.length - registeredCount} external recipient
                {emails.length - registeredCount === 1 ? "" : "s"}
              </span>
            </div>
            {isVerifying && (
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#3EA898] animate-pulse">
                Verifying profiles...
              </span>
            )}
          </div>
        )}
      </div>

      {/* Paste Box */}
      {showPasteZone && (
        <div className="p-4 bg-[#0B0B0E] border border-white/15 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <label
              htmlFor={pasteTextareaId}
              className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/70 inline-flex items-center gap-1.5"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#E0B434]" />
              <span>Smart Paste Box</span>
            </label>
            {pastePreview.totalExtracted > 0 && (
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-[#84CC3D] border border-[#84CC3D]/40 bg-[#84CC3D]/10 px-2 py-0.5 tabular-nums">
                {pastePreview.uniqueEmails.length} valid
                {pastePreview.duplicatesRemoved > 0 &&
                  ` · ${pastePreview.duplicatesRemoved} dup stripped`}
              </span>
            )}
          </div>

          <textarea
            id={pasteTextareaId}
            value={pasteInput}
            onChange={(e) => setPasteInput(e.target.value)}
            disabled={disabled}
            rows={4}
            placeholder={`john.doe@ui.edu.ng, Jane <jane.smith@gmail.com>; 219800@stu.ui.edu.ng\nOr paste directly from a spreadsheet column...`}
            className={`${ADMIN_INPUT} !font-mono !text-xs resize-none`}
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-white/45">
              Supports commas, semicolons, line breaks, spaces, and &quot;Name &lt;email&gt;&quot; format.
            </p>
            <div className="flex items-center gap-2">
              {pasteInput && (
                <button
                  type="button"
                  onClick={() => setPasteInput("")}
                  className="px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.1em] text-white/55 hover:text-[#F02B42] transition-colors cursor-pointer"
                >
                  Clear Box
                </button>
              )}
              <button
                type="button"
                onClick={handleApplyPaste}
                disabled={disabled || !pasteInput.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#E0B434] text-[#070707] font-mono text-[10px] font-bold uppercase tracking-[0.1em] hover:bg-[#f0c74d] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Format &amp; Add</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Single Add + Search */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="flex-1 flex gap-2">
          <div className="relative flex-1">
            <Mail className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-white/40 pointer-events-none" />
            <input
              id={singleEmailInputId}
              type="email"
              value={singleInput}
              onChange={(e) => setSingleInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddSingle();
                }
              }}
              disabled={disabled}
              placeholder="Add single email (e.g. user@ui.edu.ng)"
              className={`${ADMIN_INPUT} !pl-9 !py-2 !text-xs`}
            />
          </div>
          <button
            type="button"
            onClick={handleAddSingle}
            disabled={disabled || !singleInput.trim()}
            className="px-3.5 py-2 bg-white text-[#070707] font-mono text-[10px] font-bold uppercase tracking-[0.1em] hover:bg-[#84CC3D] disabled:opacity-45 transition-colors inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add</span>
          </button>
        </div>

        {emails.length > 4 && (
          <div className="relative sm:w-56">
            <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-white/40 pointer-events-none" />
            <input
              id={searchFilterInputId}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter recipients..."
              className={`${ADMIN_INPUT} !pl-9 !py-2 !text-xs`}
            />
          </div>
        )}
      </div>

      {/* Domain Filters & Sort Controls */}
      {emails.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setSelectedDomain("all")}
              className={`px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.08em] border transition-colors cursor-pointer ${
                selectedDomain === "all"
                  ? "bg-white text-[#070707] border-white"
                  : "bg-[#0B0B0E] text-white/65 border-white/15 hover:border-white/40 hover:text-white"
              }`}
            >
              All ({emails.length})
            </button>
            {Object.entries(domainStats).map(([dom, count]) => (
              <button
                key={dom}
                type="button"
                onClick={() => setSelectedDomain(dom)}
                className={`px-2.5 py-1 font-mono text-[10px] font-bold border transition-colors inline-flex items-center gap-1 cursor-pointer ${
                  selectedDomain === dom
                    ? "bg-white text-[#070707] border-white"
                    : "bg-[#0B0B0E] text-white/65 border-white/15 hover:border-white/40 hover:text-white"
                }`}
              >
                <Globe className="h-3 w-3 opacity-60" />
                <span>
                  {dom} ({count})
                </span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleSortAZ}
              className="px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.08em] border border-white/15 bg-[#0B0B0E] text-white/70 hover:border-white/40 hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <ArrowUpDown className="h-3 w-3" />
              <span>A–Z</span>
            </button>
            <button
              type="button"
              onClick={handleGroupByDomain}
              className="px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.08em] border border-white/15 bg-[#0B0B0E] text-white/70 hover:border-white/40 hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <Layers className="h-3 w-3" />
              <span>Group</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmClearOpen(true)}
              className="px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.08em] border border-[#F02B42]/40 bg-[#F02B42]/10 text-[#F02B42] hover:bg-[#F02B42] hover:text-white transition-colors inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="h-3 w-3" />
              <span>Clear</span>
            </button>
          </div>
        </div>
      )}

      {/* Recipient Rows */}
      {emails.length > 0 ? (
        <div
          data-lenis-prevent
          className="max-h-64 overflow-y-auto minimal-scroll p-2.5 bg-[#0B0B0E] border border-white/12 space-y-1"
        >
          {displayedEmails.length === 0 ? (
            <p className="text-center py-6 font-mono text-[10.5px] uppercase tracking-[0.1em] text-white/45">
              No emails match your filter.
            </p>
          ) : (
            displayedEmails.map((email, idx) => {
              const domain = email.split("@")[1] || "";
              const student = registeredMap[email];
              return (
                <div
                  key={email}
                  className="flex items-center justify-between gap-2 px-3 py-2 bg-[#141418] border border-white/10 hover:border-white/25 transition-colors text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-[10px] text-white/35 w-5 text-right shrink-0 tabular-nums">
                      {idx + 1}.
                    </span>
                    <span className="font-mono font-medium text-white truncate">
                      {email}
                    </span>
                    <span className="hidden sm:inline-block px-1.5 py-0.5 font-mono text-[9.5px] bg-white/[0.06] text-white/50">
                      @{domain}
                    </span>
                    {student && (
                      <span className="px-2 py-0.5 font-mono text-[9.5px] font-bold bg-[#84CC3D]/15 text-[#84CC3D] border border-[#84CC3D]/40 inline-flex items-center gap-1 shrink-0">
                        <CheckCircle2 className="h-3 w-3" />
                        <span>
                          {student.name} ({student.level || "Student"})
                        </span>
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRemoveEmail(email)}
                    disabled={disabled}
                    className="p-1 text-white/40 hover:text-[#F02B42] transition-colors cursor-pointer"
                    title={`Remove ${email}`}
                    aria-label={`Remove ${email}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="p-6 text-center border border-dashed border-white/15 bg-[#0B0B0E] space-y-1.5">
          <Mail className="h-6 w-6 mx-auto text-white/30" />
          <p className="font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] text-white/65">
            No recipients added yet
          </p>
          <p className="text-xs text-white/40 max-w-sm mx-auto">
            Paste a list above or add emails one by one to build a custom audience.
          </p>
        </div>
      )}

      <AdminConfirmModal
        isOpen={confirmClearOpen}
        onClose={() => setConfirmClearOpen(false)}
        onConfirm={handleClearConfirmed}
        title="Clear Recipient List"
        message={`Remove all ${emails.length} custom recipient email${emails.length === 1 ? "" : "s"}?`}
        confirmLabel="Clear All"
        variant="danger"
      />
    </div>
  );
}
