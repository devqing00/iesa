"use client";

import { useState, useEffect, useCallback } from "react";
import {
  listApplications,
  reviewApplication,
  fetchTeamRegistry,
} from "@/lib/api";
import type { TeamApplication, TeamRegistryEntry } from "@/lib/api";
import { PermissionGate } from "@/lib/withAuth";
import Pagination from "@/components/ui/Pagination";
import { GearSpinner } from "@/components/ui/GearSpinner";
import {
  ADMIN_INPUT,
  ADMIN_LABEL,
  ADMIN_PANEL,
  ADMIN_SELECT,
  AdminModal,
} from "@/components/admin/AdminModal";
import {
  TACTILE_CRIMSON,
  TACTILE_GHOST,
  TACTILE_SNOW,
} from "@/components/student/StudentPrimitives";

const STATUS_STYLES: Record<string, { className: string; label: string }> = {
  pending: {
    className: "border-[#E0B434]/45 bg-[#E0B434]/12 text-[#F6D570]",
    label: "Pending",
  },
  accepted: {
    className: "border-[#3EA898]/45 bg-[#3EA898]/12 text-[#7DE2D1]",
    label: "Accepted",
  },
  rejected: {
    className: "border-[#F02B42]/45 bg-[#F02B42]/12 text-[#FF8A96]",
    label: "Rejected",
  },
};

const APP_PAGE_SIZE = 10;

