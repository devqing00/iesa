"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  Clock,
  Database,
  HelpCircle,
  Mail,
  Radio,
  RefreshCw,
  Search,
  Send,
  Server,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { getApiUrl } from "@/lib/api";
import { throwApiError, getErrorMessage } from "@/lib/adminApiError";
import { withAuth } from "@/lib/withAuth";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { ToolHelpModal, useToolHelp } from "@/components/ui/ToolHelpModal";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { FestiveControlPanel } from "@/components/admin/FestiveControlPanel";
import { PermissionGate } from "@/lib/withAuth";
import {
  ADMIN_INPUT,
  ADMIN_LABEL,
  ADMIN_PANEL,
} from "@/components/admin/AdminModal";
import {
  TACTILE_CRIMSON,
  TACTILE_GHOST,
  TACTILE_SNOW,
} from "@/components/student/StudentPrimitives";

/* ── Types ──────────────────────────────── */

type HealthTab = "overview" | "traffic" | "comms" | "storage";

interface SchedulerJob {
  id: string;
  name: string;
  next_run_time: string | null;
  last_run_at: string | null;
  last_duration_ms: number | null;
  last_status: string;
  last_note?: string | null;
  last_error: string | null;
  run_count: number;
  error_count: number;
}

interface ServiceStatus {
  status: "healthy" | "degraded" | "unhealthy" | "unconfigured";
  latency_ms?: number;
  collections?: number;
  version?: string | null;
  data_size_mb?: number;
  storage_size_mb?: number;
  index_size_mb?: number;
  objects?: number;
  indexes?: number;
  error?: string;
  mode?: string;
  hits?: number;
  misses?: number;
  hit_rate_pct?: number;
  keys_count?: number;
  used_memory_human?: string | null;
  rate_limiter_backend?: string;
  initialized?: boolean;
  project_id?: string | null;
  configured?: boolean;
  receipt_issues_24h?: number;
  receipt_issues_7d?: number;
  enabled?: boolean;
  key_source?: string | null;
  subscriptions?: number;
  unique_users?: number;
  cache_entries?: number;
  online_enabled?: boolean;
  active_gateway?: string;
  bachs_configured?: boolean;
  paystack_configured?: boolean;
  failed_tx_24h?: number;
  running?: boolean;
  job_count?: number;
  jobs?: SchedulerJob[];
  provider?: string;
  details?: Record<string, unknown>;
}

interface EmailProviderQuota {
  hardLimit: number;
  softStopAt: number;
  sent: number;
  success: number;
  failed: number;
  blocked: number;
  remaining: number;
  disabled: boolean;
}

interface EmailQuotaDetails {
  enabled: boolean;
  day: string;
  source?: string;
  activeProvider: string;
  dailyLimit: number;
  softStopAt: number;
  sentToday: number;
  successToday: number;
  failedToday: number;
  blockedToday: number;
  remaining: number;
  disabled: boolean;
  buffer: number;
  providers: Record<string, EmailProviderQuota>;
}

interface EmailLimitSettingsResponse {
  defaults: {
    enabled: boolean;
    dailyLimitTotal: number;
    resendLimit: number;
    smtpLimit: number;
    sendgridLimit: number;
    buffer: number;
  };
  effective: {
    enabled: boolean;
    dailyLimitTotal: number;
    resendLimit: number;
    smtpLimit: number;
    sendgridLimit: number;
    buffer: number;
    source: string;
  };
}

interface RecentError {
  method: string;
  path: string;
  status: number;
  duration_ms: number;
  timestamp: string;
}

interface SlowRoute {
  route: string;
  count: number;
  avg_ms: number;
  max_ms: number;
  errors_5xx: number;
}

interface HealthData {
  overall: "healthy" | "degraded" | "unhealthy";
  timestamp: string;
  services: Record<string, ServiceStatus>;
  realtime?: {
    notifications_ws: number;
    dm_ws: number;
    study_group_rooms: number;
    iepod_live_rooms: number;
    total_active: number;
  };
  traffic?: {
    uptime_seconds: number;
    started_at: string;
    total_requests: number;
    status_2xx: number;
    status_4xx: number;
    status_5xx: number;
    error_rate_5xx_pct: number;
    avg_latency_ms: number;
    p95_latency_ms: number;
    recent_5xx_errors: RecentError[];
    slowest_routes?: SlowRoute[];
  };
  queues?: {
    pending_bank_transfers: number;
    open_moderation_reports: number;
    unread_contact_messages: number;
    pending_alumni_verifications: number;
    pending_resources: number;
    pending_team_applications: number;
    receipt_issues_24h: number;
    email_failed_today: number;
    email_blocked_today: number;
  };
  collections?: Record<string, number>;
  system?: {
    python_version: string;
    environment: string;
    cpu_count?: number | null;
    memory_rss_mb?: number | null;
    disk_free_gb?: number | null;
    disk_used_pct?: number | null;
    sentry_enabled?: boolean;
  };
}

interface VapidStatusData {
  enabled: boolean;
  public_key_length: number;
  private_key_present: boolean;
  private_key_source: string | null;
  claims: { sub?: string } | null;
}

interface ReceiptUploadIssue {
  _id: string;
  transferId?: string | null;
  userId?: string | null;
  userName?: string | null;
  userEmail?: string | null;
  paymentTitle?: string | null;
  eventTitle?: string | null;
  transferStatus?: string | null;
  fileName?: string | null;
  contentType?: string | null;
  fileSize?: number | null;
  stage?: string | null;
  statusCode?: number | null;
  detail?: string | null;
  createdAt: string;
}

/* ── Helpers ────────────────────────────── */

const TABS: { id: HealthTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "overview", label: "Overview & Services", icon: Server },
  { id: "traffic", label: "Traffic & Jobs", icon: Activity },
  { id: "comms", label: "Email & Push", icon: Mail },
  { id: "storage", label: "Storage & Diagnostics", icon: Database },
];

const STATUS_BADGE: Record<string, { border: string; text: string; dot: string }> = {
  healthy: { border: "border-[#3EA898]/50 bg-[#3EA898]/15", text: "text-[#7DE2D1]", dot: "bg-[#3EA898]" },
  degraded: { border: "border-[#E0B434]/50 bg-[#E0B434]/15", text: "text-[#F6D570]", dot: "bg-[#E0B434]" },
  unhealthy: { border: "border-[#F02B42]/50 bg-[#F02B42]/15", text: "text-[#FF8A96]", dot: "bg-[#F02B42]" },
  unconfigured: { border: "border-white/20 bg-white/[0.06]", text: "text-white/65", dot: "bg-white/45" },
};

