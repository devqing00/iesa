"use client";

import React, { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Download, Users } from "lucide-react";

/* ── Palette & Formatters (1:1 parity with AnalyticsCharts.tsx) ── */

const SIGNAL = {
  crimson: "#F02B42",
  lime: "#84CC3D",
  teal: "#3EA898",
  gold: "#E0B434",
  violet: "#8E74D1",
  slate: "#52525B",
} as const;

function fmtNaira(amount: number): string {
  if (Math.abs(amount) >= 1_000_000) return `₦${(amount / 1_000_000).toFixed(2).replace(/\.00$/, "")}M`;
  if (Math.abs(amount) >= 1_000) return `₦${(amount / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return `₦${Math.round(amount).toLocaleString("en-NG")}`;
}

function fmtNairaFull(amount: number): string {
  return `₦${Math.round(amount).toLocaleString("en-NG")}`;
}

function fmtMonthLabel(ym: string): string {
  const [y, m] = ym.split("-");
  if (!y || !m) return ym;
  return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString("en-GB", {
    month: "short",
    year: "2-digit",
  });
}

interface TooltipEntry {
  name?: string;
  value?: number | string;
  color?: string;
  payload?: Record<string, unknown>;
}

function BrutalistTooltip({
  active,
  payload,
  label,
  valueFormatter,
}: {
  active?: boolean;
  payload?: TooltipEntry[];
  label?: string;
  valueFormatter?: (value: number, name: string, item?: Record<string, unknown>) => string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="bg-[#070707] border border-white/25 border-t-2 border-t-[#84CC3D] px-3.5 py-2.5 shadow-[0_14px_36px_rgba(0,0,0,0.85)] min-w-[155px]">
      {label && (
        <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/55 mb-1.5 border-b border-dashed border-white/15 pb-1">
          {label}
        </p>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const val = Number(entry.value ?? 0);
          const name = String(entry.name || "");
          const formatted = valueFormatter
            ? valueFormatter(val, name, entry.payload)
            : val.toLocaleString("en-NG");
          return (
            <div key={`${name}-${idx}`} className="flex items-center justify-between gap-4 text-xs">
              <span className="inline-flex items-center gap-1.5 text-white/75">
                <span
                  className="h-2 w-2 shrink-0"
                  style={{ backgroundColor: entry.color || SIGNAL.lime }}
                />
                <span>{name}</span>
              </span>
              <span className="font-mono font-bold text-white tabular-nums">{formatted}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ── Types ──────────────────────────────────────────────────── */

export interface PaymentAnalyticsData {
  sessionId?: string;
  sessionName: string;
  primaryDueTitle?: string | null;
  totalEnrolled?: number;
  uniquePayers?: number;
  payerCoverageRate?: number;
  pendingTransfersCount?: number;
  totalCollected: number;
  totalCollectedOnline: number;
  totalCollectedPaystack: number;
  totalCollectedTransfer: number;
  totalExpected: number;
  outstandingAmount?: number;
  collectionRate: number;
  byChannel?: { channel: string; amount: number; count: number; color: string }[];
  byLevel?: {
    level: string;
    enrolled: number;
    paidCount: number;
    unpaidCount: number;
    collectedAmount: number;
    rate: number;
  }[];
  byCategory: {
    category: string;
    title: string;
    amount: number;
    expected?: number;
    paidCount: number;
    totalTarget: number;
    rate?: number;
  }[];
  monthlyTrend: {
    month: string;
    amount: number;
    online?: number;
    transfer?: number;
    count: number;
  }[];
  paymentDues: {
    id: string;
    title: string;
    amount: number;
    category: string;
    paidCount: number;
    unpaidCount?: number;
    targetCount?: number;
    collectedAmount?: number;
    expectedAmount?: number;
    rate?: number;
    deadline: string;
  }[];
}

/* ── Main Dashboard Component ──────────────────────────────── */

export function PaymentAnalyticsCharts({
  data,
  sessions,
  selectedSessionId,
  onSelectSession,
  onInspectDue,
}: {
  data: PaymentAnalyticsData;
  sessions: { _id?: string; id?: string; name: string; isActive: boolean }[];
  selectedSessionId: string;
  onSelectSession: (sid: string) => void;
  onInspectDue?: (dueId: string, initialRosterTab?: "paid" | "unpaid", level?: string) => void;
}) {
  const [trendMode, setTrendMode] = useState<"stacked" | "total">("stacked");
  const [selectedLevel, setSelectedLevel] = useState<string>("all");

  const outstanding = data.outstandingAmount ?? Math.max(0, data.totalExpected - data.totalCollected);
  const channelSeries = useMemo(() => {
    const raw = data.byChannel && data.byChannel.length > 0
      ? data.byChannel
      : [
          { channel: "Bank Transfer", amount: data.totalCollectedTransfer, count: 0, color: SIGNAL.gold },
          { channel: "Online", amount: data.totalCollectedOnline, count: 0, color: SIGNAL.teal },
        ];
    return raw.filter((c) => c.amount > 0 || c.count > 0);
  }, [data]);

  const monthlySeries = useMemo(
    () =>
      (data.monthlyTrend || []).map((m) => ({
        ...m,
        label: fmtMonthLabel(m.month),
        online: m.online ?? 0,
        transfer: m.transfer ?? 0,
      })),
    [data.monthlyTrend],
  );

  const levelSeries = useMemo(() => data.byLevel || [], [data.byLevel]);
  const primaryDueId = useMemo(() => {
    const basic = (data.paymentDues || []).find(
      (d) => d.title.toLowerCase().includes("basic") || d.category.toLowerCase() === "dues",
    );
    return basic?.id || data.paymentDues?.[0]?.id;
  }, [data.paymentDues]);

  const duesSeries = useMemo(
    () =>
      (data.paymentDues || []).map((d) => {
        const target = d.targetCount ?? Math.max(data.totalEnrolled || 1, d.paidCount);
        const unpaid = d.unpaidCount ?? Math.max(0, target - d.paidCount);
        const rate = d.rate ?? (target > 0 ? Math.round((d.paidCount / target) * 1000) / 10 : 0);
        return {
          ...d,
          shortTitle: d.title.length > 22 ? `${d.title.slice(0, 21)}…` : d.title,
          unpaidCount: unpaid,
          targetCount: target,
          rate,
        };
      }),
    [data.paymentDues, data.totalEnrolled],
  );

  const focusedLevelRow = levelSeries.find((r) => r.level === selectedLevel);

  return (
    <div className="space-y-5">
      {/* Header Toolbar with Session Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0B0B0E] border border-white/12 px-4 py-3">
        <div className="space-y-0.5">
          <p className="font-mono text-[9.5px] font-bold uppercase tracking-[0.16em] text-[#84CC3D]">
            TREASURY TELEMETRY · {data.sessionName}
          </p>
          <p className="text-xs text-white/55">
            Interactive revenue, channel mix, and 100L–500L compliance breakdown
          </p>
        </div>

        {sessions.length > 0 && (
          <select
            value={selectedSessionId}
            onChange={(e) => onSelectSession(e.target.value)}
            aria-label="Analytics session selector"
            className="bg-[#121215] border border-white/15 px-3 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.1em] text-white focus:border-[#84CC3D] focus:outline-none cursor-pointer"
          >
            <option value="">Active Session</option>
            {sessions.map((s) => {
              const sid = s.id || s._id || "";
              return (
                <option key={sid} value={sid}>
                  {s.name} {s.isActive ? "(Active)" : ""}
                </option>
              );
            })}
          </select>
        )}
      </div>

      {/* 4 High-Signal KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[
          {
            label: "Total Collected",
            val: fmtNairaFull(data.totalCollected),
            sub: `${data.collectionRate}% of ${fmtNaira(data.totalExpected)} target`,
            color: SIGNAL.lime,
          },
          {
            label: "Outstanding Gap",
            val: fmtNairaFull(outstanding),
            sub: data.pendingTransfersCount
              ? `${data.pendingTransfersCount} bank proof${data.pendingTransfersCount === 1 ? "" : "s"} pending review`
              : "Uncollected session dues",
            color: SIGNAL.crimson,
          },
          {
            label: "Student Coverage",
            val: `${data.payerCoverageRate ?? 0}%`,
            sub: `${data.uniquePayers ?? 0} of ${data.totalEnrolled ?? 0} enrolled paid`,
            color: SIGNAL.teal,
          },
          {
            label: "Channel Split",
            val: fmtNaira(data.totalCollectedTransfer),
            sub: `Transfer · ${fmtNaira(data.totalCollectedOnline)} online`,
            color: SIGNAL.gold,
          },
        ].map((item) => (
          <div
            key={item.label}
            className="bg-[#0B0B0E] border border-white/12 p-4 space-y-1"
            style={{ borderTopWidth: 2, borderTopColor: item.color }}
          >
            <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/45">
              {item.label}
            </p>
            <p className="font-display !font-medium text-2xl text-white tabular-nums">
              {item.val}
            </p>
            <p className="font-mono text-[9.5px] text-white/50">{item.sub}</p>
          </div>
        ))}
      </div>

      {/* Row 1: Monthly Collection ComposedChart (8 cols) + Channel Donut (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-[#0B0B0E] border border-white/12 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white/50">
                Monthly Revenue &amp; Volume
              </p>
              <p className="text-xs text-white/40 mt-0.5">
                Approved bank transfers + verified online payments (last 6 months)
              </p>
            </div>
            <div className="inline-flex border border-white/15 bg-[#121215] p-0.5">
              {(["stacked", "total"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setTrendMode(m)}
                  className={`px-2.5 py-1 font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] cursor-pointer ${
                    trendMode === m ? "bg-white text-[#070707]" : "text-white/55 hover:text-white"
                  }`}
                >
                  {m === "stacked" ? "By Rail" : "Combined"}
                </button>
              ))}
            </div>
          </div>

          {monthlySeries.length === 0 ? (
            <div className="h-[260px] flex items-center justify-center border border-dashed border-white/10 font-mono text-xs uppercase tracking-[0.12em] text-white/35">
              No monthly revenue recorded in the last 6 months
            </div>
          ) : (
            <div className="h-[265px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={monthlySeries} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: "rgba(255,255,255,0.5)", fontSize: 10, fontFamily: "monospace" }}
                    axisLine={{ stroke: "rgba(255,255,255,0.12)" }}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="left"
                    tickFormatter={(v) => fmtNaira(Number(v))}
                    tick={{ fill: "rgba(255,255,255,0.45)", fontSize: 10, fontFamily: "monospace" }}
                    axisLine={false}
                    tickLine={false}
                    width={56}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tick={{ fill: "rgba(255,255,255,0.4)", fontSize: 10, fontFamily: "monospace" }}
                    axisLine={false}
                    tickLine={false}
                    width={34}
                  />
                  <Tooltip
                    content={
                      <BrutalistTooltip
                        valueFormatter={(val, name) =>
                          name.toLowerCase().includes("txn") ? `${val} txns` : fmtNairaFull(val)
                        }
                      />
                    }
                  />
                  {trendMode === "stacked" ? (
                    <>
                      <Bar yAxisId="left" dataKey="transfer" name="Bank Transfer" stackId="rev" fill={SIGNAL.gold} maxBarSize={36} />
                      <Bar yAxisId="left" dataKey="online" name="Online" stackId="rev" fill={SIGNAL.teal} maxBarSize={36} />
                    </>
                  ) : (
                    <Bar yAxisId="left" dataKey="amount" name="Total Collected" fill={SIGNAL.lime} maxBarSize={36} />
                  )}
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="count"
                    name="Txns"
                    stroke={SIGNAL.crimson}
                    strokeWidth={2}
                    dot={{ r: 3.5, fill: SIGNAL.crimson, stroke: "#070707", strokeWidth: 1.5 }}
                    activeDot={{ r: 5 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Channel Mix Donut */}
        <div className="lg:col-span-4 bg-[#0B0B0E] border border-white/12 p-5 flex flex-col justify-between gap-4">
          <div>
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white/50">
              Payment Rail Mix
            </p>
            <p className="text-xs text-white/40 mt-0.5">Share of verified revenue</p>
          </div>

          {channelSeries.length === 0 ? (
            <div className="h-[190px] flex items-center justify-center font-mono text-xs text-white/35">
              No verified inflow yet
            </div>
          ) : (
            <div className="relative h-[195px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={channelSeries}
                    dataKey="amount"
                    nameKey="channel"
                    cx="50%"
                    cy="50%"
                    innerRadius={56}
                    outerRadius={82}
                    paddingAngle={2}
                    stroke="#070707"
                    strokeWidth={2}
                  >
                    {channelSeries.map((c) => (
                      <Cell key={c.channel} fill={c.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    content={
                      <BrutalistTooltip valueFormatter={(val) => fmtNairaFull(val)} />
                    }
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-display font-medium text-xl text-white tabular-nums">
                  {data.collectionRate}%
                </span>
                <span className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-white/45">
                  OF TARGET
                </span>
              </div>
            </div>
          )}

          <div className="space-y-2 border-t border-white/10 pt-3">
            {channelSeries.map((c) => {
              const pct = data.totalCollected > 0 ? Math.round((c.amount / data.totalCollected) * 100) : 0;
              return (
                <div key={c.channel} className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-2 text-white/75">
                    <span className="h-2.5 w-2.5 shrink-0" style={{ backgroundColor: c.color }} />
                    <span>{c.channel}</span>
                  </span>
                  <span className="font-mono text-[10.5px] text-white tabular-nums">
                    {fmtNaira(c.amount)} <span className="text-white/40">({pct}%)</span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Row 2: Level-by-Level Compliance (100L–500L) + Due Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Level Compliance Stacked Bar */}
        <div className="lg:col-span-6 bg-[#0B0B0E] border border-white/12 p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white/50">
                Cohort Compliance by Level (100L–500L)
              </p>
              <p className="text-xs text-white/40 mt-0.5">
                {data.primaryDueTitle
                  ? `Primary due: ${data.primaryDueTitle} · Click a level to inspect`
                  : "Paid vs unpaid students per academic level"}
              </p>
            </div>
            {selectedLevel !== "all" && (
              <button
                type="button"
                onClick={() => setSelectedLevel("all")}
                className="px-2 py-1 border border-white/20 font-mono text-[9.5px] uppercase text-white/70 hover:text-white cursor-pointer"
              >
                Clear ({selectedLevel})
              </button>
            )}
          </div>

          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={levelSeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="level"
                  tick={{ fill: "rgba(255,255,255,0.65)", fontSize: 11, fontFamily: "monospace" }}
                  axisLine={{ stroke: "rgba(255,255,255,0.12)" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: "rgba(255,255,255,0.45)", fontSize: 10, fontFamily: "monospace" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  content={
                    <BrutalistTooltip
                      valueFormatter={(val, name) => `${val} ${name.toLowerCase()}`}
                    />
                  }
                />
                <Bar
                  dataKey="paidCount"
                  name="Paid"
                  stackId="lvl"
                  fill={SIGNAL.lime}
                  maxBarSize={38}
                  cursor="pointer"
                  onClick={(barData) => {
                    const lvl = String(
                      (barData?.payload as { level?: string } | undefined)?.level || "",
                    );
                    if (lvl) setSelectedLevel((prev) => (prev === lvl ? "all" : lvl));
                  }}
                />
                <Bar
                  dataKey="unpaidCount"
                  name="Unpaid"
                  stackId="lvl"
                  fill="rgba(240, 43, 66, 0.55)"
                  maxBarSize={38}
                  cursor="pointer"
                  onClick={(barData) => {
                    const lvl = String(
                      (barData?.payload as { level?: string } | undefined)?.level || "",
                    );
                    if (lvl) setSelectedLevel((prev) => (prev === lvl ? "all" : lvl));
                  }}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Interactive Level Pills + Quick Action */}
          <div className="grid grid-cols-5 gap-1.5 border-t border-white/10 pt-3">
            {levelSeries.map((row) => {
              const active = selectedLevel === row.level;
              return (
                <button
                  key={row.level}
                  type="button"
                  onClick={() => setSelectedLevel((prev) => (prev === row.level ? "all" : row.level))}
                  className={`p-2 border text-left transition-colors cursor-pointer ${
                    active
                      ? "bg-[#191920] border-[#84CC3D]"
                      : "bg-[#121215] border-white/10 hover:border-white/30"
                  }`}
                >
                  <p className="font-mono text-[9.5px] font-bold text-white">{row.level}</p>
                  <p className="font-mono text-[10px] font-bold text-[#84CC3D] tabular-nums mt-0.5">
                    {row.rate}%
                  </p>
                  <p className="font-mono text-[8.5px] text-white/45 tabular-nums">
                    {row.paidCount}/{row.enrolled}
                  </p>
                </button>
              );
            })}
          </div>

          {focusedLevelRow && primaryDueId && onInspectDue && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#14141A] border border-[#84CC3D]/35 px-3.5 py-2.5">
              <div className="text-xs text-white/80">
                <span className="font-mono font-bold text-white">{focusedLevelRow.level}:</span>{" "}
                <span className="text-[#84CC3D]">{focusedLevelRow.paidCount} paid</span> ·{" "}
                <span className="text-[#FF8594]">{focusedLevelRow.unpaidCount} unpaid</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onInspectDue(primaryDueId, "paid", focusedLevelRow.level)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#84CC3D]/50 font-mono text-[9.5px] font-bold uppercase text-[#B4EC77] hover:bg-[#84CC3D] hover:text-[#070707] cursor-pointer"
                >
                  <Download className="h-3 w-3" />
                  Paid
                </button>
                <button
                  type="button"
                  onClick={() => onInspectDue(primaryDueId, "unpaid", focusedLevelRow.level)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#F02B42]/50 font-mono text-[9.5px] font-bold uppercase text-[#FF8594] hover:bg-[#F02B42] hover:text-white cursor-pointer"
                >
                  <Download className="h-3 w-3" />
                  Unpaid
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Payment Dues Ranked Progress */}
        <div className="lg:col-span-6 bg-[#0B0B0E] border border-white/12 p-5 space-y-4">
          <div>
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white/50">
              Collection Performance by Due
            </p>
            <p className="text-xs text-white/40 mt-0.5">
              Paid vs remaining headcount — click any due to open paid/unpaid roster
            </p>
          </div>

          {duesSeries.length === 0 ? (
            <div className="h-[240px] flex items-center justify-center font-mono text-xs text-white/35">
              No payment dues configured for this session
            </div>
          ) : (
            <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1 minimal-scroll">
              {duesSeries.map((due) => (
                <div
                  key={due.id}
                  className="p-3.5 bg-[#121215] border border-white/10 hover:border-white/25 transition-colors space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">{due.title}</p>
                      <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-white/45">
                        {due.category} · {fmtNairaFull(due.amount)} · Collected {fmtNaira(due.collectedAmount ?? due.amount * due.paidCount)}
                      </p>
                    </div>
                    <span className="font-mono text-xs font-bold text-[#84CC3D] tabular-nums shrink-0">
                      {due.rate}%
                    </span>
                  </div>

                  <div className="h-2 w-full bg-white/[0.08] overflow-hidden flex">
                    <div
                      className="h-full bg-[#84CC3D]"
                      style={{ width: `${Math.min(100, Math.max(0, due.rate))}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <span className="font-mono text-[10px] text-white/55 tabular-nums">
                      <span className="text-[#B4EC77]">{due.paidCount} paid</span> ·{" "}
                      <span className="text-[#FF8594]">{due.unpaidCount} unpaid</span>
                    </span>
                    {onInspectDue && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onInspectDue(due.id, "paid")}
                          className="inline-flex items-center gap-1 px-2 py-0.5 border border-white/15 font-mono text-[9px] uppercase text-white/70 hover:border-[#84CC3D] hover:text-[#B4EC77] cursor-pointer"
                        >
                          <Users className="h-2.5 w-2.5" />
                          Paid
                        </button>
                        <button
                          type="button"
                          onClick={() => onInspectDue(due.id, "unpaid")}
                          className="inline-flex items-center gap-1 px-2 py-0.5 border border-[#F02B42]/40 font-mono text-[9px] uppercase text-[#FF8594] hover:bg-[#F02B42] hover:text-white cursor-pointer"
                        >
                          <Download className="h-2.5 w-2.5" />
                          Unpaid
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
