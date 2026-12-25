"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "@/context/AuthContext";
import { getApiUrl } from "@/lib/api";
import Link from "next/link";
import { buildMessagesHref } from "@/lib/messaging";
import { interpolatePersonalization } from "@/lib/personalization";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { useScrollLock } from "@/hooks/useScrollLock";

interface Notification {
  _id: string;
  userId: string;
  type: string;
  title: string;
  message: string;
  link?: string | null;
  relatedId?: string | null;
  isRead: boolean;
  createdAt: string;
}

const TYPE_DOT: Record<string, string> = {
  announcement: "bg-[#8E74D1]",
  event: "bg-[#3EA898]",
  payment: "bg-[#E0B434]",
  message: "bg-[#8E74D1]",
  message_request: "bg-[#F02B42]",
  message_request_accepted: "bg-[#3EA898]",
  study_group_message: "bg-[#3EA898]",
  study_group: "bg-[#3EA898]",
  transfer_approved: "bg-[#84CC3D]",
  transfer_rejected: "bg-[#F02B42]",
  role_assigned: "bg-[#84CC3D]",
  enrollment: "bg-[#8E74D1]",
  system: "bg-black/35",
  admin_transfer: "bg-[#E0B434]",
  admin_contact: "bg-[#3EA898]",
  admin_report: "bg-[#F02B42]",
  admin_resource: "bg-[#8E74D1]",
  admin_alumni: "bg-[#84CC3D]",
  admin_donation: "bg-[#84CC3D]",
  admin_team_application: "bg-[#3EA898]",
  alumni_mentorship: "bg-[#F02B42]",
  alumni_opportunity: "bg-[#84CC3D]",
};

const TYPE_LABEL: Record<string, string> = {
  announcement: "Announcement",
  event: "Event",
  payment: "Payment",
  message: "Message",
  message_request: "Message Request",
  message_request_accepted: "Message Request",
  study_group_message: "Study Group",
  study_group: "Study Group",
  transfer_approved: "Transfer",
  transfer_rejected: "Transfer",
  role_assigned: "Role",
  enrollment: "Enrollment",
  system: "System",
  admin_transfer: "Transfer Proof",
  admin_contact: "Contact Inbox",
  admin_report: "Moderation",
  admin_resource: "Resource Review",
  admin_alumni: "Alumni Desk",
  admin_donation: "Donation Claim",
  admin_team_application: "Team Application",
  alumni_mentorship: "Mentorship",
  alumni_opportunity: "Opportunity",
};

const TYPE_ACTION_LABEL: Record<string, string> = {
  message: "Open chat",
  message_request: "Open chat",
  message_request_accepted: "Open chat",
  study_group_message: "Open chat",
  timetable: "View timetable",
  timetable_reminder: "View timetable",
  payment: "Pay now",
  transfer_approved: "View receipts",
  transfer_rejected: "Review transfer",
  event: "View event",
  announcement: "Read now",
  study_group: "Open group",
  admin_transfer: "Review proof",
  admin_contact: "Open inbox",
  admin_report: "Review report",
  admin_resource: "Review upload",
  admin_alumni: "Open desk",
  admin_donation: "Verify claim",
  admin_team_application: "Review app",
  alumni_mentorship: "Open inbox",
  alumni_opportunity: "View listing",
};