function formatUptime(seconds?: number): string {
  if (!seconds || seconds < 0) return "—";
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${seconds % 60}s`;
}

function formatDateTime(value: string) {
  return new Date(value).toLocaleString("en-NG", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatFileSize(size?: number | null) {
  if (size === null || size === undefined) return "—";
  if (size < 1024) return `${size} B`;
  const kb = size / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

function serviceSummaryLine(name: string, svc: ServiceStatus): string[] {
  const lines: string[] = [];
  if (svc.latency_ms !== undefined) lines.push(`Latency: ${svc.latency_ms}ms`);
  if (name === "mongodb") {
    if (svc.version) lines.push(`MongoDB ${svc.version}`);
    if (svc.data_size_mb !== undefined) lines.push(`Data ${svc.data_size_mb} MB · Index ${svc.index_size_mb ?? 0} MB`);
    if (svc.collections !== undefined) lines.push(`${svc.collections} collections · ${svc.indexes ?? 0} indexes`);
  } else if (name === "email") {
    if (svc.provider) lines.push(`Provider: ${svc.provider.toUpperCase()}`);
    const q = (svc.details as { quota?: EmailQuotaDetails } | undefined)?.quota;
    if (q) lines.push(`Sent ${q.sentToday} · Left ${q.remaining} · Fail ${q.failedToday}`);
  } else if (name === "cache") {
    if (svc.mode) lines.push(`Mode: ${svc.mode}`);
    lines.push(`Hit rate: ${svc.hit_rate_pct ?? 0}% (${svc.hits ?? 0}/${(svc.hits ?? 0) + (svc.misses ?? 0)})`);
    if (svc.rate_limiter_backend) lines.push(`Rate limiter: ${svc.rate_limiter_backend}`);
  } else if (name === "firebase") {
    lines.push(svc.initialized ? "Admin SDK initialized" : "Not initialized");
    if (svc.project_id) lines.push(`Project: ${svc.project_id}`);
  } else if (name === "cloudinary") {
    lines.push(svc.configured ? "Credentials present" : "Missing credentials");
    lines.push(`Receipt errors: ${svc.receipt_issues_24h ?? 0} (24h) / ${svc.receipt_issues_7d ?? 0} (7d)`);
  } else if (name === "push") {
    lines.push(svc.enabled ? `Enabled (${svc.key_source || "ok"})` : "Web Push not configured");
    lines.push(`${svc.subscriptions ?? 0} subs · ${svc.unique_users ?? 0} users`);
  } else if (name === "drive") {
    lines.push(svc.configured ? "Root folder configured" : "DRIVE_ROOT_FOLDER_ID missing");
    lines.push(`${svc.cache_entries ?? 0} cached entries`);
  } else if (name === "payments") {
    lines.push(`Active: ${(svc.active_gateway || "—").toUpperCase()} (${svc.online_enabled ? "ON" : "OFF"})`);
    lines.push(`Keys: Bachs ${svc.bachs_configured ? "✓" : "✗"} · Paystack ${svc.paystack_configured ? "✓" : "✗"}`);
    if (svc.failed_tx_24h !== undefined) lines.push(`Failed tx (24h): ${svc.failed_tx_24h}`);
  } else if (name === "scheduler") {
    lines.push(svc.running ? `Running · ${svc.job_count ?? 0} jobs` : "Stopped");
  }
  return lines;
}

/* ── Main Page ──────────────────────────── */

function AdminHealthPage() {
  const { getAccessToken } = useAuth();
  const { showHelp, openHelp, closeHelp } = useToolHelp("admin-health");

  const [tab, setTab] = useState<HealthTab>("overview");
  const [data, setData] = useState<HealthData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);
  const [basicPing, setBasicPing] = useState<number | null>(null);
  const [collSearch, setCollSearch] = useState("");

  const [pushStatus, setPushStatus] = useState<VapidStatusData | null>(null);
  const [pushStatusLoading, setPushStatusLoading] = useState(false);
  const [pushStatusError, setPushStatusError] = useState("");
  const [pushTestEmail, setPushTestEmail] = useState("");
  const [pushTestLoading, setPushTestLoading] = useState(false);
  const [pushTestResult, setPushTestResult] = useState("");
  const [pushTestError, setPushTestError] = useState("");

  const [receiptIssues, setReceiptIssues] = useState<ReceiptUploadIssue[]>([]);
  const [receiptIssuesLoading, setReceiptIssuesLoading] = useState(false);
  const [receiptIssuesError, setReceiptIssuesError] = useState("");

  const [emailLimitSettings, setEmailLimitSettings] = useState<EmailLimitSettingsResponse | null>(null);
  const [emailSettingsLoading, setEmailSettingsLoading] = useState(false);
  const [emailSettingsSaving, setEmailSettingsSaving] = useState(false);
  const [emailSettingsError, setEmailSettingsError] = useState("");
  const [emailSettingsResult, setEmailSettingsResult] = useState("");
  const [emailLimitsForm, setEmailLimitsForm] = useState({
    enabled: true,
    dailyLimitTotal: 450,
    resendLimit: 95,
    smtpLimit: 450,
    sendgridLimit: 450,
    buffer: 5,
  });

  const fetchHealth = useCallback(async () => {
    try {
      const token = await getAccessToken();
      const t0 = performance.now();
      const res = await fetch(getApiUrl("/health/detailed"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      setBasicPing(Math.round(performance.now() - t0));
      if (!res.ok) await throwApiError(res, "load system health");
      setData((await res.json()) as HealthData);
      setError("");
      setLastRefresh(new Date());
    } catch (err) {
      setError(getErrorMessage(err, "Failed to fetch health data"));
    } finally {
      setLoading(false);
    }
  }, [getAccessToken]);

  const fetchPushStatus = useCallback(async () => {
    setPushStatusLoading(true);
    setPushStatusError("");
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/push/vapid-status"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "load push status");
      setPushStatus((await res.json()) as VapidStatusData);
    } catch (err) {
      setPushStatusError(getErrorMessage(err, "Failed to load push diagnostics"));
    } finally {
      setPushStatusLoading(false);
    }
  }, [getAccessToken]);

  const fetchReceiptIssues = useCallback(async () => {
    setReceiptIssuesLoading(true);
    setReceiptIssuesError("");
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/bank-transfers/receipt-issues?limit=100"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "load receipt upload issues");
      setReceiptIssues((await res.json()) as ReceiptUploadIssue[]);
    } catch (err) {
      setReceiptIssuesError(getErrorMessage(err, "Failed to load receipt issues"));
    } finally {
      setReceiptIssuesLoading(false);
    }
  }, [getAccessToken]);

  const sendPushTest = useCallback(async () => {
    const email = pushTestEmail.trim();
    if (!email) {
      setPushTestError("Enter a user email to test push delivery");
      setPushTestResult("");
      return;
    }
    setPushTestLoading(true);
    setPushTestError("");
    setPushTestResult("");
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/push/test/send-by-email"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          email,
          title: "IESA Push Health Test",
          body: "Push health test from Admin Health page.",
          url: "/dashboard/announcements",
          tag: "push-health-test",
        }),
      });
      if (!res.ok) await throwApiError(res, "send push test");
      const json = (await res.json()) as {
        attempted?: number;
        sent?: number;
        failed?: number;
        stale_removed?: number;
        subscriptions?: number;
      };
      setPushTestResult(
        (json.subscriptions ?? 0) === 0
          ? `No active push subscriptions found for ${email}.`
          : `Delivered ${json.sent ?? 0}/${json.attempted ?? 0} (${json.failed ?? 0} failed, ${json.stale_removed ?? 0} stale removed).`,
      );
    } catch (err) {
      setPushTestError(getErrorMessage(err, "Failed to send push test"));
    } finally {
      setPushTestLoading(false);
    }
  }, [getAccessToken, pushTestEmail]);

  const fetchEmailLimitSettings = useCallback(async () => {
    setEmailSettingsLoading(true);
    setEmailSettingsError("");
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/settings/email-limits"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "load email limit settings");
      const json = (await res.json()) as EmailLimitSettingsResponse;
      setEmailLimitSettings(json);
      setEmailLimitsForm({
        enabled: Boolean(json.effective.enabled),
        dailyLimitTotal: Number(json.effective.dailyLimitTotal || 0),
        resendLimit: Number(json.effective.resendLimit || 0),
        smtpLimit: Number(json.effective.smtpLimit || 0),
        sendgridLimit: Number(json.effective.sendgridLimit || 0),
        buffer: Number(json.effective.buffer || 0),
      });
    } catch (err) {
      setEmailSettingsError(getErrorMessage(err, "Failed to load email limit settings"));
    } finally {
      setEmailSettingsLoading(false);
    }
  }, [getAccessToken]);

  const saveEmailLimitSettings = useCallback(async () => {
    setEmailSettingsSaving(true);
    setEmailSettingsError("");
    setEmailSettingsResult("");
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/settings/email-limits"), {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(emailLimitsForm),
      });
      if (!res.ok) await throwApiError(res, "save email limit settings");
      setEmailLimitSettings((await res.json()) as EmailLimitSettingsResponse);
      setEmailSettingsResult("Email limit settings updated.");
      void fetchHealth();
    } catch (err) {
      setEmailSettingsError(getErrorMessage(err, "Failed to save email limit settings"));
    } finally {
      setEmailSettingsSaving(false);
    }
  }, [emailLimitsForm, fetchHealth, getAccessToken]);

  const resetEmailLimitSettings = useCallback(async () => {
    setEmailSettingsSaving(true);
    setEmailSettingsError("");
    setEmailSettingsResult("");
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/settings/email-limits"), {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ resetToDefaults: true }),
      });
      if (!res.ok) await throwApiError(res, "reset email limit settings");
      const json = (await res.json()) as EmailLimitSettingsResponse;
      setEmailLimitSettings(json);
      setEmailLimitsForm({
        enabled: Boolean(json.effective.enabled),
        dailyLimitTotal: Number(json.effective.dailyLimitTotal || 0),
        resendLimit: Number(json.effective.resendLimit || 0),
        smtpLimit: Number(json.effective.smtpLimit || 0),
        sendgridLimit: Number(json.effective.sendgridLimit || 0),
        buffer: Number(json.effective.buffer || 0),
      });
      setEmailSettingsResult("Email limits reset to defaults.");
      void fetchHealth();
    } catch (err) {
      setEmailSettingsError(getErrorMessage(err, "Failed to reset email limit settings"));
    } finally {
      setEmailSettingsSaving(false);
    }
  }, [fetchHealth, getAccessToken]);

  useEffect(() => {
    void fetchHealth();
    const interval = setInterval(() => void fetchHealth(), 30000);
    return () => clearInterval(interval);
  }, [fetchHealth]);

  useEffect(() => {
    void fetchPushStatus();
    void fetchEmailLimitSettings();
    void fetchReceiptIssues();
  }, [fetchPushStatus, fetchEmailLimitSettings, fetchReceiptIssues]);

  const overall = data?.overall || "unhealthy";
  const emailDetails = data?.services?.email?.details as
    | { quota?: EmailQuotaDetails; provider?: string }
    | undefined;
  const emailQuota = emailDetails?.quota;

  const emailLimitValidationErrors = useMemo(() => {
    const errors: string[] = [];
    if (!emailLimitsForm.enabled) return errors;
    const { dailyLimitTotal: total, resendLimit: resend, smtpLimit: smtp, sendgridLimit: sendgrid, buffer } = emailLimitsForm;
    if (total <= 0) errors.push("Daily total must be greater than 0 when limits are enabled.");
    if (resend > total) errors.push("Resend limit cannot exceed Daily Total.");
    if (smtp > total) errors.push("SMTP limit cannot exceed Daily Total.");
    if (sendgrid > total) errors.push("SendGrid limit cannot exceed Daily Total.");
    const positiveLimits = [resend, smtp, sendgrid].filter((v) => v > 0);
    if (positiveLimits.length > 0 && buffer >= Math.min(...positiveLimits)) {
      errors.push(`Buffer must be smaller than the smallest provider limit (${Math.min(...positiveLimits)}).`);
    }
    return errors;
  }, [emailLimitsForm]);

  const hasEmailLimitError = emailLimitValidationErrors.length > 0;
  const backlogTotal = useMemo(() => {
    const q = data?.queues;
    if (!q) return 0;
    return (
      q.pending_bank_transfers +
      q.open_moderation_reports +
      q.unread_contact_messages +
      q.pending_alumni_verifications +
      q.pending_resources +
      q.pending_team_applications
    );
  }, [data]);

  const filteredCollections = useMemo(() => {
    const entries = Object.entries(data?.collections || {}).sort(([, a], [, b]) => b - a);
    const q = collSearch.trim().toLowerCase();
    return q ? entries.filter(([name]) => name.toLowerCase().includes(q)) : entries;
  }, [data, collSearch]);

  const schedulerJobs = data?.services?.scheduler?.jobs || [];
  const mongoSvc = data?.services?.mongodb;

  const queueItems = data?.queues
    ? [
        { label: "Pending Bank Transfers", count: data.queues.pending_bank_transfers, href: "/admin/payments", color: "#E0B434" },
        { label: "Open Moderation Reports", count: data.queues.open_moderation_reports, href: "/admin/moderation", color: "#F02B42" },
        { label: "Unread Contact Messages", count: data.queues.unread_contact_messages, href: "/admin/messages", color: "#3EA898" },
        { label: "Pending Alumni Verifications", count: data.queues.pending_alumni_verifications, href: "/admin/alumni", color: "#8E74D1" },
        { label: "Pending Vault Resources", count: data.queues.pending_resources, href: "/admin/resources", color: "#84CC3D" },
        { label: "Pending Team Applications", count: data.queues.pending_team_applications, href: "/admin/teams", color: "#3EA898" },
      ]
    : [];

  return (
    <div className="space-y-6">
      <ToolHelpModal toolId="admin-health" isOpen={showHelp} onClose={closeHelp} />

      <AdminPageHeader
        kicker="IESAUI® · INFRASTRUCTURE & OBSERVABILITY"
        title="System Health."
        subtitle="Live server status, database storage, scheduled tasks, active connections, and pending queues."
        action={
          <div className="flex items-center gap-[6px]">
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                void fetchHealth();
              }}
              disabled={loading}
              className={`${TACTILE_SNOW} nd-tactile-join-left inline-flex items-center gap-2 px-5 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-45 cursor-pointer`}
            >
              {loading ? <GearSpinner size={13} tone="dark" label="Refreshing" /> : <RefreshCw className="h-3.5 w-3.5" />}
              <span>Refresh</span>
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
            label: "Overall Status",
            value: data ? overall.toUpperCase() : "CHECKING",
            delta: data?.traffic ? `UP ${formatUptime(data.traffic.uptime_seconds)}` : undefined,
            sublabel: lastRefresh ? `Updated ${lastRefresh.toLocaleTimeString("en-NG")}` : "Auto-refreshes every 30s",
            accentColor: overall === "healthy" ? "#3EA898" : overall === "degraded" ? "#E0B434" : "#F02B42",
          },
          {
            label: "95th-Percentile Response",
            value: data?.traffic ? `${data.traffic.p95_latency_ms}ms` : basicPing !== null ? `${basicPing}ms` : "—",
            delta: data?.traffic ? `${data.traffic.error_rate_5xx_pct}% 5xx` : undefined,
            deltaAccent: Boolean(data?.traffic && data.traffic.error_rate_5xx_pct >= 1),
            sublabel: data?.traffic ? `Avg ${data.traffic.avg_latency_ms}ms · ${data.traffic.total_requests} req` : "Live roundtrip",
            accentColor: "#8E74D1",
          },
          {
            label: "Live Realtime",
            value: data?.realtime ? String(data.realtime.total_active) : "—",
            delta: data?.services?.scheduler?.running ? `${data.services.scheduler.job_count} JOBS` : "JOBS OFF",
            sublabel: data?.realtime ? `${data.realtime.notifications_ws} notif · ${data.realtime.dm_ws} DM` : "Active sockets",
            accentColor: "#84CC3D",
          },
          {
            label: "Action Backlog",
            value: data ? String(backlogTotal) : "—",
            sublabel: data?.queues ? `${data.queues.receipt_issues_24h} upload err (24h)` : "Open review queues",
            accentColor: "#E0B434",
          },
        ]}
      />

      {/* Tabs Rail */}
      <div
        className="flex items-center gap-1.5 overflow-x-auto minimal-scroll bg-[#121215] border border-white/[0.1] p-2"
      >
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

      {loading && !data ? (
        <div className={`${ADMIN_PANEL} py-24 flex flex-col items-center justify-center gap-3`}>
          <GearSpinner size={36} tone="light" label="Checking system health" />
          <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/50">
            Running diagnostics...
          </p>
        </div>
      ) : error && !data ? (
        <div className={`${ADMIN_PANEL} border-[#F02B42]/50 py-14 text-center space-y-4`}>
          <XCircle className="h-9 w-9 text-[#F02B42] mx-auto" />
          <div className="space-y-1">
            <h2 className="font-display font-medium text-xl text-white">Health Check Failed</h2>
            <p className="text-sm text-white/60">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => void fetchHealth()}
            className={`${TACTILE_CRIMSON} px-5 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
          >
            Retry
          </button>
        </div>
      ) : data ? (
        <>
          {/* TAB 1: OVERVIEW & SERVICES */}
          {tab === "overview" && (
            <div className="space-y-6">
              {/* 9-Service Matrix */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {Object.entries(data.services).map(([name, svc]) => {
                  const sc = STATUS_BADGE[svc.status] || STATUS_BADGE.unhealthy;
                  const lines = serviceSummaryLine(name, svc);
                  return (
                    <div key={name} className={`${ADMIN_PANEL} space-y-3`}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className={`h-2 w-2 ${sc.dot}`} />
                          <h3 className="font-display font-medium text-base text-white capitalize">
                            {name}
                          </h3>
                        </div>
                        <span className={`px-2 py-0.5 border font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] ${sc.border} ${sc.text}`}>
                          {svc.status}
                        </span>
                      </div>
                      <div className="space-y-1 font-mono text-[10.5px] text-white/60">
                        {lines.map((line, i) => (
                          <p key={i}>{line}</p>
                        ))}
                      </div>
                      {svc.error && (
                        <p className="text-xs text-[#FF8A96] font-mono break-all bg-[#F02B42]/10 border border-[#F02B42]/30 p-2">
                          {svc.error}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Actionable Operational Queues */}
              {queueItems.length > 0 && (
                <section className={`${ADMIN_PANEL} space-y-4`}>
                  <div className="flex items-center justify-between">
                    <h2 className="font-display font-medium text-lg text-white">Operational Queues</h2>
                    <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/45">
                      {backlogTotal} pending items
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {queueItems.map((q) => (
                      <Link
                        key={q.label}
                        href={q.href}
                        className="group bg-[#0B0B0E] border border-white/10 hover:border-white/35 p-4 flex items-center justify-between transition-colors"
                      >
                        <div>
                          <p className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-white/50 flex items-center gap-1.5">
                            <span className="h-1.5 w-1.5" style={{ backgroundColor: q.color }} />
                            {q.label}
                          </p>
                          <p className="font-display font-medium text-2xl text-white mt-1 tabular-nums">
                            {q.count}
                          </p>
                        </div>
                        <ArrowUpRight className="h-4 w-4 text-white/35 group-hover:text-white transition-colors" />
                      </Link>
                    ))}
                  </div>
                </section>
              )}

              {/* Realtime + Runtime Resources */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {data.realtime && (
                  <section className={`${ADMIN_PANEL} space-y-4`}>
                    <div className="flex items-center gap-2">
                      <Radio className="h-4 w-4 text-[#84CC3D]" />
                      <h2 className="font-display font-medium text-lg text-white">Live Realtime Channels</h2>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      {[
                        { label: "Live Notifications", val: data.realtime.notifications_ws },
                        { label: "Live Direct Messages", val: data.realtime.dm_ws },
                        { label: "Study Group Rooms", val: data.realtime.study_group_rooms },
                        { label: "IEPOD Live Rooms", val: data.realtime.iepod_live_rooms },
                      ].map((ch) => (
                        <div key={ch.label} className="bg-[#0B0B0E] border border-white/10 p-3.5">
                          <p className="font-mono text-[9.5px] uppercase text-white/45">{ch.label}</p>
                          <p className="font-display font-medium text-2xl text-white mt-1 tabular-nums">{ch.val}</p>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {data.system && (
                  <section className={`${ADMIN_PANEL} space-y-4`}>
                    <div className="flex items-center gap-2">
                      <Server className="h-4 w-4 text-[#3EA898]" />
                      <h2 className="font-display font-medium text-lg text-white">Runtime Environment</h2>
                    </div>
                    <div className="grid grid-cols-2 gap-3 font-mono text-[10.5px]">
                      <div className="bg-[#0B0B0E] border border-white/10 p-3">
                        <p className="text-[9px] uppercase text-white/45">Python / Env</p>
                        <p className="text-white mt-1">{data.system.python_version} · {data.system.environment}</p>
                      </div>
                      <div className="bg-[#0B0B0E] border border-white/10 p-3">
                        <p className="text-[9px] uppercase text-white/45">Memory RSS</p>
                        <p className="text-white mt-1 tabular-nums">{data.system.memory_rss_mb != null ? `${data.system.memory_rss_mb} MB` : "N/A (OS)"}</p>
                      </div>
                      <div className="bg-[#0B0B0E] border border-white/10 p-3">
                        <p className="text-[9px] uppercase text-white/45">Disk Free</p>
                        <p className="text-white mt-1 tabular-nums">{data.system.disk_free_gb != null ? `${data.system.disk_free_gb} GB (${data.system.disk_used_pct}% used)` : "—"}</p>
                      </div>
                      <div className="bg-[#0B0B0E] border border-white/10 p-3">
                        <p className="text-[9px] uppercase text-white/45">CPU / Sentry</p>
                        <p className="text-white mt-1">{data.system.cpu_count ?? "—"} cores · Sentry {data.system.sentry_enabled ? "ON" : "OFF"}</p>
                      </div>
                    </div>
                  </section>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: TRAFFIC & JOBS */}
          {tab === "traffic" && (
            <div className="space-y-6">
              {data.traffic && (
                <section className={`${ADMIN_PANEL} space-y-5`}>
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-dashed border-white/15">
                    <h2 className="font-display font-medium text-lg text-white">Server Traffic</h2>
                    <span className="font-mono text-[10px] text-white/45">
                      Uptime: {formatUptime(data.traffic.uptime_seconds)} · Since {formatDateTime(data.traffic.started_at)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                    {[
                      { label: "Total Req", val: data.traffic.total_requests.toLocaleString() },
                      { label: "2xx / 3xx", val: data.traffic.status_2xx.toLocaleString(), color: "#84CC3D" },
                      { label: "4xx", val: data.traffic.status_4xx.toLocaleString(), color: "#E0B434" },
                      { label: "5xx", val: data.traffic.status_5xx.toLocaleString(), color: data.traffic.status_5xx > 0 ? "#F02B42" : undefined },
                      { label: "Avg ms", val: `${data.traffic.avg_latency_ms}ms` },
                      { label: "P95 ms", val: `${data.traffic.p95_latency_ms}ms` },
                    ].map((s) => (
                      <div key={s.label} className="bg-[#0B0B0E] border border-white/10 p-3.5">
                        <p className="font-mono text-[9.5px] uppercase text-white/45">{s.label}</p>
                        <p className="font-display font-medium text-xl text-white mt-1 tabular-nums" style={s.color ? { color: s.color } : undefined}>
                          {s.val}
                        </p>
                      </div>
                    ))}
                  </div>

                  {data.traffic.slowest_routes && data.traffic.slowest_routes.length > 0 && (
                    <div className="space-y-2.5">
                      <h3 className="font-mono text-[10.5px] font-bold uppercase tracking-[0.14em] text-white/75">
                        Slowest Endpoints
                      </h3>
                      <div className="overflow-x-auto minimal-scroll">
                        <table className="w-full min-w-[600px] text-xs font-mono">
                          <thead>
                            <tr className="border-b border-white/15 text-[9.5px] uppercase text-white/45">
                              <th className="py-2 pr-3 text-left">Route</th>
                              <th className="py-2 pr-3 text-right">Requests</th>
                              <th className="py-2 pr-3 text-right">Avg ms</th>
                              <th className="py-2 pr-3 text-right">Max ms</th>
                              <th className="py-2 text-right">5xx</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/[0.07]">
                            {data.traffic.slowest_routes.map((rt) => (
                              <tr key={rt.route} className="hover:bg-[#191920]">
                                <td className="py-2.5 pr-3 text-white/85 break-all">{rt.route}</td>
                                <td className="py-2.5 pr-3 text-right text-white/60 tabular-nums">{rt.count}</td>
                                <td className={`py-2.5 pr-3 text-right font-bold tabular-nums ${rt.avg_ms >= 1000 ? "text-[#FF8A96]" : rt.avg_ms >= 400 ? "text-[#F6D570]" : "text-[#7DE2D1]"}`}>
                                  {rt.avg_ms}ms
                                </td>
                                <td className="py-2.5 pr-3 text-right text-white/60 tabular-nums">{rt.max_ms}ms</td>
                                <td className={`py-2.5 text-right tabular-nums ${rt.errors_5xx > 0 ? "text-[#FF8A96] font-bold" : "text-white/45"}`}>
                                  {rt.errors_5xx}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2.5">
                    <h3 className="font-mono text-[10.5px] font-bold uppercase tracking-[0.14em] text-white/75">
                      Recent 5xx Errors ({data.traffic.recent_5xx_errors.length})
                    </h3>
                    {data.traffic.recent_5xx_errors.length === 0 ? (
                      <p className="text-xs text-[#7DE2D1]">No server 5xx errors recorded since boot.</p>
                    ) : (
                      <div className="overflow-x-auto minimal-scroll">
                        <table className="w-full min-w-[640px] text-xs font-mono">
                          <thead>
                            <tr className="border-b border-white/15 text-[9.5px] uppercase text-white/45">
                              <th className="py-2 pr-3 text-left">Time</th>
                              <th className="py-2 pr-3 text-left">Method</th>
                              <th className="py-2 pr-3 text-left">Route</th>
                              <th className="py-2 pr-3 text-left">Status</th>
                              <th className="py-2 text-right">Duration</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/[0.07]">
                            {data.traffic.recent_5xx_errors.map((err, idx) => (
                              <tr key={`${err.timestamp}-${idx}`} className="hover:bg-[#191920]">
                                <td className="py-2.5 pr-3 text-white/60 whitespace-nowrap">{formatDateTime(err.timestamp)}</td>
                                <td className="py-2.5 pr-3 text-white font-bold">{err.method}</td>
                                <td className="py-2.5 pr-3 text-white/85 break-all">{err.path}</td>
                                <td className="py-2.5 pr-3 text-[#FF8A96] font-bold">{err.status}</td>
                                <td className="py-2.5 text-right text-white/65 tabular-nums">{err.duration_ms}ms</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </section>
              )}

              <section className={`${ADMIN_PANEL} space-y-4`}>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-dashed border-white/15">
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-[#8E74D1]" />
                    <h2 className="font-display font-medium text-lg text-white">Scheduled Jobs ({schedulerJobs.length})</h2>
                  </div>
                  <span className={`px-2 py-0.5 border font-mono text-[9.5px] font-bold uppercase ${data.services?.scheduler?.running ? "border-[#3EA898]/50 bg-[#3EA898]/15 text-[#7DE2D1]" : "border-[#F02B42]/50 bg-[#F02B42]/15 text-[#FF8A96]"}`}>
                    {data.services?.scheduler?.running ? "Scheduler Running" : "Stopped"}
                  </span>
                </div>

                {schedulerJobs.length === 0 ? (
                  <p className="text-xs text-white/45">No scheduled jobs registered.</p>
                ) : (
                  <div className="overflow-x-auto minimal-scroll">
                    <table className="w-full min-w-[740px] text-xs">
                      <thead>
                        <tr className="border-b border-white/15 font-mono text-[9.5px] uppercase text-white/45">
                          <th className="py-2.5 pr-3 text-left">Job</th>
                          <th className="py-2.5 pr-3 text-left">Status</th>
                          <th className="py-2.5 pr-3 text-left">Next Run</th>
                          <th className="py-2.5 pr-3 text-left">Last Run</th>
                          <th className="py-2.5 text-right">Runs / Err</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.07]">
                        {schedulerJobs.map((job) => (
                          <tr key={job.id} className="hover:bg-[#191920]">
                            <td className="py-3 pr-3">
                              <p className="text-white font-medium">{job.name}</p>
                              <p className="font-mono text-[10px] text-white/40">{job.id}</p>
                              {job.last_note && (
                                <p className="font-mono text-[10px] text-[#F6D570]/85 mt-0.5">{job.last_note}</p>
                              )}
                            </td>
                            <td className="py-3 pr-3">
                              <span
                                className={`px-2 py-0.5 border font-mono text-[9.5px] font-bold uppercase ${
                                  job.last_status === "error"
                                    ? "border-[#F02B42]/50 bg-[#F02B42]/15 text-[#FF8A96]"
                                    : job.last_status === "ok"
                                      ? "border-[#3EA898]/50 bg-[#3EA898]/15 text-[#7DE2D1]"
                                      : job.last_status === "skipped"
                                        ? "border-[#E0B434]/50 bg-[#E0B434]/15 text-[#F6D570]"
                                        : "border-white/15 bg-white/[0.05] text-white/60"
                                }`}
                              >
                                {job.last_status}
                              </span>
                              {job.last_error && <p className="text-[10px] text-[#FF8A96] mt-1 font-mono">{job.last_error}</p>}
                            </td>
                            <td className="py-3 pr-3 font-mono text-[10.5px] text-white/70 whitespace-nowrap">
                              {job.next_run_time ? formatDateTime(job.next_run_time) : "—"}
                            </td>
                            <td className="py-3 pr-3 font-mono text-[10.5px] text-white/60 whitespace-nowrap">
                              {job.last_run_at ? `${formatDateTime(job.last_run_at)} (${job.last_duration_ms ?? 0}ms)` : "Pending first run"}
                            </td>
                            <td className="py-3 text-right font-mono text-[10.5px] tabular-nums">
                              <span className="text-white">{job.run_count}</span>
                              <span className="text-white/35"> / </span>
                              <span className={job.error_count > 0 ? "text-[#FF8A96]" : "text-white/45"}>{job.error_count}</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 3: EMAIL & PUSH CONTROLS */}
          {tab === "comms" && (
            <div className="space-y-6">
              {emailQuota && (
                <section className={`${ADMIN_PANEL} space-y-5`}>
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-dashed border-white/15">
                    <div className="flex items-center gap-2">
                      <Mail className="h-4 w-4 text-[#84CC3D]" />
                      <h2 className="font-display font-medium text-lg text-white">Email Daily Limits</h2>
                    </div>
                    <span className={`px-2 py-0.5 border font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] ${emailQuota.disabled ? "border-[#F02B42]/50 bg-[#F02B42]/15 text-[#FF8A96]" : "border-[#3EA898]/50 bg-[#3EA898]/15 text-[#7DE2D1]"}`}>
                      {emailQuota.disabled ? "Soft Stop Active" : "Active"}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                    {[
                      { label: "Provider", value: emailQuota.activeProvider?.toUpperCase() || "—" },
                      { label: "Sent Today", value: String(emailQuota.sentToday) },
                      { label: "Remaining", value: String(emailQuota.remaining), accent: emailQuota.remaining > 0 ? "#84CC3D" : "#F02B42" },
                      { label: "Soft Stop", value: String(emailQuota.softStopAt) },
                      { label: "Hard Limit", value: String(emailQuota.dailyLimit) },
                    ].map((item) => (
                      <div key={item.label} className="bg-[#0B0B0E] border border-white/10 p-3.5">
                        <p className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-white/45">{item.label}</p>
                        <p className="font-display font-medium text-xl text-white mt-1 tabular-nums" style={item.accent ? { color: item.accent } : undefined}>
                          {item.value}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {Object.entries(emailQuota.providers || {}).map(([providerName, provider]) => (
                      <div key={providerName} className="bg-[#0B0B0E] border border-white/10 p-4 space-y-1 font-mono text-[10.5px]">
                        <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#E0B434] mb-1.5">{providerName}</p>
                        <p className="text-white/65">Sent: <span className="text-white tabular-nums">{provider.sent}</span> / {provider.softStopAt}</p>
                        <p className="text-white/65">
                          OK: <span className="text-[#84CC3D] tabular-nums">{provider.success}</span> · Fail:{" "}
                          <span className="text-[#FF8A96] tabular-nums">{provider.failed}</span> · Blocked:{" "}
                          <span className="text-white/80 tabular-nums">{provider.blocked}</span>
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="pt-4 border-t border-dashed border-white/15 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-mono text-[10.5px] font-bold uppercase tracking-[0.14em] text-white/80">Limit Configuration</h3>
                      <p className="font-mono text-[10px] text-white/40">Recommended: Total 450 · Resend 95 · SMTP 450 · SendGrid 450 · Buffer 5</p>
                    </div>
                    {emailSettingsLoading ? (
                      <div className="flex items-center gap-2 text-xs text-white/50">
                        <GearSpinner size={14} tone="light" label="Loading settings" />
                        <span>Loading settings...</span>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                          <label className="flex items-center gap-2.5 p-3 bg-[#0B0B0E] border border-white/12 text-xs text-white cursor-pointer">
                            <input
                              type="checkbox"
                              checked={emailLimitsForm.enabled}
                              onChange={(e) => setEmailLimitsForm((prev) => ({ ...prev, enabled: e.target.checked }))}
                              className="h-4 w-4 accent-[#84CC3D] cursor-pointer"
                            />
                            <span>Enable daily limits</span>
                          </label>
                          {([
                            { key: "dailyLimitTotal", label: "Daily Total" },
                            { key: "resendLimit", label: "Resend" },
                            { key: "smtpLimit", label: "SMTP" },
                            { key: "sendgridLimit", label: "SendGrid" },
                            { key: "buffer", label: "Buffer" },
                          ] as const).map((field) => (
                            <div key={field.key}>
                              <label className={ADMIN_LABEL}>{field.label}</label>
                              <input
                                type="number"
                                min={0}
                                value={emailLimitsForm[field.key]}
                                onChange={(e) => {
                                  const val = Number(e.target.value || 0);
                                  setEmailLimitsForm((prev) => ({ ...prev, [field.key]: Number.isFinite(val) ? val : 0 }));
                                }}
                                className={ADMIN_INPUT}
                              />
                            </div>
                          ))}
                        </div>
                        {emailLimitSettings?.effective && (
                          <p className="font-mono text-[10px] text-white/45">
                            Effective: Total {emailLimitSettings.effective.dailyLimitTotal} · Resend {emailLimitSettings.effective.resendLimit} · SMTP {emailLimitSettings.effective.smtpLimit} · SendGrid {emailLimitSettings.effective.sendgridLimit} · Buffer {emailLimitSettings.effective.buffer}
                          </p>
                        )}
                        {hasEmailLimitError && (
                          <div className="border border-[#F02B42]/50 bg-[#F02B42]/10 p-3 text-xs text-[#FF8A96] space-y-1">
                            {emailLimitValidationErrors.map((msg) => <p key={msg}>{msg}</p>)}
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-[6px]">
                          <button
                            type="button"
                            onClick={() => void saveEmailLimitSettings()}
                            disabled={emailSettingsSaving || hasEmailLimitError}
                            className={`${TACTILE_SNOW} nd-tactile-join-left px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.12em] disabled:opacity-45 cursor-pointer`}
                          >
                            {emailSettingsSaving ? "Saving..." : "Save Settings"}
                          </button>
                          <button
                            type="button"
                            onClick={() => void resetEmailLimitSettings()}
                            disabled={emailSettingsSaving}
                            className={`${TACTILE_GHOST} nd-tactile-join-right px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.12em] disabled:opacity-45 cursor-pointer`}
                          >
                            Reset Defaults
                          </button>
                        </div>
                        {emailSettingsResult && <p className="text-xs text-[#7DE2D1]">{emailSettingsResult}</p>}
                        {emailSettingsError && <p className="text-xs text-[#FF8A96]">{emailSettingsError}</p>}
                      </>
                    )}
                  </div>
                </section>
              )}

              <PermissionGate permission="admin:manage_settings">
                <FestiveControlPanel />
              </PermissionGate>

              <section className={`${ADMIN_PANEL} space-y-4`}>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-dashed border-white/15">
                  <h2 className="font-display font-medium text-lg text-white">Web Push Status</h2>
                  <button
                    type="button"
                    onClick={() => void fetchPushStatus()}
                    disabled={pushStatusLoading}
                    className={`${TACTILE_GHOST} px-3.5 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] disabled:opacity-45 cursor-pointer`}
                  >
                    {pushStatusLoading ? "Checking..." : "Check Web Push"}
                  </button>
                </div>
                {pushStatusError ? (
                  <p className="text-xs text-[#FF8A96]">{pushStatusError}</p>
                ) : pushStatus ? (
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="bg-[#0B0B0E] border border-white/10 p-3.5">
                      <p className="font-mono text-[9.5px] uppercase text-white/45">Enabled</p>
                      <p className={`font-display font-medium text-lg mt-0.5 ${pushStatus.enabled ? "text-[#7DE2D1]" : "text-[#FF8A96]"}`}>
                        {pushStatus.enabled ? "Yes" : "No"}
                      </p>
                    </div>
                    <div className="bg-[#0B0B0E] border border-white/10 p-3.5">
                      <p className="font-mono text-[9.5px] uppercase text-white/45">Subscriptions</p>
                      <p className="font-display font-medium text-lg text-white mt-0.5 tabular-nums">
                        {data.services?.push?.subscriptions ?? 0}
                      </p>
                    </div>
                    <div className="bg-[#0B0B0E] border border-white/10 p-3.5">
                      <p className="font-mono text-[9.5px] uppercase text-white/45">Private Key</p>
                      <p className={`font-display font-medium text-lg mt-0.5 ${pushStatus.private_key_present ? "text-[#7DE2D1]" : "text-[#FF8A96]"}`}>
                        {pushStatus.private_key_present ? "Present" : "Missing"}
                      </p>
                    </div>
                    <div className="bg-[#0B0B0E] border border-white/10 p-3.5">
                      <p className="font-mono text-[9.5px] uppercase text-white/45">Key Source</p>
                      <p className="font-mono text-xs text-white mt-1 break-all">{pushStatus.private_key_source || "—"}</p>
                    </div>
                  </div>
                ) : null}

                <div className="pt-3 border-t border-dashed border-white/15 space-y-3">
                  <p className="text-xs text-white/55">Send a test push notification to verify delivery for a specific user.</p>
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="email"
                      value={pushTestEmail}
                      onChange={(e) => setPushTestEmail(e.target.value)}
                      placeholder="student@ui.edu.ng"
                      className={`${ADMIN_INPUT} flex-1`}
                    />
                    <button
                      type="button"
                      onClick={() => void sendPushTest()}
                      disabled={pushTestLoading || !pushTestEmail.trim()}
                      className={`${TACTILE_CRIMSON} shrink-0 inline-flex items-center justify-center gap-1.5 px-5 py-2.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] disabled:opacity-45 cursor-pointer`}
                    >
                      {pushTestLoading ? <GearSpinner size={12} tone="light" label="Sending test" /> : <Send className="h-3.5 w-3.5" />}
                      <span>{pushTestLoading ? "Sending..." : "Send Test"}</span>
                    </button>
                  </div>
                  {pushTestResult && <p className="text-xs text-[#7DE2D1]">{pushTestResult}</p>}
                  {pushTestError && <p className="text-xs text-[#FF8A96]">{pushTestError}</p>}
                </div>
              </section>
            </div>
          )}

          {/* TAB 4: STORAGE & DIAGNOSTICS */}
          {tab === "storage" && (
            <div className="space-y-6">
              {mongoSvc && (
                <section className={`${ADMIN_PANEL} grid grid-cols-2 sm:grid-cols-4 gap-3`}>
                  {[
                    { label: "Data Size", value: mongoSvc.data_size_mb !== undefined ? `${mongoSvc.data_size_mb} MB` : "—" },
                    { label: "Storage Size", value: mongoSvc.storage_size_mb !== undefined ? `${mongoSvc.storage_size_mb} MB` : "—" },
                    { label: "Index Size", value: mongoSvc.index_size_mb !== undefined ? `${mongoSvc.index_size_mb} MB` : "—" },
                    { label: "Total Docs / Indexes", value: `${(mongoSvc.objects ?? 0).toLocaleString()} / ${mongoSvc.indexes ?? 0}` },
                  ].map((item) => (
                    <div key={item.label} className="bg-[#0B0B0E] border border-white/10 p-3.5">
                      <p className="font-mono text-[9.5px] uppercase text-white/45">{item.label}</p>
                      <p className="font-display font-medium text-xl text-white mt-1 tabular-nums">{item.value}</p>
                    </div>
                  ))}
                </section>
              )}

              <section className={`${ADMIN_PANEL} space-y-4`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Database className="h-4 w-4 text-[#3EA898]" />
                    <h2 className="font-display font-medium text-lg text-white">
                      Database Collections ({filteredCollections.length})
                    </h2>
                  </div>
                  <div className="relative w-full sm:w-64">
                    <Search className="h-3.5 w-3.5 text-white/40 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={collSearch}
                      onChange={(e) => setCollSearch(e.target.value)}
                      placeholder="Filter collection..."
                      className={`${ADMIN_INPUT} !pl-9 !py-2`}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
                  {filteredCollections.map(([name, count]) => (
                    <div key={name} className="bg-[#0B0B0E] border border-white/10 p-3 text-center">
                      <p className="font-display font-medium text-xl text-white tabular-nums">
                        {count >= 0 ? count.toLocaleString() : "?"}
                      </p>
                      <p className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-white/45 mt-1 truncate" title={name}>
                        {name}
                      </p>
                    </div>
                  ))}
                </div>
              </section>

              <section className={`${ADMIN_PANEL} space-y-4`}>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-dashed border-white/15">
                  <div>
                    <h2 className="font-display font-medium text-lg text-white">Receipt Upload Issues</h2>
                    <p className="text-xs text-white/50">Latest failures from bank transfer receipt uploads.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void fetchReceiptIssues()}
                    disabled={receiptIssuesLoading}
                    className={`${TACTILE_GHOST} inline-flex items-center gap-1.5 px-3.5 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] disabled:opacity-45 cursor-pointer`}
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>{receiptIssuesLoading ? "Refreshing..." : "Refresh"}</span>
                  </button>
                </div>

                {receiptIssuesError ? (
                  <p className="text-xs text-[#FF8A96]">{receiptIssuesError}</p>
                ) : receiptIssuesLoading ? (
                  <div className="flex items-center gap-2 text-xs text-white/50">
                    <GearSpinner size={14} tone="light" label="Loading receipt issues" />
                    <span>Loading issues...</span>
                  </div>
                ) : receiptIssues.length === 0 ? (
                  <p className="text-xs text-white/45">No receipt upload issues logged.</p>
                ) : (
                  <div className="overflow-x-auto minimal-scroll">
                    <table className="w-full min-w-[820px] text-xs">
                      <thead>
                        <tr className="border-b border-white/15 font-mono text-[9.5px] uppercase tracking-[0.12em] text-white/45">
                          <th className="py-2.5 pr-3 text-left">Time</th>
                          <th className="py-2.5 pr-3 text-left">Student</th>
                          <th className="py-2.5 pr-3 text-left">Transfer</th>
                          <th className="py-2.5 pr-3 text-left">File</th>
                          <th className="py-2.5 text-left">Issue</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.07]">
                        {receiptIssues.map((issue) => (
                          <tr key={issue._id} className="hover:bg-[#191920]">
                            <td className="py-3 pr-3 align-top font-mono text-[10px] text-white/65 whitespace-nowrap">
                              {formatDateTime(issue.createdAt)}
                            </td>
                            <td className="py-3 pr-3 align-top">
                              <p className="text-white font-medium">{issue.userName || issue.userEmail || issue.userId || "Unknown"}</p>
                              {issue.userEmail && <p className="font-mono text-[10px] text-white/45 break-all">{issue.userEmail}</p>}
                            </td>
                            <td className="py-3 pr-3 align-top">
                              <p className="text-white/85">{issue.paymentTitle || issue.eventTitle || "Bank transfer"}</p>
                              <p className="font-mono text-[10px] text-white/40 break-all">{issue.transferId || "—"}</p>
                            </td>
                            <td className="py-3 pr-3 align-top">
                              <p className="text-white/85">{issue.fileName || "—"}</p>
                              <p className="font-mono text-[10px] text-white/45">{issue.contentType || "Unknown"} · {formatFileSize(issue.fileSize)}</p>
                            </td>
                            <td className="py-3 align-top space-y-1">
                              <div className="flex flex-wrap gap-1">
                                {issue.statusCode != null && (
                                  <span className="px-1.5 py-0.5 border border-[#F02B42]/45 bg-[#F02B42]/15 text-[#FF8A96] font-mono text-[9.5px] font-bold">
                                    {issue.statusCode}
                                  </span>
                                )}
                                {issue.stage && (
                                  <span className="px-1.5 py-0.5 border border-white/15 bg-white/[0.05] text-white/75 font-mono text-[9.5px]">
                                    {issue.stage}
                                  </span>
                                )}
                              </div>
                              <p className="text-white/55">{issue.detail || "Unknown error"}</p>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}

export default withAuth(AdminHealthPage, { anyPermission: ["system:health"] });
