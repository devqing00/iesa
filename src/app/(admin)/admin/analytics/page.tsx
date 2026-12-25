"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Download,
  HelpCircle,
  MessageSquare,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { withAuth } from "@/lib/withAuth";
import { getApiUrl } from "@/lib/api";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { ToolHelpModal, useToolHelp } from "@/components/ui/ToolHelpModal";
import { getErrorMessage } from "@/lib/adminApiError";
import Pagination from "@/components/ui/Pagination";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { ADMIN_INPUT, ADMIN_PANEL } from "@/components/admin/AdminModal";
import { openChatDock } from "@/components/dashboard/FloatingMessagesWidget";
import {
  TACTILE_CRIMSON,
  TACTILE_GHOST,
  TACTILE_SNOW,
} from "@/components/student/StudentPrimitives";

/* ── Types ──────────────────────────────── */

type AnalyticsTab = "growth" | "finance" | "engagement" | "programs" | "risk";

interface AnalyticsOverview {
  meta: {
    activeSessionId: string | null;
    activeSessionName: string | null;
    rangeDays: number;
    generatedAt: string;
  };
  growth: {
    totalAccounts: number;
    studentsCount: number;
    ipeStudents: number;
    externalStudents: number;
    alumniCount: number;
    verifiedAlumni: number;
    pendingAlumni: number;
    staffCount: number;
    enrolledActiveSession: number;
    enrollmentRate: number;
    onboardedCount: number;
    onboardingRate: number;
    emailVerifiedCount: number;
    emailVerifiedRate: number;
    newAccountsInRange: number;
    dailyRegistrations: { date: string; count: number }[];
    cohortDistribution: { level: string; count: number }[];
    genderBreakdown: { gender: string; count: number }[];
  };
  finance: {
    totalCollected: number;
    onlinePaystack: number;
    onlineBachs: number;
    bankTransferApproved: number;
    pendingTransfersCount: number;
    pendingTransfersAmount: number;
    expectedMandatoryRevenue: number;
    mandatoryCollectionRate: number;
    totalExpenses: number;
    netBalance: number;
    duesBreakdown: {
      id: string;
      title: string;
      amount: number;
      mandatory: boolean;
      category: string;
      paidCount: number;
      targetCount: number;
      rate: number;
    }[];
    monthlyCashflow: { month: string; revenue: number; expenses: number }[];
  };
  engagement: {
    dau: number;
    wau: number;
    mau: number;
    stickinessPct: number;
    inactive30dCount: number;
    studyGroupsTotal: number;
    studyGroupsMembersUnique: number;
    resourcesTotal: number;
    resourcesPending: number;
    resourcesViewsTotal: number;
    resourcesUploadedInRange: number;
    announcementsTotal: number;
    announcementsAvgReadRate: number;
    directMessagesInRange: number;
    aiActiveUsersInRange: number;
    pressPublished: number;
    pressTotalViews: number;
    growthToolUsage: { tool: string; users: number }[];
  };
  programs: {
    eventsTotal: number;
    eventsRsvpsTotal: number;
    eventsCheckedInTotal: number;
    eventsAttendanceRate: number;
    iepodRegistrations: number;
    iepodTeams: number;
    iepodByPhase: { phase: string; count: number }[];
    iepodQuizResponses: number;
    iepodQuizAvgPct: number;
    timpApplications: number;
    timpActivePairs: number;
    timpAvgRating: number;
    teamsTotal: number;
    teamAppsPending: number;
    teamAppsTotal: number;
    teamTasksCompleted: number;
    teamTasksTotal: number;
    contactTotal: number;
    contactUnread: number;
    contactReplyRate: number;
    moderationReportsOpen: number;
    moderationReportsTotal: number;
    activeMutes: number;
    alumniOpportunitiesOpen: number;
    alumniMentorshipTotal: number;
    alumniMentorshipAcceptedRate: number;
    alumniDonationsVerifiedTotal: number;
    alumniDonationsCount: number;
  };
  riskSummary: {
    totalFlagged: number;
    highRisk: number;
    mediumRisk: number;
    lowRisk: number;
    unpaidDuesCount: number;
    inactive14dCount: number;
    noStudyGroupCount: number;
  };
}

interface AtRiskStudent {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  level: string;
  profileUrl?: string;
  riskScore: number;
  riskLevel: "High" | "Medium" | "Low";
  riskFactors: string[];
  lastLogin: string | null;
}

/* ── Helpers ────────────────────────────── */

const RANGE_OPTIONS = [7, 30, 90, 365] as const;

const TABS: { id: AnalyticsTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "growth", label: "Overview & Growth", icon: TrendingUp },
  { id: "finance", label: "Finance & Treasury", icon: Wallet },
  { id: "engagement", label: "Engagement & Content", icon: Activity },
  { id: "programs", label: "Programs & Ops", icon: BarChart3 },
  { id: "risk", label: "Early Warning", icon: AlertTriangle },
];

const RISK_STYLES: Record<AtRiskStudent["riskLevel"], string> = {
  High: "border-[#F02B42]/55 bg-[#F02B42]/15 text-[#FF8A96]",
  Medium: "border-[#E0B434]/50 bg-[#E0B434]/15 text-[#F6D570]",
  Low: "border-[#3EA898]/50 bg-[#3EA898]/15 text-[#7DE2D1]",
};