export default function ApplicationsTab() {
  const [applications, setApplications] = useState<TeamApplication[]>([]);
  const [totalApplications, setTotalApplications] = useState(0);
  const [loading, setLoading] = useState(true);
  const [filterTeam, setFilterTeam] = useState<string>("");
  const [filterStatus, setFilterStatus] = useState<string>("pending");
  const [teamOptions, setTeamOptions] = useState<TeamRegistryEntry[]>([]);

  const [reviewingApp, setReviewingApp] = useState<TeamApplication | null>(null);
  const [reviewAction, setReviewAction] = useState<"accepted" | "rejected">("accepted");
  const [reviewFeedback, setReviewFeedback] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [appPage, setAppPage] = useState(1);

  useEffect(() => {
    fetchTeamRegistry().then(setTeamOptions).catch(() => {});
  }, []);

  const fetchApplications = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string | number> = {
        limit: APP_PAGE_SIZE,
        skip: (appPage - 1) * APP_PAGE_SIZE,
      };
      if (filterTeam) params.unit = filterTeam;
      if (filterStatus) params.status = filterStatus;
      const data = await listApplications(params);
      setApplications(data.items ?? []);
      setTotalApplications(data.total ?? 0);
    } catch {
      // toast handled by api client
    } finally {
      setLoading(false);
    }
  }, [filterTeam, filterStatus, appPage]);

  useEffect(() => {
    void fetchApplications();
  }, [fetchApplications]);

  const handleReview = async () => {
    if (!reviewingApp) return;
    setSubmitting(true);
    try {
      await reviewApplication(reviewingApp.id, {
        status: reviewAction,
        feedback: reviewFeedback.trim() || undefined,
      });
      setReviewingApp(null);
      setReviewFeedback("");
      await fetchApplications();
    } catch {
      // toast handled by api client
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Stats */}
      <div className="grid grid-cols-2 gap-4">
        <div className={ADMIN_PANEL}>
          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-white/50">
            Showing
          </p>
          <p className="font-display font-medium text-2xl text-white mt-1 tabular-nums">
            {applications.length}
          </p>
        </div>
        <div className={ADMIN_PANEL}>
          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-white/50">
            Total Matching
          </p>
          <p className="font-display font-medium text-2xl text-[#3EA898] mt-1 tabular-nums">
            {totalApplications}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className={`${ADMIN_PANEL} grid grid-cols-1 sm:grid-cols-2 gap-3.5`}>
        <div>
          <label className={ADMIN_LABEL}>Team</label>
          <select
            value={filterTeam}
            onChange={(e) => {
              setFilterTeam(e.target.value);
              setAppPage(1);
            }}
            className={ADMIN_SELECT}
          >
            <option value="">All Teams</option>
            {teamOptions.map((t) => (
              <option key={t.slug} value={t.slug}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={ADMIN_LABEL}>Status</label>
          <select
            value={filterStatus}
            onChange={(e) => {
              setFilterStatus(e.target.value);
              setAppPage(1);
            }}
            className={ADMIN_SELECT}
          >
            <option value="">All</option>
            <option value="pending">Pending</option>
            <option value="accepted">Accepted</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
      </div>

      {/* List */}
      {loading ? (
        <div className={`${ADMIN_PANEL} py-16 flex items-center justify-center`}>
          <GearSpinner size={28} tone="light" label="Loading applications" />
        </div>
      ) : applications.length === 0 ? (
        <div className={`${ADMIN_PANEL} py-14 text-center font-mono text-[11px] uppercase tracking-[0.12em] text-white/45`}>
          No applications found.
        </div>
      ) : (
        <div className="space-y-3">
          {applications.map((app) => {
            const statusStyle = STATUS_STYLES[app.status] || STATUS_STYLES.pending;
            return (
              <article
                key={app.id}
                className="bg-[#121215] border border-white/[0.1] overflow-hidden"
              >
                <div className="px-5 py-3 bg-[#0B0B0E] border-b border-dashed border-white/12 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 border border-white/20 bg-white/[0.06] font-mono text-[9.5px] font-bold uppercase text-white">
                      {app.teamLabel}
                    </span>
                    {app.subTeam && (
                      <span className="px-2 py-0.5 border border-white/15 bg-white/[0.04] font-mono text-[9.5px] text-white/65">
                        {app.subTeam}
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 border font-mono text-[9.5px] font-bold uppercase ${statusStyle.className}`}
                    >
                      {statusStyle.label}
                    </span>
                  </div>
                  <span className="font-mono text-[10px] text-white/45">
                    {new Date(app.createdAt).toLocaleDateString("en-NG", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                  </span>
                </div>

                <div className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="flex-1 min-w-0 space-y-2.5">
                    <div>
                      <h3 className="font-display font-medium text-lg text-white">
                        {app.userName}
                      </h3>
                      <p className="font-mono text-[10px] text-white/45">
                        {app.userEmail}
                        {app.userGender ? ` · ${app.userGender.toUpperCase()}` : ""}
                        {app.userLevel ? ` · ${app.userLevel}` : ""}
                      </p>
                    </div>

                    <div>
                      <p className={ADMIN_LABEL + " !mb-0.5"}>Motivation</p>
                      <p className="text-sm text-white/75 leading-relaxed">{app.motivation}</p>
                    </div>

                    {app.skills && (
                      <div>
                        <p className={ADMIN_LABEL + " !mb-0.5"}>Skills</p>
                        <p className="text-sm text-white/70">{app.skills}</p>
                      </div>
                    )}

                    {app.feedback && (
                      <div className="p-3 bg-[#0B0B0E] border border-white/10 text-xs text-white/65 italic">
                        &ldquo;{app.feedback}&rdquo;
                        {app.reviewerName ? ` — ${app.reviewerName}` : ""}
                      </div>
                    )}
                  </div>

                  {app.status === "pending" && (
                    <PermissionGate permission="team:review">
                      <div className="flex sm:flex-col gap-[6px] shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setReviewingApp(app);
                            setReviewAction("accepted");
                            setReviewFeedback("");
                          }}
                          className={`${TACTILE_SNOW} px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] cursor-pointer`}
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setReviewingApp(app);
                            setReviewAction("rejected");
                            setReviewFeedback("");
                          }}
                          className={`${TACTILE_CRIMSON} px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] cursor-pointer`}
                        >
                          Reject
                        </button>
                      </div>
                    </PermissionGate>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {totalApplications > APP_PAGE_SIZE && (
        <Pagination
          page={appPage}
          totalPages={Math.ceil(totalApplications / APP_PAGE_SIZE)}
          onPage={setAppPage}
          variant="dark"
        />
      )}

      <AdminModal
        isOpen={Boolean(reviewingApp)}
        onClose={() => !submitting && setReviewingApp(null)}
        title={`${reviewAction === "accepted" ? "Accept" : "Reject"} Application`}
        description={reviewingApp ? `${reviewingApp.userName} · ${reviewingApp.teamLabel}` : ""}
        kicker="DECISION"
        accentColor={reviewAction === "accepted" ? "#3EA898" : "#F02B42"}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setReviewingApp(null)}
              className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleReview()}
              disabled={submitting}
              className={`${
                reviewAction === "accepted" ? TACTILE_SNOW : TACTILE_CRIMSON
              } nd-tactile-join-right inline-flex items-center gap-2 px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-45 cursor-pointer`}
            >
              {submitting && (
                <GearSpinner
                  size={12}
                  tone={reviewAction === "accepted" ? "dark" : "light"}
                  label="Processing"
                />
              )}
              <span>
                {submitting
                  ? "Processing..."
                  : `Confirm ${reviewAction === "accepted" ? "Accept" : "Reject"}`}
              </span>
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setReviewAction("accepted")}
              className={`py-2.5 border font-mono text-[10.5px] font-bold uppercase cursor-pointer ${
                reviewAction === "accepted"
                  ? "bg-[#3EA898] text-[#070707] border-[#3EA898]"
                  : "bg-[#0B0B0E] text-white/60 border-white/15"
              }`}
            >
              Accept
            </button>
            <button
              type="button"
              onClick={() => setReviewAction("rejected")}
              className={`py-2.5 border font-mono text-[10.5px] font-bold uppercase cursor-pointer ${
                reviewAction === "rejected"
                  ? "bg-[#F02B42] text-white border-[#F02B42]"
                  : "bg-[#0B0B0E] text-white/60 border-white/15"
              }`}
            >
              Reject
            </button>
          </div>
          <div>
            <label className={ADMIN_LABEL}>Feedback (optional)</label>
            <textarea
              value={reviewFeedback}
              onChange={(e) => setReviewFeedback(e.target.value)}
              placeholder={
                reviewAction === "accepted"
                  ? "Welcome message or next steps..."
                  : "Reason for rejection..."
              }
              rows={3}
              maxLength={500}
              className={`${ADMIN_INPUT} resize-none`}
            />
          </div>
        </div>
      </AdminModal>
    </div>
  );
}
