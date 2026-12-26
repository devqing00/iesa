"use client";

import { useState, useEffect, useCallback, useRef, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  Activity,
  Archive,
  CheckCircle2,
  ExternalLink,
  HelpCircle,
  Inbox,
  Mail,
  Save,
  Send,
  Trash2,
  X,
} from "lucide-react";
import {
  AdminDomainInbox,
  AdminEmailEventsPanel,
  type InboxStats,
} from "@/components/admin/AdminDomainInbox";
import { toast } from "sonner";
import { getApiUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { withAuth, PermissionGate } from "@/lib/withAuth";
import Pagination from "@/components/ui/Pagination";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { ToolHelpModal, useToolHelp } from "@/components/ui/ToolHelpModal";
import { throwApiError, getErrorMessage } from "@/lib/adminApiError";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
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

/* ── Types ──────────────────────────────── */

interface ContactMessage {
  _id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: "unread" | "read" | "replied" | "archived";
  adminNote: string | null;
  replyMessage?: string | null;
  repliedBy?: string | null;
  repliedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface Stats {
  total: number;
  unread: number;
  read: number;
  replied: number;
  archived: number;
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

const PAGE_SIZE = 20;

/* ─── Component ──────────────────────────── */

function AdminMessagesPage() {
  const { getAccessToken } = useAuth();
  const { showHelp, openHelp, closeHelp } = useToolHelp("admin-messages");
  const searchParams = useSearchParams();
  const router = useRouter();
  const initialTab = searchParams.get("tab");
  const [activeTab, setActiveTab] = useState<"contact" | "inbox" | "events">(
    initialTab === "inbox" || initialTab === "events" ? initialTab : "contact"
  );
  const [inboxStats, setInboxStats] = useState<InboxStats | null>(null);

  useEffect(() => {
    const t = searchParams.get("tab");
    if (t === "inbox" || t === "events" || t === "contact") {
      setActiveTab(t);
    }
  }, [searchParams]);

  const switchTab = (next: "contact" | "inbox" | "events") => {
    setActiveTab(next);
    const params = new URLSearchParams(searchParams.toString());
    if (next === "contact") params.delete("tab");
    else params.set("tab", next);
    const qs = params.toString();
    router.replace(qs ? `/admin/messages?${qs}` : "/admin/messages", { scroll: false });
  };

  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);

  const [selected, setSelected] = useState<ContactMessage | null>(null);
  const [adminNote, setAdminNote] = useState("");
  const [saving, setSaving] = useState(false);

  // Reply modal state
  const [replyOpen, setReplyOpen] = useState(false);
  const [replySubject, setReplySubject] = useState("");
  const [replyBody, setReplyBody] = useState("");
  const [sendingReply, setSendingReply] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<ContactMessage | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<ContactMessage | null>(null);
  const [archiving, setArchiving] = useState(false);
  const detailRef = useRef<HTMLDivElement | null>(null);

  const fetchMessages = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getAccessToken();
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(PAGE_SIZE),
      });
      if (statusFilter !== "all") params.set("status", statusFilter);

      const res = await fetch(getApiUrl(`/api/v1/contact?${params}`), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) await throwApiError(res, "load messages");
      const data = (await res.json()) as {
        messages?: ContactMessage[];
        total?: number;
      };
      setMessages(data.messages ?? []);
      setTotal(data.total ?? 0);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to load messages"));
    } finally {
      setLoading(false);
    }
  }, [getAccessToken, statusFilter, page]);

  const fetchStats = useCallback(async () => {
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/contact/stats"), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) setStats((await res.json()) as Stats);
    } catch {
      // silent
    }
  }, [getAccessToken]);

  const fetchInboxStats = useCallback(async () => {
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/admin/inbox/stats"), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) setInboxStats((await res.json()) as InboxStats);
    } catch {
      // silent
    }
  }, [getAccessToken]);

  useEffect(() => {
    void fetchMessages();
  }, [fetchMessages]);

  useEffect(() => {
    void fetchStats();
    void fetchInboxStats();
  }, [fetchStats, fetchInboxStats]);

  const handleFilterChange = (nextStatus: string) => {
    setStatusFilter(nextStatus);
    setPage(1);
  };

  const openMessage = async (msg: ContactMessage) => {
    setSelected(msg);
    setAdminNote(msg.adminNote || "");
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      requestAnimationFrame(() => {
        detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }

    if (msg.status === "unread") {
      try {
        const token = await getAccessToken();
        await fetch(getApiUrl(`/api/v1/contact/${msg._id}`), {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        setMessages((prev) =>
          prev.map((m) => (m._id === msg._id ? { ...m, status: "read" } : m)),
        );
        setSelected((prev) => (prev ? { ...prev, status: "read" } : prev));
        void fetchStats();
      } catch {
        // silent
      }
    }
  };

  const updateMessage = async (
    id: string,
    updates: { status?: string; adminNote?: string },
  ) => {
    setSaving(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/contact/${id}`), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(updates),
      });
      if (!res.ok) await throwApiError(res, "update message");
      const updated = (await res.json()) as ContactMessage;
      setMessages((prev) => prev.map((m) => (m._id === id ? updated : m)));
      setSelected(updated);
      toast.success("Message updated");
      void fetchStats();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to update message"));
    } finally {
      setSaving(false);
    }
  };

  const openReplyModal = () => {
    if (!selected) return;
    setReplySubject(`Re: ${selected.subject}`);
    setReplyBody("");
    setReplyOpen(true);
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    if (replyBody.trim().length < 3) {
      toast.error("Write a reply message before sending.");
      return;
    }
    setSendingReply(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/contact/${selected._id}/reply`), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          subject: replySubject.trim(),
          replyMessage: replyBody.trim(),
        }),
      });
      if (!res.ok) await throwApiError(res, "send reply email");
      const data = (await res.json()) as {
        message: ContactMessage;
        provider?: string;
      };
      setMessages((prev) =>
        prev.map((m) => (m._id === selected._id ? data.message : m)),
      );
      setSelected(data.message);
      setReplyOpen(false);
      setReplyBody("");
      toast.success(`Reply emailed to ${selected.email}`);
      void fetchStats();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to send email reply"));
    } finally {
      setSendingReply(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/contact/${deleteTarget._id}`), {
        method: "DELETE",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) await throwApiError(res, "delete message");
      toast.success("Message deleted");
      setSelected(null);
      setDeleteTarget(null);
      await fetchMessages();
      void fetchStats();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to delete message"));
    } finally {
      setDeleting(false);
    }
  };

  const handleArchive = async () => {
    if (!archiveTarget) return;
    setArchiving(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/contact/${archiveTarget._id}`), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ status: "archived" }),
      });
      if (!res.ok) await throwApiError(res, "archive message");
      toast.success("Message archived");
      setSelected(null);
      setArchiveTarget(null);
      await fetchMessages();
      void fetchStats();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to archive message"));
    } finally {
      setArchiving(false);
    }
  };

  const totalPages = Math.ceil(total / PAGE_SIZE);

  const formatDate = (dateStr: string) => {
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
  };

  const filterItems = [
    { key: "all", label: "All", count: stats?.total ?? total },
    { key: "unread", label: "Unread", count: stats?.unread ?? 0 },
    { key: "read", label: "Read", count: stats?.read ?? 0 },
    { key: "replied", label: "Replied", count: stats?.replied ?? 0 },
    { key: "archived", label: "Archived", count: stats?.archived ?? 0 },
  ];

  return (
    <div className="space-y-6">
      <ToolHelpModal toolId="admin-messages" isOpen={showHelp} onClose={closeHelp} />

      <AdminPageHeader
        kicker="IESAUI® · COMMUNICATIONS"
        title="Communications."
        subtitle="Manage public contact inquiries, live @iesaui.org domain inboxes, and outbound mail delivery events."
        action={
          <button
            type="button"
            onClick={openHelp}
            className={`${TACTILE_GHOST} inline-flex items-center gap-1.5 px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
          >
            <HelpCircle className="h-3.5 w-3.5" />
            <span>Guide</span>
          </button>
        }
        metrics={[
          {
            label: "Contact Unread",
            value: String(stats?.unread ?? 0),
            sublabel: `${stats?.total ?? total} total form inquiries`,
            accentColor: "#F02B42",
          },
          {
            label: "Inbox Unread",
            value: String(inboxStats?.unread ?? 0),
            sublabel: `${inboxStats?.total ?? 0} received @iesaui.org`,
            accentColor: "#84CC3D",
          },
          {
            label: "Replied",
            value: String((stats?.replied ?? 0) + (inboxStats?.replied ?? 0)),
            sublabel: "Form + domain replies",
            accentColor: "#3EA898",
          },
          {
            label: "Suppressed",
            value: String(inboxStats?.suppressionsCount ?? 0),
            sublabel: "Hard bounces & complaints",
            accentColor: "#8E74D1",
          },
        ]}
      />

      {/* Primary Section Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-white/15 pb-3">
        {[
          {
            key: "contact" as const,
            label: "Contact Messages",
            icon: Mail,
            badge: stats?.unread ?? 0,
            badgeColor: "bg-[#F02B42] text-white",
          },
          {
            key: "inbox" as const,
            label: "Domain Inbox",
            icon: Inbox,
            badge: inboxStats?.unread ?? 0,
            badgeColor: "bg-[#84CC3D] text-[#070707]",
          },
          {
            key: "events" as const,
            label: "Mail Events",
            icon: Activity,
            badge: inboxStats?.suppressionsCount ?? 0,
            badgeColor: "bg-white/15 text-white",
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => switchTab(tab.key)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] border transition-colors cursor-pointer ${
                active
                  ? "bg-white text-[#070707] border-white"
                  : "bg-[#121215] text-white/65 border-white/15 hover:text-white hover:border-white/35"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
              {tab.badge > 0 && (
                <span className={`px-1.5 py-0.5 text-[9px] tabular-nums ${tab.badgeColor}`}>
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {activeTab === "inbox" ? (
        <AdminDomainInbox stats={inboxStats} onStatsRefresh={() => void fetchInboxStats()} />
      ) : activeTab === "events" ? (
        <AdminEmailEventsPanel />
      ) : (
        <>
      {/* Unified Status Filter Bar */}
      <div className="flex flex-wrap gap-1.5 border border-white/15 bg-[#121215] p-1.5">
        {filterItems.map((item) => {
          const active = statusFilter === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => handleFilterChange(item.key)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                active
                  ? "bg-white text-[#070707]"
                  : "text-white/60 hover:text-white hover:bg-[#1E1E24]"
              }`}
            >
              <span>{item.label}</span>
              <span
                className={`px-1.5 py-0.5 text-[9.5px] tabular-nums ${
                  active ? "bg-[#070707] text-white" : "bg-white/10 text-white/75"
                }`}
              >
                {item.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Split-Pane Inbox */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Message List */}
        <div className="lg:col-span-7 space-y-2.5">
          {loading ? (
            <div className={`${ADMIN_PANEL} py-20 flex flex-col items-center justify-center gap-3`}>
              <GearSpinner size={30} tone="light" label="Loading messages" />
              <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/50">
                Loading inbox...
              </p>
            </div>
          ) : messages.length === 0 ? (
            <div className={`${ADMIN_PANEL} py-16 text-center space-y-2`}>
              <Mail className="h-8 w-8 text-white/25 mx-auto" />
              <p className="font-display font-medium text-lg text-white">No messages</p>
              <p className="text-sm text-white/45">
                {statusFilter !== "all"
                  ? `No ${statusFilter} messages found.`
                  : "No contact form submissions yet."}
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const style = STATUS_STYLES[msg.status] || STATUS_STYLES.unread;
              const isSelected = selected?._id === msg._id;
              return (
                <button
                  key={msg._id}
                  type="button"
                  onClick={() => void openMessage(msg)}
                  className={`w-full text-left p-4 sm:p-5 border transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-[#16161B] border-[#84CC3D]"
                      : msg.status === "unread"
                        ? "bg-[#121215] border-white/25 hover:border-white/45"
                        : "bg-[#121215] border-white/[0.09] hover:border-white/25"
                  }`}
                  style={
                    msg.status === "unread" && !isSelected
                      ? { borderLeftWidth: 3, borderLeftColor: "#F02B42" }
                      : undefined
                  }
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2">
                        {msg.status === "unread" && (
                          <span className="h-2 w-2 bg-[#F02B42] shrink-0" />
                        )}
                        <h3
                          className={`font-display font-medium text-sm sm:text-base truncate ${
                            msg.status === "unread" ? "text-white" : "text-white/75"
                          }`}
                        >
                          {msg.subject}
                        </h3>
                      </div>
                      <p className="font-mono text-[10px] text-white/45 truncate">
                        {msg.name} · {msg.email}
                      </p>
                      <p className="text-xs text-white/55 line-clamp-2 leading-relaxed pt-0.5">
                        {msg.message}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span
                        className={`px-2 py-0.5 border font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] ${style.className}`}
                      >
                        {style.label}
                      </span>
                      <span className="font-mono text-[9.5px] text-white/40 whitespace-nowrap">
                        {formatDate(msg.createdAt)}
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

        {/* Sticky Detail Panel */}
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
                    aria-label="Close detail"
                    className="h-8 w-8 border border-white/15 bg-[#0B0B0E] inline-flex items-center justify-center text-white/60 hover:border-[#F02B42] hover:text-white shrink-0 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-white/65 space-y-0.5">
                    <p className="font-medium text-white">{selected.name}</p>
                    <p className="font-mono text-[10.5px] text-white/50">{selected.email}</p>
                    <p className="font-mono text-[10px] text-white/40">
                      {formatDate(selected.createdAt)}
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 border font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] ${
                      (STATUS_STYLES[selected.status] || STATUS_STYLES.unread).className
                    }`}
                  >
                    {(STATUS_STYLES[selected.status] || STATUS_STYLES.unread).label}
                  </span>
                </div>
              </div>

              <div className="p-5 border-b border-dashed border-white/12 space-y-4">
                <p className="text-sm text-white/80 whitespace-pre-wrap leading-relaxed">
                  {selected.message}
                </p>

                {selected.replyMessage && (
                  <div className="p-3.5 border border-[#3EA898]/40 bg-[#3EA898]/10 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] text-[#7DE2D1]">
                      <span>Reply Sent{selected.repliedBy ? ` · ${selected.repliedBy}` : ""}</span>
                      {selected.repliedAt && (
                        <span className="text-white/45">{formatDate(selected.repliedAt)}</span>
                      )}
                    </div>
                    <p className="text-xs text-white/80 whitespace-pre-wrap leading-relaxed">
                      {selected.replyMessage}
                    </p>
                  </div>
                )}
              </div>

              <div className="p-5 space-y-4">
                <div>
                  <label className={ADMIN_LABEL}>Internal Admin Note</label>
                  <textarea
                    value={adminNote}
                    onChange={(e) => setAdminNote(e.target.value)}
                    placeholder="Add an internal note..."
                    rows={3}
                    className={`${ADMIN_INPUT} resize-none`}
                  />
                </div>

                <PermissionGate anyPermission={["contact:manage", "messages:manage"]}>
                  <div className="space-y-3">
                    {/* Joined Tactile Action Rail (Mark Replied · Archive · Delete) */}
                    <div className="flex items-center gap-[6px]">
                      <button
                        type="button"
                        onClick={() =>
                          void updateMessage(selected._id, {
                            adminNote,
                            status: "replied",
                          })
                        }
                        disabled={saving}
                        className={`${TACTILE_SNOW} nd-tactile-join-left flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] disabled:opacity-45 cursor-pointer`}
                      >
                        {saving ? (
                          <GearSpinner size={12} tone="dark" label="Saving" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        <span>Mark Replied</span>
                      </button>

                      {selected.status !== "archived" && (
                        <button
                          type="button"
                          onClick={() => setArchiveTarget(selected)}
                          className={`${TACTILE_GHOST} nd-tactile-join-mid inline-flex items-center gap-1.5 px-3.5 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] cursor-pointer`}
                        >
                          <Archive className="h-3.5 w-3.5" />
                          <span>Archive</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setDeleteTarget(selected)}
                        aria-label="Delete message"
                        title="Delete message"
                        className={`${TACTILE_CRIMSON} nd-tactile-join-right inline-flex items-center justify-center px-3.5 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] cursor-pointer`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {adminNote !== (selected.adminNote || "") && (
                      <button
                        type="button"
                        onClick={() => void updateMessage(selected._id, { adminNote })}
                        disabled={saving}
                        className={`${TACTILE_GHOST} w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] disabled:opacity-45 cursor-pointer`}
                      >
                        <Save className="h-3.5 w-3.5" />
                        <span>Save Note Only</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={openReplyModal}
                      className={`${TACTILE_CRIMSON} w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
                    >
                      <Mail className="h-3.5 w-3.5" />
                      <span>Reply via Email</span>
                    </button>
                  </div>
                </PermissionGate>
              </div>
            </div>
          ) : (
            <div className={`${ADMIN_PANEL} py-16 text-center space-y-2`}>
              <Mail className="h-7 w-7 text-white/25 mx-auto" />
              <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-white/50">
                Select a message to inspect
              </p>
            </div>
          )}
        </div>
      </div>
        </>
      )}

      {/* Real Email Reply Modal */}
      <AdminModal
        isOpen={replyOpen}
        onClose={() => !sendingReply && setReplyOpen(false)}
        title="Reply via Email"
        description={selected ? `To: ${selected.name} <${selected.email}>` : ""}
        kicker="DIRECT DISPATCH"
        accentColor="#3EA898"
        size="md"
        closeOnOverlayClick={!sendingReply}
        closeOnEscape={!sendingReply}
        footer={
          <div className="w-full flex flex-wrap items-center justify-between gap-2.5">
            {selected && (
              <a
                href={`mailto:${selected.email}?subject=${encodeURIComponent(replySubject)}`}
                className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-white/50 hover:text-white transition-colors"
              >
                <ExternalLink className="h-3 w-3" />
                <span>Open Mail App</span>
              </a>
            )}
            <div className="flex items-center gap-[6px]">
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
                form="contact-reply-form"
                disabled={sendingReply || replyBody.trim().length < 3}
                className={`${TACTILE_SNOW} nd-tactile-join-right inline-flex items-center gap-2 px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-45 cursor-pointer`}
              >
                {sendingReply ? (
                  <GearSpinner size={13} tone="dark" label="Sending reply" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                <span>{sendingReply ? "Sending..." : "Send Reply"}</span>
              </button>
            </div>
          </div>
        }
      >
        <form id="contact-reply-form" onSubmit={handleSendReply} className="space-y-4">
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
            <label className={ADMIN_LABEL}>Reply Message</label>
            <textarea
              required
              rows={6}
              value={replyBody}
              onChange={(e) => setReplyBody(e.target.value)}
              placeholder={`Write your response to ${selected?.name || "the sender"}...`}
              className={`${ADMIN_INPUT} resize-none`}
            />
            <p className="mt-1.5 text-[11px] text-white/45">
              Sent directly via the portal email service with the original inquiry quoted below.
            </p>
          </div>
        </form>
      </AdminModal>

      <AdminConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Message"
        message={`Permanently delete "${deleteTarget?.subject || ""}"? This cannot be undone.`}
        confirmLabel="Delete"
        variant="danger"
        isLoading={deleting}
      />

      <AdminConfirmModal
        isOpen={Boolean(archiveTarget)}
        onClose={() => !archiving && setArchiveTarget(null)}
        onConfirm={handleArchive}
        title="Archive Message"
        message={`Archive "${archiveTarget?.subject || ""}"? You can retrieve it anytime under Archived.`}
        confirmLabel="Archive"
        variant="warning"
        isLoading={archiving}
      />
    </div>
  );
}

function AdminMessagesPageWithSuspense() {
  return (
    <Suspense fallback={null}>
      <AdminMessagesPage />
    </Suspense>
  );
}

export default withAuth(AdminMessagesPageWithSuspense, {
  anyPermission: ["contact:view", "contact:manage", "messages:manage"],
});
