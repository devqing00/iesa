"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { ArrowLeft, Search, Shield } from "lucide-react";
import { getAuditLogs, type AuditLogResponse } from "@/lib/api/audit";
import { usePermissions } from "@/context/PermissionsContext";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { ADMIN_INPUT, ADMIN_PANEL, ADMIN_SELECT } from "@/components/admin/AdminModal";
import { TACTILE_CRIMSON, TACTILE_GHOST, TACTILE_SNOW } from "@/components/student/StudentPrimitives";

function getActionBadgeClass(action: string): string {
  if (action.includes("assigned")) return "border-[#3EA898]/50 bg-[#3EA898]/15 text-[#7DE2D1]";
  if (action.includes("revoked")) return "border-[#F02B42]/50 bg-[#F02B42]/15 text-[#FF8594]";
  return "border-[#8E74D1]/50 bg-[#8E74D1]/15 text-[#C4B5FD]";
}

export default function RoleAuditLogsPage() {
  const { hasPermission, loading: permsLoading } = usePermissions();
  const [logs, setLogs] = useState<AuditLogResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState("role.assigned");
  const [emailFilter, setEmailFilter] = useState("");
  const [skip, setSkip] = useState(0);
  const limit = 20;

  const canView = hasPermission("audit:view");

  const fetchLogs = useCallback(
    async (resetPage = false) => {
      try {
        if (resetPage) setSkip(0);
        setLoading(true);
        const data = await getAuditLogs({
          action: actionFilter || undefined,
          actor_email: emailFilter || undefined,
          limit,
          skip: resetPage ? 0 : skip,
        });
        setLogs(data);
      } catch (err) {
        console.error("Failed to fetch audit logs:", err);
      } finally {
        setLoading(false);
      }
    },
    [actionFilter, emailFilter, skip],
  );

  useEffect(() => {
    if (!permsLoading && canView) {
      void fetchLogs();
    }
  }, [permsLoading, canView, fetchLogs]);

  if (permsLoading) {
    return (
      <div className="min-h-[420px] bg-[#121215] border border-white/[0.1] flex flex-col items-center justify-center gap-4">
        <GearSpinner size={44} tone="light" accentColor="#8E74D1" label="Checking permissions" />
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/45">
          Checking access
        </span>
      </div>
    );
  }

  if (!canView) {
    return (
      <div className="min-h-[420px] bg-[#121215] border border-[#F02B42]/40 border-t-[3px] border-t-[#F02B42] p-8 flex flex-col items-center justify-center text-center gap-4">
        <Shield className="h-10 w-10 text-[#F02B42]" />
        <h2 className="font-display !font-medium text-2xl text-white">Access Restricted</h2>
        <p className="text-sm text-white/55 max-w-sm">
          You need audit log viewing permissions to inspect permission elevations and role changes.
        </p>
        <Link
          href="/admin/roles"
          className={`${TACTILE_SNOW} px-5 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em]`}
        >
          ← Back to Roles
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      <AdminPageHeader
        kicker="PEOPLE & GOVERNANCE · AUDIT TRAIL"
        title="Role Audit Logs."
        subtitle="Record of permission changes, role assignments, and revocations."
        action={
          <Link
            href="/admin/roles"
            className={`${TACTILE_GHOST} inline-flex items-center gap-2 px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em]`}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Roles</span>
          </Link>
        }
        metrics={[
          {
            label: "SHOWN ENTRIES",
            value: String(logs.length),
            sublabel: `Limit ${limit} per page`,
            accentColor: "#8E74D1",
          },
          {
            label: "ACTIVE FILTER",
            value: actionFilter ? actionFilter.split(".").pop()?.toUpperCase() || "ALL" : "ALL",
            sublabel: "Event action filter",
            accentColor: "#3EA898",
          },
          {
            label: "CURRENT PAGE",
            value: String(Math.floor(skip / limit) + 1),
            sublabel: "Offset pagination",
            accentColor: "#E0B434",
          },
          {
            label: "SCOPE",
            value: "Roles",
            sublabel: "Roles & permissions",
            accentColor: "#F02B42",
          },
        ]}
      />

      <section className={`${ADMIN_PANEL} space-y-5`}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void fetchLogs(true);
          }}
          className="grid grid-cols-1 md:grid-cols-[1fr_200px_auto] gap-3 border-b border-dashed border-white/15 pb-4"
        >
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-white/35" />
            <input
              type="text"
              placeholder="Filter by admin email..."
              value={emailFilter}
              onChange={(e) => setEmailFilter(e.target.value)}
              className={`${ADMIN_INPUT} pl-9`}
            />
          </div>
          <select
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setSkip(0);
            }}
            aria-label="Filter by action"
            className={ADMIN_SELECT}
          >
            <option value="">All Actions</option>
            <option value="role.assigned">Role Assigned</option>
            <option value="role.revoked">Role Revoked</option>
            <option value="user.role_changed">Role Changed</option>
          </select>
          <button
            type="submit"
            className={`${TACTILE_CRIMSON} px-6 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
          >
            Apply Filter
          </button>
        </form>

        <div className="relative min-h-[240px]">
          {loading && (
            <div className="absolute inset-0 z-20 bg-[#121215]/80 backdrop-blur-[1px] flex items-center justify-center">
              <GearSpinner size={36} tone="light" accentColor="#8E74D1" label="Loading audit trail" />
            </div>
          )}

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto border border-white/[0.1]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#0B0B0E] border-b border-white/15">
                  <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Timestamp</th>
                  <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Actor</th>
                  <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Action</th>
                  <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Resource</th>
                  <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.07]">
                {!loading && logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-16 text-center font-mono text-xs uppercase tracking-[0.14em] text-white/40">
                      No audit logs match your criteria
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="px-4 py-3.5 font-mono text-[11px] text-white/60 whitespace-nowrap tabular-nums">
                        {format(new Date(log.timestamp), "MMM d, yyyy HH:mm")}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="text-sm font-medium text-white">{log.actor.email}</p>
                        <p className="font-mono text-[10px] text-white/40 truncate max-w-[180px]">{log.actor.id}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className={`px-2 py-0.5 border font-mono text-[9.5px] font-bold uppercase tracking-[0.06em] ${getActionBadgeClass(log.action)}`}>
                          {log.action}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="text-xs font-medium text-white/85 capitalize">{log.resource.type}</p>
                        <p className="font-mono text-[10px] text-white/40 truncate max-w-[160px]">{log.resource.id}</p>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-white/70 space-y-0.5">
                        {Boolean(log.details?.position) && (
                          <p><span className="text-white/45">Position:</span> {String(log.details?.position)}</p>
                        )}
                        {Boolean(log.details?.oldRole) && (
                          <p><span className="text-white/45">From:</span> {String(log.details?.oldRole)}</p>
                        )}
                        {Boolean(log.details?.newRole) && (
                          <p><span className="text-white/45">To:</span> {String(log.details?.newRole)}</p>
                        )}
                        {Array.isArray(log.details?.permissions) && log.details.permissions.length > 0 && (
                          <p className="font-mono text-[10px] text-white/50">
                            {log.details.permissions.length} permissions assigned
                          </p>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {!loading && logs.length === 0 ? (
              <div className="border border-dashed border-white/15 py-12 text-center font-mono text-xs uppercase tracking-[0.14em] text-white/40">
                No audit logs found
              </div>
            ) : (
              logs.map((log) => (
                <div key={log.id} className="bg-[#16161B] border border-white/[0.1] p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`px-2 py-0.5 border font-mono text-[9px] font-bold uppercase ${getActionBadgeClass(log.action)}`}>
                      {log.action}
                    </span>
                    <span className="font-mono text-[10px] text-white/45 tabular-nums">
                      {format(new Date(log.timestamp), "MMM d, HH:mm")}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-white truncate">{log.actor.email}</p>
                  <p className="font-mono text-[10px] text-white/50 capitalize">
                    {log.resource.type} · {log.resource.id}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>

        {!loading && logs.length > 0 && (
          <div className="flex items-center justify-between border-t border-dashed border-white/15 pt-4">
            <button
              type="button"
              disabled={skip === 0}
              onClick={() => setSkip(Math.max(0, skip - limit))}
              className="px-4 py-2 border border-white/15 bg-[#141418] font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] text-white/75 hover:border-white disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
            >
              ← Prev
            </button>
            <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/55 tabular-nums">
              Page {Math.floor(skip / limit) + 1}
            </span>
            <button
              type="button"
              disabled={logs.length < limit}
              onClick={() => setSkip(skip + limit)}
              className="px-4 py-2 border border-white/15 bg-[#141418] font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] text-white/75 hover:border-white disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
            >
              Next →
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