function fmtNaira(amount: number): string {
  if (Math.abs(amount) >= 1_000_000) return `₦${(amount / 1_000_000).toFixed(2).replace(/\.00$/, "")}M`;
  if (Math.abs(amount) >= 1_000) return `₦${(amount / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return `₦${Math.round(amount).toLocaleString("en-NG")}`;
}

function fmtMonthLabel(ym: string): string {
  const [y, m] = ym.split("-");
  if (!y || !m) return ym;
  return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString("en-GB", { month: "short" });
}

/* ── Bespoke Sharp Dark SVG Charts ─────── */

function AreaLineChart({ data }: { data: { date: string; count: number }[] }) {
  const W = 680;
  const H = 190;
  const padX = 28;
  const padY = 20;
  const maxVal = Math.max(1, ...data.map((d) => d.count));

  const points = data.map((d, i) => {
    const x = data.length === 1 ? W / 2 : padX + (i / (data.length - 1)) * (W - padX * 2);
    const y = H - padY - (d.count / maxVal) * (H - padY * 2);
    return { x, y, ...d };
  });

  const linePath = points
    .map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(" ");
  const areaPath =
    points.length > 0
      ? `${linePath} L${points[points.length - 1].x.toFixed(1)},${(H - padY).toFixed(1)} L${points[0].x.toFixed(1)},${(H - padY).toFixed(1)} Z`
      : "";

  const labelStep = Math.max(1, Math.floor(points.length / 6));

  return (
    <div className="w-full overflow-x-auto minimal-scroll">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[460px] h-[200px]" aria-label="Daily registrations trend">
        <defs>
          <linearGradient id="regArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3EA898" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#3EA898" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map((t) => {
          const y = H - padY - t * (H - padY * 2);
          const lbl = Math.round(t * maxVal);
          return (
            <g key={t}>
              <line
                x1={padX}
                x2={W - padX}
                y1={y}
                y2={y}
                stroke="rgba(255,255,255,0.08)"
                strokeDasharray="3 4"
              />
              <text
                x={padX - 6}
                y={y + 3}
                textAnchor="end"
                fill="rgba(255,255,255,0.4)"
                fontSize="9"
                fontFamily="monospace"
              >
                {lbl}
              </text>
            </g>
          );
        })}
        {areaPath && <path d={areaPath} fill="url(#regArea)" />}
        {linePath && <path d={linePath} fill="none" stroke="#3EA898" strokeWidth="2.2" />}
        {points.map((p, idx) =>
          idx % labelStep === 0 || idx === points.length - 1 ? (
            <text
              key={p.date}
              x={p.x}
              y={H - 4}
              textAnchor="middle"
              fill="rgba(255,255,255,0.4)"
              fontSize="9"
              fontFamily="monospace"
            >
              {p.date.slice(5)}
            </text>
          ) : null,
        )}
        {points.map((p) =>
          p.count > 0 ? (
            <circle key={`dot-${p.date}`} cx={p.x} cy={p.y} r="2.6" fill="#84CC3D">
              <title>{`${p.date}: ${p.count} signup(s)`}</title>
            </circle>
          ) : null,
        )}
      </svg>
    </div>
  );
}

function CashflowBarsChart({ data }: { data: { month: string; revenue: number; expenses: number }[] }) {
  const maxVal = Math.max(1, ...data.flatMap((d) => [d.revenue, d.expenses]));
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4 font-mono text-[10px] uppercase tracking-[0.12em] text-white/55">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 bg-[#84CC3D]" /> Collected
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 bg-[#F02B42]" /> Expenses
        </span>
      </div>
      <div className="grid grid-cols-6 gap-2 sm:gap-4 items-end h-[180px] border-b border-white/15 pb-1">
        {data.map((d) => {
          const revH = Math.max(2, Math.round((d.revenue / maxVal) * 150));
          const expH = Math.max(2, Math.round((d.expenses / maxVal) * 150));
          return (
            <div key={d.month} className="flex flex-col items-center justify-end h-full gap-2">
              <div className="flex items-end gap-1 h-[155px] w-full justify-center">
                <div
                  title={`Revenue (${d.month}): ${fmtNaira(d.revenue)}`}
                  className="w-3 sm:w-5 bg-[#84CC3D] transition-all"
                  style={{ height: `${revH}px` }}
                />
                <div
                  title={`Expenses (${d.month}): ${fmtNaira(d.expenses)}`}
                  className="w-3 sm:w-5 bg-[#F02B42] transition-all"
                  style={{ height: `${expH}px` }}
                />
              </div>
              <span className="font-mono text-[9.5px] uppercase text-white/55">
                {fmtMonthLabel(d.month)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ProgressRow({
  label,
  value,
  max,
  sublabel,
  color = "#3EA898",
}: {
  label: string;
  value: number;
  max: number;
  sublabel?: string;
  color?: string;
}) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-white/85 truncate">{label}</span>
        <span className="font-mono text-[10.5px] text-white/60 tabular-nums shrink-0">
          {sublabel ?? `${value.toLocaleString()} (${pct}%)`}
        </span>
      </div>
      <div className="h-2 bg-white/[0.08] overflow-hidden">
        <div
          className="h-full transition-all duration-300"
          style={{ width: `${Math.max(value > 0 ? 3 : 0, pct)}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}

function ChannelSplitBar({
  paystack,
  bachs,
  transfer,
}: {
  paystack: number;
  bachs: number;
  transfer: number;
}) {
  const total = Math.max(1, paystack + bachs + transfer);
  const psPct = (paystack / total) * 100;
  const bcPct = (bachs / total) * 100;
  const btPct = (transfer / total) * 100;
  return (
    <div className="space-y-3">
      <div className="flex h-4 w-full bg-white/[0.06] overflow-hidden">
        {psPct > 0 && <div style={{ width: `${psPct}%` }} className="bg-[#3EA898]" title={`Paystack ${psPct.toFixed(1)}%`} />}
        {bcPct > 0 && <div style={{ width: `${bcPct}%` }} className="bg-[#8E74D1]" title={`Bachs ${bcPct.toFixed(1)}%`} />}
        {btPct > 0 && <div style={{ width: `${btPct}%` }} className="bg-[#E0B434]" title={`Bank Transfer ${btPct.toFixed(1)}%`} />}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {[
          { label: "Paystack", val: paystack, pct: psPct, color: "#3EA898" },
          { label: "Bachs", val: bachs, pct: bcPct, color: "#8E74D1" },
          { label: "Bank Transfer", val: transfer, pct: btPct, color: "#E0B434" },
        ].map((ch) => (
          <div key={ch.label} className="bg-[#0B0B0E] border border-white/10 p-3">
            <div className="flex items-center gap-1.5 font-mono text-[9.5px] uppercase text-white/50">
              <span className="h-2 w-2" style={{ backgroundColor: ch.color }} />
              <span>{ch.label}</span>
            </div>
            <p className="font-display font-medium text-lg text-white mt-1 tabular-nums">
              {fmtNaira(ch.val)}
            </p>
            <p className="font-mono text-[9.5px] text-white/45 tabular-nums">{ch.pct.toFixed(1)}% share</p>
          </div>
        ))}
      </div>
    </div>
  );
}

