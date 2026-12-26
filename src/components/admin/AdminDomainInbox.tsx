"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import DOMPurify from "isomorphic-dompurify";
import {
  Activity,
  Archive,
  Download,
  Inbox,
  Mail,
  Paperclip,
  RefreshCw,
  Save,
  Search,
  Send,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { getApiUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { PermissionGate } from "@/lib/withAuth";
import Pagination from "@/components/ui/Pagination";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { throwApiError, getErrorMessage } from "@/lib/adminApiError";
import {
  ADMIN_INPUT,
  ADMIN_LABEL,
  ADMIN_PANEL,
  AdminConfirmModal,
  AdminModal,
} from "@/components/admin/AdminModal";
import {
  TACTILE_CRIMSON,
  TACTILE_GHOST,
  TACTILE_SNOW,
} from "@/components/student/StudentPrimitives";

export interface InboundAttachment {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  contentDisposition?: string;
}

export interface InboundReply {
  messageId?: string | null;
  providerMessageId?: string | null;
  fromAddress: string;
  toAddress: string;
  subject: string;
  body: string;
  sentBy: string;
  sentByEmail?: string | null;
  sentAt: string;
}

export interface InboundEmail {
  _id: string;
  emailId?: string;
  threadId?: string;
  messageId?: string | null;
  fromName: string;
  fromEmail: string;
  fromRaw?: string;
  to: string[];
  primaryInbox: string;
  cc?: string[];
  replyTo?: string | null;
  subject: string;
  preview: string;
  text?: string;
  html?: string;
  status: "unread" | "read" | "replied" | "archived";
  isAutoReply: boolean;
  adminNote: string | null;
  attachments: InboundAttachment[];
  attachmentCount: number;
  replyCount: number;
  replies?: InboundReply[];
  fetchError?: string | null;
  receivedAt: string;
  repliedAt?: string | null;
}

export interface InboxStats {
  total: number;
  unread: number;
  read: number;
  replied: number;
  archived: number;
  autoReplies: number;
  perInbox: Record<string, { total: number; unread: number }>;
  inboxes: string[];
  events7d: Record<string, number>;
  suppressionsCount: number;
}

interface EmailEventItem {
  _id: string;
  type: string;
  emailId?: string | null;
  recipient?: string | null;
  subject?: string | null;
  from?: string | null;
  bounce?: { type?: string; message?: string; subType?: string } | null;
  createdAt: string;
}

interface SuppressionItem {
  email: string;
  reason: string;
  eventType: string;
  details?: string | null;
  lastEventAt: string;
}

const STATUS_STYLES: Record<string, { className: string; label: string }> = {
  unread: {
    className: "border-[#F02B42]/50 bg-[#F02B42]/15 text-[#FF8A96]",
    label: "Unread",
  },
  read: {
    className: "border-[#8E74D1]/45 bg-[#8E74D1]/15 text-[#C4B5FD]",
    label: "Read",
  },
  replied: {
    className: "border-[#3EA898]/45 bg-[#3EA898]/15 text-[#7DE2D1]",
    label: "Replied",
  },
  archived: {
    className: "border-white/15 bg-white/[0.06] text-white/55",
    label: "Archived",
  },
};

const EVENT_COLORS: Record<string, string> = {
  "email.delivered": "border-[#84CC3D]/40 bg-[#84CC3D]/10 text-[#A3E635]",
  "email.sent": "border-[#3EA898]/40 bg-[#3EA898]/10 text-[#7DE2D1]",
  "email.opened": "border-[#8E74D1]/40 bg-[#8E74D1]/10 text-[#C4B5FD]",
  "email.clicked": "border-[#E0B434]/40 bg-[#E0B434]/10 text-[#FDE047]",
  "email.bounced": "border-[#F02B42]/50 bg-[#F02B42]/15 text-[#FF8A96]",
  "email.complained": "border-[#F02B42]/60 bg-[#F02B42]/20 text-[#FF8A96]",
  "email.delivery_delayed": "border-[#E0B434]/50 bg-[#E0B434]/15 text-[#FCD34D]",
  "email.failed": "border-[#F02B42]/50 bg-[#F02B42]/15 text-[#FF8A96]",
};

const PAGE_SIZE = 20;

function formatDate(dateStr?: string | null) {
  if (!dateStr) return "—";
  try {
    return new Date(dateStr).toLocaleDateString("en-NG", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return dateStr;
  }
}

function formatBytes(bytes: number) {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function AdminDomainInbox({
  stats,
  onStatsRefresh,
}: {
  stats: InboxStats | null;
  onStatsRefresh: () => void;
}) {
  const { getAccessToken } = useAuth();
  const [emails, setEmails] = useState<InboundEmail[]>([]);
  const [inboxes, setInboxes] = useState<string[]>([
    "info@iesaui.org",
    "support@iesaui.org",
    "noreply@iesaui.org",
  ]);
  const [loading, setLoading] = useState(true);
  const [inboxFilter, setInboxFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);

  const [selected, setSelected] = useState<InboundEmail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [viewMode, setViewMode] = useState<"html" | "text">("html");
  const [adminNote, setAdminNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [refetching, setRefetching] = useState(false);

  const [replyOpen, setReplyOpen] = useState(false);
  const [replyFrom, setReplyFrom] = useState("info@iesaui.org");
  const [replySubject, setReplySubject] = useState("");
  const [replyBody, setReplyBody] = useState("");
  const [sendingReply, setSendingReply] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<InboundEmail | null>(null);
  const [deleting, setDeleting] = useState(false);
  const detailRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const fetchEmails = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getAccessToken();
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(PAGE_SIZE),
      });
      if (inboxFilter !== "all") params.set("inbox", inboxFilter);
      if (statusFilter !== "all") params.set("status", statusFilter);
      if (search) params.set("search", search);

      const res = await fetch(getApiUrl(`/api/v1/admin/inbox?${params}`), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) await throwApiError(res, "load domain inbox");
      const data = (await res.json()) as {
        emails?: InboundEmail[];
        total?: number;
        inboxes?: string[];
      };
      setEmails(data.emails ?? []);
      setTotal(data.total ?? 0);
      if (Array.isArray(data.inboxes) && data.inboxes.length > 0) {
        setInboxes(data.inboxes);
      }
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to load domain inbox"));
    } finally {
      setLoading(false);
    }
  }, [getAccessToken, inboxFilter, statusFilter, search, page]);

  useEffect(() => {
    void fetchEmails();
  }, [fetchEmails]);

  const openEmail = async (item: InboundEmail) => {
    setSelected(item);
    setAdminNote(item.adminNote || "");
    setDetailLoading(true);
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      requestAnimationFrame(() => {
        detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/admin/inbox/${item._id}?markRead=true`), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) await throwApiError(res, "load email");
      const full = (await res.json()) as InboundEmail;
      setSelected(full);
      setAdminNote(full.adminNote || "");
      setViewMode(full.html ? "html" : "text");
      if (item.status === "unread") {
        setEmails((prev) =>
          prev.map((e) => (e._id === item._id ? { ...e, status: "read" } : e))
        );
        onStatsRefresh();
      }
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to load email details"));
    } finally {
      setDetailLoading(false);
    }
  };

  const updateEmail = async (
    id: string,
    body: { status?: "unread" | "read" | "replied" | "archived"; adminNote?: string }
  ) => {
    setSaving(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/admin/inbox/${id}`), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      });
      if (!res.ok) await throwApiError(res, "update email");
      const updated = (await res.json()) as InboundEmail;
      setSelected(updated);
      setEmails((prev) => prev.map((e) => (e._id === id ? { ...e, ...updated } : e)));
      toast.success("Email updated");
      onStatsRefresh();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to update email"));
    } finally {
      setSaving(false);
    }
  };

  const handleRefetch = async () => {
    if (!selected) return;
    setRefetching(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/admin/inbox/${selected._id}/refetch`), {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) await throwApiError(res, "refetch email from Resend");
      const updated = (await res.json()) as InboundEmail;
      setSelected(updated);
      setViewMode(updated.html ? "html" : "text");
      toast.success("Email body synced from Resend");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to sync email"));
    } finally {
      setRefetching(false);
    }
  };

  const handleDownloadAttachment = async (att: InboundAttachment) => {
    if (!selected) return;
    try {
      const token = await getAccessToken();
      const res = await fetch(
        getApiUrl(`/api/v1/admin/inbox/${selected._id}/attachments/${att.id}`),
        { headers: token ? { Authorization: `Bearer ${token}` } : {} }
      );
      if (!res.ok) await throwApiError(res, "download attachment");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = att.filename || "attachment";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to download attachment"));
    }
  };

  const openReplyModal = () => {
    if (!selected) return;
    const defaultFrom =
      selected.primaryInbox && inboxes.includes(selected.primaryInbox)
        ? selected.primaryInbox.startsWith("noreply@") && inboxes.includes("info@iesaui.org")
          ? "info@iesaui.org"
          : selected.primaryInbox
        : inboxes[0] || "info@iesaui.org";
    setReplyFrom(defaultFrom);
    setReplySubject(
      selected.subject.toLowerCase().startsWith("re:")
        ? selected.subject
        : `Re: ${selected.subject}`
    );
    setReplyBody("");
    setReplyOpen(true);
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || replyBody.trim().length < 2) return;
    setSendingReply(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/admin/inbox/${selected._id}/reply`), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          fromAddress: replyFrom,
          subject: replySubject.trim(),
          replyMessage: replyBody.trim(),
        }),
      });
      if (!res.ok) await throwApiError(res, "send reply");
      const data = (await res.json()) as { email: InboundEmail; message: string };
      toast.success(data.message || "Reply sent");
      setSelected(data.email);
      setEmails((prev) => prev.map((e) => (e._id === data.email._id ? { ...e, ...data.email } : e)));
      setReplyOpen(false);
      onStatsRefresh();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to send reply"));
    } finally {
      setSendingReply(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/admin/inbox/${deleteTarget._id}`), {
        method: "DELETE",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) await throwApiError(res, "delete email");
      toast.success("Email deleted");
      if (selected?._id === deleteTarget._id) setSelected(null);
      setDeleteTarget(null);
      await fetchEmails();
      onStatsRefresh();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to delete email"));
    } finally {
      setDeleting(false);
    }
  };

  const totalPages = Math.ceil(total / PAGE_SIZE);
  const sanitizedHtml = selected?.html
    ? DOMPurify.sanitize(selected.html, {
        USE_PROFILES: { html: true },
        FORBID_TAGS: ["script", "style", "iframe", "object", "embed", "form"],
        FORBID_ATTR: ["onerror", "onload", "onclick", "onmouseover"],
      })
    : "";

  const availableInboxes = stats?.inboxes?.length ? stats.inboxes : inboxes;

  return (
    <div className="space-y-4">
      {/* Filter Bar: Inbox + Status + Search */}
      <div className="space-y-2.5 border border-white/15 bg-[#121215] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => {
                setInboxFilter("all");
                setPage(1);
              }}
              className={`px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] cursor-pointer transition-colors ${
                inboxFilter === "all"
                  ? "bg-[#84CC3D] text-[#070707]"
                  : "bg-[#1A1A20] text-white/65 hover:text-white"
              }`}
            >
              All Inboxes
            </button>
            {availableInboxes.map((addr) => {
              const short = addr.split("@")[0];
              const counts = stats?.perInbox?.[addr] || { total: 0, unread: 0 };
              const active = inboxFilter === addr;
              return (
                <button
                  key={addr}
                  type="button"
                  onClick={() => {
                    setInboxFilter(addr);
                    setPage(1);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] cursor-pointer transition-colors ${
                    active
                      ? "bg-[#84CC3D] text-[#070707]"
                      : "bg-[#1A1A20] text-white/65 hover:text-white"
                  }`}
                >
                  <span>{short}@</span>
                  {counts.unread > 0 && (
                    <span
                      className={`px-1 py-0.2 text-[9px] tabular-nums ${
                        active ? "bg-[#070707] text-[#84CC3D]" : "bg-[#F02B42] text-white"
                      }`}
                    >
                      {counts.unread}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="h-3.5 w-3.5 text-white/40 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search subject, sender..."
              className="w-full bg-[#0B0B0E] border border-white/15 pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-white/35 focus:border-[#84CC3D] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 border-t border-white/[0.07] pt-2.5">
          {[
            { key: "all", label: "All", count: stats?.total ?? total },
            { key: "unread", label: "Unread", count: stats?.unread ?? 0 },
            { key: "read", label: "Read", count: stats?.read ?? 0 },
            { key: "replied", label: "Replied", count: stats?.replied ?? 0 },
            { key: "archived", label: "Archived", count: stats?.archived ?? 0 },
            { key: "auto", label: "Auto-Replies", count: stats?.autoReplies ?? 0 },
          ].map((item) => {
            const active = statusFilter === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setStatusFilter(item.key);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] cursor-pointer transition-colors ${
                  active
                    ? "bg-white text-[#070707]"
                    : "text-white/55 hover:text-white hover:bg-[#1E1E24]"
                }`}
              >
                <span>{item.label}</span>
                <span
                  className={`px-1.5 py-0.5 text-[9px] tabular-nums ${
                    active ? "bg-[#070707] text-white" : "bg-white/10 text-white/70"
                  }`}
                >
                  {item.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Split-Pane Inbox */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 space-y-2.5">
          {loading ? (
            <div className={`${ADMIN_PANEL} py-20 flex flex-col items-center justify-center gap-3`}>
              <GearSpinner size={30} tone="light" label="Loading domain inbox" />
              <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/50">
                Loading domain inbox...
              </p>
            </div>
          ) : emails.length === 0 ? (
            <div className={`${ADMIN_PANEL} py-16 text-center space-y-2`}>
              <Inbox className="h-8 w-8 text-white/25 mx-auto" />
              <p className="font-display font-medium text-lg text-white">No emails yet</p>
              <p className="text-sm text-white/45 max-w-sm mx-auto">
                Emails sent to <span className="text-white/75">info@</span>,{" "}
                <span className="text-white/75">support@</span>, or{" "}
                <span className="text-white/75">noreply@iesaui.org</span> will appear here in real time.
              </p>
            </div>
          ) : (
            emails.map((item) => {
              const style = STATUS_STYLES[item.status] || STATUS_STYLES.unread;
              const isSelected = selected?._id === item._id;
              return (
                <button
                  key={item._id}
                  type="button"
                  onClick={() => void openEmail(item)}
                  className={`w-full text-left p-4 sm:p-5 border transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-[#16161B] border-[#84CC3D]"
                      : item.status === "unread" && !item.isAutoReply
                        ? "bg-[#121215] border-white/25 hover:border-white/45"
                        : "bg-[#121215] border-white/[0.09] hover:border-white/25"
                  }`}
                  style={
                    item.status === "unread" && !item.isAutoReply && !isSelected
                      ? { borderLeftWidth: 3, borderLeftColor: "#F02B42" }
                      : undefined
                  }
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        {item.status === "unread" && !item.isAutoReply && (
                          <span className="h-2 w-2 bg-[#F02B42] shrink-0" />
                        )}
                        <h3
                          className={`font-display font-medium text-sm sm:text-base truncate ${
                            item.status === "unread" ? "text-white" : "text-white/75"
                          }`}
                        >
                          {item.subject}
                        </h3>
                        {item.attachmentCount > 0 && (
                          <Paperclip className="h-3 w-3 text-white/45 shrink-0" />
                        )}
                        {item.replyCount > 0 && (
                          <span className="font-mono text-[9px] px-1.5 py-0.5 bg-[#3EA898]/15 text-[#7DE2D1] border border-[#3EA898]/30">
                            {item.replyCount} {item.replyCount === 1 ? "reply" : "replies"}
                          </span>
                        )}
                      </div>
                      <p className="font-mono text-[10px] text-white/50 truncate">
                        {item.fromName ? `${item.fromName} <${item.fromEmail}>` : item.fromEmail}
                      </p>
                      <p className="text-xs text-white/55 line-clamp-2 leading-relaxed pt-0.5">
                        {item.preview || "No preview text available."}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span className="font-mono text-[9px] px-1.5 py-0.5 bg-white/[0.06] border border-white/15 text-white/70">
                        → {item.primaryInbox.split("@")[0]}@
                      </span>
                      <span
                        className={`px-2 py-0.5 border font-mono text-[9px] font-bold uppercase tracking-[0.1em] ${style.className}`}
                      >
                        {item.isAutoReply ? "Auto" : style.label}
                      </span>
                      <span className="font-mono text-[9.5px] text-white/40 whitespace-nowrap">
                        {formatDate(item.receivedAt)}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })
          )}

          {!loading && totalPages > 1 && (
            <Pagination page={page} totalPages={totalPages} onPage={setPage} variant="dark" />
          )}
        </div>

        {/* Sticky Detail Reader */}
        <div ref={detailRef} className="lg:col-span-5 lg:sticky lg:top-6">
          {selected ? (
            <div className="bg-[#121215] border border-white/15 overflow-hidden">
              <div className="p-5 bg-[#101014] border-b border-dashed border-white/15 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-display font-medium text-lg text-white leading-snug">
                    {selected.subject}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setSelected(null)}
                    aria-label="Close email"
                    className="h-8 w-8 border border-white/15 bg-[#0B0B0E] inline-flex items-center justify-center text-white/60 hover:border-[#F02B42] hover:text-white shrink-0 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="text-xs text-white/65 space-y-1">
                  <p className="font-medium text-white">
                    {selected.fromName || selected.fromEmail}
                    {selected.fromName && (
                      <span className="font-mono text-[10.5px] text-white/50 ml-1.5">
                        &lt;{selected.fromEmail}&gt;
                      </span>
                    )}
                  </p>
                  <p className="font-mono text-[10px] text-white/50">
                    TO: {(selected.to || []).join(", ") || selected.primaryInbox}
                  </p>
                  <p className="font-mono text-[10px] text-white/40">
                    {formatDate(selected.receivedAt)}
                  </p>
                </div>

                {selected.fetchError && (
                  <div className="flex items-center justify-between gap-2 p-2.5 border border-[#E0B434]/40 bg-[#E0B434]/10 text-[#FDE047] text-[11px]">
                    <span className="truncate">Sync warning: {selected.fetchError}</span>
                    <button
                      type="button"
                      onClick={handleRefetch}
                      disabled={refetching}
                      className="inline-flex items-center gap-1 font-mono text-[9.5px] uppercase font-bold underline cursor-pointer shrink-0"
                    >
                      <RefreshCw className={`h-3 w-3 ${refetching ? "animate-spin" : ""}`} />
                      Retry
                    </button>
                  </div>
                )}

                {selected.html && selected.text && (
                  <div className="inline-flex border border-white/15 bg-[#0B0B0E] p-0.5">
                    {(["html", "text"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setViewMode(m)}
                        className={`px-2.5 py-1 font-mono text-[9.5px] uppercase font-bold cursor-pointer ${
                          viewMode === m ? "bg-white text-[#070707]" : "text-white/55 hover:text-white"
                        }`}
                      >
                        {m === "html" ? "Formatted" : "Plain Text"}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-5 space-y-4">
                {detailLoading ? (
                  <div className="py-10 flex justify-center">
                    <GearSpinner size={24} tone="light" label="Loading message body" />
                  </div>
                ) : viewMode === "html" && sanitizedHtml ? (
                  <div
                    className="bg-white text-[#070707] p-4 border border-white/20 text-sm leading-relaxed overflow-x-auto max-h-[380px] overflow-y-auto [&_a]:text-[#0F766E] [&_a]:underline [&_img]:max-w-full"
                    dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
                  />
                ) : (
                  <pre className="whitespace-pre-wrap break-words font-sans text-sm text-white/85 leading-relaxed bg-[#0B0B0E] border border-white/10 p-4 max-h-[380px] overflow-y-auto">
                    {selected.text || selected.preview || "No body content."}
                  </pre>
                )}

                {/* Attachments */}
                {selected.attachments && selected.attachments.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-white/45">
                      Attachments ({selected.attachments.length})
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {selected.attachments.map((att) => (
                        <button
                          key={att.id}
                          type="button"
                          onClick={() => void handleDownloadAttachment(att)}
                          className="inline-flex items-center gap-2 px-3 py-1.5 bg-[#18181D] border border-white/15 hover:border-[#84CC3D] text-xs text-white/85 cursor-pointer transition-colors"
                        >
                          <Paperclip className="h-3 w-3 text-[#84CC3D]" />
                          <span className="max-w-[160px] truncate">{att.filename}</span>
                          {att.size > 0 && (
                            <span className="font-mono text-[9px] text-white/45">
                              {formatBytes(att.size)}
                            </span>
                          )}
                          <Download className="h-3 w-3 text-white/50" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Thread Replies */}
                {selected.replies && selected.replies.length > 0 && (
                  <div className="space-y-2 border-t border-white/10 pt-3">
                    <p className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[#7DE2D1]">
                      Sent Replies ({selected.replies.length})
                    </p>
                    {selected.replies.map((r, i) => (
                      <div
                        key={i}
                        className="p-3 bg-[#0E1816] border border-[#3EA898]/35 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 font-mono text-[9.5px] text-[#7DE2D1]">
                          <span>FROM: {r.fromAddress}</span>
                          <span>{formatDate(r.sentAt)}</span>
                        </div>
                        <p className="text-white/85 whitespace-pre-wrap leading-relaxed">
                          {r.body}
                        </p>
                        <p className="font-mono text-[9px] text-white/40">Sent by {r.sentBy}</p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Admin Note & Actions */}
                <PermissionGate anyPermission={["contact:manage"]}>
                  <div className="space-y-3 border-t border-white/10 pt-3">
                    <div>
                      <label className={ADMIN_LABEL}>Internal Note</label>
                      <textarea
                        rows={2}
                        value={adminNote}
                        onChange={(e) => setAdminNote(e.target.value)}
                        placeholder="Add context for other admins..."
                        className={`${ADMIN_INPUT} resize-none`}
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-[6px]">
                      {selected.status !== "archived" && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void updateEmail(selected._id, { status: "archived" })}
                          className={`${TACTILE_GHOST} nd-tactile-join-left inline-flex items-center gap-1.5 px-3.5 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] cursor-pointer disabled:opacity-45`}
                        >
                          <Archive className="h-3.5 w-3.5" />
                          <span>Archive</span>
                        </button>
                      )}
                      {adminNote !== (selected.adminNote || "") && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void updateEmail(selected._id, { adminNote })}
                          className={`${TACTILE_GHOST} nd-tactile-join-mid inline-flex items-center gap-1.5 px-3.5 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] cursor-pointer disabled:opacity-45`}
                        >
                          <Save className="h-3.5 w-3.5" />
                          <span>Save Note</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(selected)}
                        aria-label="Delete email"
                        className={`${TACTILE_CRIMSON} nd-tactile-join-right inline-flex items-center justify-center px-3.5 py-2 cursor-pointer`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={openReplyModal}
                      className={`${TACTILE_CRIMSON} w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
                    >
                      <Mail className="h-3.5 w-3.5" />
                      <span>Reply in Thread</span>
                    </button>
                  </div>
                </PermissionGate>
              </div>
            </div>
          ) : (
            <div className={`${ADMIN_PANEL} py-16 text-center space-y-2`}>
              <Mail className="h-7 w-7 text-white/25 mx-auto" />
              <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-white/50">
                Select an email to read &amp; reply
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Threaded Reply Modal */}
      <AdminModal
        isOpen={replyOpen}
        onClose={() => !sendingReply && setReplyOpen(false)}
        title="Reply in Thread"
        description={
          selected ? `To: ${selected.replyTo || selected.fromEmail}` : ""
        }
        kicker="RESEND THREADED DISPATCH"
        accentColor="#84CC3D"
        size="md"
        closeOnOverlayClick={!sendingReply}
        closeOnEscape={!sendingReply}
        footer={
          <div className="w-full flex items-center justify-end gap-[6px]">
            <button
              type="button"
              disabled={sendingReply}
              onClick={() => setReplyOpen(false)}
              className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-45 cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="domain-reply-form"
              disabled={sendingReply || replyBody.trim().length < 2}
              className={`${TACTILE_SNOW} nd-tactile-join-right inline-flex items-center gap-2 px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-45 cursor-pointer`}
            >
              {sendingReply ? (
                <GearSpinner size={13} tone="dark" label="Sending" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span>{sendingReply ? "Sending..." : "Send Reply"}</span>
            </button>
          </div>
        }
      >
        <form id="domain-reply-form" onSubmit={handleSendReply} className="space-y-4">
          <div>
            <label className={ADMIN_LABEL}>Send From</label>
            <select
              value={replyFrom}
              onChange={(e) => setReplyFrom(e.target.value)}
              className={ADMIN_INPUT}
            >
              {availableInboxes.map((addr) => (
                <option key={addr} value={addr} className="bg-[#0B0B0E]">
                  {addr}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={ADMIN_LABEL}>Subject</label>
            <input
              type="text"
              required
              value={replySubject}
              onChange={(e) => setReplySubject(e.target.value)}
              className={ADMIN_INPUT}
            />
          </div>

          <div>
            <label className={ADMIN_LABEL}>Message</label>
            <textarea
              required
              rows={6}
              value={replyBody}
              onChange={(e) => setReplyBody(e.target.value)}
              placeholder="Write your reply..."
              className={`${ADMIN_INPUT} resize-none`}
            />
            <p className="mt-1.5 text-[11px] text-white/45">
              Includes RFC 5322 <code className="font-mono text-[10px]">In-Reply-To</code> and{" "}
              <code className="font-mono text-[10px]">References</code> headers so Gmail &amp; Outlook keep it in the same thread.
            </p>
          </div>
        </form>
      </AdminModal>

      <AdminConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Email"
        message={`Permanently delete "${deleteTarget?.subject || ""}" from the portal archive?`}
        confirmLabel="Delete"
        variant="danger"
        isLoading={deleting}
      />
    </div>
  );
}

export function AdminEmailEventsPanel() {
  const { getAccessToken } = useAuth();
  const [events, setEvents] = useState<EmailEventItem[]>([]);
  const [suppressions, setSuppressions] = useState<SuppressionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getAccessToken();
      const params = new URLSearchParams({ page: String(page), pageSize: "25" });
      if (typeFilter !== "all") params.set("type", typeFilter);
      const res = await fetch(getApiUrl(`/api/v1/admin/inbox/events?${params}`), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) await throwApiError(res, "load mail events");
      const data = (await res.json()) as {
        events?: EmailEventItem[];
        total?: number;
        suppressions?: SuppressionItem[];
      };
      setEvents(data.events ?? []);
      setTotal(data.total ?? 0);
      setSuppressions(data.suppressions ?? []);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to load mail events"));
    } finally {
      setLoading(false);
    }
  }, [getAccessToken, page, typeFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const removeSuppression = async (email: string) => {
    try {
      const token = await getAccessToken();
      const res = await fetch(
        getApiUrl(`/api/v1/admin/inbox/suppressions/${encodeURIComponent(email)}`),
        { method: "DELETE", headers: token ? { Authorization: `Bearer ${token}` } : {} }
      );
      if (!res.ok) await throwApiError(res, "remove suppression");
      toast.success(`Removed ${email} from suppression list`);
      void load();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to remove suppression"));
    }
  };

  return (
    <div className="space-y-5">
      {suppressions.length > 0 && (
        <div className="border border-[#F02B42]/40 bg-[#1A0D10] p-4 space-y-2.5">
          <div className="flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#FF8A96]">
            <ShieldAlert className="h-4 w-4" />
            <span>Suppression List ({suppressions.length}) — Hard Bounces &amp; Spam Complaints</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {suppressions.map((s) => (
              <div
                key={s.email}
                className="inline-flex items-center gap-2 px-2.5 py-1 bg-[#0B0B0E] border border-[#F02B42]/35 text-xs text-white/85"
              >
                <span className="font-mono text-[10.5px]">{s.email}</span>
                <span className="font-mono text-[9px] uppercase text-[#FF8A96]">{s.reason}</span>
                <PermissionGate anyPermission={["contact:manage"]}>
                  <button
                    type="button"
                    onClick={() => void removeSuppression(s.email)}
                    className="text-white/40 hover:text-white cursor-pointer"
                    title="Remove suppression"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </PermissionGate>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 border border-white/15 bg-[#121215] p-1.5">
        {[
          "all",
          "email.delivered",
          "email.sent",
          "email.opened",
          "email.clicked",
          "email.bounced",
          "email.complained",
          "email.failed",
        ].map((key) => {
          const active = typeFilter === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => {
                setTypeFilter(key);
                setPage(1);
              }}
              className={`px-3 py-1.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] cursor-pointer ${
                active ? "bg-white text-[#070707]" : "text-white/55 hover:text-white"
              }`}
            >
              {key === "all" ? "All Events" : key.replace("email.", "")}
            </button>
          );
        })}
      </div>

      <div className={ADMIN_PANEL}>
        {loading ? (
          <div className="py-16 flex justify-center">
            <GearSpinner size={26} tone="light" label="Loading mail events" />
          </div>
        ) : events.length === 0 ? (
          <div className="py-14 text-center space-y-2">
            <Activity className="h-7 w-7 text-white/25 mx-auto" />
            <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-white/50">
              No webhook events logged yet
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 font-mono text-[9.5px] uppercase tracking-[0.12em] text-white/45">
                  <th className="py-2.5 px-3">Event</th>
                  <th className="py-2.5 px-3">Recipient</th>
                  <th className="py-2.5 px-3">Subject</th>
                  <th className="py-2.5 px-3 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-xs">
                {events.map((ev) => (
                  <tr key={ev._id} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 border font-mono text-[9px] font-bold uppercase tracking-[0.08em] ${
                          EVENT_COLORS[ev.type] || "border-white/15 bg-white/5 text-white/65"
                        }`}
                      >
                        {ev.type}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[10.5px] text-white/80">
                      {ev.recipient || "—"}
                    </td>
                    <td className="py-2.5 px-3 text-white/70 max-w-[280px] truncate">
                      {ev.subject || ev.bounce?.message || "—"}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[9.5px] text-white/45 whitespace-nowrap">
                      {formatDate(ev.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {total > 25 && (
        <Pagination page={page} totalPages={Math.ceil(total / 25)} onPage={setPage} variant="dark" />
      )}
    </div>
  );
}