function timeAgo(ts: string): string {
  const diff = Date.now() - new Date(ts).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function NotificationBell({
  onUnreadCountChange,
  variant = "light",
  scope,
}: {
  onUnreadCountChange?: (count: number) => void;
  variant?: "light" | "dark";
  scope?: "admin" | "student" | "alumni";
}) {
  const isDark = variant === "dark";
  const scopeQuery = scope ? `scope=${scope}` : "";
  const listUrl = scopeQuery ? `/api/v1/notifications/?limit=20&${scopeQuery}` : "/api/v1/notifications/?limit=20";
  const countUrl = scopeQuery ? `/api/v1/notifications/unread-count?${scopeQuery}` : "/api/v1/notifications/unread-count";
  const markAllUrl = scopeQuery ? `/api/v1/notifications/mark-all-read?${scopeQuery}` : "/api/v1/notifications/mark-all-read";

  const { getAccessToken, user } = useAuth();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useScrollLock(open);

  const syncCount = useCallback(
    (next: number) => {
      setUnreadCount(next);
      onUnreadCountChange?.(next);
    },
    [onUnreadCountChange]
  );

  const fetchUnreadCountOnly = useCallback(async () => {
    if (!user) return;
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(countUrl), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const { count } = await res.json();
        if (typeof count === "number") syncCount(count);
      }
    } catch {
      // non-critical
    }
  }, [getAccessToken, user, syncCount, countUrl]);

  const fetchNotifications = useCallback(async () => {
    if (!user) return;
    try {
      setLoading(true);
      const token = await getAccessToken();
      const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};
      const [listRes, countRes] = await Promise.all([
        fetch(getApiUrl(listUrl), { headers }),
        fetch(getApiUrl(countUrl), { headers }),
      ]);

      if (listRes.ok) {
        const data: Notification[] = await listRes.json();
        setNotifications(Array.isArray(data) ? data : []);
      }
      if (countRes.ok) {
        const { count } = await countRes.json();
        if (typeof count === "number") syncCount(count);
      }
    } catch {
      // non-critical
    } finally {
      setLoading(false);
    }
  }, [getAccessToken, user, syncCount, listUrl, countUrl]);

  // Lightweight unread-count sync on mount + SSE + 5-min fallback; fetch full list only when opened
  useEffect(() => {
    void fetchUnreadCountOnly();
    const interval = setInterval(() => {
      void fetchUnreadCountOnly();
    }, 5 * 60 * 1000);

    const handleSSE = () => {
      if (open) {
        void fetchNotifications();
      } else {
        void fetchUnreadCountOnly();
      }
    };
    window.addEventListener("sse:notification", handleSSE);

    return () => {
      clearInterval(interval);
      window.removeEventListener("sse:notification", handleSSE);
    };
  }, [fetchUnreadCountOnly, fetchNotifications, open]);

  // Fetch full notification list when dropdown opens
  useEffect(() => {
    if (open) void fetchNotifications();
  }, [open, fetchNotifications]);

  useEffect(() => {
    function handler(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    if (open) {
      document.addEventListener("mousedown", handler);
      window.addEventListener("keydown", onKey);
    }
    return () => {
      document.removeEventListener("mousedown", handler);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const markAsRead = useCallback(
    async (id: string) => {
      try {
        const token = await getAccessToken();
        const res = await fetch(getApiUrl(`/api/v1/notifications/${id}/read`), {
          method: "PATCH",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (res.ok) {
          setNotifications((prev) =>
            prev.map((n) => (n._id === id ? { ...n, isRead: true } : n))
          );
          syncCount(Math.max(0, unreadCount - 1));
        }
      } catch {
        // ignore
      }
    },
    [getAccessToken, syncCount, unreadCount]
  );

  const markAllRead = useCallback(async () => {
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(markAllUrl), {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
        syncCount(0);
      }
    } catch {
      // ignore
    }
  }, [getAccessToken, syncCount, markAllUrl]);

  const NotificationRow = ({ n }: { n: Notification }) => {
    const resolvedLink = (() => {
      if (n.link) {
        const role = String(user?.role || "").toLowerCase();
        const isAdminLike = role === "admin" || role === "exco";
        if (
          n.type === "announcement" &&
          !isAdminLike &&
          n.link.startsWith("/admin/announcements")
        ) {
          const [, query] = n.link.split("?");
          return query ? `/dashboard/announcements?${query}` : "/dashboard/announcements";
        }
        return n.link;
      }

      const isMessageLike = [
        "message",
        "message_request",
        "message_request_accepted",
        "study_group_message",
      ].includes(n.type);
      if (isMessageLike) {
        return buildMessagesHref({
          context: "notification",
          contextId: n.relatedId || n._id,
          contextLabel: n.title || TYPE_LABEL[n.type] || "Notification",
        });
      }
      return null;
    })();
    const actionLabel = TYPE_ACTION_LABEL[n.type] || "Open";
    const displayTitle = interpolatePersonalization(n.title, user);
    const displayMessage = interpolatePersonalization(n.message, user);

    const inner = (
      <div className="flex items-start gap-3 px-4 py-3">
        <span
          className={`mt-1.5 h-2 w-2 shrink-0 ${TYPE_DOT[n.type] ?? "bg-black/30"}`}
          aria-hidden="true"
        />
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <p
              className={`text-xs leading-snug ${
                isDark
                  ? !n.isRead
                    ? "font-bold text-white"
                    : "font-normal text-white/70"
                  : !n.isRead
                    ? "font-bold text-[#070707]"
                    : "font-normal text-black/70"
              }`}
            >
              {displayTitle}
            </p>
            {!n.isRead && (
              <span className="mt-1 h-1.5 w-1.5 shrink-0 bg-[#F02B42]" aria-hidden="true" />
            )}
          </div>
          <p className={`text-[11px] mt-0.5 line-clamp-2 leading-relaxed ${isDark ? "text-white/55" : "text-black/55"}`}>
            {displayMessage}
          </p>
          <div className={`flex items-center gap-2 mt-1.5 flex-wrap font-mono text-[9px] uppercase tracking-wider ${isDark ? "text-white/45" : "text-black/45"}`}>
            <span>{timeAgo(n.createdAt)}</span>
            <span>·</span>
            <span>{TYPE_LABEL[n.type] ?? n.type}</span>
            {resolvedLink && (
              <span className="text-[#F02B42] font-bold">· {actionLabel} →</span>
            )}
          </div>
        </div>
      </div>
    );

    const className = isDark
      ? `block border-b border-white/[0.08] transition-colors cursor-pointer ${
          !n.isRead ? "bg-[#F02B42]/[0.10] hover:bg-[#F02B42]/[0.16]" : "bg-[#121215] hover:bg-[#1B1B20]"
        }`
      : `block border-b border-black/[0.08] transition-colors cursor-pointer ${
          !n.isRead ? "bg-[#FBF1EE]/50 hover:bg-[#FBF1EE]" : "bg-white hover:bg-[#FAFAFA]"
        }`;

    const handleClick = () => {
      setOpen(false);
      if (!n.isRead) void markAsRead(n._id);
    };

    if (resolvedLink) {
      return (
        <Link href={resolvedLink} onClick={handleClick} className={className}>
          {inner}
        </Link>
      );
    }
    return (
      <div
        onClick={handleClick}
        className={className}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === "Enter" && handleClick()}
      >
        {inner}
      </div>
    );
  };

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Sharp 0px architectural bell button */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        data-cursor="button"
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
        aria-expanded={open}
        className={`relative inline-flex h-8 w-8 items-center justify-center border transition-colors ${
          variant === "dark"
            ? open
              ? "bg-white text-[#070707] border-white"
              : "bg-white/[0.06] text-white border-white/15 hover:border-white/40"
            : open
              ? "bg-[#0B0B0B] text-white border-[#0B0B0B]"
              : "bg-[#FAFAFA] text-[#070707] border-black/20 hover:border-black"
        }`}
      >
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path
            fillRule="evenodd"
            d="M5.25 9a6.75 6.75 0 0 1 13.5 0v.75c0 2.123.8 4.057 2.118 5.52a.75.75 0 0 1-.297 1.206c-1.544.57-3.16.99-4.831 1.243a3.75 3.75 0 1 1-7.48 0 24.585 24.585 0 0 1-4.831-1.244.75.75 0 0 1-.298-1.205A8.217 8.217 0 0 0 5.25 9.75V9Zm4.502 8.9a2.25 2.25 0 1 0 4.496 0 25.057 25.057 0 0 1-4.496 0Z"
            clipRule="evenodd"
          />
        </svg>

        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-1.5 -right-1.5 z-10 inline-flex min-w-[16px] h-[16px] items-center justify-center bg-[#F02B42] px-1 text-[9px] font-mono font-bold leading-none text-white"
          >
            {unreadCount > 99 ? "99+" : unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {/* Architectural 0px Dropdown — outer wrapper owns fixed/absolute so .nd-depth never overrides it */}
      {open && (() => {
        const headerTitle =
          scope === "admin"
            ? "ADMIN ALERTS"
            : scope === "alumni"
              ? "ALUMNI NOTICES"
              : "NOTIFICATIONS";
        const emptyText =
          scope === "admin"
            ? "No pending admin alerts."
            : scope === "alumni"
              ? "You're all caught up. No alumni notices yet."
              : "You're all caught up. No notifications yet.";
        const footerHref =
          scope === "admin"
            ? "/admin/audit-logs"
            : scope === "alumni"
              ? "/alumni/mentorship?tab=inbox"
              : "/dashboard/announcements";
        const footerLabel =
          scope === "admin"
            ? "Open audit trail →"
            : scope === "alumni"
              ? "Open mentorship inbox →"
              : "View all notices →";

        return (
        <div
          data-lenis-prevent
          className="fixed left-3 right-3 top-14 z-[70] sm:absolute sm:left-auto sm:right-0 sm:top-[calc(100%+10px)] sm:w-[360px]"
        >
          <div
            className={`nd-dropdown-in overflow-hidden overscroll-contain ${
              isDark
                ? "bg-[#121215] border border-white/15 shadow-2xl text-white"
                : "nd-depth nd-depth-dark bg-white"
            }`}
          >
          <div className="bg-[#0B0B0B] text-white px-4 py-3.5 flex items-center justify-between gap-2 border-b border-white/10">
            <div className="flex items-center gap-2">
              <p className="nd-label text-[10px] text-white">{headerTitle}</p>
              {unreadCount > 0 && (
                <span className="bg-[#F02B42] text-white font-mono text-[9px] font-bold px-1.5 py-0.5">
                  {unreadCount} NEW
                </span>
              )}
            </div>
            <div className="flex items-center gap-3">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void markAllRead()}
                  className="font-mono text-[9px] font-bold uppercase tracking-wider text-[#84CC3D] hover:underline"
                >
                  Mark all read
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close notifications"
                className="text-white/55 hover:text-white text-xs leading-none"
              >
                ×
              </button>
            </div>
          </div>

          <div data-lenis-prevent className="max-h-[55vh] overflow-y-auto overscroll-contain minimal-scroll">
            {loading && notifications.length === 0 ? (
              <div className="flex items-center justify-center py-10">
                <GearSpinner size={18} tone={isDark ? "light" : "dark"} label="Loading notifications" />
              </div>
            ) : notifications.length === 0 ? (
              <div className={`px-4 py-10 text-center text-xs ${isDark ? "text-white/50" : "text-black/50"}`}>
                {emptyText}
              </div>
            ) : (
              notifications.map((n) => <NotificationRow key={n._id} n={n} />)
            )}
          </div>

          <div className={`px-4 py-2.5 flex items-center justify-between ${isDark ? "border-t border-white/10 bg-[#0B0B0E]" : "border-t border-black/10 bg-[#FAFAFA]"}`}>
            <Link
              href={footerHref}
              onClick={() => setOpen(false)}
              className={`font-mono text-[10px] font-bold uppercase tracking-wider transition-colors ${isDark ? "text-white/80 hover:text-[#84CC3D]" : "text-[#070707] hover:text-[#F02B42]"}`}
            >
              {footerLabel}
            </Link>
          </div>
          </div>
        </div>
        );
      })()}
    </div>
  );
}