const LIMIT = 20;

/* ── Main Page ──────────────────────────── */

function AnalyticsIntelligencePage() {
  const { user, userProfile, loading: authLoading, getAccessToken } = useAuth();
  const { showHelp, openHelp, closeHelp } = useToolHelp("admin-analytics");

  const [tab, setTab] = useState<AnalyticsTab>("growth");
  const [rangeDays, setRangeDays] = useState<number>(30);
  const [overview, setOverview] = useState<AnalyticsOverview | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Early warning state
  const [students, setStudents] = useState<AtRiskStudent[]>([]);
  const [riskTotal, setRiskTotal] = useState(0);
  const [riskLevelFilter, setRiskLevelFilter] = useState<string>("");
  const [riskSearch, setRiskSearch] = useState("");
  const [riskQuery, setRiskQuery] = useState("");
  const [riskLoading, setRiskLoading] = useState(false);
  const [page, setPage] = useState(1);

  const fetchOverview = useCallback(async () => {
    try {
      setLoadingOverview(true);
      setError(null);
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl(`/api/v1/analytics/overview?range_days=${rangeDays}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Failed to load analytics overview");
      setOverview((await res.json()) as AnalyticsOverview);
    } catch (err) {
      setError(getErrorMessage(err, "Failed to fetch analytics"));
    } finally {
      setLoadingOverview(false);
    }
  }, [getAccessToken, rangeDays]);

  const fetchAtRisk = useCallback(async () => {
    try {
      setRiskLoading(true);
      const token = await getAccessToken();
      if (!token) return;
      const skip = (page - 1) * LIMIT;
      const params = new URLSearchParams({ skip: String(skip), limit: String(LIMIT) });
      if (riskLevelFilter) params.set("risk_level", riskLevelFilter);
      if (riskQuery) params.set("search", riskQuery);
      const res = await fetch(getApiUrl(`/api/v1/analytics/at-risk-students?${params}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Failed to load at-risk students");
      const data = (await res.json()) as { students?: AtRiskStudent[]; total?: number };
      setStudents(data.students || []);
      setRiskTotal(data.total || 0);
    } catch {
      // handled silently in tab
    } finally {
      setRiskLoading(false);
    }
  }, [getAccessToken, page, riskLevelFilter, riskQuery]);

  useEffect(() => {
    if (user && userProfile) {
      void fetchOverview();
    }
  }, [user, userProfile, fetchOverview]);

  useEffect(() => {
    if (user && userProfile && tab === "risk") {
      void fetchAtRisk();
    }
  }, [user, userProfile, tab, fetchAtRisk]);

  const exportSnapshotCSV = () => {
    if (!overview) return;
    const rows: string[][] = [
      ["Domain", "Metric", "Value"],
      ["Growth", "Total Accounts", String(overview.growth.totalAccounts)],
      ["Growth", "Students", String(overview.growth.studentsCount)],
      ["Growth", "Alumni", String(overview.growth.alumniCount)],
      ["Growth", "Enrolled Active Session", String(overview.growth.enrolledActiveSession)],
      ["Growth", "Onboarding Rate %", String(overview.growth.onboardingRate)],
      ["Finance", "Total Collected NGN", String(overview.finance.totalCollected)],
      ["Finance", "Total Expenses NGN", String(overview.finance.totalExpenses)],
      ["Finance", "Net Balance NGN", String(overview.finance.netBalance)],
      ["Finance", "Mandatory Collection Rate %", String(overview.finance.mandatoryCollectionRate)],
      ["Engagement", "Active Today (24h)", String(overview.engagement.dau)],
      ["Engagement", "Active This Week (7d)", String(overview.engagement.wau)],
      ["Engagement", "Active This Month (30d)", String(overview.engagement.mau)],
      ["Engagement", "Resources Total", String(overview.engagement.resourcesTotal)],
      ["Engagement", "Announcements Avg Read Rate %", String(overview.engagement.announcementsAvgReadRate)],
      ["Programs", "Events Total", String(overview.programs.eventsTotal)],
      ["Programs", "Events Attendance Rate %", String(overview.programs.eventsAttendanceRate)],
      ["Programs", "IEPOD Registrations", String(overview.programs.iepodRegistrations)],
      ["Programs", "TIMP Active Pairs", String(overview.programs.timpActivePairs)],
      ["Risk", "High Risk Students", String(overview.riskSummary.highRisk)],
      ["Risk", "Medium Risk Students", String(overview.riskSummary.mediumRisk)],
    ];
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `iesa-analytics-${rangeDays}d-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalRiskPages = Math.max(1, Math.ceil(riskTotal / LIMIT));
  const maxCohort = useMemo(
    () => Math.max(1, ...(overview?.growth.cohortDistribution.map((c) => c.count) || [1])),
    [overview],
  );
  const maxToolUsers = useMemo(
    () => Math.max(1, ...(overview?.engagement.growthToolUsage.map((t) => t.users) || [1])),
    [overview],
  );
  const maxIepodPhase = useMemo(
    () => Math.max(1, ...(overview?.programs.iepodByPhase.map((p) => p.count) || [1])),
    [overview],
  );

  return (
    <div className="space-y-6">
      <ToolHelpModal toolId="admin-analytics" isOpen={showHelp} onClose={closeHelp} />

      <AdminPageHeader
        kicker={`IESAUI® · DEPARTMENT ANALYTICS · ${overview?.meta.activeSessionName || "ACTIVE SESSION"}`}
        title="Analytics."
        subtitle="Registrations, dues collection, student activity, department programs, and students who may need follow-up."
        action={
          <div className="flex flex-wrap items-center gap-[6px]">
            <button
              type="button"
              onClick={() => {
                void fetchOverview();
                if (tab === "risk") void fetchAtRisk();
              }}
              disabled={loadingOverview}
              className={`${TACTILE_SNOW} nd-tactile-join-left inline-flex items-center gap-2 px-5 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-50 cursor-pointer`}
            >
              {loadingOverview ? <GearSpinner size={13} tone="dark" label="Refreshing" /> : <RefreshCw className="h-3.5 w-3.5" />}
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={exportSnapshotCSV}
              disabled={!overview}
              className={`${TACTILE_GHOST} nd-tactile-join-mid inline-flex items-center gap-1.5 px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-45 cursor-pointer`}
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export</span>
            </button>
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
            label: "Active This Week",
            value: overview ? overview.engagement.wau.toLocaleString() : "—",
            delta: overview ? `${overview.engagement.stickinessPct}% daily return` : undefined,
            sublabel: overview ? `${overview.engagement.mau} active in 30 days` : "Loading engagement",
            accentColor: "#3EA898",
          },
          {
            label: "Treasury Collected",
            value: overview ? fmtNaira(overview.finance.totalCollected) : "—",
            delta: overview ? `${overview.finance.mandatoryCollectionRate}% goal` : undefined,
            sublabel: overview ? `Net ${fmtNaira(overview.finance.netBalance)}` : "Loading finance",
            accentColor: "#84CC3D",
          },
          {
            label: `New Signups (${rangeDays}d)`,
            value: overview ? overview.growth.newAccountsInRange.toLocaleString() : "—",
            sublabel: overview ? `${overview.growth.totalAccounts} total accounts` : "Loading growth",
            accentColor: "#8E74D1",
          },
          {
            label: "High-Risk Flagged",
            value: overview ? String(overview.riskSummary.highRisk) : "—",
            delta: overview ? `${overview.riskSummary.totalFlagged} total` : undefined,
            deltaAccent: Boolean(overview && overview.riskSummary.highRisk > 0),
            sublabel: "Open Early Warning tab",
            accentColor: "#F02B42",
          },
        ]}
      />

      {error && (
        <div role="alert" className="border border-[#F02B42]/50 bg-[#F02B42]/10 px-4 py-3 text-sm text-[#FF8A96]">
          {error}
        </div>
      )}

      {/* Domain Tabs + Time Range Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-[#121215] border border-white/[0.1] p-2">
        <div className="flex items-center gap-1.5 overflow-x-auto minimal-scroll">
          {TABS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`shrink-0 inline-flex items-center gap-2 px-3.5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                  active
                    ? "bg-white text-[#070707] border border-white"
                    : "bg-[#0B0B0E] text-white/60 border border-white/10 hover:text-white hover:border-white/30"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {RANGE_OPTIONS.map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => setRangeDays(days)}
              className={`px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] transition-colors cursor-pointer ${
                rangeDays === days
                  ? "bg-[#F02B42] text-white"
                  : "bg-[#0B0B0E] text-white/55 border border-white/10 hover:text-white"
              }`}
            >
              {days === 365 ? "1Y" : `${days}D`}
            </button>
          ))}
        </div>
      </div>

      {authLoading || (loadingOverview && !overview) ? (
        <div className={`${ADMIN_PANEL} py-24 flex flex-col items-center justify-center gap-3`}>
          <GearSpinner size={34} tone="light" label="Loading analytics" />
          <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/50">
            Computing cross-portal metrics...
          </p>
        </div>
      ) : overview ? (
        <>
          {/* TAB 1: GROWTH & DEMOGRAPHICS */}
          {tab === "growth" && (
            <div className="space-y-5">
              <div className={`${ADMIN_PANEL} space-y-4`}>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-dashed border-white/15">
                  <div>
                    <h2 className="font-display font-medium text-xl text-white">Signups Over Time</h2>
                    <p className="text-xs text-white/50">
                      Daily new accounts across the last {Math.min(rangeDays, 60)} days ({overview.growth.newAccountsInRange} in selected window)
                    </p>
                  </div>
                </div>
                <AreaLineChart data={overview.growth.dailyRegistrations} />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className={`${ADMIN_PANEL} space-y-4`}>
                  <h3 className="font-display font-medium text-lg text-white">Cohort Distribution</h3>
                  <div className="space-y-3">
                    {overview.growth.cohortDistribution.map((c) => (
                      <ProgressRow
                        key={c.level}
                        label={c.level}
                        value={c.count}
                        max={maxCohort}
                        color={c.level === "Alumni" ? "#8E74D1" : c.level === "500L" ? "#84CC3D" : "#3EA898"}
                      />
                    ))}
                  </div>
                </div>

                <div className={`${ADMIN_PANEL} space-y-5`}>
                  <h3 className="font-display font-medium text-lg text-white">Funnel &amp; Composition</h3>
                  <div className="space-y-3">
                    <ProgressRow
                      label="Session Enrollment Coverage"
                      value={overview.growth.enrolledActiveSession}
                      max={Math.max(1, overview.growth.studentsCount)}
                      sublabel={`${overview.growth.enrolledActiveSession}/${overview.growth.studentsCount} (${overview.growth.enrollmentRate}%)`}
                      color="#3EA898"
                    />
                    <ProgressRow
                      label="Onboarding Completion"
                      value={overview.growth.onboardedCount}
                      max={Math.max(1, overview.growth.totalAccounts)}
                      sublabel={`${overview.growth.onboardedCount}/${overview.growth.totalAccounts} (${overview.growth.onboardingRate}%)`}
                      color="#84CC3D"
                    />
                    <ProgressRow
                      label="Email Verification"
                      value={overview.growth.emailVerifiedCount}
                      max={Math.max(1, overview.growth.totalAccounts)}
                      sublabel={`${overview.growth.emailVerifiedCount}/${overview.growth.totalAccounts} (${overview.growth.emailVerifiedRate}%)`}
                      color="#E0B434"
                    />
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-dashed border-white/15">
                    {[
                      { label: "IPE Students", value: overview.growth.ipeStudents },
                      { label: "External", value: overview.growth.externalStudents },
                      { label: "Alumni", value: overview.growth.alumniCount },
                      { label: "Staff/Exco", value: overview.growth.staffCount },
                    ].map((item) => (
                      <div key={item.label} className="bg-[#0B0B0E] border border-white/10 p-3">
                        <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-white/45">{item.label}</p>
                        <p className="font-display font-medium text-xl text-white mt-0.5 tabular-nums">{item.value}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: FINANCE & TREASURY */}
          {tab === "finance" && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                {[
                  { label: "Collected", value: fmtNaira(overview.finance.totalCollected), sub: "All verified channels", color: "#84CC3D" },
                  { label: "Expenses", value: fmtNaira(overview.finance.totalExpenses), sub: "Recorded outflows", color: "#F02B42" },
                  { label: "Net Balance", value: fmtNaira(overview.finance.netBalance), sub: "Collected minus spend", color: "#3EA898" },
                  { label: "Pending Transfers", value: String(overview.finance.pendingTransfersCount), sub: fmtNaira(overview.finance.pendingTransfersAmount), color: "#E0B434" },
                ].map((card) => (
                  <div key={card.label} className={`${ADMIN_PANEL} space-y-1.5`}>
                    <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/50 flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5" style={{ backgroundColor: card.color }} />
                      {card.label}
                    </p>
                    <p className="font-display font-medium text-2xl text-white tabular-nums">{card.value}</p>
                    <p className="font-mono text-[10px] text-white/45">{card.sub}</p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className={`lg:col-span-7 ${ADMIN_PANEL} space-y-4`}>
                  <div className="flex items-center justify-between">
                    <h3 className="font-display font-medium text-lg text-white">6-Month Cashflow</h3>
                    <Link href="/admin/treasury" className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.12em] text-[#3EA898] hover:text-white">
                      Treasury <ArrowUpRight className="h-3 w-3" />
                    </Link>
                  </div>
                  <CashflowBarsChart data={overview.finance.monthlyCashflow} />
                </div>

                <div className={`lg:col-span-5 ${ADMIN_PANEL} space-y-4`}>
                  <div className="flex items-center justify-between">
                    <h3 className="font-display font-medium text-lg text-white">Channel Split</h3>
                    <Link href="/admin/payments" className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.12em] text-[#84CC3D] hover:text-white">
                      Payments <ArrowUpRight className="h-3 w-3" />
                    </Link>
                  </div>
                  <ChannelSplitBar
                    paystack={overview.finance.onlinePaystack}
                    bachs={overview.finance.onlineBachs}
                    transfer={overview.finance.bankTransferApproved}
                  />
                  <div className="bg-[#0B0B0E] border border-white/10 p-3.5 text-xs text-white/65 flex items-center justify-between">
                    <span>Expected Mandatory Dues</span>
                    <span className="font-mono font-bold text-white tabular-nums">
                      {fmtNaira(overview.finance.expectedMandatoryRevenue)}
                    </span>
                  </div>
                </div>
              </div>

              <div className={`${ADMIN_PANEL} space-y-4`}>
                <h3 className="font-display font-medium text-lg text-white">Due-by-Due Collection Progress</h3>
                {overview.finance.duesBreakdown.length === 0 ? (
                  <p className="text-xs text-white/45">No payment dues configured for the active session.</p>
                ) : (
                  <div className="space-y-3.5">
                    {overview.finance.duesBreakdown.map((due) => (
                      <ProgressRow
                        key={due.id}
                        label={`${due.title} · ${fmtNaira(due.amount)}${due.mandatory ? " (Mandatory)" : ""}`}
                        value={due.paidCount}
                        max={Math.max(1, due.targetCount)}
                        sublabel={`${due.paidCount}/${due.targetCount} paid (${due.rate}%)`}
                        color={due.mandatory ? "#84CC3D" : "#8E74D1"}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: ENGAGEMENT & CONTENT */}
          {tab === "engagement" && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                {[
                  { label: "Active Today (24h)", value: overview.engagement.dau.toLocaleString(), sub: "Active last day", color: "#84CC3D" },
                  { label: "Active This Week (7d)", value: overview.engagement.wau.toLocaleString(), sub: "Active last 7 days", color: "#3EA898" },
                  { label: "Active This Month (30d)", value: overview.engagement.mau.toLocaleString(), sub: `Daily return rate ${overview.engagement.stickinessPct}%`, color: "#8E74D1" },
                  { label: "Inactive 30d+", value: overview.engagement.inactive30dCount.toLocaleString(), sub: "Candidate for re-engagement", color: "#F02B42" },
                ].map((m) => (
                  <div key={m.label} className={`${ADMIN_PANEL} space-y-1.5`}>
                    <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/50 flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5" style={{ backgroundColor: m.color }} />
                      {m.label}
                    </p>
                    <p className="font-display font-medium text-2xl text-white tabular-nums">{m.value}</p>
                    <p className="font-mono text-[10px] text-white/45">{m.sub}</p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className={`${ADMIN_PANEL} space-y-4`}>
                  <h3 className="font-display font-medium text-lg text-white">Growth Hub Tool Adoption</h3>
                  {overview.engagement.growthToolUsage.length === 0 ? (
                    <p className="text-xs text-white/45">No Growth Hub activity logged yet.</p>
                  ) : (
                    <div className="space-y-3">
                      {overview.engagement.growthToolUsage.map((t) => (
                        <ProgressRow
                          key={t.tool}
                          label={t.tool.replace(/[-_]/g, " ").toUpperCase()}
                          value={t.users}
                          max={maxToolUsers}
                          sublabel={`${t.users} student(s)`}
                          color="#8E74D1"
                        />
                      ))}
                    </div>
                  )}
                </div>

                <div className={`${ADMIN_PANEL} grid grid-cols-2 gap-3 content-start`}>
                  <div className="col-span-2">
                    <h3 className="font-display font-medium text-lg text-white">Portal Activity</h3>
                  </div>
                  {[
                    { label: "Vault Resources", val: overview.engagement.resourcesTotal, sub: `${overview.engagement.resourcesPending} pending review` },
                    { label: "Resource Views", val: overview.engagement.resourcesViewsTotal.toLocaleString(), sub: `+${overview.engagement.resourcesUploadedInRange} uploaded (${rangeDays}d)` },
                    { label: "Announcements", val: overview.engagement.announcementsTotal, sub: `${overview.engagement.announcementsAvgReadRate}% avg read rate` },
                    { label: "Study Groups", val: overview.engagement.studyGroupsTotal, sub: `${overview.engagement.studyGroupsMembersUnique} unique members` },
                    { label: `DMs (${rangeDays}d)`, val: overview.engagement.directMessagesInRange.toLocaleString(), sub: "Portal conversations" },
                    { label: "IESA AI Users", val: overview.engagement.aiActiveUsersInRange, sub: `Active in ${rangeDays}d` },
                    { label: "Published Press", val: overview.engagement.pressPublished, sub: `${overview.engagement.pressTotalViews.toLocaleString()} article views` },
                  ].map((s) => (
                    <div key={s.label} className="bg-[#0B0B0E] border border-white/10 p-3.5">
                      <p className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-white/45">{s.label}</p>
                      <p className="font-display font-medium text-2xl text-white mt-1 tabular-nums">{s.val}</p>
                      <p className="font-mono text-[9.5px] text-white/40 mt-0.5">{s.sub}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: PROGRAMS & OPERATIONS */}
          {tab === "programs" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className={`${ADMIN_PANEL} space-y-4`}>
                <div className="flex items-center justify-between">
                  <h3 className="font-display font-medium text-lg text-white">IEPOD Progression</h3>
                  <Link href="/dashboard/iepod/manage" className="font-mono text-[10px] uppercase text-[#3EA898] hover:text-white inline-flex items-center gap-1">
                    Manage <ArrowUpRight className="h-3 w-3" />
                  </Link>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="bg-[#0B0B0E] border border-white/10 p-3">
                    <p className="font-mono text-[9px] uppercase text-white/45">Registrations</p>
                    <p className="font-display text-xl text-white tabular-nums">{overview.programs.iepodRegistrations}</p>
                  </div>
                  <div className="bg-[#0B0B0E] border border-white/10 p-3">
                    <p className="font-mono text-[9px] uppercase text-white/45">Teams</p>
                    <p className="font-display text-xl text-white tabular-nums">{overview.programs.iepodTeams}</p>
                  </div>
                  <div className="bg-[#0B0B0E] border border-white/10 p-3">
                    <p className="font-mono text-[9px] uppercase text-white/45">Quiz Avg</p>
                    <p className="font-display text-xl text-[#84CC3D] tabular-nums">{overview.programs.iepodQuizAvgPct}%</p>
                  </div>
                </div>
                <div className="space-y-2.5">
                  {overview.programs.iepodByPhase.map((p) => (
                    <ProgressRow key={p.phase} label={p.phase.replace(/[-_]/g, " ").toUpperCase()} value={p.count} max={maxIepodPhase} color="#3EA898" />
                  ))}
                </div>
              </div>

              <div className={`${ADMIN_PANEL} space-y-4`}>
                <div className="flex items-center justify-between">
                  <h3 className="font-display font-medium text-lg text-white">Events &amp; Attendance</h3>
                  <Link href="/admin/events" className="font-mono text-[10px] uppercase text-[#84CC3D] hover:text-white inline-flex items-center gap-1">
                    Manage <ArrowUpRight className="h-3 w-3" />
                  </Link>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="bg-[#0B0B0E] border border-white/10 p-3">
                    <p className="font-mono text-[9px] uppercase text-white/45">Events</p>
                    <p className="font-display text-xl text-white tabular-nums">{overview.programs.eventsTotal}</p>
                  </div>
                  <div className="bg-[#0B0B0E] border border-white/10 p-3">
                    <p className="font-mono text-[9px] uppercase text-white/45">RSVPs</p>
                    <p className="font-display text-xl text-white tabular-nums">{overview.programs.eventsRsvpsTotal}</p>
                  </div>
                  <div className="bg-[#0B0B0E] border border-white/10 p-3">
                    <p className="font-mono text-[9px] uppercase text-white/45">Checked In</p>
                    <p className="font-display text-xl text-[#3EA898] tabular-nums">{overview.programs.eventsCheckedInTotal}</p>
                  </div>
                </div>
                <ProgressRow
                  label="RSVP → Check-in Conversion"
                  value={overview.programs.eventsCheckedInTotal}
                  max={Math.max(1, overview.programs.eventsRsvpsTotal)}
                  sublabel={`${overview.programs.eventsAttendanceRate}% attendance`}
                  color="#84CC3D"
                />

                <div className="pt-3 border-t border-dashed border-white/15 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-mono text-[10.5px] font-bold uppercase tracking-[0.14em] text-white/80">TIMP Mentorship</h4>
                    <Link href="/dashboard/timp/manage" className="font-mono text-[10px] uppercase text-[#8E74D1] hover:text-white">Open →</Link>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5 text-center">
                    <div className="bg-[#0B0B0E] border border-white/10 p-2.5">
                      <p className="font-display text-lg text-white tabular-nums">{overview.programs.timpApplications}</p>
                      <p className="font-mono text-[9px] uppercase text-white/45">Mentors</p>
                    </div>
                    <div className="bg-[#0B0B0E] border border-white/10 p-2.5">
                      <p className="font-display text-lg text-white tabular-nums">{overview.programs.timpActivePairs}</p>
                      <p className="font-mono text-[9px] uppercase text-white/45">Active Pairs</p>
                    </div>
                    <div className="bg-[#0B0B0E] border border-white/10 p-2.5">
                      <p className="font-display text-lg text-[#E0B434] tabular-nums">{overview.programs.timpAvgRating || "—"}</p>
                      <p className="font-mono text-[9px] uppercase text-white/45">Avg Rating</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className={`${ADMIN_PANEL} space-y-4`}>
                <div className="flex items-center justify-between">
                  <h3 className="font-display font-medium text-lg text-white">Alumni Network &amp; Giving</h3>
                  <Link href="/admin/alumni" className="font-mono text-[10px] uppercase text-[#E0B434] hover:text-white inline-flex items-center gap-1">
                    Alumni Desk <ArrowUpRight className="h-3 w-3" />
                  </Link>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-[#0B0B0E] border border-white/10 p-3.5">
                    <p className="font-mono text-[9.5px] uppercase text-white/45">Verified Alumni</p>
                    <p className="font-display text-2xl text-white tabular-nums">{overview.growth.verifiedAlumni}</p>
                    <p className="font-mono text-[9.5px] text-[#E0B434]">{overview.growth.pendingAlumni} pending review</p>
                  </div>
                  <div className="bg-[#0B0B0E] border border-white/10 p-3.5">
                    <p className="font-mono text-[9.5px] uppercase text-white/45">Verified Donations</p>
                    <p className="font-display text-2xl text-[#84CC3D] tabular-nums">{fmtNaira(overview.programs.alumniDonationsVerifiedTotal)}</p>
                    <p className="font-mono text-[9.5px] text-white/45">{overview.programs.alumniDonationsCount} gift(s)</p>
                  </div>
                  <div className="bg-[#0B0B0E] border border-white/10 p-3.5">
                    <p className="font-mono text-[9.5px] uppercase text-white/45">Open Opportunities</p>
                    <p className="font-display text-2xl text-white tabular-nums">{overview.programs.alumniOpportunitiesOpen}</p>
                  </div>
                  <div className="bg-[#0B0B0E] border border-white/10 p-3.5">
                    <p className="font-mono text-[9.5px] uppercase text-white/45">Mentorship Acceptance</p>
                    <p className="font-display text-2xl text-[#3EA898] tabular-nums">{overview.programs.alumniMentorshipAcceptedRate}%</p>
                    <p className="font-mono text-[9.5px] text-white/45">{overview.programs.alumniMentorshipTotal} total requests</p>
                  </div>
                </div>
              </div>

              <div className={`${ADMIN_PANEL} space-y-4`}>
                <div className="flex items-center justify-between">
                  <h3 className="font-display font-medium text-lg text-white">Teams, Support &amp; Safety</h3>
                  <Link href="/admin/moderation" className="font-mono text-[10px] uppercase text-[#F02B42] hover:text-white inline-flex items-center gap-1">
                    Moderation <ArrowUpRight className="h-3 w-3" />
                  </Link>
                </div>
                <div className="space-y-3">
                  <ProgressRow
                    label="Team Tasks Completed"
                    value={overview.programs.teamTasksCompleted}
                    max={Math.max(1, overview.programs.teamTasksTotal)}
                    sublabel={`${overview.programs.teamTasksCompleted}/${overview.programs.teamTasksTotal}`}
                    color="#8E74D1"
                  />
                  <ProgressRow
                    label="Contact Inbox Reply Rate"
                    value={Math.round(overview.programs.contactReplyRate)}
                    max={100}
                    sublabel={`${overview.programs.contactReplyRate}% (${overview.programs.contactUnread} unread)`}
                    color="#3EA898"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-dashed border-white/15">
                  <div className="bg-[#0B0B0E] border border-white/10 p-3">
                    <p className="font-mono text-[9px] uppercase text-white/45">Pending Apps</p>
                    <p className="font-display text-xl text-[#E0B434] tabular-nums">{overview.programs.teamAppsPending}</p>
                  </div>
                  <div className="bg-[#0B0B0E] border border-white/10 p-3">
                    <p className="font-mono text-[9px] uppercase text-white/45">Open Reports</p>
                    <p className="font-display text-xl text-[#F02B42] tabular-nums">{overview.programs.moderationReportsOpen}</p>
                  </div>
                  <div className="bg-[#0B0B0E] border border-white/10 p-3">
                    <p className="font-mono text-[9px] uppercase text-white/45">Active Mutes</p>
                    <p className="font-display text-xl text-white tabular-nums">{overview.programs.activeMutes}</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: EARLY WARNING */}
          {tab === "risk" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                  { label: "High Risk", value: overview.riskSummary.highRisk, color: "#F02B42", filter: "High" },
                  { label: "Medium Risk", value: overview.riskSummary.mediumRisk, color: "#E0B434", filter: "Medium" },
                  { label: "Unpaid Mandatory", value: overview.riskSummary.unpaidDuesCount, color: "#8E74D1", filter: "" },
                  { label: "Inactive 14d+", value: overview.riskSummary.inactive14dCount, color: "#3EA898", filter: "" },
                ].map((card) => (
                  <button
                    key={card.label}
                    type="button"
                    onClick={() => {
                      if (card.filter) {
                        setRiskLevelFilter(riskLevelFilter === card.filter ? "" : card.filter);
                        setPage(1);
                      }
                    }}
                    className={`${ADMIN_PANEL} text-left space-y-1 transition-colors hover:bg-[#191920] ${
                      card.filter && riskLevelFilter === card.filter ? "border-white" : ""
                    } cursor-pointer`}
                  >
                    <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/50 flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5" style={{ backgroundColor: card.color }} />
                      {card.label}
                    </p>
                    <p className="font-display font-medium text-2xl text-white tabular-nums">{card.value}</p>
                  </button>
                ))}
              </div>

              <div className={`${ADMIN_PANEL} flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between`}>
                <div className="flex flex-1 gap-2">
                  <div className="relative flex-1 max-w-md">
                    <Search className="h-3.5 w-3.5 text-white/40 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      placeholder="Search flagged student..."
                      value={riskSearch}
                      onChange={(e) => setRiskSearch(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          setRiskQuery(riskSearch.trim());
                          setPage(1);
                        }
                      }}
                      className={`${ADMIN_INPUT} !pl-9`}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRiskQuery(riskSearch.trim());
                      setPage(1);
                    }}
                    className="px-4 bg-white text-[#070707] font-mono text-[10px] font-bold uppercase tracking-[0.1em] hover:bg-[#84CC3D] cursor-pointer"
                  >
                    Go
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  {["", "High", "Medium", "Low"].map((lvl) => (
                    <button
                      key={lvl || "all"}
                      type="button"
                      onClick={() => {
                        setRiskLevelFilter(lvl);
                        setPage(1);
                      }}
                      className={`px-3 py-1.5 font-mono text-[10px] font-bold uppercase cursor-pointer ${
                        riskLevelFilter === lvl
                          ? "bg-white text-[#070707]"
                          : "bg-[#0B0B0E] border border-white/10 text-white/60 hover:text-white"
                      }`}
                    >
                      {lvl || "All"}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-[#121215] border border-white/[0.1] overflow-hidden">
                {riskLoading && students.length === 0 ? (
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <GearSpinner size={30} tone="light" label="Loading risk queue" />
                  </div>
                ) : students.length === 0 ? (
                  <div className="py-16 text-center space-y-2">
                    <ShieldCheck className="h-9 w-9 text-[#3EA898] mx-auto" />
                    <p className="font-display font-medium text-lg text-white">No students match this filter</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto minimal-scroll">
                    <table className="w-full min-w-[780px] text-sm">
                      <thead>
                        <tr className="border-b border-white/15 bg-[#0B0B0E]">
                          <th className="px-5 py-3.5 text-left font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Student</th>
                          <th className="px-5 py-3.5 text-left font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Risk Level</th>
                          <th className="px-5 py-3.5 text-left font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Risk Factors</th>
                          <th className="px-5 py-3.5 text-left font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Last Active</th>
                          <th className="px-5 py-3.5 text-right font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Outreach</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.07]">
                        {students.map((student) => (
                          <tr key={student.id} className="hover:bg-[#1A1A20] transition-colors">
                            <td className="px-5 py-4 whitespace-nowrap">
                              <div className="flex items-center gap-3">
                                {student.profileUrl ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img src={student.profileUrl} alt="" className="h-9 w-9 object-cover border border-white/20 shrink-0" />
                                ) : (
                                  <div className="h-9 w-9 bg-[#0B0B0E] border border-white/15 flex items-center justify-center font-mono text-[10.5px] font-bold text-white/75 shrink-0">
                                    {student.firstName[0]}
                                    {student.lastName[0]}
                                  </div>
                                )}
                                <div>
                                  <p className="font-medium text-white">{student.firstName} {student.lastName}</p>
                                  <p className="font-mono text-[10px] text-white/45">{student.level} · {student.email}</p>
                                </div>
                              </div>
                            </td>
                            <td className="px-5 py-4 whitespace-nowrap">
                              <span className={`inline-block px-2.5 py-0.5 border font-mono text-[10px] font-bold uppercase tracking-[0.1em] tabular-nums ${RISK_STYLES[student.riskLevel]}`}>
                                {student.riskLevel} ({student.riskScore})
                              </span>
                            </td>
                            <td className="px-5 py-4">
                              <ul className="space-y-1 text-xs text-white/65">
                                {student.riskFactors.map((factor, idx) => (
                                  <li key={idx} className="flex items-start gap-2">
                                    <span className="mt-1.5 h-1 w-1 bg-[#F02B42] shrink-0" />
                                    <span>{factor}</span>
                                  </li>
                                ))}
                              </ul>
                            </td>
                            <td className="px-5 py-4 whitespace-nowrap font-mono text-[10.5px] text-white/55">
                              {student.lastLogin
                                ? new Date(student.lastLogin).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" })
                                : "Never"}
                            </td>
                            <td className="px-5 py-4 whitespace-nowrap text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  openChatDock({
                                    userId: student.id,
                                    userName: `${student.firstName} ${student.lastName}`.trim(),
                                    context: "Student Support Check-in",
                                    prefillMessage: `Hi ${student.firstName}, checking in from the IESA team to see how your semester is going and if you need any support!`,
                                  })
                                }
                                className={`${TACTILE_CRIMSON} inline-flex items-center gap-1.5 px-3.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] cursor-pointer`}
                              >
                                <MessageSquare className="h-3 w-3" />
                                <span>Message</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {totalRiskPages > 1 && (
                <Pagination page={page} totalPages={totalRiskPages} onPage={setPage} variant="dark" />
              )}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}

export default withAuth(AnalyticsIntelligencePage, {
  requiredPermission: "admin:dashboard",
});
