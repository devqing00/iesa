"use client";

import { useState, useEffect, useCallback } from "react";
import {
  ArrowRight,
  CheckCircle2,
  HelpCircle,
  ShieldAlert,
  Volume2,
  VolumeX,
} from "lucide-react";
import { toast } from "sonner";
import { getApiUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { withAuth } from "@/lib/withAuth";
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

interface Report {
  id: string;
  reporterId: string;
  reporterName: string;
  reporterEmail: string;
  reportedUserId: string;
  reportedUserName: string;
  reportedUserEmail: string;
  reason: string;
  messageIds: string[];
  status: "pending" | "reviewed" | "dismissed";
  adminNote?: string;
  createdAt: string;
  reviewedAt?: string;
}

interface MutedUser {
  userId: string;
  userName: string;
  userEmail: string;
  reason: string;
  mutedAt: string;
  mutedUntil: string;
}

type Tab = "reports" | "muted";

/* ─── Component ──────────────────────────── */

function ModerationPage() {
  const { getAccessToken } = useAuth();
  const { showHelp, openHelp, closeHelp } = useToolHelp("admin-moderation");

  const [tab, setTab] = useState<Tab>("reports");
  const [reports, setReports] = useState<Report[]>([]);
  const [mutedUsers, setMutedUsers] = useState<MutedUser[]>([]);
  const [loading, setLoading] = useState(true);

  // Review modal
  const [reviewReport, setReviewReport] = useState<Report | null>(null);
  const [reviewAction, setReviewAction] = useState<"mute" | "dismiss">("mute");
  const [muteDays, setMuteDays] = useState(7);
  const [adminNote, setAdminNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Unmute confirm
  const [unmuteTarget, setUnmuteTarget] = useState<MutedUser | null>(null);
  const [unmuting, setUnmuting] = useState(false);

  const apiFetch = useCallback(
    async (path: string, opts?: RequestInit) => {
      const token = await getAccessToken();
      return fetch(getApiUrl(path), {
        ...opts,
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          ...(opts?.headers || {}),
        },
      });
    },
    [getAccessToken],
  );

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [reportsRes, mutedRes] = await Promise.all([
        apiFetch("/api/v1/admin/messages/reports"),
        apiFetch("/api/v1/admin/messages/muted-users"),
      ]);
      if (reportsRes.ok) {
        setReports((await reportsRes.json()) as Report[]);
      }
      if (mutedRes.ok) {
        setMutedUsers((await mutedRes.json()) as MutedUser[]);
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const handleReview = async () => {
    if (!reviewReport) return;
    setSubmitting(true);
    try {
      const res = await apiFetch(
        `/api/v1/admin/messages/reports/${reviewReport.id}/review`,
        {
          method: "POST",
          body: JSON.stringify({
            action: reviewAction,
            muteDays: reviewAction === "mute" ? muteDays : undefined,
            adminNote: adminNote.trim() || undefined,
          }),
        },
      );
      if (!res.ok) await throwApiError(res, "update moderation status");
      toast.success(
        reviewAction === "mute"
          ? `User muted for ${muteDays} days`
          : "Report dismissed",
      );
      setReviewReport(null);
      setAdminNote("");
      setMuteDays(7);
      await fetchAll();
    } catch (err) {
      toast.error(getErrorMessage(err, "Action failed"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnmute = async () => {
    if (!unmuteTarget) return;
    setUnmuting(true);
    try {
      const res = await apiFetch(
        `/api/v1/admin/messages/muted-users/${unmuteTarget.userId}`,
        { method: "DELETE" },
      );
      if (!res.ok) await throwApiError(res, "unmute user");
      toast.success(`${unmuteTarget.userName} has been unmuted`);
      setUnmuteTarget(null);
      await fetchAll();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to unmute user"));
    } finally {
      setUnmuting(false);
    }
  };

  const pendingCount = reports.filter((r) => r.status === "pending").length;
  const resolvedCount = reports.filter((r) => r.status !== "pending").length;

  return (
    <div className="space-y-6">
      <ToolHelpModal toolId="admin-moderation" isOpen={showHelp} onClose={closeHelp} />

      <AdminPageHeader
        kicker="IESAUI® · SAFETY & TRUST"
        title="Chat Moderation."
        subtitle="Review flagged conversations, issue temporary chat mutes, and restore access."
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
            label: "Pending Reports",
            value: String(pendingCount),
            sublabel: "Require admin review",
            accentColor: "#F02B42",
          },
          {
            label: "Total Reports",
            value: String(reports.length),
            sublabel: "All recorded flags",
            accentColor: "#E0B434",
          },
          {
            label: "Muted Users",
            value: String(mutedUsers.length),
            sublabel: "Currently restricted",
            accentColor: "#8E74D1",
          },
          {
            label: "Resolved",
            value: String(resolvedCount),
            sublabel: "Reviewed or dismissed",
            accentColor: "#3EA898",
          },
        ]}
      />

      {/* Sharp Tab Switcher */}
      <div className="inline-flex border border-white/15 bg-[#121215] p-1 gap-1">
        <button
          type="button"
          onClick={() => setTab("reports")}
          className={`inline-flex items-center gap-2 px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
            tab === "reports"
              ? "bg-white text-[#070707]"
              : "text-white/60 hover:text-white"
          }`}
        >
          <ShieldAlert className="h-3.5 w-3.5" />
          <span>Reports</span>
          {pendingCount > 0 && (
            <span className="px-1.5 py-0.5 bg-[#F02B42] text-white text-[9.5px] tabular-nums">
              {pendingCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setTab("muted")}
          className={`inline-flex items-center gap-2 px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
            tab === "muted"
              ? "bg-white text-[#070707]"
              : "text-white/60 hover:text-white"
          }`}
        >
          <VolumeX className="h-3.5 w-3.5" />
          <span>Muted Users</span>
          {mutedUsers.length > 0 && (
            <span className="px-1.5 py-0.5 bg-[#E0B434] text-[#070707] text-[9.5px] tabular-nums">
              {mutedUsers.length}
            </span>
          )}
        </button>
      </div>

      {/* Content */}
      {loading ? (
        <div className={`${ADMIN_PANEL} py-20 flex flex-col items-center justify-center gap-3`}>
          <GearSpinner size={32} tone="light" label="Loading moderation data" />
          <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/50">
            Loading moderation queue...
          </p>
        </div>
      ) : tab === "reports" ? (
        reports.length === 0 ? (
          <div className={`${ADMIN_PANEL} py-16 text-center space-y-2`}>
            <CheckCircle2 className="h-9 w-9 text-[#3EA898] mx-auto" />
            <p className="font-display font-medium text-lg text-white">No reports to review</p>
            <p className="text-sm text-white/45">Everything looks clear.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {reports.map((report) => (
              <article
                key={report.id}
                className="bg-[#121215] border border-white/[0.1] p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                style={
                  report.status === "pending"
                    ? { borderLeftWidth: 3, borderLeftColor: "#F02B42" }
                    : undefined
                }
              >
                <div className="flex-1 min-w-0 space-y-2.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`px-2 py-0.5 border font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] ${
                        report.status === "pending"
                          ? "border-[#F02B42]/50 bg-[#F02B42]/15 text-[#FF8A96]"
                          : report.status === "reviewed"
                            ? "border-[#3EA898]/45 bg-[#3EA898]/15 text-[#7DE2D1]"
                            : "border-white/15 bg-white/[0.06] text-white/55"
                      }`}
                    >
                      {report.status}
                    </span>
                    <span className="font-mono text-[10px] text-white/45">
                      {new Date(report.createdAt).toLocaleDateString("en-NG", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap text-xs">
                    <span className="font-medium text-white">{report.reporterName}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-white/35" />
                    <span className="font-medium text-[#FF8A96]">
                      {report.reportedUserName}
                    </span>
                    <span className="font-mono text-[10px] text-white/40">
                      ({report.reportedUserEmail})
                    </span>
                  </div>

                  <div className="p-3 bg-[#0B0B0E] border border-white/10 text-sm text-white/80 leading-relaxed">
                    {report.reason}
                  </div>

                  {report.adminNote && (
                    <p className="font-mono text-[10.5px] text-white/50 italic">
                      Note: {report.adminNote}
                    </p>
                  )}
                </div>

                {report.status === "pending" && (
                  <button
                    type="button"
                    onClick={() => {
                      setReviewReport(report);
                      setReviewAction("mute");
                      setAdminNote("");
                      setMuteDays(7);
                    }}
                    className={`${TACTILE_CRIMSON} px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.12em] shrink-0 cursor-pointer`}
                  >
                    Review
                  </button>
                )}
              </article>
            ))}
          </div>
        )
      ) : mutedUsers.length === 0 ? (
        <div className={`${ADMIN_PANEL} py-16 text-center space-y-2`}>
          <Volume2 className="h-9 w-9 text-white/25 mx-auto" />
          <p className="font-display font-medium text-lg text-white">No muted users</p>
          <p className="text-sm text-white/45">All students currently have messaging access.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {mutedUsers.map((user) => (
            <article
              key={user.userId}
              className="bg-[#121215] border border-white/[0.1] p-5 flex items-center gap-4"
            >
              <div className="h-10 w-10 bg-[#F02B42]/15 border border-[#F02B42]/45 flex items-center justify-center shrink-0 font-mono text-xs font-bold text-[#FF8A96]">
                {user.userName
                  .split(" ")
                  .map((n) => n[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-medium text-sm text-white truncate">{user.userName}</p>
                <p className="font-mono text-[10px] text-white/45 truncate">
                  {user.userEmail}
                </p>
                <p className="text-xs text-white/55 mt-1">
                  Muted until{" "}
                  {new Date(user.mutedUntil).toLocaleDateString("en-NG", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}
                  {user.reason ? ` — ${user.reason}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUnmuteTarget(user)}
                className={`${TACTILE_SNOW} px-3.5 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] shrink-0 cursor-pointer`}
              >
                Unmute
              </button>
            </article>
          ))}
        </div>
      )}

      {/* Review Report Modal */}
      <AdminModal
        isOpen={Boolean(reviewReport)}
        onClose={() => !submitting && setReviewReport(null)}
        title="Review Report"
        description={
          reviewReport
            ? `Report against ${reviewReport.reportedUserName} by ${reviewReport.reporterName}`
            : ""
        }
        kicker="MODERATION ACTION"
        accentColor={reviewAction === "mute" ? "#F02B42" : "#3EA898"}
        size="md"
        closeOnOverlayClick={!submitting}
        closeOnEscape={!submitting}
        footer={
          <>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setReviewReport(null)}
              className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-45 cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleReview()}
              className={`${
                reviewAction === "mute" ? TACTILE_CRIMSON : TACTILE_SNOW
              } nd-tactile-join-right inline-flex items-center gap-2 px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-45 cursor-pointer`}
            >
              {submitting && (
                <GearSpinner
                  size={13}
                  tone={reviewAction === "mute" ? "light" : "dark"}
                  label="Processing"
                />
              )}
              <span>
                {submitting
                  ? "Processing..."
                  : reviewAction === "mute"
                    ? `Mute ${muteDays} Days`
                    : "Dismiss Report"}
              </span>
            </button>
          </>
        }
      >
        {reviewReport && (
          <div className="space-y-4">
            <div className="p-3.5 bg-[#0B0B0E] border border-white/12">
              <p className={ADMIN_LABEL + " !mb-1"}>Flagged Reason</p>
              <p className="text-sm text-white/85 leading-relaxed">{reviewReport.reason}</p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setReviewAction("mute")}
                className={`py-2.5 border font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                  reviewAction === "mute"
                    ? "bg-[#F02B42] text-white border-[#F02B42]"
                    : "bg-[#0B0B0E] text-white/60 border-white/15 hover:border-white/40"
                }`}
              >
                Mute User
              </button>
              <button
                type="button"
                onClick={() => setReviewAction("dismiss")}
                className={`py-2.5 border font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                  reviewAction === "dismiss"
                    ? "bg-[#3EA898] text-[#070707] border-[#3EA898]"
                    : "bg-[#0B0B0E] text-white/60 border-white/15 hover:border-white/40"
                }`}
              >
                Dismiss
              </button>
            </div>

            {reviewAction === "mute" && (
              <div>
                <label className={ADMIN_LABEL}>Mute Duration (days)</label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={muteDays}
                  onChange={(e) => setMuteDays(Math.max(1, Number(e.target.value) || 1))}
                  className={ADMIN_INPUT}
                />
              </div>
            )}

            <div>
              <label className={ADMIN_LABEL}>Admin Note (optional)</label>
              <textarea
                value={adminNote}
                onChange={(e) => setAdminNote(e.target.value)}
                placeholder="Internal note about this decision..."
                rows={2}
                className={`${ADMIN_INPUT} resize-none`}
              />
            </div>
          </div>
        )}
      </AdminModal>

      <AdminConfirmModal
        isOpen={Boolean(unmuteTarget)}
        onClose={() => !unmuting && setUnmuteTarget(null)}
        onConfirm={handleUnmute}
        title="Unmute User"
        message={`Restore messaging access for ${unmuteTarget?.userName || "this user"}?`}
        confirmLabel="Unmute"
        variant="default"
        isLoading={unmuting}
      />
    </div>
  );
}

export default withAuth(ModerationPage, {
  anyPermission: ["messages:manage", "message:moderate"],
});
